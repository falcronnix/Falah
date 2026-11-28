import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { ArenaDatabase, DbUser } from './server/db.ts';
import { MultiplayerServer } from './server/multiplayer.ts';
import {
  sanitizeCallsign,
  signSessionToken,
  SlidingWindowRateLimiter,
  verifySessionToken,
} from './server/security.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

interface AuthedRequest extends Request {
  authUser?: DbUser;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '64kb' }));

  const corsOrigin = process.env.CORS_ORIGIN?.trim();
  if (corsOrigin) {
    app.use((req, res, next) => {
      if (req.headers.origin === corsOrigin) {
        res.setHeader('Access-Control-Allow-Origin', corsOrigin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      }
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
      next();
    });
  }

  const db = new ArenaDatabase();
  const server = http.createServer(app);
  const mpServer = new MultiplayerServer(server, db);

  const apiLimiter = new SlidingWindowRateLimiter(120, 60_000);
  const authLimiter = new SlidingWindowRateLimiter(25, 60_000);

  app.use('/api', (req, res, next) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    if (!apiLimiter.allow(ip)) {
      res.status(429).json({ error: 'Too many requests. Please slow down.' });
      return;
    }
    next();
  });

  const requireAuth = (req: AuthedRequest, res: Response, next: NextFunction) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const payload = verifySessionToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Unauthorized or expired session.' });
      return;
    }
    const user = db.getUserById(payload.uid);
    if (!user) {
      res.status(401).json({ error: 'Account not found.' });
      return;
    }
    req.authUser = user;
    next();
  };

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      rooms: mpServer.getRoomCount(),
      uptimeSec: Math.round(process.uptime()),
    });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: mpServer.summarizePublicRooms() });
  });

  app.get('/api/leaderboard', (_req, res) => {
    res.json({ leaderboard: db.getGlobalLeaderboard(25) });
  });

  // Guest login (auto-provisions persistent guest profile in SQLite)
  app.post('/api/auth/guest', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!authLimiter.allow(ip)) {
      res.status(429).json({ error: 'Too many auth requests.' });
      return;
    }
    const callsign = typeof req.body?.callsign === 'string' ? req.body.callsign : undefined;
    const user = db.createGuestUser(callsign);
    const token = signSessionToken({ uid: user.id, code: user.playerCode, isGuest: true });
    res.json({ token, user });
  });

  // Account registration (or upgrading an active guest session)
  app.post('/api/auth/register', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!authLimiter.allow(ip)) {
      res.status(429).json({ error: 'Too many auth requests.' });
      return;
    }
    const username = String(req.body?.username || '');
    const password = String(req.body?.password || '');
    const callsign = typeof req.body?.callsign === 'string' ? req.body.callsign : undefined;

    let upgradeGuestId: string | undefined;
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      const payload = verifySessionToken(authHeader.slice(7).trim());
      if (payload?.isGuest) upgradeGuestId = payload.uid;
    }

    const result = db.registerAccount(username, password, callsign, upgradeGuestId);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    const token = signSessionToken({
      uid: result.user.id,
      code: result.user.playerCode,
      isGuest: false,
    });
    res.json({ token, user: result.user });
  });

  // Account login
  app.post('/api/auth/login', (req, res) => {
    const ip = req.ip || 'unknown';
    if (!authLimiter.allow(ip)) {
      res.status(429).json({ error: 'Too many login attempts.' });
      return;
    }
    const username = String(req.body?.username || '');
    const password = String(req.body?.password || '');
    const result = db.loginAccount(username, password);
    if (!result.ok) {
      res.status(401).json({ error: result.error });
      return;
    }
    const token = signSessionToken({
      uid: result.user.id,
      code: result.user.playerCode,
      isGuest: false,
    });
    res.json({ token, user: result.user });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    res.json({
      user,
      history: db.getMatchHistory(user.id, 15),
    });
  });

  app.post('/api/profile/callsign', requireAuth, (req: AuthedRequest, res) => {
    const clean = sanitizeCallsign(req.body?.callsign);
    const updated = db.updateCallsign(req.authUser!.id, clean);
    res.json({ user: updated });
  });

  app.get('/api/friends', requireAuth, (req: AuthedRequest, res) => {
    const rows = db.listFriends(req.authUser!.id);
    const friends = rows.map((f) => ({
      ...f,
      presence: mpServer.getUserPresence(f.id),
    }));
    res.json({ friends });
  });

  app.post('/api/friends/add', requireAuth, (req: AuthedRequest, res) => {
    const targetQuery = String(req.body?.query || '');
    const result = db.addFriend(req.authUser!.id, targetQuery);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({
      friend: {
        ...result.friend,
        presence: mpServer.getUserPresence(result.friend.id),
      },
    });
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Battle Arena 3D] HTTP & WebSocket Server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = () => {
    mpServer.dispose();
    db.close();
    server.close(() => process.exit(0));
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start Battle Arena 3D server:', err);
  process.exit(1);
});
