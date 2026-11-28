# Battle Arena 3D — Authoritative Multiplayer Server & Deployment Guide

## Requirements
- **Node.js >= 22.5** (uses built-in `node:sqlite` for zero-native-build persistence)
- **npm** (or yarn/pnpm)

## 1. Environment Variables
Copy `.env.example` to `.env` and configure for production:
- `PORT=3000` (HTTP + WebSocket `/ws` port)
- `DB_PATH="./data/battle_arena.db"` (persistent volume path for SQLite)
- `SESSION_SECRET` (set a strong random 32+ byte secret in your production host's secret manager; falls back to an in-memory random key when omitted in dev)
- `NODE_ENV=production`

## 2. Database Schema
The SQLite database auto-initializes on startup using `server/schema.sql`:
- `users`: Player IDs (`player_code` like `BA-4821`), guest & registered accounts (`scrypt` salted password hashes), level, XP, kills, deaths, wins, total score.
- `friendships`: Bidirectional friend graph for online/in-match presence & room invites.
- `matches` & `match_participants`: Authoritative match history & scoreboard persistence.

## 3. Running Locally (Dev & Production)
```bash
# Install dependencies
npm install

# Development (Express + WebSocket /ws + Vite middleware on port 3000)
npm run dev

# Production build & start
npm run build
NODE_ENV=production npm start
```

## 4. Deploying Online (VPS / Cloud Run / Docker)
1. Ensure sticky sessions / single instance (or Redis adapter if scaling horizontally) for in-memory active match rooms + SQLite volume mounted at `/app/data`.
2. Forward WebSocket upgrades (`Upgrade: websocket`, `Connection: Upgrade`) on path `/ws` when placing Nginx, Cloudflare, or a load balancer in front of port `3000`.
   - Example Nginx block:
     ```nginx
     location /ws {
       proxy_pass http://127.0.0.1:3000;
       proxy_http_version 1.1;
       proxy_set_header Upgrade $http_upgrade;
       proxy_set_header Connection "upgrade";
       proxy_set_header Host $host;
     }
     ```
3. Verify server health via `GET /api/health` and live rooms via `GET /api/rooms`.
