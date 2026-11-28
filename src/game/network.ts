import {
  AnyModeId,
  AuthUser,
  ConnectionStatus,
  DbFriend,
  MapId,
  MultiplayerModeId,
  RoomInvite,
  TeamColor,
  TimeOfDay,
  WeatherType,
} from './types';

export interface RemotePlayerState {
  id: string;
  playerCode?: string;
  callsign: string;
  team: TeamColor;
  characterId: string;
  weaponId: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch?: number;
  hp: number;
  maxHp?: number;
  armor?: number;
  maxArmor?: number;
  alive: boolean;
  downed?: boolean;
  bleedoutTimer?: number;
  respawnTimer?: number;
  crouching?: boolean;
  sprinting?: boolean;
  vehicleType?: string | null;
  kills?: number;
  deaths?: number;
  score?: number;
  ready?: boolean;
  connected?: boolean;
  pingMs?: number;
}

export interface RoomSummary {
  id: string;
  roomCode: string;
  name: string;
  mapId: MapId;
  modeId: AnyModeId;
  weather: WeatherType;
  timeOfDay: TimeOfDay;
  ranked: boolean;
  hasPassword?: boolean;
  isPrivate?: boolean;
  friendlyFire?: boolean;
  phase?: 'lobby' | 'playing' | 'ended';
  playerCount: number;
  maxPlayers: number;
}

export interface ServerPingMarker {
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

export type SocketEvent =
  | { type: 'status'; status: ConnectionStatus; pingMs: number; attempt: number }
  | { type: 'welcome'; playerId: string; playerCode: string; callsign: string; rooms: RoomSummary[] }
  | {
      type: 'connected';
      roomId: string;
      roomCode: string;
      playerId: string;
      playerCode: string;
      hostId: string;
      phase: 'lobby' | 'playing' | 'ended';
      roomConfig: {
        name: string;
        isPrivate: boolean;
        hasPassword: boolean;
        mapId: MapId;
        modeId: MultiplayerModeId;
        weather: WeatherType;
        timeOfDay: TimeOfDay;
        ranked: boolean;
        maxPlayers: number;
        friendlyFire: boolean;
        allowRespawn: boolean;
        allowRevive: boolean;
        hasTeams: boolean;
      };
    }
  | { type: 'left_room' }
  | { type: 'disconnected'; reason: string }
  | { type: 'error'; message: string }
  | { type: 'rooms'; rooms: RoomSummary[] }
  | {
      type: 'state';
      roomId: string;
      roomCode: string;
      hostId: string;
      phase: 'lobby' | 'playing' | 'ended';
      matchTimer: number;
      blueScore: number;
      redScore: number;
      players: RemotePlayerState[];
      pings: ServerPingMarker[];
    }
  | {
      type: 'room_started';
      roomId: string;
      roomCode: string;
      mapId: MapId;
      modeId: MultiplayerModeId;
      weather: WeatherType;
      timeOfDay: TimeOfDay;
      friendlyFire: boolean;
      allowRespawn: boolean;
      allowRevive: boolean;
      spawn: { x: number; y: number; z: number; yaw: number; team: TeamColor };
    }
  | { type: 'shot'; playerId: string; origin: [number, number, number]; dir: [number, number, number]; weaponId: string }
  | { type: 'grenade_thrown'; playerId: string; origin: [number, number, number]; dir: [number, number, number]; weaponId: string }
  | { type: 'explosion'; x: number; y: number; z: number; weaponId: string }
  | { type: 'hit_confirm'; targetId: string; targetCallsign: string; damage: number; headshot: boolean; downed: boolean; killed: boolean }
  | { type: 'damaged'; hp: number; armor: number; alive: boolean; downed: boolean; respawnTimer: number; attackerCallsign: string; damage: number }
  | { type: 'revived'; targetId: string; targetCallsign: string; reviverCallsign: string; hp: number }
  | { type: 'respawned'; x: number; y: number; z: number; yaw: number; hp: number; armor: number }
  | { type: 'server_correction'; x: number; y: number; z: number; reason: string }
  | { type: 'kill_feed'; killer: string; victim: string; weaponName: string; headshot: boolean; killerTeam: TeamColor }
  | { type: 'ping_marker'; marker: ServerPingMarker }
  | { type: 'door'; doorId: string; open: boolean }
  | { type: 'chat'; sender: string; team?: TeamColor; text: string; channel?: 'team' | 'all' | 'party' }
  | { type: 'room_invite'; roomId: string; roomCode: string; roomName: string; mapId: MapId; modeId: MultiplayerModeId; hasPassword: boolean; fromCallsign: string; fromPlayerCode: string }
  | {
      type: 'match_result';
      roomId: string;
      roomCode: string;
      modeId: MultiplayerModeId;
      mapId: MapId;
      winnerTeam: TeamColor | null;
      winnerPlayerId: string | null;
      mvpName: string;
      reason: string;
      durationSec: number;
      scoreboard: Array<{
        userId: string;
        callsign: string;
        team: TeamColor;
        kills: number;
        deaths: number;
        score: number;
        victory: boolean;
      }>;
    };

export function defaultArenaSocketUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/ws`;
}

/**
 * Keeps Bearer session token strictly in memory (never in localStorage/sessionStorage).
 */
export class AuthSessionClient {
  private bearerToken: string | null = null;
  private currentUser: AuthUser | null = null;
  private listeners: Array<(user: AuthUser | null) => void> = [];

  public get token(): string | null {
    return this.bearerToken;
  }

  public get user(): AuthUser | null {
    return this.currentUser;
  }

  public subscribe(cb: (user: AuthUser | null) => void) {
    this.listeners.push(cb);
    return () => {
      this.listeners = this.listeners.filter((fn) => fn !== cb);
    };
  }

  private setSession(token: string | null, user: AuthUser | null) {
    this.bearerToken = token;
    this.currentUser = user;
    for (const cb of this.listeners) cb(user);
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    if (this.bearerToken) h.Authorization = `Bearer ${this.bearerToken}`;
    return h;
  }

  public async ensureGuestSession(callsign?: string): Promise<AuthUser | null> {
    if (this.bearerToken && this.currentUser) return this.currentUser;
    try {
      const res = await fetch('/api/auth/guest', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ callsign }),
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { token: string; user: AuthUser };
      this.setSession(data.token, data.user);
      return data.user;
    } catch {
      return null;
    }
  }

  public async register(username: string, password: string, callsign?: string) {
    const res = await fetch('/api/auth/register', {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ username, password, callsign }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false as const, error: String(data?.error || 'Registration failed') };
    this.setSession(data.token, data.user);
    return { ok: true as const, user: data.user as AuthUser };
  }

  public async login(username: string, password: string) {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false as const, error: String(data?.error || 'Login failed') };
    this.setSession(data.token, data.user);
    return { ok: true as const, user: data.user as AuthUser };
  }

  public async refreshProfile() {
    if (!this.bearerToken) return null;
    const res = await fetch('/api/auth/me', { headers: this.headers() });
    if (!res.ok) return null;
    const data = await res.json();
    this.setSession(this.bearerToken, data.user);
    return data as { user: AuthUser; history: Array<Record<string, unknown>> };
  }

  public async updateCallsign(callsign: string) {
    if (!this.bearerToken) return null;
    const res = await fetch('/api/profile/callsign', {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ callsign }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    this.setSession(this.bearerToken, data.user);
    return data.user as AuthUser;
  }

  public async fetchFriends(): Promise<DbFriend[]> {
    if (!this.bearerToken) return [];
    const res = await fetch('/api/friends', { headers: this.headers() });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.friends) ? data.friends : [];
  }

  public async addFriend(query: string): Promise<{ ok: boolean; friend?: DbFriend; error?: string }> {
    if (!this.bearerToken) return { ok: false, error: 'Sign in required.' };
    const res = await fetch('/api/friends/add', {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ query }),
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, error: String(data?.error || 'Friend not found') };
    return { ok: true, friend: data.friend as DbFriend };
  }
}

export const authClient = new AuthSessionClient();

/**
 * Real-time authoritative WebSocket client with auto-reconnect, RTT ping, and lobby/gameplay sync.
 */
export class ArenaSocketClient {
  private ws: WebSocket | null = null;
  private status: ConnectionStatus = 'disconnected';
  private myPlayerId: string | null = null;
  private myPlayerCode: string | null = null;
  private currentRoomId: string | null = null;
  private currentRoomCode: string | null = null;
  private currentHostId: string | null = null;
  private latestPingMs = 0;
  private reconnectAttempts = 0;
  private manualClose = false;
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private pendingActions: Array<Record<string, unknown>> = [];
  private listeners: Array<(event: SocketEvent) => void> = [];
  private lastJoinMeta: { callsign: string; characterId?: string; weaponId?: string } | null = null;

  public get connected(): boolean {
    return this.status === 'connected';
  }

  public get connectionStatus(): ConnectionStatus {
    return this.status;
  }

  public get pingMs(): number {
    return this.latestPingMs;
  }

  public get playerId(): string | null {
    return this.myPlayerId;
  }

  public get playerCode(): string | null {
    return this.myPlayerCode;
  }

  public get roomId(): string | null {
    return this.currentRoomId;
  }

  public get roomCode(): string | null {
    return this.currentRoomCode;
  }

  public get hostId(): string | null {
    return this.currentHostId;
  }

  private setStatus(next: ConnectionStatus) {
    this.status = next;
    this.emit({
      type: 'status',
      status: next,
      pingMs: this.latestPingMs,
      attempt: this.reconnectAttempts,
    });
  }

  public ensureConnected(callsign = 'STRIKER'): Promise<boolean> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve(true);
    }
    if (this.ws && this.ws.readyState === WebSocket.CONNECTING) {
      return new Promise((resolve) => {
        const unsub = this.onEvent((evt) => {
          if (evt.type === 'welcome') {
            unsub();
            resolve(true);
          } else if (evt.type === 'disconnected') {
            unsub();
            resolve(false);
          }
        });
      });
    }

    return new Promise((resolve) => {
      const targetUrl = defaultArenaSocketUrl();
      if (!targetUrl) {
        resolve(false);
        return;
      }
      this.manualClose = false;
      this.setStatus(this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting');

      let settled = false;
      try {
        const ws = new WebSocket(targetUrl);
        this.ws = ws;

        ws.onopen = () => {
          this.reconnectAttempts = 0;
          this.setStatus('connected');
          ws.send(
            JSON.stringify({
              type: 'auth',
              token: authClient.token,
              callsign: authClient.user?.callsign || callsign,
            }),
          );
          this.startHeartbeat();
          while (this.pendingActions.length > 0) {
            const act = this.pendingActions.shift();
            if (act) ws.send(JSON.stringify(act));
          }
        };

        ws.onmessage = (evt) => {
          try {
            const parsed = JSON.parse(String(evt.data)) as SocketEvent | { type: 'pong_rtt'; ts?: number };
            if (parsed.type === 'pong_rtt') {
              if (typeof parsed.ts === 'number') {
                this.latestPingMs = Math.max(1, Math.min(999, Date.now() - parsed.ts));
                this.emit({
                  type: 'status',
                  status: this.status,
                  pingMs: this.latestPingMs,
                  attempt: this.reconnectAttempts,
                });
              }
              return;
            }

            if (parsed.type === 'welcome') {
              this.myPlayerId = parsed.playerId;
              this.myPlayerCode = parsed.playerCode;
              if (!settled) {
                settled = true;
                resolve(true);
              }
            } else if (parsed.type === 'connected') {
              this.myPlayerId = parsed.playerId;
              this.myPlayerCode = parsed.playerCode;
              this.currentRoomId = parsed.roomId;
              this.currentRoomCode = parsed.roomCode;
              this.currentHostId = parsed.hostId;
            } else if (parsed.type === 'state') {
              this.currentHostId = parsed.hostId;
            } else if (parsed.type === 'left_room') {
              this.currentRoomId = null;
              this.currentRoomCode = null;
              this.currentHostId = null;
            }
            this.emit(parsed as SocketEvent);
          } catch {
            // ignore malformed JSON
          }
        };

        ws.onclose = () => {
          this.stopHeartbeat();
          this.ws = null;
          if (!settled) {
            settled = true;
            resolve(false);
          }
          if (this.manualClose) {
            this.setStatus('disconnected');
            this.emit({ type: 'disconnected', reason: 'closed' });
          } else {
            this.handleUnexpectedDrop();
          }
        };

        ws.onerror = () => {
          if (!settled) {
            settled = true;
            resolve(false);
          }
        };
      } catch {
        this.setStatus('lost');
        resolve(false);
      }
    });
  }

  private handleUnexpectedDrop() {
    if (this.reconnectAttempts >= 5) {
      this.setStatus('lost');
      this.emit({ type: 'disconnected', reason: 'connection_lost' });
      return;
    }
    this.reconnectAttempts += 1;
    this.setStatus('reconnecting');
    const delayMs = Math.min(5000, 600 * this.reconnectAttempts);
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = window.setTimeout(async () => {
      this.reconnectTimer = null;
      const ok = await this.ensureConnected(this.lastJoinMeta?.callsign || 'STRIKER');
      if (ok && this.currentRoomCode && this.lastJoinMeta) {
        this.send({
          type: 'rejoin_room',
          token: authClient.token,
          roomCode: this.currentRoomCode,
          callsign: this.lastJoinMeta.callsign,
          characterId: this.lastJoinMeta.characterId,
          weaponId: this.lastJoinMeta.weaponId,
        });
      }
    }, delayMs);
  }

  private startHeartbeat() {
    this.stopHeartbeat();
    this.heartbeatTimer = window.setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'ping_rtt', ts: Date.now() }));
      }
    }, 2500);
  }

  private stopHeartbeat() {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  public async connectAndAction(actionPayload: Record<string, unknown>, callsign = 'STRIKER') {
    this.lastJoinMeta = {
      callsign,
      characterId: typeof actionPayload.characterId === 'string' ? actionPayload.characterId : undefined,
      weaponId: typeof actionPayload.weaponId === 'string' ? actionPayload.weaponId : undefined,
    };
    if (!authClient.token) {
      await authClient.ensureGuestSession(callsign);
    }
    const payloadWithToken = { ...actionPayload, token: authClient.token };
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payloadWithToken));
      return true;
    }
    this.pendingActions.push(payloadWithToken);
    return this.ensureConnected(callsign);
  }

  public createRoom(cfg: {
    roomName: string;
    isPrivate: boolean;
    password?: string;
    mapId: MapId;
    modeId: MultiplayerModeId;
    weather: WeatherType;
    timeOfDay: TimeOfDay;
    ranked: boolean;
    maxPlayers: number;
    friendlyFire: boolean;
    allowRespawn?: boolean;
    allowRevive?: boolean;
    callsign: string;
    characterId: string;
    weaponId: string;
  }) {
    return this.connectAndAction({ type: 'create_room', ...cfg }, cfg.callsign);
  }

  public joinRoom(cfg: {
    roomCode?: string;
    roomId?: string;
    password?: string;
    callsign: string;
    characterId: string;
    weaponId: string;
  }) {
    return this.connectAndAction({ type: 'join', ...cfg }, cfg.callsign);
  }

  public quickMatch(cfg: {
    modeId: MultiplayerModeId;
    mapId: MapId;
    callsign: string;
    characterId: string;
    weaponId: string;
  }) {
    return this.connectAndAction({ type: 'quick_match', ...cfg }, cfg.callsign);
  }

  public leaveRoom() {
    this.currentRoomId = null;
    this.currentRoomCode = null;
    this.currentHostId = null;
    this.send({ type: 'leave' });
  }

  public requestRoomList() {
    this.send({ type: 'list_rooms' });
  }

  public switchTeam(team?: TeamColor) {
    this.send({ type: 'switch_team', team });
  }

  public sendReady(ready: boolean) {
    this.send({ type: 'ready', ready });
  }

  public sendStartRoom() {
    this.send({ type: 'start_room' });
  }

  public inviteFriend(targetUserId: string) {
    this.send({ type: 'invite_friend', targetUserId });
  }

  public sendPlayerTransform(
    x: number,
    y: number,
    z: number,
    yaw: number,
    extra?: {
      pitch?: number;
      crouching?: boolean;
      sprinting?: boolean;
      weaponId?: string;
      characterId?: string;
      vehicleType?: string | null;
    },
  ) {
    this.send({ type: 'move', x, y, z, yaw, ...extra });
  }

  public sendShot(origin: [number, number, number], dir: [number, number, number], weaponId: string) {
    this.send({ type: 'shot', origin, dir, weaponId, ts: Date.now() });
  }

  public sendThrowGrenade(origin: [number, number, number], dir: [number, number, number], weaponId: string) {
    this.send({ type: 'throw_grenade', origin, dir, weaponId });
  }

  public sendRevive(targetId: string) {
    this.send({ type: 'revive', targetId });
  }

  public sendPingMarker(x: number, y: number, z: number, label = 'ENEMY SPOTTED') {
    this.send({ type: 'ping_marker', x, y, z, label });
  }

  public sendDoorToggle(doorId: string, open: boolean) {
    this.send({ type: 'door', doorId, open });
  }

  public sendChat(text: string, channel: 'team' | 'all' | 'party' = 'team') {
    this.send({ type: 'chat', text, channel });
  }

  public retryReconnect() {
    this.reconnectAttempts = 0;
    this.manualClose = false;
    return this.ensureConnected(this.lastJoinMeta?.callsign || 'STRIKER');
  }

  private send(payload: unknown) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    this.ws.send(JSON.stringify(payload));
  }

  public onEvent(cb: (event: SocketEvent) => void) {
    this.listeners.push(cb);
    return () => {
      this.listeners = this.listeners.filter((fn) => fn !== cb);
    };
  }

  private emit(evt: SocketEvent) {
    for (const cb of this.listeners) cb(evt);
  }

  public disconnect() {
    this.manualClose = true;
    this.stopHeartbeat();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.currentRoomId = null;
    this.currentRoomCode = null;
    this.setStatus('disconnected');
  }
}

export const sharedSocketClient = new ArenaSocketClient();
