import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { hashPassword, sanitizeCallsign, verifyPassword } from './security.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface DbUser {
  id: string;
  playerCode: string;
  username: string | null;
  callsign: string;
  isGuest: boolean;
  level: number;
  xp: number;
  kills: number;
  deaths: number;
  wins: number;
  matchesPlayed: number;
  scoreTotal: number;
  createdAt: number;
  lastSeenAt: number;
}

export interface DbFriendRow {
  id: string;
  playerCode: string;
  callsign: string;
  level: number;
  wins: number;
  kills: number;
}

export interface DbMatchHistoryRow {
  matchId: string;
  roomCode: string;
  modeId: string;
  mapId: string;
  winnerTeam: string | null;
  mvpName: string;
  durationSec: number;
  playedAt: number;
  kills: number;
  deaths: number;
  score: number;
  victory: boolean;
}

interface RawUserRow {
  id: string;
  player_code: string;
  username: string | null;
  password_hash: string | null;
  callsign: string;
  is_guest: number;
  level: number;
  xp: number;
  kills: number;
  deaths: number;
  wins: number;
  matches_played: number;
  score_total: number;
  created_at: number;
  last_seen_at: number;
}

function mapUser(r: RawUserRow): DbUser {
  return {
    id: r.id,
    playerCode: r.player_code,
    username: r.username,
    callsign: r.callsign,
    isGuest: Boolean(r.is_guest),
    level: r.level,
    xp: r.xp,
    kills: r.kills,
    deaths: r.deaths,
    wins: r.wins,
    matchesPlayed: r.matches_played,
    scoreTotal: r.score_total,
    createdAt: r.created_at,
    lastSeenAt: r.last_seen_at,
  };
}

export function xpNeededForLevel(level: number): number {
  return 250 + (level - 1) * 150;
}

export class ArenaDatabase {
  private db: DatabaseSync;

  constructor(dbPath?: string) {
    const resolvedPath =
      dbPath || process.env.DB_PATH || path.resolve(process.cwd(), 'data', 'battle_arena.db');
    if (resolvedPath !== ':memory:') {
      fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    }
    this.db = new DatabaseSync(resolvedPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');

    const schemaPath = path.resolve(__dirname, 'schema.sql');
    const schemaSql = fs.readFileSync(schemaPath, 'utf8');
    this.db.exec(schemaSql);
  }

  private generateUniquePlayerCode(): string {
    for (let i = 0; i < 12; i++) {
      const code = `BA-${crypto.randomInt(1000, 9999)}`;
      const existing = this.db.prepare('SELECT id FROM users WHERE player_code = ?').get(code);
      if (!existing) return code;
    }
    return `BA-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  }

  public createGuestUser(requestedCallsign?: string): DbUser {
    const id = `usr_${crypto.randomUUID()}`;
    const playerCode = this.generateUniquePlayerCode();
    const callsign = sanitizeCallsign(requestedCallsign, `GUEST-${playerCode.slice(3)}`);
    const now = Date.now();

    this.db
      .prepare(
        `INSERT INTO users (id, player_code, username, password_hash, callsign, is_guest, created_at, last_seen_at)
         VALUES (?, ?, NULL, NULL, ?, 1, ?, ?)`,
      )
      .run(id, playerCode, callsign, now, now);

    return this.getUserById(id)!;
  }

  public registerAccount(
    usernameRaw: string,
    passwordRaw: string,
    callsignRaw?: string,
    upgradeGuestId?: string,
  ): { ok: true; user: DbUser } | { ok: false; error: string } {
    const username = usernameRaw.trim().toLowerCase().replace(/[^a-z0-9_.-]/g, '');
    if (username.length < 3 || username.length > 24) {
      return { ok: false, error: 'Username must be 3-24 characters (letters, numbers, _ . -).' };
    }
    if (passwordRaw.length < 6 || passwordRaw.length > 100) {
      return { ok: false, error: 'Password must be at least 6 characters.' };
    }

    const existing = this.db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (existing) {
      return { ok: false, error: 'Username is already registered.' };
    }

    const passwordHash = hashPassword(passwordRaw);
    const callsign = sanitizeCallsign(callsignRaw, username.toUpperCase());
    const now = Date.now();

    if (upgradeGuestId) {
      const guest = this.getUserById(upgradeGuestId);
      if (guest && guest.isGuest) {
        this.db
          .prepare(
            `UPDATE users SET username = ?, password_hash = ?, callsign = ?, is_guest = 0, last_seen_at = ? WHERE id = ?`,
          )
          .run(username, passwordHash, callsign, now, upgradeGuestId);
        return { ok: true, user: this.getUserById(upgradeGuestId)! };
      }
    }

    const id = `usr_${crypto.randomUUID()}`;
    const playerCode = this.generateUniquePlayerCode();
    this.db
      .prepare(
        `INSERT INTO users (id, player_code, username, password_hash, callsign, is_guest, created_at, last_seen_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
      )
      .run(id, playerCode, username, passwordHash, callsign, now, now);

    return { ok: true, user: this.getUserById(id)! };
  }

  public loginAccount(
    usernameRaw: string,
    passwordRaw: string,
  ): { ok: true; user: DbUser } | { ok: false; error: string } {
    const username = usernameRaw.trim().toLowerCase();
    const row = this.db
      .prepare('SELECT * FROM users WHERE username = ?')
      .get(username) as unknown as RawUserRow | undefined;

    if (!row || !row.password_hash || !verifyPassword(passwordRaw, row.password_hash)) {
      return { ok: false, error: 'Invalid username or password.' };
    }

    this.db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').run(Date.now(), row.id);
    return { ok: true, user: mapUser({ ...row, last_seen_at: Date.now() }) };
  }

  public getUserById(id: string): DbUser | null {
    const row = this.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(id) as unknown as RawUserRow | undefined;
    return row ? mapUser(row) : null;
  }

  public findUserByCodeOrCallsign(query: string): DbUser | null {
    const q = query.trim();
    if (!q) return null;
    const upper = q.toUpperCase();
    const row = this.db
      .prepare('SELECT * FROM users WHERE UPPER(player_code) = ? OR UPPER(callsign) = ? LIMIT 1')
      .get(upper, upper) as unknown as RawUserRow | undefined;
    return row ? mapUser(row) : null;
  }

  public updateCallsign(userId: string, callsignRaw: string): DbUser | null {
    const callsign = sanitizeCallsign(callsignRaw);
    this.db
      .prepare('UPDATE users SET callsign = ?, last_seen_at = ? WHERE id = ?')
      .run(callsign, Date.now(), userId);
    return this.getUserById(userId);
  }

  public touchLastSeen(userId: string) {
    this.db.prepare('UPDATE users SET last_seen_at = ? WHERE id = ?').run(Date.now(), userId);
  }

  public addFriend(
    userId: string,
    targetQuery: string,
  ): { ok: true; friend: DbFriendRow } | { ok: false; error: string } {
    const target = this.findUserByCodeOrCallsign(targetQuery);
    if (!target) {
      return { ok: false, error: 'Player ID or callsign not found.' };
    }
    if (target.id === userId) {
      return { ok: false, error: 'Cannot add yourself as a friend.' };
    }

    const now = Date.now();
    this.db
      .prepare('INSERT OR IGNORE INTO friendships (user_id, friend_id, created_at) VALUES (?, ?, ?)')
      .run(userId, target.id, now);
    this.db
      .prepare('INSERT OR IGNORE INTO friendships (user_id, friend_id, created_at) VALUES (?, ?, ?)')
      .run(target.id, userId, now);

    return {
      ok: true,
      friend: {
        id: target.id,
        playerCode: target.playerCode,
        callsign: target.callsign,
        level: target.level,
        wins: target.wins,
        kills: target.kills,
      },
    };
  }

  public listFriends(userId: string): DbFriendRow[] {
    const rows = this.db
      .prepare(
        `SELECT u.id, u.player_code, u.callsign, u.level, u.wins, u.kills
         FROM friendships f
         JOIN users u ON u.id = f.friend_id
         WHERE f.user_id = ?
         ORDER BY u.last_seen_at DESC`,
      )
      .all(userId) as unknown as Array<{
      id: string;
      player_code: string;
      callsign: string;
      level: number;
      wins: number;
      kills: number;
    }>;

    return rows.map((r) => ({
      id: r.id,
      playerCode: r.player_code,
      callsign: r.callsign,
      level: r.level,
      wins: r.wins,
      kills: r.kills,
    }));
  }

  public recordMatchResult(params: {
    roomCode: string;
    modeId: string;
    mapId: string;
    winnerTeam: string | null;
    mvpName: string;
    durationSec: number;
    participants: Array<{
      userId: string;
      callsign: string;
      team: string;
      kills: number;
      deaths: number;
      score: number;
      victory: boolean;
    }>;
  }) {
    const matchId = `m_${crypto.randomUUID()}`;
    const playedAt = Date.now();

    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          `INSERT INTO matches (id, room_code, mode_id, map_id, winner_team, mvp_name, duration_sec, played_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          matchId,
          params.roomCode,
          params.modeId,
          params.mapId,
          params.winnerTeam,
          params.mvpName,
          Math.max(1, Math.round(params.durationSec)),
          playedAt,
        );

      const insertPart = this.db.prepare(
        `INSERT OR REPLACE INTO match_participants (match_id, user_id, callsign, team, kills, deaths, score, victory)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      );

      for (const p of params.participants) {
        const user = this.getUserById(p.userId);
        if (!user) continue;
        insertPart.run(
          matchId,
          p.userId,
          p.callsign,
          p.team,
          p.kills,
          p.deaths,
          p.score,
          p.victory ? 1 : 0,
        );

        const gainedXp = 60 + p.kills * 25 + (p.victory ? 120 : 30);
        let nextXp = user.xp + gainedXp;
        let nextLevel = user.level;
        while (nextXp >= xpNeededForLevel(nextLevel)) {
          nextXp -= xpNeededForLevel(nextLevel);
          nextLevel += 1;
        }

        this.db
          .prepare(
            `UPDATE users
             SET level = ?, xp = ?, kills = kills + ?, deaths = deaths + ?, wins = wins + ?,
                 matches_played = matches_played + 1, score_total = score_total + ?, last_seen_at = ?
             WHERE id = ?`,
          )
          .run(
            nextLevel,
            nextXp,
            p.kills,
            p.deaths,
            p.victory ? 1 : 0,
            p.score,
            playedAt,
            p.userId,
          );
      }

      this.db.exec('COMMIT');
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  public getMatchHistory(userId: string, limit = 15): DbMatchHistoryRow[] {
    const rows = this.db
      .prepare(
        `SELECT m.id as match_id, m.room_code, m.mode_id, m.map_id, m.winner_team, m.mvp_name,
                m.duration_sec, m.played_at, mp.kills, mp.deaths, mp.score, mp.victory
         FROM match_participants mp
         JOIN matches m ON m.id = mp.match_id
         WHERE mp.user_id = ?
         ORDER BY m.played_at DESC
         LIMIT ?`,
      )
      .all(userId, limit) as unknown as Array<{
      match_id: string;
      room_code: string;
      mode_id: string;
      map_id: string;
      winner_team: string | null;
      mvp_name: string;
      duration_sec: number;
      played_at: number;
      kills: number;
      deaths: number;
      score: number;
      victory: number;
    }>;

    return rows.map((r) => ({
      matchId: r.match_id,
      roomCode: r.room_code,
      modeId: r.mode_id,
      mapId: r.map_id,
      winnerTeam: r.winner_team,
      mvpName: r.mvp_name,
      durationSec: r.duration_sec,
      playedAt: r.played_at,
      kills: r.kills,
      deaths: r.deaths,
      score: r.score,
      victory: Boolean(r.victory),
    }));
  }

  public getGlobalLeaderboard(limit = 20) {
    const rows = this.db
      .prepare(
        `SELECT player_code, callsign, level, kills, deaths, wins, matches_played, score_total
         FROM users
         WHERE matches_played > 0 OR is_guest = 0
         ORDER BY score_total DESC, wins DESC, kills DESC
         LIMIT ?`,
      )
      .all(limit) as unknown as Array<{
      player_code: string;
      callsign: string;
      level: number;
      kills: number;
      deaths: number;
      wins: number;
      matches_played: number;
      score_total: number;
    }>;

    return rows.map((r) => ({
      playerCode: r.player_code,
      callsign: r.callsign,
      level: r.level,
      kills: r.kills,
      deaths: r.deaths,
      wins: r.wins,
      matchesPlayed: r.matches_played,
      scoreTotal: r.score_total,
    }));
  }

  public close() {
    this.db.close();
  }
}
