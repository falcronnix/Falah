import React from 'react';
import { Award, Film, Radio, RefreshCw, WifiOff } from 'lucide-react';
import { CHARACTERS, getModeLabel, MAPS } from '../game/catalog';
import {
  AnyModeId,
  CharacterId,
  ConnectionStatus,
  HudSnapshot,
  MapId,
  MatchOutcome,
  RoomInvite,
} from '../game/types';

export const LoadingScreen: React.FC<{
  mapId: MapId;
  modeId: AnyModeId;
  characterId: CharacterId;
  isMultiplayer?: boolean;
  roomCode?: string | null;
}> = ({ mapId, modeId, characterId, isMultiplayer, roomCode }) => {
  const mapDef = MAPS[mapId];
  const modeDef = getModeLabel(modeId);
  const charDef = CHARACTERS[characterId];
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/96 p-6">
      <div className="w-full max-w-lg border border-zinc-700 border-t-amber-500 bg-zinc-900 p-6 space-y-4 shadow-2xl">
        <div className="text-xs font-bold uppercase tracking-widest text-amber-400 flex items-center justify-between">
          <span>{isMultiplayer ? 'Deploying Online Multiplayer' : 'Deploying Combat Instance'}</span>
          {roomCode && <span className="font-mono-num text-sky-300">ROOM {roomCode}</span>}
        </div>
        <h2 className="font-display text-4xl font-extrabold uppercase text-white leading-none">
          {mapDef.name}
        </h2>
        <p className="text-xs text-zinc-300">
          {modeDef.name} · {charDef.callsign} ({charDef.skill.name})
        </p>
        <div className="h-2 bg-zinc-800 overflow-hidden">
          <div className="h-full bg-amber-500 w-3/4 animate-pulse" />
        </div>
        <div className="text-[11px] font-mono-num text-zinc-400">
          {isMultiplayer
            ? 'Syncing authoritative spawn points, player rigs & WebSocket combat stream...'
            : 'Initializing 3D collision sectors, dynamic weather, vehicles & tactical bots...'}
        </div>
      </div>
    </div>
  );
};

export const ScoreboardModal: React.FC<{ hud: HudSnapshot }> = ({ hud }) => (
  <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/65 pointer-events-none">
    <div className="w-full max-w-2xl mx-4 bg-zinc-950 border border-zinc-700 p-5 shadow-2xl">
      <div className="flex items-center justify-between pb-3 mb-3 border-b border-zinc-800">
        <h2 className="font-display text-2xl font-bold uppercase tracking-wider text-white">
          Match Scoreboard
        </h2>
        <span className="text-xs font-mono-num text-zinc-400">
          {hud.scoreboard.length} Combatants
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="text-xs uppercase text-zinc-500 border-b border-zinc-800">
              <th className="py-2 pr-3">Operative</th>
              <th className="py-2 px-3">Team</th>
              <th className="py-2 px-3 text-right">Kills</th>
              <th className="py-2 px-3 text-right">Deaths</th>
              <th className="py-2 pl-3 text-right">Score</th>
            </tr>
          </thead>
          <tbody>
            {hud.scoreboard.map((row) => (
              <tr
                key={row.id}
                className={`border-b border-zinc-900 font-mono-num ${
                  row.isPlayer ? 'bg-amber-500/15 text-amber-300 font-semibold' : 'text-zinc-200'
                }`}
              >
                <td className="py-2 pr-3 font-sans">
                  {row.name} {!row.alive && <span className="text-xs text-zinc-500">(KO)</span>}
                </td>
                <td className="py-2 px-3 text-xs uppercase">
                  <span className={row.team === 'ally' ? 'text-sky-400' : 'text-red-400'}>
                    {row.team}
                  </span>
                </td>
                <td className="py-2 px-3 text-right">{row.kills}</td>
                <td className="py-2 px-3 text-right">{row.deaths}</td>
                <td className="py-2 pl-3 text-right font-bold">{row.score}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  </div>
);

export const PauseModal: React.FC<{
  onResume: () => void;
  onRestart: () => void;
  onOpenSettings: () => void;
  onQuitToTitle: () => void;
}> = ({ onResume, onRestart, onOpenSettings, onQuitToTitle }) => (
  <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/75">
    <div className="w-full max-w-sm mx-4 bg-zinc-950 border border-zinc-700 p-6 space-y-4">
      <div className="border-b border-zinc-800 pb-3">
        <h2 className="font-display text-3xl font-extrabold uppercase tracking-wide text-white">
          Match Paused
        </h2>
        <p className="text-xs text-zinc-400 mt-0.5">Simulation suspended · Press Esc to resume</p>
      </div>
      <div className="flex flex-col gap-2.5">
        <button
          type="button"
          onClick={onResume}
          className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display text-lg font-extrabold uppercase tracking-wider cursor-pointer"
        >
          Resume Combat
        </button>
        <button
          type="button"
          onClick={onOpenSettings}
          className="w-full py-2.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-100 text-sm font-semibold cursor-pointer"
        >
          Settings
        </button>
        <button
          type="button"
          onClick={onRestart}
          className="w-full py-2.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-100 text-sm font-semibold cursor-pointer"
        >
          Restart Match
        </button>
        <button
          type="button"
          onClick={onQuitToTitle}
          className="w-full py-2.5 bg-zinc-900 hover:bg-red-950/60 border border-zinc-800 hover:border-red-700 text-zinc-300 text-sm font-semibold cursor-pointer"
        >
          Return To Main Menu
        </button>
      </div>
    </div>
  </div>
);

export const GameOverModal: React.FC<{
  outcome: MatchOutcome;
  onPlayAgain: () => void;
  onWatchKillReplay: () => void;
  onQuitToTitle: () => void;
}> = ({ outcome, onPlayAgain, onWatchKillReplay, onQuitToTitle }) => {
  const modeDef = getModeLabel(outcome.modeId);
  const mapDef = MAPS[outcome.mapId];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/80 p-4">
      <div
        className={`w-full ${
          outcome.isMultiplayer ? 'max-w-2xl' : 'max-w-lg'
        } max-h-[90vh] overflow-y-auto arena-scroll bg-zinc-950 border border-zinc-700 p-7 space-y-5`}
      >
        <div className="border-b border-zinc-800 pb-4">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-widest text-zinc-400">
            <span>
              {modeDef.name} · {mapDef.name}
            </span>
            {outcome.ranked && (
              <span
                className={`font-mono-num font-bold ${
                  outcome.rpDelta >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                RANKED {outcome.rpDelta >= 0 ? `+${outcome.rpDelta}` : outcome.rpDelta} RP
              </span>
            )}
          </div>
          <h2
            className={`font-display text-5xl font-extrabold uppercase tracking-tight mt-1 ${
              outcome.victory ? 'text-amber-400' : 'text-red-400'
            }`}
          >
            {outcome.victory ? 'Victory' : 'Defeat'}
          </h2>
          <p className="text-sm text-zinc-300 mt-1">{outcome.reason}</p>
        </div>

        {/* MVP Banner */}
        <div
          className={`px-4 py-2.5 border flex items-center justify-between text-xs ${
            outcome.isPlayerMvp
              ? 'bg-amber-500/15 border-amber-400 text-amber-200'
              : 'bg-zinc-900 border-zinc-800 text-zinc-300'
          }`}
        >
          <span className="flex items-center gap-2 font-bold uppercase">
            <Award className="w-4 h-4 text-amber-400" />
            <span>Match MVP: {outcome.mvpName}</span>
          </span>
          <span className="font-mono-num">
            {outcome.modeId === 'battle_royale'
              ? `Rank #${outcome.placement}`
              : outcome.modeId === 'zombie_survival'
                ? `Wave ${outcome.waveReached}/5`
                : `K/D ${outcome.kills}/${outcome.deaths}`}
          </span>
        </div>

        {/* Mastery / Progress Metrics */}
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-zinc-900 border border-zinc-800 p-3">
            <div className="text-[11px] uppercase text-zinc-400">Eliminations</div>
            <div className="font-mono-num text-2xl font-bold text-white mt-0.5">{outcome.kills}</div>
          </div>
          <div className="bg-zinc-900 border border-zinc-800 p-3">
            <div className="text-[11px] uppercase text-zinc-400">Headshots</div>
            <div className="font-mono-num text-2xl font-bold text-amber-400 mt-0.5">{outcome.headshots}</div>
          </div>
          <div className="bg-zinc-900 border border-zinc-800 p-3">
            <div className="text-[11px] uppercase text-zinc-400">Match Score</div>
            <div className="font-mono-num text-2xl font-bold text-sky-400 mt-0.5">{outcome.score}</div>
          </div>
        </div>

        {/* Authoritative Multiplayer Scoreboard */}
        {outcome.isMultiplayer && outcome.scoreboard && outcome.scoreboard.length > 0 && (
          <div className="bg-zinc-900 border border-zinc-800 p-3">
            <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-2">
              Online Match Standings
            </div>
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-zinc-500 uppercase border-b border-zinc-800">
                  <th className="py-1.5 pr-2">Operative</th>
                  <th className="py-1.5 px-2">Team</th>
                  <th className="py-1.5 px-2 text-right">K</th>
                  <th className="py-1.5 px-2 text-right">D</th>
                  <th className="py-1.5 pl-2 text-right">Score</th>
                </tr>
              </thead>
              <tbody>
                {outcome.scoreboard.map((row) => (
                  <tr
                    key={row.id}
                    className={`border-b border-zinc-800/70 font-mono-num ${
                      row.isPlayer ? 'bg-amber-500/15 text-amber-300 font-bold' : 'text-zinc-200'
                    }`}
                  >
                    <td className="py-1.5 pr-2 font-sans">{row.name}</td>
                    <td className="py-1.5 px-2 uppercase">
                      <span className={row.team === 'ally' ? 'text-sky-400' : 'text-red-400'}>
                        {row.team === 'ally' ? 'BLUE' : 'RED'}
                      </span>
                    </td>
                    <td className="py-1.5 px-2 text-right">{row.kills}</td>
                    <td className="py-1.5 px-2 text-right">{row.deaths}</td>
                    <td className="py-1.5 pl-2 text-right font-bold">{row.score}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Progression Rewards */}
        <div className="flex items-center justify-between bg-zinc-900/90 border border-zinc-800 px-4 py-3 text-sm">
          <span className="text-zinc-300 font-medium">Match Rewards</span>
          <div className="flex items-center gap-4 font-mono-num font-bold">
            <span className="text-sky-400">+{outcome.xpEarned} XP</span>
            <span className="text-amber-400">+{outcome.coinsEarned} COINS</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onPlayAgain}
            className="flex-1 py-3.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display text-xl font-extrabold uppercase tracking-wider cursor-pointer"
          >
            {outcome.isMultiplayer ? 'Return To Lobby' : 'Play Again'}
          </button>
          {!outcome.isMultiplayer && (
            <button
              type="button"
              onClick={onWatchKillReplay}
              className="px-4 py-3.5 bg-zinc-900 hover:bg-zinc-800 border border-sky-500/60 text-sky-300 font-semibold text-xs uppercase flex items-center gap-1.5 cursor-pointer"
            >
              <Film className="w-4 h-4" />
              <span>Kill Replay</span>
            </button>
          )}
          <button
            type="button"
            onClick={onQuitToTitle}
            className="px-5 py-3.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 font-semibold text-sm cursor-pointer"
          >
            Main Menu
          </button>
        </div>
      </div>
    </div>
  );
};

export const ConnectionLostModal: React.FC<{
  status: ConnectionStatus;
  onRetry: () => void;
  onBackToMenu: () => void;
}> = ({ status, onRetry, onBackToMenu }) => {
  if (status !== 'reconnecting' && status !== 'lost') return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 pointer-events-auto">
      <div className="w-full max-w-sm bg-zinc-950 border border-red-500/70 p-6 space-y-4 shadow-2xl text-center">
        <WifiOff className="w-10 h-10 text-red-400 mx-auto" />
        <div>
          <h3 className="font-display text-2xl font-extrabold uppercase text-white">
            {status === 'reconnecting' ? 'Reconnecting to Server' : 'Connection Lost'}
          </h3>
          <p className="text-xs text-zinc-400 mt-1">
            {status === 'reconnecting'
              ? 'Attempting to restore authoritative WebSocket session and rejoin room...'
              : 'Disconnected from multiplayer server. You can retry connecting or return to the main menu.'}
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onRetry}
            className="flex-1 py-2.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold uppercase flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry</span>
          </button>
          <button
            type="button"
            onClick={onBackToMenu}
            className="flex-1 py-2.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-bold uppercase cursor-pointer"
          >
            Main Menu
          </button>
        </div>
      </div>
    </div>
  );
};

export const RoomInviteToast: React.FC<{
  invites: RoomInvite[];
  onAccept: (invite: RoomInvite) => void;
  onDecline: (id: string) => void;
}> = ({ invites, onAccept, onDecline }) => {
  if (invites.length === 0) return null;
  const inv = invites[0];
  return (
    <div className="fixed bottom-5 right-5 z-50 w-80 bg-zinc-950 border border-sky-400 p-4 shadow-2xl space-y-3 pointer-events-auto">
      <div className="flex items-center gap-2 text-xs font-bold uppercase text-sky-400">
        <Radio className="w-4 h-4" />
        <span>Squad Room Invite</span>
      </div>
      <div className="text-xs text-zinc-200">
        <span className="font-bold text-white">{inv.fromCallsign}</span> ({inv.fromPlayerCode}) invited you to{' '}
        <span className="text-amber-300 font-semibold">{inv.roomName}</span>
        <div className="text-[11px] font-mono-num text-zinc-400 mt-0.5">
          {getModeLabel(inv.modeId).shortName} · {MAPS[inv.mapId]?.name} · CODE {inv.roomCode}
        </div>
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => onAccept(inv)}
          className="flex-1 py-2 bg-sky-500 hover:bg-sky-400 text-zinc-950 text-xs font-extrabold uppercase cursor-pointer"
        >
          Join Room
        </button>
        <button
          type="button"
          onClick={() => onDecline(inv.id)}
          className="px-3 py-2 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 text-xs font-bold uppercase cursor-pointer"
        >
          Decline
        </button>
      </div>
    </div>
  );
};

