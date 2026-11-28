import React, { useState } from 'react';
import { Check, Lock, Maximize2, Wrench, X, Zap } from 'lucide-react';
import {
  ACCENT_PALETTES,
  ACHIEVEMENTS,
  ATTACHMENT_LIST,
  BATTLE_PASS_TIERS,
  CHARACTER_LIST,
  createDefaultGunsmithConfig,
  GAME_MODE_LIST,
  MAP_LIST,
  SHOP_ITEMS,
  SKIN_PALETTES,
  WEAPON_LIST,
  WEAPON_SKINS,
  WEAPONS,
} from '../game/catalog';
import { computeEffectiveWeaponStats, getAchievementProgress, xpForLevel } from '../game/rules';
import {
  AccessoryId,
  AttachmentId,
  AttachmentSlot,
  CharacterId,
  GameModeId,
  GameSettings,
  GraphicsQuality,
  MapId,
  PlayerProgression,
  ShopItem,
  TimeOfDay,
  WeaponGunsmithConfig,
  WeaponId,
  WeatherType,
} from '../game/types';
import { MenuTab } from './TitleOverlay';
import { WeaponSvgIcon } from './WeaponIcons';

interface MenuModalsProps {
  activeMenu: MenuTab;
  selectedMap: MapId;
  selectedMode: GameModeId;
  progression: PlayerProgression;
  settings: GameSettings;
  onClose: () => void;
  onSelectMap: (id: MapId) => void;
  onSelectMode: (id: GameModeId) => void;
  onUpdateLoadout: (slotIndex: number, weaponId: WeaponId) => void;
  onUpdateGunsmith: (weaponId: WeaponId, patch: Partial<WeaponGunsmithConfig>) => void;
  onUpgradeWeapon: (weaponId: WeaponId) => void;
  onSelectCharacter: (id: CharacterId) => void;
  onUpdateCharacterStyle: (
    charId: CharacterId,
    patch: { skin?: string; accent?: string; accessory?: AccessoryId },
  ) => void;
  onBuyItem: (item: ShopItem) => void;
  onClaimMission: (missionId: string) => void;
  onClaimBpTier: (tier: number) => void;
  onClaimAchievement: (achId: string) => void;
  onUpdateCallsign: (name: string) => void;
  onUpdateSettings: (next: GameSettings) => void;
}

export const MenuModals: React.FC<MenuModalsProps> = ({
  activeMenu,
  selectedMap,
  selectedMode,
  progression,
  settings,
  onClose,
  onSelectMap,
  onSelectMode,
  onUpdateLoadout,
  onUpdateGunsmith,
  onUpgradeWeapon,
  onSelectCharacter,
  onUpdateCharacterStyle,
  onBuyItem,
  onClaimMission,
  onClaimBpTier,
  onClaimAchievement,
  onUpdateCallsign,
  onUpdateSettings,
}) => {
  const [equipTargetSlot, setEquipTargetSlot] = useState(0);
  const [missionSubTab, setMissionSubTab] = useState<'daily' | 'battlepass'>('daily');

  if (!activeMenu || activeMenu === 'social' || activeMenu === 'competitive') return null;

  const titles: Record<
    Exclude<MenuTab, null | 'social' | 'competitive'>,
    string
  > = {
    arsenal: 'Weapon Arsenal & Gunsmith',
    operatives: 'Heroes & Active Skills',
    maps: 'Arena Maps & Atmosphere',
    modes: 'Game Mode Rules',
    shop: 'Armory & Gear Shop',
    missions: 'Missions & Battle Pass',
    profile: 'Operative Profile & Achievements',
    leaderboard: 'Global Rankings',
    settings: 'System & Combat Settings',
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const gunsmithWeaponId = progression.loadout[equipTargetSlot] || 'assault_rifle';
  const gunsmithWeapon = WEAPONS[gunsmithWeaponId];
  const gunsmithCfg = progression.gunsmith[gunsmithWeaponId] || createDefaultGunsmithConfig();
  const effectiveStats = computeEffectiveWeaponStats(gunsmithWeaponId, gunsmithCfg);
  const upgradeCost = gunsmithCfg.upgradeLevel * 200;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div
        role="dialog"
        aria-label={titles[activeMenu]}
        className="w-full max-w-4xl max-h-[88vh] bg-zinc-950 border border-zinc-700 flex flex-col shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800 shrink-0">
          <div>
            <h2 className="font-display text-2xl font-extrabold uppercase tracking-wide text-white">
              {titles[activeMenu]}
            </h2>
            <p className="text-xs text-zinc-400 font-mono-num mt-0.5">
              {progression.callsign} · LVL {progression.level} · {progression.coins} COINS · {progression.rp} RP
            </p>
          </div>
          <button
            type="button"
            aria-label="Close Menu"
            onClick={onClose}
            className="p-2 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto arena-scroll space-y-6">
          {/* ARSENAL & GUNSMITH */}
          {activeMenu === 'arsenal' && (
            <div className="space-y-6">
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-2">
                  Active 4-Slot Combat Loadout (Select slot to customize or replace)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {progression.loadout.map((wId, idx) => {
                    const w = WEAPONS[wId];
                    const selected = equipTargetSlot === idx;
                    const lv = progression.gunsmith[wId]?.upgradeLevel || 1;
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setEquipTargetSlot(idx)}
                        className={`p-3 border text-left transition-colors cursor-pointer ${
                          selected
                            ? 'bg-amber-500/15 border-amber-400'
                            : 'bg-zinc-900 border-zinc-800 hover:border-zinc-600'
                        }`}
                      >
                        <div className="flex items-center justify-between text-[11px] font-mono-num text-amber-400 font-bold">
                          <span>SLOT {idx + 1}</span>
                          <span>LV {lv}</span>
                        </div>
                        <div className="text-sm font-bold text-white mt-0.5 truncate">{w.name}</div>
                        <WeaponSvgIcon weaponId={w.id} className="w-16 h-6 text-zinc-300 mt-2" />
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Gunsmith Workbench for Active Slot Weapon */}
              <div className="bg-zinc-900 border border-amber-500/40 p-4 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-800 pb-3">
                  <div className="flex items-center gap-3">
                    <Wrench className="w-5 h-5 text-amber-400 shrink-0" />
                    <div>
                      <div className="text-sm font-extrabold uppercase text-white">
                        Gunsmith Workbench · {gunsmithWeapon.name} (Lv {gunsmithCfg.upgradeLevel}/5)
                      </div>
                      <div className="text-xs font-mono-num text-zinc-400">
                        Effective DMG {effectiveStats.damage} · MAG {effectiveStats.magSize} · RNG {effectiveStats.range}m · Recoil {(effectiveStats.recoil * 100).toFixed(1)}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={gunsmithCfg.upgradeLevel >= 5 || progression.coins < upgradeCost}
                    onClick={() => onUpgradeWeapon(gunsmithWeaponId)}
                    className={`px-4 py-2 text-xs font-bold uppercase font-mono-num cursor-pointer shrink-0 ${
                      gunsmithCfg.upgradeLevel >= 5
                        ? 'bg-emerald-950 text-emerald-300 border border-emerald-700'
                        : progression.coins >= upgradeCost
                          ? 'bg-amber-500 hover:bg-amber-400 text-zinc-950'
                          : 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                    }`}
                  >
                    {gunsmithCfg.upgradeLevel >= 5
                      ? 'Max Level 5'
                      : `Upgrade Lv ${gunsmithCfg.upgradeLevel + 1} (${upgradeCost} Coins)`}
                  </button>
                </div>

                {/* Attachment Slots */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {(['scope', 'silencer', 'grip', 'muzzle', 'magazine'] as AttachmentSlot[]).map((slot) => {
                    const options = ATTACHMENT_LIST.filter(
                      (a) => a.id === 'none' || (a.slot === slot && progression.unlockedAttachments.includes(a.id)),
                    );
                    const currentVal = gunsmithCfg[slot];
                    return (
                      <div key={slot} className="bg-zinc-950 border border-zinc-800 p-2.5">
                        <div className="text-[11px] uppercase font-bold text-zinc-400 mb-1.5">{slot}</div>
                        <div className="flex flex-wrap gap-1">
                          {options.map((att) => (
                            <button
                              key={att.id}
                              type="button"
                              title={att.description}
                              onClick={() =>
                                onUpdateGunsmith(gunsmithWeaponId, { [slot]: att.id as AttachmentId })
                              }
                              className={`px-2 py-1 text-[11px] font-semibold border cursor-pointer ${
                                currentVal === att.id
                                  ? 'bg-amber-500 text-zinc-950 border-amber-400'
                                  : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                              }`}
                            >
                              {att.id === 'none' ? 'Standard' : att.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}

                  {/* Weapon Skin Selector */}
                  <div className="bg-zinc-950 border border-zinc-800 p-2.5">
                    <div className="text-[11px] uppercase font-bold text-zinc-400 mb-1.5">Weapon Finish</div>
                    <div className="flex flex-wrap gap-1.5">
                      {WEAPON_SKINS.map((ws) => (
                        <button
                          key={ws.id}
                          type="button"
                          title={ws.name}
                          onClick={() => onUpdateGunsmith(gunsmithWeaponId, { skinHex: ws.hex })}
                          className={`w-7 h-7 border-2 cursor-pointer ${
                            gunsmithCfg.skinHex === ws.hex ? 'border-amber-400 scale-105' : 'border-zinc-700'
                          }`}
                          style={{ backgroundColor: ws.hex }}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-2">
                  All 12 Arsenal Weapons & Tactical Gear (Equip into Slot {equipTargetSlot + 1})
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {WEAPON_LIST.map((w) => {
                    const unlocked = progression.unlockedWeapons.includes(w.id);
                    const equippedInSlot = progression.loadout[equipTargetSlot] === w.id;
                    return (
                      <div
                        key={w.id}
                        className={`p-4 border flex flex-col justify-between gap-3 ${
                          equippedInSlot
                            ? 'bg-amber-500/10 border-amber-500'
                            : 'bg-zinc-900/90 border-zinc-800'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="text-sm font-bold text-white">{w.name}</div>
                            <div className="text-xs text-zinc-400">{w.role} · {w.code}</div>
                          </div>
                          <WeaponSvgIcon weaponId={w.id} className="w-16 h-6 text-amber-400 shrink-0" />
                        </div>

                        <div className="grid grid-cols-4 gap-2 text-xs font-mono-num">
                          <div>
                            <div className="text-zinc-500">DMG</div>
                            <div className="text-white font-bold">{w.damage}</div>
                          </div>
                          <div>
                            <div className="text-zinc-500">RPM</div>
                            <div className="text-white font-bold">{w.fireRateRpm}</div>
                          </div>
                          <div>
                            <div className="text-zinc-500">MAG</div>
                            <div className="text-white font-bold">{w.magSize}</div>
                          </div>
                          <div>
                            <div className="text-zinc-500">RELOAD</div>
                            <div className="text-white font-bold">{w.reloadTime}s</div>
                          </div>
                        </div>

                        {unlocked ? (
                          <button
                            type="button"
                            onClick={() => onUpdateLoadout(equipTargetSlot, w.id)}
                            className={`w-full py-2 text-xs font-bold uppercase tracking-wider cursor-pointer ${
                              equippedInSlot
                                ? 'bg-amber-500 text-zinc-950'
                                : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-100'
                            }`}
                          >
                            {equippedInSlot ? `Equipped in Slot ${equipTargetSlot + 1}` : `Equip to Slot ${equipTargetSlot + 1}`}
                          </button>
                        ) : (
                          <div className="flex items-center justify-between text-xs text-zinc-400 bg-zinc-950 px-3 py-2 border border-zinc-800">
                            <span className="flex items-center gap-1.5">
                              <Lock className="w-3.5 h-3.5 text-amber-400" /> Unlock in Shop
                            </span>
                            <span className="font-mono-num font-bold text-amber-400">{w.unlockCost} COINS</span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* OPERATIVES / 10 HEROES & SKILLS */}
          {activeMenu === 'operatives' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {CHARACTER_LIST.map((ch) => {
                  const unlocked = progression.unlockedCharacters.includes(ch.id);
                  const active = progression.customization.selectedCharacter === ch.id;
                  const skinHex = progression.customization.skinColorByChar[ch.id] || ch.primaryColor;
                  const accentHex = progression.customization.accentColorByChar[ch.id] || ch.accentColor;
                  return (
                    <div
                      key={ch.id}
                      className={`p-4 border flex flex-col justify-between gap-3 ${
                        active ? 'bg-amber-500/10 border-amber-400' : 'bg-zinc-900 border-zinc-800'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          <span className="font-display text-xl font-extrabold text-white tracking-wide">
                            {ch.callsign}
                          </span>
                          <span
                            className="w-5 h-5 border border-white/30"
                            style={{ backgroundColor: skinHex, borderBottomColor: accentHex, borderBottomWidth: 4 }}
                          />
                        </div>
                        <div className="text-xs text-amber-400 font-semibold">{ch.name} · {ch.role}</div>
                        <p className="text-xs text-zinc-400 mt-1">{ch.bio}</p>

                        <div className="mt-2.5 p-2 bg-zinc-950 border border-zinc-800 space-y-0.5">
                          <div className="flex items-center justify-between text-[11px] font-bold text-sky-300">
                            <span className="flex items-center gap-1">
                              <Zap className="w-3 h-3 text-amber-400" /> [Q] {ch.skill.name}
                            </span>
                            <span className="font-mono-num text-zinc-400">{ch.skill.cooldownSec}s CD</span>
                          </div>
                          <div className="text-[11px] text-zinc-400 leading-snug">{ch.skill.description}</div>
                        </div>

                        <div className="flex gap-4 mt-2 text-xs font-mono-num text-zinc-300">
                          <span>ARMOR: {ch.baseArmor}</span>
                          <span>AGILITY: {Math.round(ch.speedBonus * 100)}%</span>
                        </div>
                      </div>
                      {unlocked ? (
                        <button
                          type="button"
                          onClick={() => onSelectCharacter(ch.id)}
                          className={`w-full py-2 text-xs font-bold uppercase tracking-wider cursor-pointer ${
                            active
                              ? 'bg-amber-500 text-zinc-950'
                              : 'bg-zinc-800 hover:bg-zinc-700 text-white'
                          }`}
                        >
                          {active ? 'Active Hero' : 'Select Hero'}
                        </button>
                      ) : (
                        <div className="text-xs text-zinc-400 bg-zinc-950 px-3 py-2 border border-zinc-800 flex justify-between">
                          <span>Locked</span>
                          <span className="font-mono-num text-amber-400">{ch.unlockCost} COINS in Shop</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Customization Controls for Active Operative */}
              {(() => {
                const activeId = progression.customization.selectedCharacter;
                const currentSkin = progression.customization.skinColorByChar[activeId];
                const currentAccent = progression.customization.accentColorByChar[activeId];
                const currentAcc = progression.customization.accessoryByChar[activeId];
                const accessories: Array<{ id: AccessoryId; label: string }> = [
                  { id: 'visor', label: 'Tactical Visor' },
                  { id: 'helmet', label: 'Heavy Helmet' },
                  { id: 'hood', label: 'Stealth Hood' },
                  { id: 'beret', label: 'Field Beret' },
                  { id: 'exopack', label: 'Exo Wing-Pack' },
                  { id: 'none', label: 'Standard' },
                ];
                return (
                  <div className="bg-zinc-900 border border-zinc-800 p-4 space-y-4">
                    <div className="text-xs font-bold uppercase tracking-wider text-zinc-300">
                      Customize {activeId.toUpperCase()} Gear
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div>
                        <div className="text-xs text-zinc-400 mb-2">Armor Skin</div>
                        <div className="flex flex-wrap gap-2">
                          {SKIN_PALETTES.map((sp) => {
                            const owned = progression.unlockedSkins.includes(sp.hex);
                            return (
                              <button
                                key={sp.id}
                                type="button"
                                disabled={!owned}
                                title={owned ? sp.name : `${sp.name} (Unlock in Shop)`}
                                onClick={() => onUpdateCharacterStyle(activeId, { skin: sp.hex })}
                                className={`w-8 h-8 border-2 cursor-pointer flex items-center justify-center ${
                                  currentSkin === sp.hex ? 'border-amber-400 scale-105' : 'border-zinc-700'
                                } ${!owned ? 'opacity-35 cursor-not-allowed' : ''}`}
                                style={{ backgroundColor: sp.hex }}
                              >
                                {!owned && <Lock className="w-3 h-3 text-white" />}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div>
                        <div className="text-xs text-zinc-400 mb-2">Accent Trim</div>
                        <div className="flex flex-wrap gap-2">
                          {ACCENT_PALETTES.map((ap) => (
                            <button
                              key={ap.id}
                              type="button"
                              title={ap.name}
                              onClick={() => onUpdateCharacterStyle(activeId, { accent: ap.hex })}
                              className={`w-8 h-8 border-2 cursor-pointer ${
                                currentAccent === ap.hex ? 'border-white scale-105' : 'border-zinc-700'
                              }`}
                              style={{ backgroundColor: ap.hex }}
                            />
                          ))}
                        </div>
                      </div>

                      <div>
                        <div className="text-xs text-zinc-400 mb-2">Headgear / Rig Accessory</div>
                        <div className="grid grid-cols-2 gap-1.5">
                          {accessories.map((acc) => (
                            <button
                              key={acc.id}
                              type="button"
                              onClick={() => onUpdateCharacterStyle(activeId, { accessory: acc.id })}
                              className={`px-2 py-1.5 text-xs border cursor-pointer ${
                                currentAcc === acc.id
                                  ? 'bg-amber-500 text-zinc-950 border-amber-400 font-bold'
                                  : 'bg-zinc-950 text-zinc-300 border-zinc-800'
                              }`}
                            >
                              {acc.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* MAPS + WEATHER & TIME OF DAY */}
          {activeMenu === 'maps' && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-zinc-900 border border-zinc-800 p-4">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                    Dynamic Weather
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(['clear', 'rain', 'storm', 'fog'] as WeatherType[]).map((wt) => (
                      <button
                        key={wt}
                        type="button"
                        onClick={() => onUpdateSettings({ ...settings, weather: wt })}
                        className={`py-2 text-xs font-bold uppercase border cursor-pointer ${
                          settings.weather === wt
                            ? 'bg-sky-500 text-zinc-950 border-sky-400'
                            : 'bg-zinc-950 text-zinc-300 border-zinc-800'
                        }`}
                      >
                        {wt}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                    Day & Night Cycle
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(['auto', 'day', 'dusk', 'night'] as TimeOfDay[]).map((tod) => (
                      <button
                        key={tod}
                        type="button"
                        onClick={() => onUpdateSettings({ ...settings, timeOfDay: tod })}
                        className={`py-2 text-xs font-bold uppercase border cursor-pointer ${
                          settings.timeOfDay === tod
                            ? 'bg-amber-500 text-zinc-950 border-amber-400'
                            : 'bg-zinc-950 text-zinc-300 border-zinc-800'
                        }`}
                      >
                        {tod}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {MAP_LIST.map((m) => {
                  const active = selectedMap === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        onSelectMap(m.id);
                        onClose();
                      }}
                      className={`p-5 border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-sky-500/15 border-sky-400'
                          : 'bg-zinc-900 border-zinc-800 hover:border-zinc-600'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-display text-2xl font-bold text-white uppercase">{m.name}</span>
                        <span className="w-4 h-4" style={{ backgroundColor: m.accentColor }} />
                      </div>
                      <div className="text-xs text-sky-400 mt-1">{m.climate}</div>
                      <div className="text-xs text-zinc-400 mt-2">{m.subtitle}</div>
                      <div className="text-xs font-semibold text-amber-400 mt-3">
                        {active ? 'Selected Arena' : 'Click to Preview & Select'}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* MODES */}
          {activeMenu === 'modes' && (
            <div className="space-y-3">
              {GAME_MODE_LIST.map((m) => {
                const active = selectedMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      onSelectMode(m.id);
                      onClose();
                    }}
                    className={`w-full p-4 border text-left flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer ${
                      active
                        ? 'bg-amber-500/15 border-amber-400'
                        : 'bg-zinc-900 border-zinc-800 hover:border-zinc-600'
                    }`}
                  >
                    <div>
                      <div className="font-display text-xl font-bold text-white uppercase">{m.name}</div>
                      <div className="text-xs text-zinc-300 mt-0.5">{m.description}</div>
                      <div className="text-xs text-amber-400 mt-1">Win Rule: {m.winRule}</div>
                    </div>
                    <div className="text-xs font-mono-num text-zinc-400 shrink-0">
                      {m.botCount + 1} Combatants · {Math.round(m.durationSec / 60)}m
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {/* SHOP */}
          {activeMenu === 'shop' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
              {SHOP_ITEMS.map((item) => {
                const owned =
                  (item.type === 'weapon' && progression.unlockedWeapons.includes(item.refId as WeaponId)) ||
                  (item.type === 'character' && progression.unlockedCharacters.includes(item.refId as CharacterId)) ||
                  (item.type === 'skin' && progression.unlockedSkins.includes(item.refId)) ||
                  (item.type === 'attachment' && progression.unlockedAttachments.includes(item.refId as AttachmentId));
                const canAfford = progression.coins >= item.price;

                return (
                  <div key={item.id} className="p-4 bg-zinc-900 border border-zinc-800 flex flex-col justify-between gap-3">
                    <div>
                      <div className="text-[11px] uppercase font-bold text-amber-400">{item.type}</div>
                      <div className="text-base font-bold text-white mt-0.5">{item.name}</div>
                      <p className="text-xs text-zinc-400 mt-1">{item.description}</p>
                    </div>
                    {owned ? (
                      <div className="py-2 bg-emerald-950/60 border border-emerald-700/60 text-emerald-300 text-xs font-bold text-center flex items-center justify-center gap-1.5">
                        <Check className="w-3.5 h-3.5" /> Owned
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={!canAfford}
                        onClick={() => onBuyItem(item)}
                        className={`w-full py-2 text-xs font-bold font-mono-num uppercase cursor-pointer ${
                          canAfford
                            ? 'bg-amber-500 hover:bg-amber-400 text-zinc-950'
                            : 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                        }`}
                      >
                        Purchase · {item.price} Coins
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* MISSIONS & BATTLE PASS */}
          {activeMenu === 'missions' && (
            <div className="space-y-4">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setMissionSubTab('daily')}
                  className={`px-4 py-2 text-xs font-bold uppercase cursor-pointer border ${
                    missionSubTab === 'daily'
                      ? 'bg-amber-500 text-zinc-950 border-amber-400'
                      : 'bg-zinc-900 text-zinc-300 border-zinc-800'
                  }`}
                >
                  Daily Missions
                </button>
                <button
                  type="button"
                  onClick={() => setMissionSubTab('battlepass')}
                  className={`px-4 py-2 text-xs font-bold uppercase cursor-pointer border ${
                    missionSubTab === 'battlepass'
                      ? 'bg-amber-500 text-zinc-950 border-amber-400'
                      : 'bg-zinc-900 text-zinc-300 border-zinc-800'
                  }`}
                >
                  Battle Pass ({progression.battlePassXp} BP XP)
                </button>
              </div>

              {missionSubTab === 'daily' ? (
                <div className="space-y-2.5">
                  {progression.missions.map((m) => {
                    const ready = m.progress >= m.target && !m.claimed;
                    return (
                      <div key={m.id} className="p-4 bg-zinc-900 border border-zinc-800 flex items-center justify-between gap-4">
                        <div className="flex-1">
                          <div className="text-sm font-bold text-white">{m.title}</div>
                          <div className="text-xs text-zinc-400 font-mono-num mt-1">
                            Progress: {m.progress} / {m.target} · Reward: {m.rewardCoins} Coins + {m.rewardXp} XP
                          </div>
                          <div className="h-1.5 bg-zinc-800 mt-2">
                            <div
                              className="h-full bg-amber-400"
                              style={{ width: `${Math.min(100, (m.progress / m.target) * 100)}%` }}
                            />
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!ready}
                          onClick={() => onClaimMission(m.id)}
                          className={`px-4 py-2 text-xs font-bold uppercase shrink-0 cursor-pointer ${
                            m.claimed
                              ? 'bg-zinc-800 text-emerald-400'
                              : ready
                                ? 'bg-amber-500 hover:bg-amber-400 text-zinc-950'
                                : 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                          }`}
                        >
                          {m.claimed ? 'Claimed' : ready ? 'Claim' : 'In Progress'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {BATTLE_PASS_TIERS.map((bp) => {
                    const unlocked = progression.battlePassXp >= bp.xpRequired;
                    const claimed = progression.claimedBpTiers.includes(bp.tier);
                    return (
                      <div key={bp.tier} className="p-4 bg-zinc-900 border border-zinc-800 flex items-center justify-between">
                        <div>
                          <div className="text-sm font-bold text-white">Tier {bp.tier} · {bp.rewardLabel}</div>
                          <div className="text-xs text-zinc-400 font-mono-num">
                            Requires {bp.xpRequired} BP XP ({Math.min(progression.battlePassXp, bp.xpRequired)}/{bp.xpRequired})
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!unlocked || claimed}
                          onClick={() => onClaimBpTier(bp.tier)}
                          className={`px-4 py-2 text-xs font-bold uppercase cursor-pointer ${
                            claimed
                              ? 'bg-zinc-800 text-emerald-400'
                              : unlocked
                                ? 'bg-amber-500 hover:bg-amber-400 text-zinc-950'
                                : 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                          }`}
                        >
                          {claimed ? 'Claimed' : unlocked ? 'Claim Tier' : 'Locked'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* PROFILE & ACHIEVEMENTS */}
          {activeMenu === 'profile' && (
            <div className="space-y-5">
              <div className="bg-zinc-900 border border-zinc-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <label htmlFor="callsign-input" className="block text-xs text-zinc-400 mb-1">
                    Operative Callsign
                  </label>
                  <input
                    id="callsign-input"
                    type="text"
                    maxLength={16}
                    value={progression.callsign}
                    onChange={(e) => onUpdateCallsign(e.target.value.toUpperCase())}
                    className="px-3 py-1.5 bg-zinc-950 border border-zinc-700 text-sm font-bold text-white uppercase"
                  />
                </div>
                <div className="text-right font-mono-num">
                  <div className="text-sm font-bold text-amber-400">
                    LEVEL {progression.level} · {progression.rankTier.toUpperCase()} ({progression.rp} RP)
                  </div>
                  <div className="text-xs text-zinc-400">
                    XP {progression.xp} / {xpForLevel(progression.level)} · MVP Awards: {progression.mvpCount}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-num">
                {[
                  { label: 'Matches', val: progression.stats.matchesPlayed },
                  { label: 'Wins', val: progression.stats.totalWins },
                  { label: 'Eliminations', val: progression.stats.totalKills },
                  { label: 'Headshots', val: progression.stats.totalHeadshots },
                ].map((s) => (
                  <div key={s.label} className="bg-zinc-900 border border-zinc-800 p-3">
                    <div className="text-xs text-zinc-400 font-sans">{s.label}</div>
                    <div className="text-2xl font-bold text-white mt-0.5">{s.val}</div>
                  </div>
                ))}
              </div>

              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                  Achievements
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {ACHIEVEMENTS.map((ach) => {
                    const prog = getAchievementProgress(progression, ach.statKey);
                    const claimed = progression.claimedAchievements.includes(ach.id);
                    const ready = prog >= ach.target && !claimed;
                    return (
                      <div key={ach.id} className="p-3.5 bg-zinc-900 border border-zinc-800 flex items-center justify-between gap-3">
                        <div>
                          <div className="text-sm font-bold text-white">{ach.title}</div>
                          <div className="text-xs text-zinc-400">{ach.description}</div>
                          <div className="text-xs font-mono-num text-amber-400 mt-1">
                            {Math.min(prog, ach.target)}/{ach.target} · +{ach.rewardCoins} Coins
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={!ready}
                          onClick={() => onClaimAchievement(ach.id)}
                          className={`px-3 py-1.5 text-xs font-bold uppercase cursor-pointer ${
                            claimed
                              ? 'bg-zinc-800 text-emerald-400'
                              : ready
                                ? 'bg-amber-500 text-zinc-950'
                                : 'bg-zinc-800 text-zinc-500 cursor-not-allowed'
                          }`}
                        >
                          {claimed ? 'Done' : ready ? 'Claim' : 'Locked'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* LEADERBOARD */}
          {activeMenu === 'leaderboard' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="text-xs uppercase text-zinc-500 border-b border-zinc-800">
                    <th className="py-2 pr-3">Rank</th>
                    <th className="py-2 px-3">Operative</th>
                    <th className="py-2 px-3 text-right">RP</th>
                    <th className="py-2 px-3 text-right">Level</th>
                    <th className="py-2 px-3 text-right">Kills</th>
                    <th className="py-2 px-3 text-right">Wins</th>
                    <th className="py-2 pl-3 text-right">Career Score</th>
                  </tr>
                </thead>
                <tbody>
                  {progression.leaderboard.map((row, idx) => (
                    <tr
                      key={`${row.name}-${idx}`}
                      className={`border-b border-zinc-900 font-mono-num ${
                        row.isPlayer ? 'bg-amber-500/15 text-amber-300 font-bold' : 'text-zinc-200'
                      }`}
                    >
                      <td className="py-2.5 pr-3">#{idx + 1}</td>
                      <td className="py-2.5 px-3 font-sans">{row.name}</td>
                      <td className="py-2.5 px-3 text-right text-sky-400">{row.rp ?? 1000}</td>
                      <td className="py-2.5 px-3 text-right">{row.level}</td>
                      <td className="py-2.5 px-3 text-right">{row.kills}</td>
                      <td className="py-2.5 px-3 text-right">{row.wins}</td>
                      <td className="py-2.5 pl-3 text-right">{row.score}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* SETTINGS */}
          {activeMenu === 'settings' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="space-y-4 bg-zinc-900 border border-zinc-800 p-4">
                <div>
                  <div className="text-xs font-semibold uppercase text-zinc-400 mb-2">Graphics Quality</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(['low', 'medium', 'high', 'ultra'] as GraphicsQuality[]).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => onUpdateSettings({ ...settings, quality: q })}
                        className={`py-2 text-xs font-bold uppercase border cursor-pointer ${
                          settings.quality === q
                            ? 'bg-amber-500 text-zinc-950 border-amber-400'
                            : 'bg-zinc-950 text-zinc-300 border-zinc-800'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-zinc-400">Field of View (FOV)</span>
                    <span className="font-mono-num text-white">{settings.fov}°</span>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={105}
                    value={settings.fov}
                    onChange={(e) => onUpdateSettings({ ...settings, fov: Number(e.target.value) })}
                    className="w-full accent-amber-500"
                  />
                </div>

                <div>
                  <div className="text-xs font-semibold uppercase text-zinc-400 mb-2">Default Camera Perspective</div>
                  <div className="grid grid-cols-2 gap-2">
                    {(['fps', 'tps'] as const).map((cm) => (
                      <button
                        key={cm}
                        type="button"
                        onClick={() => onUpdateSettings({ ...settings, cameraMode: cm })}
                        className={`py-2 text-xs font-bold uppercase border cursor-pointer ${
                          settings.cameraMode === cm
                            ? 'bg-sky-500 text-zinc-950 border-sky-400'
                            : 'bg-zinc-950 text-zinc-300 border-zinc-800'
                        }`}
                      >
                        {cm === 'fps' ? 'First Person (FPS)' : 'Third Person (TPS)'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-4 bg-zinc-900 border border-zinc-800 p-4">
                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-zinc-400">Mouse Sensitivity</span>
                    <span className="font-mono-num text-white">{settings.sensitivity.toFixed(1)}x</span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={2.5}
                    step={0.1}
                    value={settings.sensitivity}
                    onChange={(e) => onUpdateSettings({ ...settings, sensitivity: Number(e.target.value) })}
                    className="w-full accent-amber-500"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-zinc-400">Music Volume</span>
                    <span className="font-mono-num text-white">{Math.round(settings.musicVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.musicVolume}
                    onChange={(e) => onUpdateSettings({ ...settings, musicVolume: Number(e.target.value) })}
                    className="w-full accent-amber-500"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="text-zinc-400">SFX Volume</span>
                    <span className="font-mono-num text-white">{Math.round(settings.sfxVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={settings.sfxVolume}
                    onChange={(e) => onUpdateSettings({ ...settings, sfxVolume: Number(e.target.value) })}
                    className="w-full accent-amber-500"
                  />
                </div>

                <div className="flex items-center justify-between pt-2 gap-3">
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, touchControls: !settings.touchControls })}
                    className={`flex-1 py-2 text-xs font-bold uppercase border cursor-pointer ${
                      settings.touchControls
                        ? 'bg-amber-500 text-zinc-950 border-amber-400'
                        : 'bg-zinc-950 text-zinc-300 border-zinc-800'
                    }`}
                  >
                    Touch Controls: {settings.touchControls ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    className="px-4 py-2 bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold uppercase text-white flex items-center gap-1.5 cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                    <span>Fullscreen</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
