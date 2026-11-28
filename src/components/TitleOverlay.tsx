import React from 'react';
import {
  Award,
  Crosshair,
  Globe,
  Layers,
  Radio,
  Settings,
  Shield,
  ShoppingBag,
  Swords,
  Trophy,
  User,
  Users,
  Wifi,
} from 'lucide-react';
import { CHARACTERS, GAME_MODE_LIST, GAME_MODES, MAP_LIST, MAPS, WEAPONS } from '../game/catalog';
import { AuthUser, ConnectionStatus, GameModeId, MapId, PlayerProgression } from '../game/types';
import { ArenaEmblemSvg } from './WeaponIcons';

export type MenuTab =
  | null
  | 'arsenal'
  | 'operatives'
  | 'maps'
  | 'modes'
  | 'shop'
  | 'missions'
  | 'profile'
  | 'leaderboard'
  | 'social'
  | 'competitive'
  | 'settings';

interface TitleOverlayProps {
  selectedMap: MapId;
  selectedMode: GameModeId;
  ranked: boolean;
  progression: PlayerProgression;
  authUser: AuthUser | null;
  connectionStatus: ConnectionStatus;
  pingMs: number;
  activeMenu: MenuTab;
  onSelectMap: (id: MapId) => void;
  onSelectMode: (id: GameModeId) => void;
  onToggleRanked: (ranked: boolean) => void;
  onOpenMenu: (tab: MenuTab) => void;
  onOpenMultiplayer: () => void;
  onStartMatch: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  selectedMap,
  selectedMode,
  ranked,
  progression,
  authUser,
  connectionStatus,
  pingMs,
  activeMenu,
  onSelectMap,
  onSelectMode,
  onToggleRanked,
  onOpenMenu,
  onOpenMultiplayer,
  onStartMatch,
}) => {
  const mapDef = MAPS[selectedMap];
  const modeDef = GAME_MODES[selectedMode];
  const charDef = CHARACTERS[progression.customization.selectedCharacter];
  const unclaimedMissions = progression.missions.filter((m) => m.progress >= m.target && !m.claimed).length;
  const partyCount = progression.friends.filter((f) => f.inParty).length + 1;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between">
      {/* Left/Bottom atmospheric scrim so typography stays high-contrast without hiding the live 3D flyover */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(95deg, rgba(6,9,15,0.94) 0%, rgba(6,9,15,0.72) 34%, rgba(6,9,15,0.14) 64%, rgba(6,9,15,0.22) 100%)',
        }}
      />

      {/* Top Bar: Clean Operative Summary & Utility Controls */}
      <div className="relative z-10 flex items-center justify-between px-6 pt-5 gap-4">
        <div className="pointer-events-auto flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => onOpenMenu('profile')}
            className="flex items-center gap-3 px-3.5 py-2 bg-zinc-950/90 border border-zinc-800 hover:border-amber-500/60 transition-colors cursor-pointer"
          >
            <User className="w-4 h-4 text-amber-400" />
            <div className="text-left">
              <div className="text-sm font-semibold text-zinc-100 leading-tight flex items-center gap-2">
                <span>{progression.callsign}</span>
                {authUser?.playerCode && (
                  <span className="text-[10px] font-mono-num px-1.5 py-0.5 bg-zinc-900 border border-zinc-700 text-amber-300">
                    {authUser.playerCode}
                  </span>
                )}
              </div>
              <div className="text-xs text-zinc-400 font-mono-num">
                LVL {progression.level} · {progression.coins} COINS ·{' '}
                {authUser?.isGuest === false ? 'ACCOUNT' : 'GUEST'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onOpenMenu('competitive')}
            className="px-3 py-2 bg-zinc-950/90 border border-zinc-800 hover:border-sky-400/60 text-left transition-colors cursor-pointer"
          >
            <div className="text-[10px] uppercase tracking-wider text-sky-400 font-bold">
              {progression.rankTier} Tier
            </div>
            <div className="text-xs font-mono-num font-bold text-zinc-100">
              {progression.rp} RP · {progression.clan ? `[${progression.clan.tag}]` : 'SOLO'}
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenMultiplayer}
            className="px-3 py-2 bg-zinc-950/90 border border-zinc-800 hover:border-emerald-400/60 text-left transition-colors cursor-pointer flex items-center gap-2"
          >
            <Wifi
              className={`w-3.5 h-3.5 ${
                connectionStatus === 'connected'
                  ? 'text-emerald-400'
                  : connectionStatus === 'reconnecting' || connectionStatus === 'connecting'
                    ? 'text-amber-400'
                    : 'text-zinc-500'
              }`}
            />
            <div>
              <div className="text-[10px] uppercase tracking-wider text-zinc-400 font-bold">Server /ws</div>
              <div className="text-xs font-mono-num font-bold text-zinc-100">
                {connectionStatus === 'connected'
                  ? `ONLINE${pingMs > 0 ? ` · ${pingMs}ms` : ''}`
                  : connectionStatus.toUpperCase()}
              </div>
            </div>
          </button>
        </div>

        {/* Navigation Strip */}
        <nav
          aria-label="Game Menu"
          className="pointer-events-auto flex items-center gap-1.5 flex-wrap justify-end"
        >
          {[
            { id: 'arsenal', label: 'Arsenal', icon: Crosshair },
            { id: 'operatives', label: 'Heroes', icon: Shield },
            { id: 'maps', label: 'Maps', icon: Globe },
            { id: 'shop', label: 'Shop', icon: ShoppingBag },
            {
              id: 'missions',
              label: unclaimedMissions > 0 ? `Missions (${unclaimedMissions})` : 'Missions',
              icon: Award,
            },
            { id: 'social', label: `Party (${partyCount})`, icon: Users },
            { id: 'competitive', label: 'Ranked', icon: Swords },
            { id: 'leaderboard', label: 'Rankings', icon: Trophy },
            { id: 'settings', label: 'Settings', icon: Settings },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeMenu === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpenMenu(active ? null : (item.id as MenuTab))}
                className={`flex items-center gap-1.5 px-3 py-2 text-xs font-semibold tracking-wide transition-colors border whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-amber-500 text-zinc-950 border-amber-400'
                    : 'bg-zinc-950/90 text-zinc-200 border-zinc-800 hover:border-zinc-600 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Main Left Hero Focal Region (over calm negative space) */}
      <div className="relative z-10 px-6 md:px-10 my-auto max-w-xl">
        <div className="pointer-events-auto space-y-5">
          {/* Bespoke SVG Title Emblem + Lockup */}
          <div className="flex items-center gap-4">
            <ArenaEmblemSvg className="w-16 h-16 shrink-0" />
            <div>
              <h1 className="font-display text-5xl md:text-6xl font-extrabold tracking-tight text-white leading-none uppercase">
                Battle Arena <span className="text-amber-400">3D</span>
              </h1>
              <p className="text-sm text-zinc-300 mt-1.5">
                {charDef.callsign} ({charDef.skill.name}) · {WEAPONS[progression.loadout[0]].name} · {mapDef.name}
              </p>
            </div>
          </div>

          {/* Quick Mode & Map Selectors */}
          <div className="space-y-3 bg-zinc-950/92 border border-zinc-800 border-t-amber-500/70 p-4 shadow-xl">
            <div>
              <div className="flex items-center justify-between mb-1.5 gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Combat Mode
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onToggleRanked(!ranked)}
                    className={`px-2 py-0.5 text-[11px] font-bold uppercase border cursor-pointer transition-colors ${
                      ranked
                        ? 'bg-sky-500/20 text-sky-300 border-sky-400'
                        : 'bg-zinc-900 text-zinc-400 border-zinc-700 hover:text-zinc-200'
                    }`}
                  >
                    {ranked ? 'Ranked: ON' : 'Casual'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenMenu('modes')}
                    className="text-xs text-amber-400 hover:text-amber-300 font-medium cursor-pointer"
                  >
                    Mode Rules
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                {GAME_MODE_LIST.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectMode(m.id)}
                    className={`px-2 py-2 text-xs font-semibold border transition-colors whitespace-nowrap cursor-pointer ${
                      selectedMode === m.id
                        ? 'bg-amber-500 text-zinc-950 border-amber-400'
                        : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                    }`}
                  >
                    {m.shortName}
                  </button>
                ))}
              </div>
              <p className="text-xs text-zinc-400 mt-1.5">{modeDef.winRule}</p>
            </div>

            <div className="pt-2 border-t border-zinc-800/80">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Arena Map (8 Zones)
                </span>
                <span className="text-xs text-zinc-400">{mapDef.climate}</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {MAP_LIST.map((mp) => (
                  <button
                    key={mp.id}
                    type="button"
                    onClick={() => onSelectMap(mp.id)}
                    className={`px-2 py-1.5 text-xs font-semibold border text-left transition-colors truncate cursor-pointer ${
                      selectedMap === mp.id
                        ? 'bg-sky-500/20 text-sky-300 border-sky-400'
                        : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                    }`}
                  >
                    {mp.name}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Primary Start CTA + Multiplayer + Gunsmith */}
          <div className="flex items-center gap-3 flex-wrap">
            <button
              type="button"
              data-start="true"
              onClick={onStartMatch}
              className="px-8 py-4 bg-amber-500 hover:bg-amber-400 active:translate-y-px text-zinc-950 font-display text-2xl font-extrabold tracking-wider uppercase transition-colors cursor-pointer shadow-lg border border-amber-300/60"
            >
              {ranked ? 'Deploy Ranked' : 'Deploy To Arena'}
            </button>
            <button
              type="button"
              data-testid="open-multiplayer-btn"
              onClick={onOpenMultiplayer}
              className="px-6 py-4 bg-sky-500 hover:bg-sky-400 active:translate-y-px text-zinc-950 font-display text-2xl font-extrabold tracking-wider uppercase flex items-center gap-2 transition-colors cursor-pointer shadow-lg border border-sky-300/60"
            >
              <Radio className="w-5 h-5" />
              <span>Multiplayer</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenMenu('arsenal')}
              className="px-5 py-4 bg-zinc-950/92 hover:bg-zinc-900 text-zinc-100 border border-zinc-700 hover:border-zinc-500 font-display text-lg font-bold tracking-wide uppercase flex items-center gap-2 transition-colors cursor-pointer"
            >
              <Layers className="w-4 h-4 text-amber-400" />
              <span>Gunsmith</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Safe-Margin Flat Control Hint */}
      <div className="relative z-10 px-6 pb-4 flex items-center justify-between text-xs text-zinc-400">
        <span>
          WASD Move · Mouse Aim · LMB Shoot · RMB Scope · Q Hero Skill · G Ping · F Vehicle · E Door/Loot/Revive · V FPS/TPS · T Chat · Tab Score
        </span>
        <span className="hidden sm:inline text-zinc-500">Enter or Space to Deploy</span>
      </div>
    </div>
  );
};
