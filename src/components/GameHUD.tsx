import React, { useEffect, useRef, useState } from 'react';
import { Camera, MapPin, MessageSquare, Pause, Volume2, VolumeX, Wifi, Zap } from 'lucide-react';
import { CHARACTERS, getModeLabel, MP_MODES, WEAPONS } from '../game/catalog';
import { sharedSocketClient } from '../game/network';
import { AnyModeId, CameraMode, CharacterId, HudSnapshot } from '../game/types';
import { WeaponSvgIcon } from './WeaponIcons';

interface ChatMessage {
  id: number;
  sender: string;
  text: string;
  channel?: 'team' | 'all' | 'party';
}

interface GameHUDProps {
  hud: HudSnapshot;
  modeId: AnyModeId;
  characterId: CharacterId;
  callsign: string;
  minimapRects: Array<{ x: number; z: number; w: number; d: number; color: string }>;
  muted: boolean;
  touchControls: boolean;
  chatOpen: boolean;
  onToggleChat: (open: boolean) => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onPause: () => void;
  onSwitchSlot: (idx: number) => void;
  onPickup: () => void;
  onTriggerDoor: () => void;
  onTriggerVehicle: () => void;
  onTriggerSkill: () => void;
  onTriggerPing?: () => void;
  onDropParachute: () => void;
  onTouchMove: (x: number, y: number) => void;
  onTouchLook: (dx: number, dy: number) => void;
  onTouchFire: (active: boolean) => void;
  onTouchAim: (active: boolean) => void;
  onTouchJump: () => void;
  onTouchReload: () => void;
  onTouchCrouch: () => void;
}

function formatTimer(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

function compassDirection(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

export const GameHUD: React.FC<GameHUDProps> = ({
  hud,
  modeId,
  characterId,
  callsign,
  minimapRects,
  muted,
  touchControls,
  chatOpen,
  onToggleChat,
  onToggleMute,
  onToggleCamera,
  onPause,
  onSwitchSlot,
  onPickup,
  onTriggerDoor,
  onTriggerVehicle,
  onTriggerSkill,
  onTriggerPing,
  onDropParachute,
  onTouchMove,
  onTouchLook,
  onTouchFire,
  onTouchAim,
  onTouchJump,
  onTouchReload,
  onTouchCrouch,
}) => {
  const minimapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const ghostHpRef = useRef(hud.hp);
  const joyRef = useRef<HTMLDivElement | null>(null);
  const joyKnobRef = useRef<HTMLDivElement | null>(null);
  const lookTouchRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);

  const [chatText, setChatText] = useState('');
  const [chatChannel, setChatChannel] = useState<'team' | 'all'>('team');
  const [chatFeed, setChatFeed] = useState<ChatMessage[]>([
    { id: 1, sender: 'SYSTEM', text: 'Press [T] Chat · [G] Ping · [Q] Hero Skill · [F] Vehicle' },
  ]);

  useEffect(() => {
    const unsub = sharedSocketClient.onEvent((evt) => {
      if (evt.type === 'chat') {
        setChatFeed((prev) => [
          ...prev.slice(-5),
          { id: Date.now() + Math.random(), sender: evt.sender, text: evt.text, channel: evt.channel },
        ]);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (chatOpen) {
      window.setTimeout(() => chatInputRef.current?.focus(), 20);
    }
  }, [chatOpen]);

  // Delayed trailing damage ghost bar
  useEffect(() => {
    if (hud.hp >= ghostHpRef.current) {
      ghostHpRef.current = hud.hp;
      return;
    }
    const t = window.setTimeout(() => {
      ghostHpRef.current = hud.hp;
    }, 360);
    return () => clearTimeout(t);
  }, [hud.hp]);

  // Render real level geometry & actors to corner Minimap canvas
  useEffect(() => {
    const canvas = minimapCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width;
    const half = size / 2;
    const scale = (size * 0.45) / Math.max(40, hud.arenaRadius);

    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(10, 14, 22, 0.9)';
    ctx.fillRect(0, 0, size, size);

    // Arena ring
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(half, half, hud.arenaRadius * scale, 0, Math.PI * 2);
    ctx.stroke();

    // Level geometry rectangles
    for (const r of minimapRects) {
      ctx.fillStyle = r.color;
      ctx.globalAlpha = 0.65;
      ctx.fillRect(
        half + (r.x - r.w / 2) * scale,
        half + (r.z - r.d / 2) * scale,
        Math.max(2, r.w * scale),
        Math.max(2, r.d * scale),
      );
    }
    ctx.globalAlpha = 1;

    // Battle Royale Safe Zone ring
    if (modeId === 'battle_royale') {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(
        half + hud.brZoneCenter.x * scale,
        half + hud.brZoneCenter.z * scale,
        hud.brZoneRadius * scale,
        0,
        Math.PI * 2,
      );
      ctx.stroke();
    }

    // Bots, Loot, Vehicles & Airdrops
    for (const a of hud.minimapActors) {
      if (!a.alive) continue;
      const ax = half + a.x * scale;
      const ay = half + a.z * scale;
      if (a.team === 'vehicle') {
        ctx.fillStyle = '#22d3ee';
        ctx.fillRect(ax - 2.5, ay - 2.5, 5, 5);
      } else if (a.team === 'airdrop') {
        ctx.fillStyle = '#fb923c';
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-3.2, -3.2, 6.4, 6.4);
        ctx.restore();
      } else {
        ctx.fillStyle = a.team === 'loot' ? '#facc15' : a.team === 'ally' ? '#38bdf8' : '#ef4444';
        ctx.beginPath();
        ctx.arc(ax, ay, a.team === 'loot' ? 2.2 : 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Player cone + marker
    const px = half + hud.playerPos.x * scale;
    const py = half + hud.playerPos.z * scale;
    const rad = (hud.headingDeg * Math.PI) / 180;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rad);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.28)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-9, -16);
    ctx.lineTo(9, -16);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }, [hud.minimapActors, hud.playerPos, hud.headingDeg, hud.brZoneRadius, hud.brZoneCenter, hud.arenaRadius, minimapRects, modeId]);

  const activeSlot = hud.slots[hud.activeSlot];
  const activeWeapon = activeSlot ? WEAPONS[activeSlot.weaponId] : WEAPONS.assault_rifle;
  const charDef = CHARACTERS[characterId];
  const effectiveModeId: AnyModeId = hud.isMultiplayer && hud.mpModeId ? hud.mpModeId : modeId;
  const modeDef = getModeLabel(effectiveModeId);
  const mpSpec = hud.isMultiplayer && hud.mpModeId ? MP_MODES[hud.mpModeId] : null;
  const allowRespawn = mpSpec ? mpSpec.allowRespawn : modeDef.allowRespawn;

  const isSniperScoped = hud.isAiming && activeWeapon.id === 'sniper';
  const crosshairSpread = hud.isAiming ? 5 : hud.isSprinting ? 18 : 10;

  const submitChat = () => {
    const trimmed = chatText.trim();
    if (trimmed) {
      if (sharedSocketClient.connected) {
        sharedSocketClient.sendChat(trimmed, chatChannel);
      } else {
        setChatFeed((prev) => [
          ...prev.slice(-5),
          { id: Date.now(), sender: callsign, text: trimmed, channel: chatChannel },
        ]);
      }
      setChatText('');
    }
    chatInputRef.current?.blur();
    onToggleChat(false);
  };

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none overflow-hidden">
      {/* Projected 3D Remote Player Markers */}
      {hud.isMultiplayer &&
        hud.remoteMarkers.map((m) => (
          <div
            key={m.id}
            className="absolute -translate-x-1/2 -translate-y-full pointer-events-none flex flex-col items-center"
            style={{ left: `${m.screenX * 100}%`, top: `${m.screenY * 100}%` }}
          >
            <div
              className={`px-1.5 py-0.5 border text-[10px] font-bold whitespace-nowrap ${
                m.downed
                  ? 'bg-amber-950/90 border-amber-400 text-amber-200 animate-pulse'
                  : m.isTeammate
                    ? 'bg-sky-950/85 border-sky-400 text-sky-200'
                    : 'bg-red-950/85 border-red-400 text-red-200'
              }`}
            >
              {m.downed ? `[E] REVIVE ${m.label}` : m.label}{' '}
              <span className="font-mono-num text-[9px] opacity-80">{m.distMeters}m</span>
            </div>
            <div className="w-12 h-1 bg-zinc-900 border border-zinc-700 mt-0.5 overflow-hidden">
              <div
                className={`h-full ${m.isTeammate ? 'bg-sky-400' : 'bg-red-400'}`}
                style={{ width: `${Math.max(0, Math.min(100, (m.hp / Math.max(1, m.maxHp)) * 100))}%` }}
              />
            </div>
          </div>
        ))}

      {/* Projected 3D Tactical Ping Markers [G] */}
      {hud.isMultiplayer &&
        hud.pingMarkers.map((pm) => (
          <div
            key={pm.id}
            className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center"
            style={{ left: `${pm.screenX * 100}%`, top: `${pm.screenY * 100}%` }}
          >
            <div className="w-3 h-3 rotate-45 bg-amber-400 border border-white shadow" />
            <div className="mt-1 px-1.5 py-0.5 bg-zinc-950/90 border border-amber-400 text-[9px] font-mono-num font-bold text-amber-300 whitespace-nowrap">
              {pm.label} · {pm.distMeters}m ({pm.senderCallsign})
            </div>
          </div>
        ))}

      {/* Flashbang Whiteout Overlay */}
      {hud.flashbangIntensity > 0.01 && (
        <div
          className="absolute inset-0 pointer-events-none z-30"
          style={{
            backgroundColor: `rgba(255, 255, 255, ${Math.min(0.95, hud.flashbangIntensity)})`,
          }}
        />
      )}

      {/* Peripheral Damage Vignette */}
      {hud.damageFlash > 0.02 && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            boxShadow: `inset 0 0 110px rgba(220, 38, 38, ${Math.min(0.85, hud.damageFlash * 0.85)})`,
          }}
        />
      )}

      {/* Critical Low HP Warning Edge */}
      {hud.hp > 0 && hud.hp <= 28 && (
        <div
          className="absolute inset-0 pointer-events-none"
          style={{ boxShadow: 'inset 0 0 80px rgba(185, 28, 28, 0.5)' }}
        />
      )}

      {/* Kill Replay Banner */}
      {hud.killReplayActive && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 px-5 py-1.5 bg-red-950/92 border border-red-400 text-red-100 text-xs font-extrabold tracking-widest uppercase">
          KILL REPLAY ACTIVE · Press [ESC] to Close
        </div>
      )}

      {/* Airdrop Alert Banner */}
      {hud.airdropAlert && !hud.killReplayActive && (
        <div className="absolute top-20 left-1/2 -translate-x-1/2 px-5 py-1.5 bg-amber-950/92 border border-amber-400 text-amber-200 text-xs font-bold tracking-wider uppercase">
          {hud.airdropAlert}
        </div>
      )}

      {/* BR Out-of-Zone Alert */}
      {hud.inZoneDanger && !hud.isDead && (
        <div className="absolute top-28 left-1/2 -translate-x-1/2 px-4 py-1.5 bg-red-950/90 border border-red-500 text-red-200 text-xs font-bold tracking-wider uppercase">
          Outside Safe Zone — Move Inside Ring
        </div>
      )}

      {/* Parachute Drop / Glide Prompt */}
      {hud.canDropFromPlane && (
        <div className="fixed left-1/2 top-[38%] -translate-x-1/2 pointer-events-auto text-center">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onDropParachute();
            }}
            className="px-6 py-3 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display text-lg font-extrabold uppercase tracking-wider border border-amber-200 shadow-lg cursor-pointer"
          >
            Press [SPACE] to Parachute Drop
          </button>
        </div>
      )}
      {hud.isParachuting && (
        <div className="fixed left-1/2 top-[34%] -translate-x-1/2 px-4 py-1.5 bg-zinc-950/90 border border-sky-400 text-sky-300 text-xs font-bold font-mono-num uppercase">
          Parachute Glide · Altitude {Math.round(hud.parachuteAltitude)}m · WASD Steer
        </div>
      )}

      {/* Sniper ADS Scope Overlay */}
      {isSniperScoped && (
        <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
          <div
            className="w-full h-full"
            style={{
              background:
                'radial-gradient(circle at center, transparent 27%, rgba(5, 8, 12, 0.97) 30%)',
            }}
          />
          <div className="absolute inset-x-0 top-1/2 h-px bg-sky-300/60" />
          <div className="absolute inset-y-0 left-1/2 w-px bg-sky-300/60" />
          <div className="absolute flex items-center gap-6">
            <span className="w-px h-2 bg-sky-300/75" />
            <span className="w-px h-3 bg-sky-300/75" />
            <span className="w-5 h-5" />
            <span className="w-px h-3 bg-sky-300/75" />
            <span className="w-px h-2 bg-sky-300/75" />
          </div>
          <div className="absolute flex flex-col items-center gap-6">
            <span className="h-px w-2 bg-sky-300/75" />
            <span className="h-px w-3 bg-sky-300/75" />
            <span className="w-5 h-5" />
            <span className="h-px w-3 bg-sky-300/75" />
            <span className="h-px w-2 bg-sky-300/75" />
          </div>
          <div className="absolute w-2.5 h-2.5 rounded-full border border-red-400" />
        </div>
      )}

      {/* TOP-LEFT: Minimap + Weather/Time + Online Room Status */}
      <div className="absolute top-3 left-3 sm:top-4 sm:left-4 flex flex-col gap-1.5">
        <div className="relative border border-zinc-700/90 border-t-amber-500/70 bg-zinc-950/92 p-1 shadow-lg">
          <canvas ref={minimapCanvasRef} width={136} height={136} className="block w-[88px] h-[88px] sm:w-[136px] sm:h-[136px]" />
          <div className="flex items-center justify-between px-1 pt-1 text-[10px] font-mono-num text-zinc-400">
            <span>{modeDef.shortName}</span>
            <span>{hud.fps} FPS</span>
          </div>
        </div>
        <div className="px-2 py-1 bg-zinc-950/88 border border-zinc-800 text-[10px] font-mono-num text-zinc-300 flex items-center justify-between">
          <span>{hud.weatherLabel}</span>
          <span className="text-amber-400">{hud.timeOfDayLabel}</span>
        </div>
        {hud.isMultiplayer && (
          <div
            data-testid="hud-network-status"
            className="px-2 py-1 bg-zinc-950/92 border border-zinc-800 text-[10px] font-mono-num flex items-center justify-between gap-2"
          >
            <span className="flex items-center gap-1 text-emerald-400 font-bold">
              <Wifi className="w-3 h-3" />
              <span>{hud.connectionStatus === 'connected' ? `${hud.pingMs || 12}ms` : hud.connectionStatus.toUpperCase()}</span>
            </span>
            {hud.roomCode && <span className="text-amber-300 font-bold">#{hud.roomCode}</span>}
          </div>
        )}
      </div>

      {/* TOP-CENTER: Compass & Match Scoreboard Strip */}
      <div className="absolute top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-1.5">
        <div className="px-4 py-1 bg-zinc-950/85 border border-zinc-800 flex items-center gap-4 text-xs font-mono-num text-zinc-300">
          <span className="text-zinc-500">{Math.round((hud.headingDeg + 315) % 360)}°</span>
          <span className="text-amber-400 font-bold tracking-widest">
            {compassDirection(hud.headingDeg)} · {Math.round(hud.headingDeg)}°
          </span>
          <span className="text-zinc-500">{Math.round((hud.headingDeg + 45) % 360)}°</span>
        </div>

        <div className="flex items-center gap-3 px-4 py-1.5 bg-zinc-950/90 border border-zinc-700/90">
          {hud.isMultiplayer && mpSpec?.hasTeams ? (
            <>
              <span className="font-display text-xl font-bold text-sky-400 font-mono-num">{hud.blueScore}</span>
              <span className={`text-xs uppercase font-bold ${hud.myTeam === 'blue' ? 'text-sky-300 underline' : 'text-zinc-400'}`}>
                Blue
              </span>
              <span className="px-2.5 py-0.5 bg-zinc-900 border border-zinc-700 font-mono-num text-sm font-bold text-white">
                {formatTimer(hud.timeRemaining)}
              </span>
              <span className={`text-xs uppercase font-bold ${hud.myTeam === 'red' ? 'text-red-300 underline' : 'text-zinc-400'}`}>
                Red
              </span>
              <span className="font-display text-xl font-bold text-red-400 font-mono-num">{hud.redScore}</span>
            </>
          ) : hud.isMultiplayer ? (
            <>
              <span className="text-xs uppercase text-zinc-400">Kills</span>
              <span className="font-display text-xl font-bold text-amber-400 font-mono-num">{hud.playerKills}</span>
              <span className="px-2.5 py-0.5 bg-zinc-900 border border-zinc-700 font-mono-num text-sm font-bold text-white">
                {formatTimer(hud.timeRemaining)}
              </span>
              <span className="text-xs uppercase text-zinc-400">Alive</span>
              <span className="font-display text-xl font-bold text-white font-mono-num">
                {hud.aliveCount}/{hud.totalCombatants}
              </span>
            </>
          ) : modeId === 'tdm' ? (
            <>
              <span className="font-display text-xl font-bold text-sky-400 font-mono-num">{hud.allyScore}</span>
              <span className="text-zinc-500 text-xs uppercase">Squad</span>
              <span className="px-2.5 py-0.5 bg-zinc-900 border border-zinc-700 font-mono-num text-sm font-bold text-white">
                {formatTimer(hud.timeRemaining)}
              </span>
              <span className="text-zinc-500 text-xs uppercase">Hostile</span>
              <span className="font-display text-xl font-bold text-red-400 font-mono-num">{hud.enemyScore}</span>
            </>
          ) : modeId === 'battle_royale' ? (
            <>
              <span className="text-xs uppercase text-zinc-400">Alive</span>
              <span className="font-display text-xl font-bold text-amber-400 font-mono-num">
                {hud.aliveCount}/{hud.totalCombatants}
              </span>
              <span className="px-2.5 py-0.5 bg-zinc-900 border border-zinc-700 font-mono-num text-sm font-bold text-white">
                {formatTimer(hud.timeRemaining)}
              </span>
              <span className="text-xs uppercase text-zinc-400">Kills</span>
              <span className="font-display text-xl font-bold text-white font-mono-num">{hud.playerKills}</span>
            </>
          ) : modeId === 'zombie_survival' ? (
            <>
              <span className="text-xs uppercase text-lime-400 font-semibold">Wave {hud.waveNumber}/5</span>
              <span className="px-2.5 py-0.5 bg-zinc-900 border border-zinc-700 font-mono-num text-sm font-bold text-white">
                {formatTimer(hud.timeRemaining)}
              </span>
              <span className="text-xs uppercase text-zinc-400">Kills</span>
              <span className="font-display text-xl font-bold text-amber-400 font-mono-num">{hud.playerKills}</span>
            </>
          ) : (
            <>
              <span className="text-xs uppercase text-zinc-400">Kills</span>
              <span className="font-display text-xl font-bold text-amber-400 font-mono-num">
                {hud.playerKills}/{modeDef.targetKills}
              </span>
              <span className="px-2.5 py-0.5 bg-zinc-900 border border-zinc-700 font-mono-num text-sm font-bold text-white">
                {formatTimer(hud.timeRemaining)}
              </span>
              <span className="text-xs uppercase text-zinc-400">Score</span>
              <span className="font-display text-xl font-bold text-white font-mono-num">{hud.playerScore}</span>
            </>
          )}
        </div>
      </div>

      {/* TOP-RIGHT: Utility Buttons + Kill Feed */}
      <div className="absolute top-4 right-4 flex flex-col items-end gap-2">
        <div className="pointer-events-auto flex items-center gap-1.5">
          {hud.isMultiplayer && onTriggerPing && (
            <button
              type="button"
              tabIndex={-1}
              title="Ping Location [G]"
              aria-label="Ping Enemy Location"
              onClick={(e) => {
                e.currentTarget.blur();
                onTriggerPing();
              }}
              className="px-2 py-2 bg-zinc-950/90 border border-zinc-700 hover:border-amber-400 text-amber-300 text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>[G]</span>
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            title="Team Chat [T]"
            aria-label="Toggle Team Chat"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleChat(!chatOpen);
            }}
            className="p-2 bg-zinc-950/90 border border-zinc-700 hover:border-amber-400 text-zinc-200 cursor-pointer"
          >
            <MessageSquare className="w-4 h-4 text-sky-400" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            title="Toggle Camera FPS/TPS (V)"
            aria-label="Toggle Camera Mode"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleCamera();
            }}
            className="px-2.5 py-2 bg-zinc-950/90 border border-zinc-700 hover:border-amber-400 text-zinc-200 text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Camera className="w-3.5 h-3.5 text-amber-400" />
            <span>{(hud.cameraMode as CameraMode).toUpperCase()} [V]</span>
          </button>
          <button
            type="button"
            tabIndex={-1}
            title="Toggle Audio Mute"
            aria-label="Toggle Mute"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="p-2 bg-zinc-950/90 border border-zinc-700 hover:border-amber-400 text-zinc-200 cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            tabIndex={-1}
            title="Pause Match (Esc)"
            aria-label="Pause Match"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="p-2 bg-zinc-950/90 border border-zinc-700 hover:border-amber-400 text-zinc-200 cursor-pointer"
          >
            <Pause className="w-4 h-4" />
          </button>
        </div>

        {/* Live Kill Feed */}
        <div className="flex flex-col items-end gap-1 mt-1">
          {hud.killFeed.map((kf) => (
            <div
              key={kf.id}
              className="px-2.5 py-1 bg-zinc-950/85 border border-zinc-800 text-xs flex items-center gap-1.5"
            >
              <span className={kf.killerTeam === 'ally' ? 'text-sky-400 font-semibold' : 'text-red-400 font-semibold'}>
                {kf.killer}
              </span>
              <span className="text-zinc-500">[{kf.weaponName}]</span>
              {kf.headshot && <span className="text-amber-400 font-bold">HS</span>}
              <span className="text-zinc-200">{kf.victim}</span>
            </div>
          ))}
        </div>
      </div>

      {/* CENTER: Crosshair, Hit Marker, Reload, Interaction Prompts & Respawn */}
      {!hud.isDead && !isSniperScoped && !hud.canDropFromPlane && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none">
          <div className="relative w-12 h-12 flex items-center justify-center">
            <div className="w-1 h-1 bg-white rounded-full" />
            <div
              className="absolute w-2.5 h-0.5 bg-white/90"
              style={{ transform: `translateX(${-crosshairSpread - 5}px)` }}
            />
            <div
              className="absolute w-2.5 h-0.5 bg-white/90"
              style={{ transform: `translateX(${crosshairSpread + 5}px)` }}
            />
            <div
              className="absolute h-2.5 w-0.5 bg-white/90"
              style={{ transform: `translateY(${-crosshairSpread - 5}px)` }}
            />
            <div
              className="absolute h-2.5 w-0.5 bg-white/90"
              style={{ transform: `translateY(${crosshairSpread + 5}px)` }}
            />

            {hud.hitMarker !== 'none' && (
              <svg viewBox="0 0 24 24" className="w-7 h-7" aria-hidden="true">
                <path
                  d="M5 5L9 9M19 5L15 9M5 19L9 15M19 19L15 15"
                  stroke={hud.hitMarker === 'head' ? '#ef4444' : '#f59e0b'}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </svg>
            )}
          </div>
        </div>
      )}

      {/* Reload Bar */}
      {hud.isReloading && (
        <div className="fixed left-1/2 top-[57%] -translate-x-1/2 w-36 bg-zinc-950/90 border border-zinc-700 p-1.5">
          <div className="text-[10px] text-center font-semibold uppercase tracking-wider text-amber-400 mb-1">
            Reloading
          </div>
          <div className="h-1.5 bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-amber-400"
              style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }}
            />
          </div>
        </div>
      )}

      {/* Interaction Prompts Stack */}
      {!hud.isDead && (
        <div className="fixed left-1/2 top-[63%] -translate-x-1/2 flex flex-col items-center gap-1.5 pointer-events-auto">
          {hud.revivePrompt && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onPickup();
              }}
              className="px-4 py-1.5 bg-amber-950/95 border border-amber-400 text-xs font-bold text-amber-200 cursor-pointer animate-pulse"
            >
              {hud.revivePrompt}
            </button>
          )}
          {hud.nearbyPickup && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onPickup();
              }}
              className="px-4 py-1.5 bg-zinc-950/90 border border-amber-500/80 text-xs font-semibold text-zinc-100 cursor-pointer"
            >
              Press <span className="text-amber-400 font-bold">[E]</span> to Equip {hud.nearbyPickup.label}
            </button>
          )}
          {hud.nearbyDoorPrompt && !hud.nearbyPickup && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onTriggerDoor();
              }}
              className="px-4 py-1.5 bg-zinc-950/90 border border-sky-400/70 text-xs font-semibold text-zinc-100 cursor-pointer"
            >
              {hud.nearbyDoorPrompt}
            </button>
          )}
          {hud.nearbyVehiclePrompt && !hud.activeVehicle && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onTriggerVehicle();
              }}
              className="px-4 py-1.5 bg-zinc-950/90 border border-emerald-400/70 text-xs font-semibold text-zinc-100 cursor-pointer"
            >
              {hud.nearbyVehiclePrompt}
            </button>
          )}
        </div>
      )}

      {/* Downed / Bleedout Overlay */}
      {!hud.isDead && hud.isDowned && (
        <div className="fixed left-1/2 top-[40%] -translate-x-1/2 px-5 py-2.5 bg-amber-950/95 border border-amber-400 text-center">
          <div className="font-display text-xl font-extrabold text-amber-300 uppercase">
            Knocked Down — Bleedout {hud.bleedoutTimer.toFixed(1)}s
          </div>
          <div className="text-[11px] text-amber-100">Wait for a teammate to Revive [E]</div>
        </div>
      )}

      {/* Respawn Overlay */}
      {hud.isDead && (
        <div className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 px-6 py-4 bg-zinc-950/95 border border-red-500/60 text-center">
          <div className="font-display text-2xl font-bold text-red-400 uppercase tracking-wider">
            Operative Down
          </div>
          <div className="text-xs text-zinc-300 mt-1 font-mono-num">
            {allowRespawn
              ? `Redeploying in ${hud.respawnTimer.toFixed(1)}s`
              : 'Awaiting match conclusion'}
          </div>
        </div>
      )}

      {/* BOTTOM-LEFT: Squad Teammates + Chat + Hero Skill [Q] + Vitality */}
      <div className="absolute bottom-3 left-3 sm:bottom-4 sm:left-4 flex flex-col gap-2 max-w-[290px]">
        {/* Squad Teammate Status Strip */}
        {hud.isMultiplayer && hud.teammates.length > 0 && (
          <div className="bg-zinc-950/85 border border-sky-500/40 px-2.5 py-1.5 space-y-1">
            <div className="text-[10px] font-bold uppercase tracking-wider text-sky-400">
              Squadmates ({hud.teammates.length})
            </div>
            {hud.teammates.map((t) => (
              <div key={t.id} className="flex items-center gap-2 text-[11px]">
                <span className="truncate max-w-[95px] text-zinc-200 font-semibold">{t.callsign}</span>
                <div className="flex-1 h-1.5 bg-zinc-800 overflow-hidden">
                  <div
                    className={`h-full ${t.downed ? 'bg-amber-400' : t.alive ? 'bg-sky-400' : 'bg-zinc-600'}`}
                    style={{ width: `${Math.max(0, Math.min(100, (t.hp / Math.max(1, t.maxHp)) * 100))}%` }}
                  />
                </div>
                <span className="font-mono-num text-[10px] text-zinc-400 w-9 text-right">
                  {!t.connected ? 'OFF' : t.downed ? 'DWN' : t.alive ? `${t.hp}` : 'KO'}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Squad / Room Chat Box */}
        <div className="bg-zinc-950/80 border border-zinc-800/90 px-2.5 py-2 text-[11px] space-y-1">
          <div className="space-y-0.5 max-h-20 overflow-hidden">
            {chatFeed.slice(-3).map((msg) => (
              <div key={msg.id} className="truncate text-zinc-300">
                {msg.channel && msg.sender !== 'SYSTEM' && (
                  <span className="text-[9px] uppercase text-amber-400 mr-1">
                    {msg.channel === 'all' ? '[ALL]' : '[TEAM]'}
                  </span>
                )}
                <span className="text-sky-400 font-bold mr-1">[{msg.sender}]</span>
                <span>{msg.text}</span>
              </div>
            ))}
          </div>
          {chatOpen && (
            <div className="pointer-events-auto pt-1 flex gap-1">
              <button
                type="button"
                onClick={() => setChatChannel((c) => (c === 'team' ? 'all' : 'team'))}
                className="px-1.5 py-1 bg-zinc-900 border border-zinc-700 text-[10px] font-bold uppercase text-amber-300 cursor-pointer"
              >
                {chatChannel.toUpperCase()}
              </button>
              <input
                ref={chatInputRef}
                type="text"
                maxLength={120}
                value={chatText}
                placeholder={`Chat (${chatChannel})...`}
                onChange={(e) => setChatText(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') submitChat();
                  if (e.key === 'Escape') {
                    chatInputRef.current?.blur();
                    onToggleChat(false);
                  }
                }}
                className="flex-1 min-w-0 px-2 py-1 bg-zinc-900 border border-amber-400 text-xs text-white outline-none"
              />
            </div>
          )}
        </div>

        {/* Hero Active Skill [Q] */}
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            onTriggerSkill();
          }}
          className={`pointer-events-auto px-3 py-1.5 border flex items-center justify-between gap-3 text-left cursor-pointer ${
            hud.skillActiveTimer > 0
              ? 'bg-amber-500/25 border-amber-400 text-amber-200'
              : hud.skillCooldown > 0
                ? 'bg-zinc-950/90 border-zinc-800 text-zinc-400'
                : 'bg-zinc-950/92 border-sky-500/70 text-sky-300'
          }`}
        >
          <span className="flex items-center gap-1.5 text-xs font-bold uppercase truncate">
            <Zap className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span className="truncate">{hud.skillName}</span>
          </span>
          <span className="text-[11px] font-mono-num font-bold shrink-0">
            {hud.skillActiveTimer > 0
              ? `ACTIVE ${hud.skillActiveTimer.toFixed(1)}s`
              : hud.skillCooldown > 0
                ? `${Math.ceil(hud.skillCooldown)}s`
                : 'READY [Q]'}
          </span>
        </button>

        {/* Vitality Box */}
        <div className="bg-zinc-950/92 border border-zinc-800 border-b-emerald-500/60 px-3 py-2 sm:px-4 sm:py-3 min-w-[165px] sm:min-w-[235px] shadow-lg">
          <div className="flex items-baseline justify-between mb-1.5">
            <span className="text-xs font-bold tracking-wider uppercase text-zinc-400">{charDef.callsign}</span>
            <span className="text-xs font-mono-num text-zinc-400">
              K {hud.playerKills} · D {hud.playerDeaths}
            </span>
          </div>

          <div className="flex items-center gap-2 mb-2">
            <span className="text-[11px] font-bold text-sky-400 w-10">ARM</span>
            <div className="flex-1 h-2 bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-sky-400 transition-transform duration-150 origin-left"
                style={{
                  transform: `scaleX(${hud.maxArmor > 0 ? Math.max(0, hud.armor / hud.maxArmor) : 0})`,
                }}
              />
            </div>
            <span className="font-mono-num text-xs font-bold text-sky-300 w-8 text-right">{hud.armor}</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold text-emerald-400 w-10">HP</span>
            <div className="relative flex-1 h-3 bg-zinc-800 overflow-hidden">
              <div
                className="absolute inset-0 bg-red-500/70 transition-all duration-300 origin-left"
                style={{ width: `${Math.max(0, (ghostHpRef.current / hud.maxHp) * 100)}%` }}
              />
              <div
                className={`relative h-full origin-left transition-transform duration-100 ${
                  hud.hp <= 30 ? 'bg-red-500' : 'bg-emerald-500'
                }`}
                style={{ transform: `scaleX(${Math.max(0, hud.hp / hud.maxHp)})` }}
              />
            </div>
            <span className="font-mono-num text-lg font-extrabold text-white w-9 text-right leading-none">
              {hud.hp}
            </span>
          </div>
        </div>
      </div>

      {/* BOTTOM-RIGHT: Active Vehicle OR Active Weapon & 1-4 Hotbar */}
      <div className="absolute bottom-4 right-4 flex flex-col items-end gap-1.5">
        {hud.activeVehicle ? (
          <div className="bg-zinc-950/94 border border-cyan-500/70 px-4 py-3 min-w-[230px] shadow-lg space-y-2">
            <div className="flex items-center justify-between gap-4">
              <span className="text-xs font-bold uppercase text-cyan-300">{hud.activeVehicle.name}</span>
              <span className="font-mono-num text-sm font-extrabold text-white">
                {hud.activeVehicle.speedKmh} km/h
              </span>
            </div>
            <div className="h-2 bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-cyan-400"
                style={{ width: `${Math.max(0, (hud.activeVehicle.hp / hud.activeVehicle.maxHp) * 100)}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-zinc-400 font-mono-num">
              <span>
                HP {hud.activeVehicle.hp}/{hud.activeVehicle.maxHp}
              </span>
              <span>{hud.activeVehicle.hasCannon ? 'LMB Cannon · [F] Exit' : '[F] Exit'}</span>
            </div>
          </div>
        ) : (
          <>
            <div className="bg-zinc-950/92 border border-zinc-800 border-b-amber-500/60 px-4 py-2.5 flex items-center gap-4 shadow-lg">
              <WeaponSvgIcon weaponId={activeWeapon.id} className="w-16 h-7 text-amber-400" />
              <div className="text-right">
                <div className="text-xs font-semibold text-zinc-300">{activeWeapon.name}</div>
                <div className="font-mono-num leading-none mt-0.5">
                  <span className="text-2xl font-extrabold text-white">{activeSlot?.mag ?? 0}</span>
                  <span className="text-sm text-zinc-500 ml-1">/ {activeSlot?.reserve ?? 0}</span>
                </div>
              </div>
            </div>

            <div className="pointer-events-auto flex items-center gap-1">
              {hud.slots.map((s, idx) => {
                const w = WEAPONS[s.weaponId];
                const active = idx === hud.activeSlot;
                return (
                  <button
                    key={`${s.weaponId}-${idx}`}
                    type="button"
                    tabIndex={-1}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      onSwitchSlot(idx);
                    }}
                    className={`px-2.5 py-1.5 border text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-500 text-zinc-950 border-amber-400'
                        : 'bg-zinc-950/90 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                    }`}
                  >
                    <div className="text-[10px] font-mono-num font-bold">
                      [{idx + 1}] {w.code}
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* MOBILE / TOUCH CONTROLS OVERLAY */}
      {touchControls && !hud.isDead && (
        <div className="fixed inset-x-0 bottom-24 px-5 flex items-end justify-between pointer-events-none">
          <div
            ref={joyRef}
            className="pointer-events-auto relative w-28 h-28 rounded-full border-2 border-zinc-500/70 bg-zinc-950/60 touch-none flex items-center justify-center"
            onTouchStart={(e) => {
              const t = e.touches[0];
              if (!t || !joyRef.current) return;
              const rect = joyRef.current.getBoundingClientRect();
              const cx = rect.left + rect.width / 2;
              const cy = rect.top + rect.height / 2;
              const dx = Math.max(-1, Math.min(1, (t.clientX - cx) / 44));
              const dy = Math.max(-1, Math.min(1, (t.clientY - cy) / 44));
              onTouchMove(dx, dy);
              if (joyKnobRef.current) {
                joyKnobRef.current.style.transform = `translate(${dx * 32}px, ${dy * 32}px)`;
              }
            }}
            onTouchMove={(e) => {
              const t = e.touches[0];
              if (!t || !joyRef.current) return;
              const rect = joyRef.current.getBoundingClientRect();
              const cx = rect.left + rect.width / 2;
              const cy = rect.top + rect.height / 2;
              const dx = Math.max(-1, Math.min(1, (t.clientX - cx) / 44));
              const dy = Math.max(-1, Math.min(1, (t.clientY - cy) / 44));
              onTouchMove(dx, dy);
              if (joyKnobRef.current) {
                joyKnobRef.current.style.transform = `translate(${dx * 32}px, ${dy * 32}px)`;
              }
            }}
            onTouchEnd={() => {
              onTouchMove(0, 0);
              if (joyKnobRef.current) joyKnobRef.current.style.transform = 'translate(0px, 0px)';
            }}
          >
            <div ref={joyKnobRef} className="w-11 h-11 rounded-full bg-amber-400/80 border border-white/60" />
          </div>

          <div className="pointer-events-auto flex flex-col items-end gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={onTriggerSkill}
                className="px-3 py-2 bg-sky-700/90 border border-sky-400 text-[11px] font-bold text-white"
              >
                SKILL [Q]
              </button>
              <button
                type="button"
                onClick={onTriggerVehicle}
                className="px-3 py-2 bg-emerald-800/90 border border-emerald-400 text-[11px] font-bold text-white"
              >
                VEH [F]
              </button>
              <button
                type="button"
                onClick={onPickup}
                className="px-3 py-2 bg-zinc-900/90 border border-amber-400 text-[11px] font-bold text-amber-300"
              >
                USE [E]
              </button>
            </div>
            <div
              className="w-40 h-20 border border-zinc-700/70 bg-zinc-950/40 flex items-center justify-center text-[10px] text-zinc-400 touch-none"
              onTouchStart={(e) => {
                const t = e.changedTouches[0];
                if (t) lookTouchRef.current = { id: t.identifier, x: t.clientX, y: t.clientY };
              }}
              onTouchMove={(e) => {
                for (let i = 0; i < e.changedTouches.length; i++) {
                  const t = e.changedTouches[i];
                  if (lookTouchRef.current && t.identifier === lookTouchRef.current.id) {
                    onTouchLook(t.clientX - lookTouchRef.current.x, t.clientY - lookTouchRef.current.y);
                    lookTouchRef.current = { id: t.identifier, x: t.clientX, y: t.clientY };
                  }
                }
              }}
              onTouchEnd={() => {
                lookTouchRef.current = null;
              }}
            >
              DRAG TO AIM
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onTouchCrouch}
                className="w-12 h-12 bg-zinc-900/90 border border-zinc-700 text-xs font-bold text-zinc-200"
              >
                CROUCH
              </button>
              <button
                type="button"
                onClick={onTouchReload}
                className="w-12 h-12 bg-zinc-900/90 border border-zinc-700 text-xs font-bold text-zinc-200"
              >
                RELOAD
              </button>
              <button
                type="button"
                onClick={onTouchJump}
                className="w-12 h-12 bg-zinc-900/90 border border-zinc-700 text-xs font-bold text-zinc-200"
              >
                JUMP
              </button>
              <button
                type="button"
                onTouchStart={() => onTouchAim(true)}
                onTouchEnd={() => onTouchAim(false)}
                onMouseDown={() => onTouchAim(true)}
                onMouseUp={() => onTouchAim(false)}
                className="w-12 h-12 bg-sky-600/90 border border-sky-400 text-xs font-bold text-white"
              >
                AIM
              </button>
              <button
                type="button"
                onTouchStart={() => onTouchFire(true)}
                onTouchEnd={() => onTouchFire(false)}
                onMouseDown={() => onTouchFire(true)}
                onMouseUp={() => onTouchFire(false)}
                className="w-16 h-16 bg-amber-500 border-2 border-amber-300 text-xs font-extrabold text-zinc-950"
              >
                FIRE
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
