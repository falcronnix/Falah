import crypto from 'node:crypto';
import type http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { ArenaDatabase, DbUser } from './db.ts';
import {
  hashPassword,
  sanitizeCallsign,
  sanitizeChatText,
  sanitizeRoomName,
  SlidingWindowRateLimiter,
  verifyPassword,
  verifySessionToken,
} from './security.ts';
import {
  MAP_SPAWN_RINGS,
  SERVER_MP_MODES,
  SERVER_WEAPONS,
  VALID_MAP_IDS,
} from './weapons.ts';

export type TeamColor = 'blue' | 'red';

export interface AuthoritativePlayer {
  id: string; // stable user id
  playerCode: string;
  callsign: string;
  team: TeamColor;
  characterId: string;
  weaponId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  alive: boolean;
  downed: boolean;
  bleedoutTimer: number;
  downGraceTimer: number;
  respawnTimer: number;
  crouching: boolean;
  sprinting: boolean;
  vehicleType: string | null;
  kills: number;
  deaths: number;
  score: number;
  ready: boolean;
  connected: boolean;
  disconnectAt: number | null;
  pingMs: number;
  lastMoveAt: number;
  lastShotAt: number;
  lastPingAt: number;
}

export interface RoomPingMarker {
  id: string;
  team: TeamColor;
  senderId: string;
  senderCallsign: string;
  x: number;
  y: number;
  z: number;
  label: string;
  expiresAt: number;
}

export interface AuthoritativeRoom {
  id: string; // e.g. RM-4821
  roomCode: string; // 6-char join code
  name: string;
  isPrivate: boolean;
  passwordHash: string | null;
  mapId: string;
  modeId: string;
  weather: string;
  timeOfDay: string;
  ranked: boolean;
  maxPlayers: number;
  friendlyFire: boolean;
  allowRespawn: boolean;
  allowRevive: boolean;
  targetKills: number;
  durationSec: number;
  hostId: string;
  phase: 'lobby' | 'playing' | 'ended';
  matchTimer: number;
  startedAt: number;
  players: Map<string, AuthoritativePlayer>;
  sockets: Map<string, WebSocket>;
  pings: RoomPingMarker[];
  pendingGrenades: Array<{
    id: string;
    ownerId: string;
    team: TeamColor;
    weaponId: string;
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    vz: number;
    fuse: number;
  }>;
  createdAt: number;
}

interface WsMeta {
  userId: string;
  user: DbUser;
  roomId: string | null;
}

interface IncomingPacket {
  type: string;
  token?: string;
  callsign?: string;
  roomId?: string;
  roomCode?: string;
  roomName?: string;
  isPrivate?: boolean;
  password?: string;
  mapId?: string;
  modeId?: string;
  weather?: string;
  timeOfDay?: string;
  ranked?: boolean;
  maxPlayers?: number;
  friendlyFire?: boolean;
  allowRespawn?: boolean;
  allowRevive?: boolean;
  characterId?: string;
  weaponId?: string;
  team?: TeamColor;
  x?: number;
  y?: number;
  z?: number;
  yaw?: number;
  pitch?: number;
  crouching?: boolean;
  sprinting?: boolean;
  vehicleType?: string | null;
  origin?: [number, number, number];
  dir?: [number, number, number];
  text?: string;
  channel?: 'team' | 'all' | 'party';
  doorId?: string;
  open?: boolean;
  ready?: boolean;
  targetId?: string;
  targetUserId?: string;
  label?: string;
  ts?: number;
}

function rayCapsuleDistance(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  tx: number,
  ty: number,
  tz: number,
  radius: number,
  height: number,
  maxDist: number,
): { dist: number; hitY: number } | null {
  // Intersect ray with vertical cylinder [ty, ty + height] of radius
  const a = dx * dx + dz * dz;
  const rx = ox - tx;
  const rz = oz - tz;

  let tHit: number | null = null;

  if (a > 1e-6) {
    const b = 2 * (rx * dx + rz * dz);
    const c = rx * rx + rz * rz - radius * radius;
    const disc = b * b - 4 * a * c;
    if (disc >= 0) {
      const sqrtD = Math.sqrt(disc);
      const t1 = (-b - sqrtD) / (2 * a);
      const t2 = (-b + sqrtD) / (2 * a);
      for (const t of [t1, t2]) {
        if (t >= 0.1 && t <= maxDist) {
          const hy = oy + dy * t;
          if (hy >= ty - 0.1 && hy <= ty + height) {
            tHit = t;
            break;
          }
        }
      }
    }
  } else if (rx * rx + rz * rz <= radius * radius) {
    // Vertical ray directly above/below target
    if (Math.abs(dy) > 1e-5) {
      const tTop = (ty + height - oy) / dy;
      const tBot = (ty - oy) / dy;
      const t = Math.min(tTop, tBot);
      if (t >= 0.1 && t <= maxDist) tHit = t;
    }
  }

  if (tHit === null) return null;
  return { dist: tHit, hitY: oy + dy * tHit };
}

export class MultiplayerServer {
  private wss: WebSocketServer;
  private rooms = new Map<string, AuthoritativeRoom>();
  private wsMeta = new Map<WebSocket, WsMeta>();
  private userSockets = new Map<string, Set<WebSocket>>();
  private packetLimiter = new SlidingWindowRateLimiter(90, 1000); // 90 packets/sec per connection
  private tickHandle: NodeJS.Timeout | null = null;

  constructor(
    server: http.Server,
    private readonly db: ArenaDatabase,
  ) {
    this.wss = new WebSocketServer({ server, path: '/ws', maxPayload: 32 * 1024 });
    this.bindSocketEvents();
    this.startLoop();
  }

  public getRoomCount(): number {
    return this.rooms.size;
  }

  public getUserPresence(userId: string): 'online' | 'in-lobby' | 'in-match' | 'offline' {
    const sockets = this.userSockets.get(userId);
    if (!sockets || sockets.size === 0) return 'offline';
    for (const ws of sockets) {
      const meta = this.wsMeta.get(ws);
      if (meta?.roomId) {
        const room = this.rooms.get(meta.roomId);
        if (room) return room.phase === 'playing' ? 'in-match' : 'in-lobby';
      }
    }
    return 'online';
  }

  public summarizePublicRooms() {
    return Array.from(this.rooms.values())
      .filter((r) => !r.isPrivate)
      .map((r) => ({
        id: r.id,
        roomCode: r.roomCode,
        name: r.name,
        mapId: r.mapId,
        modeId: r.modeId,
        weather: r.weather,
        timeOfDay: r.timeOfDay,
        ranked: r.ranked,
        hasPassword: Boolean(r.passwordHash),
        isPrivate: r.isPrivate,
        friendlyFire: r.friendlyFire,
        phase: r.phase,
        playerCount: r.players.size,
        maxPlayers: r.maxPlayers,
      }));
  }

  private generateRoomCode(): string {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    for (let attempt = 0; attempt < 20; attempt++) {
      let code = '';
      for (let i = 0; i < 6; i++) {
        code += chars[crypto.randomInt(0, chars.length)];
      }
      if (!this.findRoomByCodeOrId(code)) return code;
    }
    return crypto.randomBytes(3).toString('hex').toUpperCase();
  }

  private findRoomByCodeOrId(codeOrId?: string | null): AuthoritativeRoom | undefined {
    if (!codeOrId) return undefined;
    const clean = codeOrId.trim().toUpperCase();
    const direct = this.rooms.get(codeOrId.trim()) || this.rooms.get(clean);
    if (direct) return direct;
    for (const r of this.rooms.values()) {
      if (r.roomCode === clean) return r;
    }
    return undefined;
  }

  private sendWs(ws: WebSocket, payload: unknown) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }

  private broadcastRoom(room: AuthoritativeRoom, payload: unknown, excludeUserId?: string) {
    const raw = JSON.stringify(payload);
    for (const [uid, ws] of room.sockets.entries()) {
      if (excludeUserId && uid === excludeUserId) continue;
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(raw);
      }
    }
  }

  private broadcastTeam(room: AuthoritativeRoom, team: TeamColor, payload: unknown) {
    const raw = JSON.stringify(payload);
    for (const [uid, p] of room.players.entries()) {
      if (p.team !== team) continue;
      const ws = room.sockets.get(uid);
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(raw);
      }
    }
  }

  private serializePlayers(room: AuthoritativeRoom) {
    return Array.from(room.players.values()).map((p) => ({
      id: p.id,
      playerCode: p.playerCode,
      callsign: p.callsign,
      team: p.team,
      characterId: p.characterId,
      weaponId: p.weaponId,
      x: Number(p.x.toFixed(3)),
      y: Number(p.y.toFixed(3)),
      z: Number(p.z.toFixed(3)),
      yaw: Number(p.yaw.toFixed(3)),
      pitch: Number(p.pitch.toFixed(3)),
      hp: p.hp,
      maxHp: p.maxHp,
      armor: p.armor,
      maxArmor: p.maxArmor,
      alive: p.alive,
      downed: p.downed,
      bleedoutTimer: Number(p.bleedoutTimer.toFixed(1)),
      respawnTimer: Number(p.respawnTimer.toFixed(1)),
      crouching: p.crouching,
      sprinting: p.sprinting,
      vehicleType: p.vehicleType,
      kills: p.kills,
      deaths: p.deaths,
      score: p.score,
      ready: p.ready,
      connected: p.connected,
      pingMs: p.pingMs,
    }));
  }

  private buildRoomSnapshot(room: AuthoritativeRoom) {
    let blueScore = 0;
    let redScore = 0;
    for (const p of room.players.values()) {
      if (p.team === 'blue') blueScore += p.kills;
      else redScore += p.kills;
    }
    return {
      type: 'state',
      roomId: room.id,
      roomCode: room.roomCode,
      hostId: room.hostId,
      phase: room.phase,
      matchTimer: Math.max(0, Math.ceil(room.matchTimer)),
      blueScore,
      redScore,
      players: this.serializePlayers(room),
      pings: room.pings,
    };
  }

  private broadcastRoomState(room: AuthoritativeRoom) {
    this.broadcastRoom(room, this.buildRoomSnapshot(room));
  }

  private assignSpawnPoint(room: AuthoritativeRoom, index: number, team: TeamColor) {
    const slot = MAP_SPAWN_RINGS[index % MAP_SPAWN_RINGS.length];
    if (SERVER_MP_MODES[room.modeId]?.hasTeams) {
      const sideSign = team === 'blue' ? 1 : -1;
      const offset = ((index % 5) - 2) * 3.8;
      return {
        x: offset,
        y: 0,
        z: sideSign * 28,
        yaw: team === 'blue' ? 0 : Math.PI,
      };
    }
    return { x: slot.x, y: 0, z: slot.z, yaw: slot.yaw };
  }

  private bindSocketEvents() {
    this.wss.on('connection', (ws) => {
      const connKey = `ws_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      ws.on('message', (raw) => {
        if (!this.packetLimiter.allow(connKey)) {
          this.sendWs(ws, { type: 'error', message: 'Rate limit exceeded. Slow down requests.' });
          return;
        }
        let pkt: IncomingPacket;
        try {
          pkt = JSON.parse(String(raw)) as IncomingPacket;
        } catch {
          return;
        }

        if (pkt.type === 'ping_rtt') {
          const meta = this.wsMeta.get(ws);
          if (meta?.roomId) {
            const room = this.rooms.get(meta.roomId);
            const player = room?.players.get(meta.userId);
            if (player && typeof pkt.ts === 'number') {
              const rtt = Math.max(1, Math.min(999, Date.now() - pkt.ts));
              player.pingMs = rtt;
            }
          }
          this.sendWs(ws, { type: 'pong_rtt', ts: pkt.ts });
          return;
        }

        if (pkt.type === 'auth') {
          this.authenticateSocket(ws, pkt.token, pkt.callsign);
          return;
        }

        // Ensure socket is authenticated before other actions
        if (!this.wsMeta.has(ws)) {
          this.authenticateSocket(ws, pkt.token, pkt.callsign);
        }

        const meta = this.wsMeta.get(ws);
        if (!meta) return;

        switch (pkt.type) {
          case 'list_rooms':
            this.sendWs(ws, { type: 'rooms', rooms: this.summarizePublicRooms() });
            break;
          case 'create_room':
            this.handleCreateOrJoin(ws, meta, pkt, true);
            break;
          case 'join':
          case 'rejoin_room':
            this.handleCreateOrJoin(ws, meta, pkt, false);
            break;
          case 'quick_match':
            this.handleQuickMatch(ws, meta, pkt);
            break;
          case 'leave':
            this.leaveRoom(ws, true);
            this.sendWs(ws, { type: 'left_room' });
            break;
          case 'switch_team':
            this.handleSwitchTeam(meta, pkt.team);
            break;
          case 'ready':
            this.handleReady(meta, Boolean(pkt.ready));
            break;
          case 'start_room':
            this.handleStartRoom(ws, meta);
            break;
          case 'move':
            this.handleMove(ws, meta, pkt);
            break;
          case 'shot':
            this.handleShot(ws, meta, pkt);
            break;
          case 'throw_grenade':
            this.handleThrowGrenade(meta, pkt);
            break;
          case 'revive':
            this.handleRevive(meta, pkt.targetId);
            break;
          case 'ping_marker':
            this.handlePingMarker(meta, pkt);
            break;
          case 'door':
            this.handleDoor(meta, pkt);
            break;
          case 'chat':
            this.handleChat(meta, pkt);
            break;
          case 'invite_friend':
            this.handleInviteFriend(ws, meta, pkt.targetUserId);
            break;
        }
      });

      ws.on('close', () => {
        this.packetLimiter.clear(connKey);
        this.handleDisconnect(ws);
      });

      ws.on('error', () => {
        this.packetLimiter.clear(connKey);
        this.handleDisconnect(ws);
      });
    });
  }

  private authenticateSocket(ws: WebSocket, token?: string, fallbackCallsign?: string) {
    let user: DbUser | null = null;
    const verified = verifySessionToken(token);
    if (verified) {
      user = this.db.getUserById(verified.uid);
    }
    if (!user) {
      // Guest auto-bootstrap when a raw WebSocket client connects without a Bearer token
      user = this.db.createGuestUser(fallbackCallsign);
    }
    if (fallbackCallsign && sanitizeCallsign(fallbackCallsign) !== user.callsign) {
      user = this.db.updateCallsign(user.id, fallbackCallsign) || user;
    } else {
      this.db.touchLastSeen(user.id);
    }

    const prev = this.wsMeta.get(ws);
    if (prev && prev.userId !== user.id) {
      this.userSockets.get(prev.userId)?.delete(ws);
    }

    this.wsMeta.set(ws, { userId: user.id, user, roomId: prev?.roomId || null });
    if (!this.userSockets.has(user.id)) this.userSockets.set(user.id, new Set());
    this.userSockets.get(user.id)!.add(ws);

    this.sendWs(ws, {
      type: 'welcome',
      playerId: user.id,
      playerCode: user.playerCode,
      callsign: user.callsign,
      rooms: this.summarizePublicRooms(),
    });
  }

  private handleQuickMatch(ws: WebSocket, meta: WsMeta, pkt: IncomingPacket) {
    const modeId = SERVER_MP_MODES[pkt.modeId || ''] ? pkt.modeId! : 'mp_tdm';
    const mapId = VALID_MAP_IDS.has(pkt.mapId || '') ? pkt.mapId! : 'tropical_island';

    let targetRoom: AuthoritativeRoom | undefined;
    for (const r of this.rooms.values()) {
      if (
        !r.isPrivate &&
        !r.passwordHash &&
        r.modeId === modeId &&
        r.players.size < r.maxPlayers &&
        r.phase !== 'ended'
      ) {
        targetRoom = r;
        break;
      }
    }

    if (targetRoom) {
      this.handleCreateOrJoin(
        ws,
        meta,
        {
          ...pkt,
          roomId: targetRoom.id,
          roomCode: targetRoom.roomCode,
        },
        false,
      );
    } else {
      this.handleCreateOrJoin(
        ws,
        meta,
        {
          ...pkt,
          roomName: `Quick ${SERVER_MP_MODES[modeId].name}`,
          modeId,
          mapId,
          isPrivate: false,
        },
        true,
      );
    }
  }

  private handleCreateOrJoin(
    ws: WebSocket,
    meta: WsMeta,
    pkt: IncomingPacket,
    isCreate: boolean,
  ) {
    this.leaveRoom(ws, false);

    let room: AuthoritativeRoom | undefined;
    if (!isCreate) {
      room = this.findRoomByCodeOrId(pkt.roomCode || pkt.roomId);
      if (!room) {
        this.sendWs(ws, { type: 'error', message: 'Room not found. Verify the Room Code.' });
        return;
      }
      const existingPlayer = room.players.get(meta.userId);
      if (!existingPlayer && room.players.size >= room.maxPlayers) {
        this.sendWs(ws, { type: 'error', message: 'Room is full.' });
        return;
      }
      if (!existingPlayer && room.passwordHash) {
        if (!pkt.password || !verifyPassword(String(pkt.password), room.passwordHash)) {
          this.sendWs(ws, { type: 'error', message: 'Incorrect room password.' });
          return;
        }
      }
    } else {
      const modeId = SERVER_MP_MODES[pkt.modeId || ''] ? pkt.modeId! : 'mp_tdm';
      const modeSpec = SERVER_MP_MODES[modeId];
      const mapId = VALID_MAP_IDS.has(pkt.mapId || '') ? pkt.mapId! : 'tropical_island';
      const roomCode = this.generateRoomCode();
      const roomId = `RM-${roomCode}`;
      const maxPlayers = Math.max(2, Math.min(20, Number(pkt.maxPlayers) || modeSpec.maxPlayers));
      const cleanPassword = pkt.password?.trim() ? String(pkt.password.trim()) : '';

      room = {
        id: roomId,
        roomCode,
        name: sanitizeRoomName(pkt.roomName, `${meta.user.callsign} Room`),
        isPrivate: Boolean(pkt.isPrivate),
        passwordHash: cleanPassword ? hashPassword(cleanPassword) : null,
        mapId,
        modeId,
        weather: pkt.weather || 'clear',
        timeOfDay: pkt.timeOfDay || 'auto',
        ranked: Boolean(pkt.ranked),
        maxPlayers,
        friendlyFire: Boolean(pkt.friendlyFire),
        allowRespawn: modeId === 'mp_custom' && typeof pkt.allowRespawn === 'boolean' ? pkt.allowRespawn : modeSpec.allowRespawn,
        allowRevive: modeId === 'mp_custom' && typeof pkt.allowRevive === 'boolean' ? pkt.allowRevive : modeSpec.allowRevive,
        targetKills: modeSpec.targetKills,
        durationSec: modeSpec.durationSec,
        hostId: meta.userId,
        phase: 'lobby',
        matchTimer: modeSpec.durationSec,
        startedAt: 0,
        players: new Map(),
        sockets: new Map(),
        pings: [],
        pendingGrenades: [],
        createdAt: Date.now(),
      };
      this.rooms.set(room.id, room);
    }

    const modeSpec = SERVER_MP_MODES[room.modeId] || SERVER_MP_MODES.mp_tdm;
    const callsign = sanitizeCallsign(pkt.callsign, meta.user.callsign);
    const characterId = pkt.characterId || 'vanguard';
    const weaponId = SERVER_WEAPONS[pkt.weaponId || ''] ? pkt.weaponId! : 'assault_rifle';

    let player = room.players.get(meta.userId);
    if (player) {
      // Reconnecting back to existing seat!
      player.connected = true;
      player.disconnectAt = null;
      player.callsign = callsign;
      player.characterId = characterId;
      player.weaponId = weaponId;
      player.lastMoveAt = Date.now();
    } else {
      let blueCount = 0;
      let redCount = 0;
      for (const p of room.players.values()) {
        if (p.team === 'blue') blueCount++;
        else redCount++;
      }
      const team: TeamColor =
        pkt.team === 'blue' || pkt.team === 'red'
          ? pkt.team
          : blueCount <= redCount
            ? 'blue'
            : 'red';
      const spawn = this.assignSpawnPoint(room, room.players.size, team);
      player = {
        id: meta.userId,
        playerCode: meta.user.playerCode,
        callsign,
        team,
        characterId,
        weaponId,
        x: spawn.x,
        y: spawn.y,
        z: spawn.z,
        yaw: spawn.yaw,
        pitch: 0,
        hp: 100,
        maxHp: 100,
        armor: 50,
        maxArmor: 50,
        alive: true,
        downed: false,
        bleedoutTimer: 0,
        downGraceTimer: 0,
        respawnTimer: 0,
        crouching: false,
        sprinting: false,
        vehicleType: null,
        kills: 0,
        deaths: 0,
        score: 0,
        ready: room.hostId === meta.userId,
        connected: true,
        disconnectAt: null,
        pingMs: 12,
        lastMoveAt: Date.now(),
        lastShotAt: 0,
        lastPingAt: 0,
      };
      room.players.set(meta.userId, player);
    }

    room.sockets.set(meta.userId, ws);
    meta.roomId = room.id;

    this.sendWs(ws, {
      type: 'connected',
      roomId: room.id,
      roomCode: room.roomCode,
      playerId: meta.userId,
      playerCode: meta.user.playerCode,
      hostId: room.hostId,
      phase: room.phase,
      roomConfig: {
        name: room.name,
        isPrivate: room.isPrivate,
        hasPassword: Boolean(room.passwordHash),
        mapId: room.mapId,
        modeId: room.modeId,
        weather: room.weather,
        timeOfDay: room.timeOfDay,
        ranked: room.ranked,
        maxPlayers: room.maxPlayers,
        friendlyFire: room.friendlyFire,
        allowRespawn: room.allowRespawn,
        allowRevive: room.allowRevive,
        hasTeams: modeSpec.hasTeams,
      },
    });

    if (room.phase === 'playing') {
      this.sendWs(ws, {
        type: 'room_started',
        roomId: room.id,
        roomCode: room.roomCode,
        mapId: room.mapId,
        modeId: room.modeId,
        weather: room.weather,
        timeOfDay: room.timeOfDay,
        friendlyFire: room.friendlyFire,
        allowRespawn: room.allowRespawn,
        allowRevive: room.allowRevive,
        spawn: { x: player.x, y: player.y, z: player.z, yaw: player.yaw, team: player.team },
      });
    }

    this.broadcastRoomState(room);
    this.broadcastRoom(
      room,
      {
        type: 'chat',
        sender: 'SYSTEM',
        text: `${player.callsign} joined room ${room.roomCode}.`,
        channel: 'all',
      },
      meta.userId,
    );
  }

  private leaveRoom(ws: WebSocket, permanent: boolean) {
    const meta = this.wsMeta.get(ws);
    if (!meta || !meta.roomId) return;
    const room = this.rooms.get(meta.roomId);
    meta.roomId = null;
    if (!room) return;

    const p = room.players.get(meta.userId);
    if (room.sockets.get(meta.userId) === ws) {
      room.sockets.delete(meta.userId);
    }

    if (permanent || room.phase === 'lobby') {
      room.players.delete(meta.userId);
      if (p) {
        this.broadcastRoom(room, {
          type: 'chat',
          sender: 'SYSTEM',
          text: `${p.callsign} left the room.`,
          channel: 'all',
        });
      }
      if (room.players.size === 0) {
        this.rooms.delete(room.id);
      } else {
        if (room.hostId === meta.userId) {
          const nextHost = room.players.keys().next().value;
          if (nextHost) room.hostId = nextHost;
        }
        this.broadcastRoomState(room);
      }
    } else if (p) {
      // Mid-match disconnect: keep seat for 20s reconnect window
      p.connected = false;
      p.disconnectAt = Date.now();
      this.broadcastRoom(room, {
        type: 'chat',
        sender: 'SYSTEM',
        text: `${p.callsign} lost connection (20s reconnect window).`,
        channel: 'all',
      });
      this.broadcastRoomState(room);
    }
  }

  private handleDisconnect(ws: WebSocket) {
    const meta = this.wsMeta.get(ws);
    if (meta) {
      this.leaveRoom(ws, false);
      const set = this.userSockets.get(meta.userId);
      if (set) {
        set.delete(ws);
        if (set.size === 0) this.userSockets.delete(meta.userId);
      }
      this.wsMeta.delete(ws);
    }
  }

  private handleSwitchTeam(meta: WsMeta, requested?: TeamColor) {
    if (!meta.roomId) return;
    const room = this.rooms.get(meta.roomId);
    if (!room || room.phase !== 'lobby') return;
    const p = room.players.get(meta.userId);
    if (!p) return;
    const nextTeam: TeamColor = requested === 'blue' || requested === 'red' ? requested : p.team === 'blue' ? 'red' : 'blue';
    p.team = nextTeam;
    this.broadcastRoomState(room);
  }

  private handleReady(meta: WsMeta, ready: boolean) {
    if (!meta.roomId) return;
    const room = this.rooms.get(meta.roomId);
    if (!room || room.phase !== 'lobby') return;
    const p = room.players.get(meta.userId);
    if (!p) return;
    p.ready = ready;
    this.broadcastRoomState(room);
  }

  private handleStartRoom(ws: WebSocket, meta: WsMeta) {
    if (!meta.roomId) return;
    const room = this.rooms.get(meta.roomId);
    if (!room) return;
    if (room.hostId !== meta.userId) {
      this.sendWs(ws, { type: 'error', message: 'Only the room host can start the match.' });
      return;
    }

    room.phase = 'playing';
    room.startedAt = Date.now();
    room.matchTimer = room.durationSec;
    room.pings = [];
    room.pendingGrenades = [];

    let idx = 0;
    for (const p of room.players.values()) {
      const sp = this.assignSpawnPoint(room, idx++, p.team);
      p.x = sp.x;
      p.y = sp.y;
      p.z = sp.z;
      p.yaw = sp.yaw;
      p.pitch = 0;
      p.hp = 100;
      p.armor = 50;
      p.alive = true;
      p.downed = false;
      p.bleedoutTimer = 0;
      p.respawnTimer = 0;
      p.kills = 0;
      p.deaths = 0;
      p.score = 0;
      p.lastMoveAt = Date.now();

      const sock = room.sockets.get(p.id);
      if (sock) {
        this.sendWs(sock, {
          type: 'room_started',
          roomId: room.id,
          roomCode: room.roomCode,
          mapId: room.mapId,
          modeId: room.modeId,
          weather: room.weather,
          timeOfDay: room.timeOfDay,
          friendlyFire: room.friendlyFire,
          allowRespawn: room.allowRespawn,
          allowRevive: room.allowRevive,
          spawn: { x: p.x, y: p.y, z: p.z, yaw: p.yaw, team: p.team },
        });
      }
    }
    this.broadcastRoomState(room);
  }

  private handleMove(ws: WebSocket, meta: WsMeta, pkt: IncomingPacket) {
    if (!meta.roomId) return;
    const room = this.rooms.get(meta.roomId);
    if (!room) return;
    const p = room.players.get(meta.userId);
    if (!p) return;

    if (typeof pkt.weaponId === 'string' && SERVER_WEAPONS[pkt.weaponId]) {
      p.weaponId = pkt.weaponId;
    }
    if (typeof pkt.characterId === 'string') {
      p.characterId = pkt.characterId.slice(0, 24);
    }
    if (pkt.vehicleType !== undefined) {
      p.vehicleType = pkt.vehicleType ? String(pkt.vehicleType).slice(0, 24) : null;
    }
    if (typeof pkt.crouching === 'boolean') p.crouching = pkt.crouching;
    if (typeof pkt.sprinting === 'boolean') p.sprinting = pkt.sprinting;
    if (typeof pkt.yaw === 'number' && Number.isFinite(pkt.yaw)) p.yaw = pkt.yaw;
    if (typeof pkt.pitch === 'number' && Number.isFinite(pkt.pitch)) {
      p.pitch = Math.max(-1.55, Math.min(1.55, pkt.pitch));
    }

    if (!p.alive) return;

    if (
      typeof pkt.x === 'number' &&
      typeof pkt.y === 'number' &&
      typeof pkt.z === 'number' &&
      Number.isFinite(pkt.x) &&
      Number.isFinite(pkt.y) &&
      Number.isFinite(pkt.z)
    ) {
      const now = Date.now();
      const dt = Math.max(0.02, Math.min(1.5, (now - p.lastMoveAt) / 1000));
      p.lastMoveAt = now;

      const clampedX = Math.max(-118, Math.min(118, pkt.x));
      const clampedY = Math.max(-3, Math.min(62, pkt.y));
      const clampedZ = Math.max(-118, Math.min(118, pkt.z));

      const dx = clampedX - p.x;
      const dz = clampedZ - p.z;
      const horizDist = Math.hypot(dx, dz);
      // Max speed: foot ~11 m/s, downed ~2.8 m/s, vehicle ~32 m/s + jitter buffer
      const maxSpeed = p.vehicleType ? 34 : p.downed ? 3.5 : 15;
      const allowedDist = maxSpeed * dt + 5.0;

      if (horizDist > allowedDist && room.phase === 'playing') {
        // Reject speed-hack/teleport and push correction back
        this.sendWs(ws, {
          type: 'server_correction',
          x: p.x,
          y: p.y,
          z: p.z,
          reason: 'speed_bound',
        });
        return;
      }

      p.x = clampedX;
      p.y = clampedY;
      p.z = clampedZ;
    }
  }

  private handleShot(ws: WebSocket, meta: WsMeta, pkt: IncomingPacket) {
    if (!meta.roomId) return;
    const room = this.rooms.get(meta.roomId);
    if (!room || room.phase !== 'playing') return;
    const shooter = room.players.get(meta.userId);
    if (!shooter || !shooter.alive || shooter.downed) return;

    const wSpec = SERVER_WEAPONS[pkt.weaponId || shooter.weaponId] || SERVER_WEAPONS.assault_rifle;
    const now = Date.now();
    const minIntervalMs = Math.max(45, (60000 / wSpec.fireRateRpm) * 0.72);
    if (now - shooter.lastShotAt < minIntervalMs) {
      return; // Enforce fire rate server-side
    }
    shooter.lastShotAt = now;
    shooter.weaponId = wSpec.id;

    if (!Array.isArray(pkt.origin) || !Array.isArray(pkt.dir)) return;
    const [ox, oy, oz] = pkt.origin.map(Number);
    const [rawDx, rawDy, rawDz] = pkt.dir.map(Number);
    if (![ox, oy, oz, rawDx, rawDy, rawDz].every(Number.isFinite)) return;

    const len = Math.hypot(rawDx, rawDy, rawDz);
    if (len < 0.001) return;
    const dx = rawDx / len;
    const dy = rawDy / len;
    const dz = rawDz / len;

    // Validate origin near shooter position (accounts for TPS camera behind player)
    const originDist = Math.hypot(ox - shooter.x, oy - (shooter.y + 1.5), oz - shooter.z);
    if (originDist > 8.5) return;

    // Broadcast shot tracer & audio to other clients in room
    this.broadcastRoom(
      room,
      {
        type: 'shot',
        playerId: shooter.id,
        origin: [ox, oy, oz],
        dir: [dx, dy, dz],
        weaponId: wSpec.id,
      },
      shooter.id,
    );

    if (wSpec.isProjectile) return;

    const modeSpec = SERVER_MP_MODES[room.modeId] || SERVER_MP_MODES.mp_tdm;

    // Authoritative server ray-capsule hit detection
    const pellets = wSpec.pellets;
    for (let pel = 0; pel < pellets; pel++) {
      let bestTarget: AuthoritativePlayer | null = null;
      let bestDist = wSpec.range;
      let bestHitY = 0;

      // Slight spread perturbation for shotgun pellets
      const pDx = pel === 0 ? dx : dx + (Math.random() - 0.5) * 0.08;
      const pDy = pel === 0 ? dy : dy + (Math.random() - 0.5) * 0.08;
      const pDz = pel === 0 ? dz : dz + (Math.random() - 0.5) * 0.08;
      const pLen = Math.hypot(pDx, pDy, pDz) || 1;

      for (const candidate of room.players.values()) {
        if (candidate.id === shooter.id || !candidate.alive) continue;
        if (modeSpec.hasTeams && !room.friendlyFire && candidate.team === shooter.team) continue;

        const capHeight = candidate.downed || candidate.crouching ? 1.25 : 1.85;
        const hit = rayCapsuleDistance(
          ox,
          oy,
          oz,
          pDx / pLen,
          pDy / pLen,
          pDz / pLen,
          candidate.x,
          candidate.y,
          candidate.z,
          0.62,
          capHeight,
          bestDist,
        );
        if (hit && hit.dist < bestDist) {
          bestDist = hit.dist;
          bestTarget = candidate;
          bestHitY = hit.hitY;
        }
      }

      if (bestTarget) {
        const isHeadshot = !bestTarget.downed && !bestTarget.crouching && bestHitY >= bestTarget.y + 1.38;
        const falloff =
          bestDist <= wSpec.range * 0.5
            ? 1
            : Math.max(0.55, 1 - ((bestDist - wSpec.range * 0.5) / (wSpec.range * 0.5)) * 0.45);
        const dmg = Math.max(1, Math.round(wSpec.damage * (isHeadshot ? wSpec.headshotMult : 1) * falloff));
        this.applyAuthoritativeDamage(room, shooter, bestTarget, dmg, isHeadshot, wSpec.name, ws);
      }
    }
  }

  private handleThrowGrenade(meta: WsMeta, pkt: IncomingPacket) {
    if (!meta.roomId) return;
    const room = this.rooms.get(meta.roomId);
    if (!room || room.phase !== 'playing') return;
    const thrower = room.players.get(meta.userId);
    if (!thrower || !thrower.alive || thrower.downed) return;

    const wId = pkt.weaponId || 'grenade';
    const wSpec = SERVER_WEAPONS[wId];
    if (!wSpec || !wSpec.isProjectile) return;
    if (!Array.isArray(pkt.origin) || !Array.isArray(pkt.dir)) return;

    const [ox, oy, oz] = pkt.origin.map(Number);
    const [dx, dy, dz] = pkt.dir.map(Number);
    if (![ox, oy, oz, dx, dy, dz].every(Number.isFinite)) return;
    const len = Math.hypot(dx, dy, dz) || 1;

    room.pendingGrenades.push({
      id: `g_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ownerId: thrower.id,
      team: thrower.team,
      weaponId: wId,
      x: ox,
      y: oy,
      z: oz,
      vx: (dx / len) * 24,
      vy: (dy / len) * 24 + 6,
      vz: (dz / len) * 24,
      fuse: wId === 'flashbang' ? 1.1 : 1.5,
    });

    this.broadcastRoom(
      room,
      {
        type: 'grenade_thrown',
        playerId: thrower.id,
        origin: [ox, oy, oz],
        dir: [dx / len, dy / len, dz / len],
        weaponId: wId,
      },
      thrower.id,
    );
  }

  private applyAuthoritativeDamage(
    room: AuthoritativeRoom,
    attacker: AuthoritativePlayer,
    victim: AuthoritativePlayer,
    rawDmg: number,
    headshot: boolean,
    weaponName: string,
    attackerWs?: WebSocket,
  ) {
    if (!victim.alive) return;
    if (victim.downed && victim.downGraceTimer > 0) return;

    let hpDmg = rawDmg;
    if (!victim.downed && victim.armor > 0) {
      const absorbed = Math.min(victim.armor, Math.round(rawDmg * 0.45));
      victim.armor = Math.max(0, victim.armor - absorbed);
      hpDmg = Math.max(1, rawDmg - absorbed);
    }

    victim.hp = Math.max(0, victim.hp - hpDmg);

    let downedNow = false;
    let killedNow = false;

    if (victim.hp <= 0) {
      if (room.allowRevive && !victim.downed) {
        victim.downed = true;
        victim.hp = 30;
        victim.bleedoutTimer = 15;
        victim.downGraceTimer = 0.6;
        downedNow = true;
      } else {
        victim.alive = false;
        victim.downed = false;
        victim.hp = 0;
        victim.deaths += 1;
        victim.respawnTimer = room.allowRespawn ? 3.2 : 0;
        killedNow = true;

        if (attacker.id !== victim.id) {
          attacker.kills += 1;
          attacker.score += headshot ? 150 : 100;
        }
      }
    } else if (attacker.id !== victim.id) {
      attacker.score += Math.round(hpDmg * 0.5);
    }

    if (attackerWs) {
      this.sendWs(attackerWs, {
        type: 'hit_confirm',
        targetId: victim.id,
        targetCallsign: victim.callsign,
        damage: hpDmg,
        headshot,
        downed: downedNow,
        killed: killedNow,
      });
    }

    const victimWs = room.sockets.get(victim.id);
    if (victimWs) {
      this.sendWs(victimWs, {
        type: 'damaged',
        hp: victim.hp,
        armor: victim.armor,
        alive: victim.alive,
        downed: victim.downed,
        respawnTimer: victim.respawnTimer,
        attackerCallsign: attacker.callsign,
        damage: hpDmg,
      });
    }

    if (downedNow) {
      this.broadcastRoom(room, {
        type: 'chat',
        sender: 'SYSTEM',
        text: `${attacker.callsign} downed ${victim.callsign}! Teammates can revive [E].`,
        channel: 'all',
      });
    }

    if (killedNow) {
      this.broadcastRoom(room, {
        type: 'kill_feed',
        killer: attacker.callsign,
        victim: victim.callsign,
        weaponName,
        headshot,
        killerTeam: attacker.team,
      });
      this.checkMatchEnd(room);
    }

    this.broadcastRoomState(room);
  }

  private handleRevive(meta: WsMeta, targetId?: string) {
    if (!meta.roomId || !targetId) return;
    const room = this.rooms.get(meta.roomId);
    if (!room || room.phase !== 'playing' || !room.allowRevive) return;
    const medic = room.players.get(meta.userId);
    const target = room.players.get(targetId);
    if (!medic || !target || !medic.alive || medic.downed) return;
    if (!target.alive || !target.downed || target.team !== medic.team) return;

    const dist = Math.hypot(medic.x - target.x, medic.z - target.z);
    if (dist > 4.2) return;

    target.downed = false;
    target.hp = 45;
    target.bleedoutTimer = 0;
    medic.score += 75;

    this.broadcastRoom(room, {
      type: 'revived',
      targetId: target.id,
      targetCallsign: target.callsign,
      reviverCallsign: medic.callsign,
      hp: target.hp,
    });
    this.broadcastRoomState(room);
  }

  private handlePingMarker(meta: WsMeta, pkt: IncomingPacket) {
    if (!meta.roomId) return;
    const room = this.rooms.get(meta.roomId);
    if (!room || room.phase !== 'playing') return;
    const sender = room.players.get(meta.userId);
    if (!sender || !sender.alive) return;

    const now = Date.now();
    if (now - sender.lastPingAt < 800) return;
    sender.lastPingAt = now;

    if (typeof pkt.x !== 'number' || typeof pkt.y !== 'number' || typeof pkt.z !== 'number') return;

    const marker: RoomPingMarker = {
      id: `pg_${now}_${Math.random().toString(36).slice(2, 6)}`,
      team: sender.team,
      senderId: sender.id,
      senderCallsign: sender.callsign,
      x: Math.max(-115, Math.min(115, pkt.x)),
      y: Math.max(0, Math.min(35, pkt.y)),
      z: Math.max(-115, Math.min(115, pkt.z)),
      label: sanitizeChatText(pkt.label || 'ENEMY SPOTTED').slice(0, 24) || 'ENEMY SPOTTED',
      expiresAt: now + 6000,
    };

    room.pings.push(marker);
    if (room.pings.length > 16) room.pings.shift();

    const modeSpec = SERVER_MP_MODES[room.modeId] || SERVER_MP_MODES.mp_tdm;
    if (modeSpec.hasTeams) {
      this.broadcastTeam(room, sender.team, { type: 'ping_marker', marker });
    } else {
      const ws = room.sockets.get(sender.id);
      if (ws) this.sendWs(ws, { type: 'ping_marker', marker });
    }
  }

  private handleDoor(meta: WsMeta, pkt: IncomingPacket) {
    if (!meta.roomId || !pkt.doorId) return;
    const room = this.rooms.get(meta.roomId);
    if (!room || room.phase !== 'playing') return;
    this.broadcastRoom(
      room,
      { type: 'door', doorId: String(pkt.doorId), open: Boolean(pkt.open) },
      meta.userId,
    );
  }

  private handleChat(meta: WsMeta, pkt: IncomingPacket) {
    const clean = sanitizeChatText(pkt.text);
    if (!clean || !meta.roomId) return;
    const room = this.rooms.get(meta.roomId);
    if (!room) return;
    const sender = room.players.get(meta.userId);
    if (!sender) return;

    const channel = pkt.channel === 'team' || pkt.channel === 'party' ? pkt.channel : 'all';
    const payload = {
      type: 'chat',
      sender: sender.callsign,
      team: sender.team,
      text: clean,
      channel,
    };

    if (channel === 'team' && (SERVER_MP_MODES[room.modeId]?.hasTeams ?? true)) {
      this.broadcastTeam(room, sender.team, payload);
    } else {
      this.broadcastRoom(room, payload);
    }
  }

  private handleInviteFriend(ws: WebSocket, meta: WsMeta, targetUserId?: string) {
    if (!meta.roomId || !targetUserId) return;
    const room = this.rooms.get(meta.roomId);
    if (!room) return;
    const targetSockets = this.userSockets.get(targetUserId);
    if (!targetSockets || targetSockets.size === 0) {
      this.sendWs(ws, { type: 'error', message: 'Friend is currently offline.' });
      return;
    }

    const invitePayload = {
      type: 'room_invite',
      roomId: room.id,
      roomCode: room.roomCode,
      roomName: room.name,
      mapId: room.mapId,
      modeId: room.modeId,
      hasPassword: Boolean(room.passwordHash),
      fromCallsign: meta.user.callsign,
      fromPlayerCode: meta.user.playerCode,
    };

    for (const sock of targetSockets) {
      this.sendWs(sock, invitePayload);
    }
    this.sendWs(ws, { type: 'chat', sender: 'SYSTEM', text: 'Room invite sent!', channel: 'all' });
  }

  private checkMatchEnd(room: AuthoritativeRoom) {
    if (room.phase !== 'playing') return;
    const modeSpec = SERVER_MP_MODES[room.modeId] || SERVER_MP_MODES.mp_tdm;

    let blueKills = 0;
    let redKills = 0;
    let blueStanding = 0;
    let redStanding = 0;
    let topSoloKills = 0;

    for (const p of room.players.values()) {
      if (p.team === 'blue') {
        blueKills += p.kills;
        if (p.alive && !p.downed) blueStanding++;
      } else {
        redKills += p.kills;
        if (p.alive && !p.downed) redStanding++;
      }
      if (p.kills > topSoloKills) topSoloKills = p.kills;
    }

    let ended = false;
    let winnerTeam: TeamColor | null = null;
    let reason = '';

    if (room.matchTimer <= 0) {
      ended = true;
      if (modeSpec.hasTeams) {
        winnerTeam = blueKills >= redKills ? 'blue' : 'red';
        reason = `Time expired (${blueKills} Blue vs ${redKills} Red).`;
      } else {
        reason = 'Time limit reached.';
      }
    } else if (modeSpec.hasTeams) {
      if (blueKills >= room.targetKills) {
        ended = true;
        winnerTeam = 'blue';
        reason = `Blue Team reached ${room.targetKills} eliminations!`;
      } else if (redKills >= room.targetKills) {
        ended = true;
        winnerTeam = 'red';
        reason = `Red Team reached ${room.targetKills} eliminations!`;
      } else if (!room.allowRespawn && room.players.size >= 2) {
        const hasBlue = Array.from(room.players.values()).some((p) => p.team === 'blue');
        const hasRed = Array.from(room.players.values()).some((p) => p.team === 'red');
        if (hasBlue && hasRed) {
          if (blueStanding === 0) {
            ended = true;
            winnerTeam = 'red';
            reason = 'Blue squad eliminated!';
          } else if (redStanding === 0) {
            ended = true;
            winnerTeam = 'blue';
            reason = 'Red squad eliminated!';
          }
        }
      }
    } else if (topSoloKills >= room.targetKills) {
      ended = true;
      reason = `Target ${room.targetKills} eliminations reached!`;
    }

    if (!ended) return;

    room.phase = 'ended';
    const sorted = Array.from(room.players.values()).sort((a, b) => b.score - a.score);
    const mvp = sorted[0];
    const durationSec = Math.max(1, Math.round((Date.now() - room.startedAt) / 1000));

    const participants = sorted.map((p) => ({
      userId: p.id,
      callsign: p.callsign,
      team: p.team,
      kills: p.kills,
      deaths: p.deaths,
      score: p.score,
      victory: modeSpec.hasTeams ? p.team === winnerTeam : p.id === mvp?.id,
    }));

    try {
      this.db.recordMatchResult({
        roomCode: room.roomCode,
        modeId: room.modeId,
        mapId: room.mapId,
        winnerTeam,
        mvpName: mvp?.callsign || 'N/A',
        durationSec,
        participants,
      });
    } catch (err) {
      console.error('Failed to persist match result:', err);
    }

    this.broadcastRoom(room, {
      type: 'match_result',
      roomId: room.id,
      roomCode: room.roomCode,
      modeId: room.modeId,
      mapId: room.mapId,
      winnerTeam,
      winnerPlayerId: mvp?.id || null,
      mvpName: mvp?.callsign || 'N/A',
      reason,
      durationSec,
      scoreboard: participants,
    });
  }

  private startLoop() {
    let lastTick = Date.now();
    this.tickHandle = setInterval(() => {
      const now = Date.now();
      const dt = Math.min(0.15, (now - lastTick) / 1000);
      lastTick = now;

      for (const room of this.rooms.values()) {
        // Expire old pings
        if (room.pings.length > 0) {
          room.pings = room.pings.filter((pg) => pg.expiresAt > now);
        }

        // Cleanup stale disconnected players (> 20s)
        let dirty = false;
        for (const [uid, p] of room.players.entries()) {
          if (!p.connected && p.disconnectAt && now - p.disconnectAt > 20000) {
            room.players.delete(uid);
            dirty = true;
          }
        }
        if (room.players.size === 0) {
          this.rooms.delete(room.id);
          continue;
        }

        if (room.phase === 'playing') {
          room.matchTimer = Math.max(0, room.matchTimer - dt);

          // Update grenades
          for (let i = room.pendingGrenades.length - 1; i >= 0; i--) {
            const g = room.pendingGrenades[i];
            g.vy -= 18 * dt;
            g.x += g.vx * dt;
            g.y += g.vy * dt;
            g.z += g.vz * dt;
            if (g.y < 0.25) {
              g.y = 0.25;
              g.vy = Math.abs(g.vy) * 0.35;
              g.vx *= 0.6;
              g.vz *= 0.6;
            }
            g.fuse -= dt;
            if (g.fuse <= 0) {
              const owner = room.players.get(g.ownerId);
              const wSpec = SERVER_WEAPONS[g.weaponId] || SERVER_WEAPONS.grenade;
              const radius = wSpec.explosionRadius || 9;
              if (owner && wSpec.damage > 0) {
                for (const target of room.players.values()) {
                  if (!target.alive) continue;
                  const dist = Math.hypot(target.x - g.x, target.y - g.y, target.z - g.z);
                  if (dist <= radius) {
                    const scaledDmg = Math.max(4, Math.round(wSpec.damage * (1 - dist / radius)));
                    this.applyAuthoritativeDamage(
                      room,
                      owner,
                      target,
                      scaledDmg,
                      false,
                      wSpec.name,
                      room.sockets.get(owner.id),
                    );
                  }
                }
              }
              this.broadcastRoom(room, {
                type: 'explosion',
                x: g.x,
                y: g.y,
                z: g.z,
                weaponId: g.weaponId,
              });
              room.pendingGrenades.splice(i, 1);
            }
          }

          // Update player bleedout / respawn timers
          for (const p of room.players.values()) {
            if (p.downGraceTimer > 0) p.downGraceTimer = Math.max(0, p.downGraceTimer - dt);

            if (p.alive && p.downed) {
              p.bleedoutTimer -= dt;
              if (p.bleedoutTimer <= 0) {
                p.alive = false;
                p.downed = false;
                p.hp = 0;
                p.deaths += 1;
                p.respawnTimer = room.allowRespawn ? 3.2 : 0;
                dirty = true;
                this.broadcastRoom(room, {
                  type: 'kill_feed',
                  killer: 'BLEEDOUT',
                  victim: p.callsign,
                  weaponName: 'Downed',
                  headshot: false,
                  killerTeam: p.team === 'blue' ? 'red' : 'blue',
                });
                this.checkMatchEnd(room);
              }
            } else if (!p.alive && room.allowRespawn) {
              p.respawnTimer -= dt;
              if (p.respawnTimer <= 0) {
                const sp = this.assignSpawnPoint(room, Math.floor(Math.random() * 10), p.team);
                p.x = sp.x;
                p.y = sp.y;
                p.z = sp.z;
                p.yaw = sp.yaw;
                p.hp = 100;
                p.armor = 50;
                p.alive = true;
                p.downed = false;
                dirty = true;
                const sock = room.sockets.get(p.id);
                if (sock) {
                  this.sendWs(sock, {
                    type: 'respawned',
                    x: p.x,
                    y: p.y,
                    z: p.z,
                    yaw: p.yaw,
                    hp: p.hp,
                    armor: p.armor,
                  });
                }
              }
            }
          }

          if (room.matchTimer <= 0) {
            this.checkMatchEnd(room);
          }
        }

        if (dirty || room.phase === 'playing' || room.players.size > 0) {
          this.broadcastRoomState(room);
        }
      }
    }, 50);
  }

  public dispose() {
    if (this.tickHandle) clearInterval(this.tickHandle);
    this.wss.close();
  }
}
