export interface ServerWeaponSpec {
  id: string;
  name: string;
  damage: number;
  headshotMult: number;
  fireRateRpm: number;
  range: number;
  pellets: number;
  isProjectile: boolean;
  isMelee: boolean;
  explosionRadius?: number;
}

export const SERVER_WEAPONS: Record<string, ServerWeaponSpec> = {
  assault_rifle: { id: 'assault_rifle', name: 'M4A1 Phantom', damage: 24, headshotMult: 1.85, fireRateRpm: 650, range: 140, pellets: 1, isProjectile: false, isMelee: false },
  ak_rifle: { id: 'ak_rifle', name: 'AK-47 Vanguard', damage: 31, headshotMult: 2.0, fireRateRpm: 540, range: 135, pellets: 1, isProjectile: false, isMelee: false },
  sniper: { id: 'sniper', name: 'AWM Spectre', damage: 88, headshotMult: 2.4, fireRateRpm: 52, range: 240, pellets: 1, isProjectile: false, isMelee: false },
  shotgun: { id: 'shotgun', name: 'Breacher M12', damage: 16, headshotMult: 1.5, fireRateRpm: 95, range: 42, pellets: 8, isProjectile: false, isMelee: false },
  smg: { id: 'smg', name: 'MP9 Vector', damage: 17, headshotMult: 1.65, fireRateRpm: 880, range: 85, pellets: 1, isProjectile: false, isMelee: false },
  pistol: { id: 'pistol', name: 'P250 Tactical', damage: 22, headshotMult: 1.9, fireRateRpm: 360, range: 95, pellets: 1, isProjectile: false, isMelee: false },
  lmg: { id: 'lmg', name: 'M249 Vulcan', damage: 22, headshotMult: 1.75, fireRateRpm: 720, range: 130, pellets: 1, isProjectile: false, isMelee: false },
  grenade: { id: 'grenade', name: 'Frag Grenade M67', damage: 115, headshotMult: 1.0, fireRateRpm: 60, range: 45, pellets: 1, isProjectile: true, isMelee: false, explosionRadius: 9.5 },
  smoke_grenade: { id: 'smoke_grenade', name: 'M18 Smoke Screen', damage: 0, headshotMult: 1.0, fireRateRpm: 65, range: 42, pellets: 1, isProjectile: true, isMelee: false, explosionRadius: 8.5 },
  flashbang: { id: 'flashbang', name: 'M84 Stun Flashbang', damage: 18, headshotMult: 1.0, fireRateRpm: 75, range: 42, pellets: 1, isProjectile: true, isMelee: false, explosionRadius: 11.5 },
  combat_knife: { id: 'combat_knife', name: 'Karambit Talon', damage: 65, headshotMult: 1.4, fireRateRpm: 140, range: 3.4, pellets: 1, isProjectile: false, isMelee: true },
  katana: { id: 'katana', name: 'Cyber Katana', damage: 95, headshotMult: 1.55, fireRateRpm: 105, range: 4.4, pellets: 1, isProjectile: false, isMelee: true },
};

export interface ServerMpModeSpec {
  id: string;
  name: string;
  hasTeams: boolean;
  teamSize: number;
  maxPlayers: number;
  allowRespawn: boolean;
  allowRevive: boolean;
  targetKills: number;
  durationSec: number;
}

export const SERVER_MP_MODES: Record<string, ServerMpModeSpec> = {
  mp_solo: {
    id: 'mp_solo',
    name: 'Solo Deathmatch',
    hasTeams: false,
    teamSize: 1,
    maxPlayers: 12,
    allowRespawn: true,
    allowRevive: false,
    targetKills: 15,
    durationSec: 240,
  },
  mp_duo: {
    id: 'mp_duo',
    name: 'Duo Tactical (2v2+)',
    hasTeams: true,
    teamSize: 2,
    maxPlayers: 12,
    allowRespawn: false,
    allowRevive: true,
    targetKills: 12,
    durationSec: 240,
  },
  mp_squad: {
    id: 'mp_squad',
    name: 'Squad Elimination (4v4+)',
    hasTeams: true,
    teamSize: 4,
    maxPlayers: 16,
    allowRespawn: false,
    allowRevive: true,
    targetKills: 20,
    durationSec: 300,
  },
  mp_tdm: {
    id: 'mp_tdm',
    name: 'Team Deathmatch 5v5',
    hasTeams: true,
    teamSize: 5,
    maxPlayers: 10,
    allowRespawn: true,
    allowRevive: false,
    targetKills: 25,
    durationSec: 240,
  },
  mp_custom: {
    id: 'mp_custom',
    name: 'Custom Match',
    hasTeams: true,
    teamSize: 10,
    maxPlayers: 20,
    allowRespawn: true,
    allowRevive: false,
    targetKills: 25,
    durationSec: 300,
  },
};

export const VALID_MAP_IDS = new Set([
  'tropical_island',
  'modern_city',
  'military_base',
  'desert_arena',
  'snow_outpost',
  'cyber_metro',
  'emerald_forest',
  'harbor_port',
]);

export const MAP_SPAWN_RINGS: Array<{ x: number; z: number; yaw: number }> = [
  { x: 0, z: 28, yaw: 0 },
  { x: 0, z: -28, yaw: Math.PI },
  { x: 24, z: 18, yaw: Math.PI * 0.35 },
  { x: -24, z: -18, yaw: -Math.PI * 0.65 },
  { x: -24, z: 18, yaw: -Math.PI * 0.35 },
  { x: 24, z: -18, yaw: Math.PI * 0.65 },
  { x: 16, z: 32, yaw: 0.25 },
  { x: -16, z: -32, yaw: Math.PI + 0.25 },
  { x: -32, z: 4, yaw: -Math.PI / 2 },
  { x: 32, z: -4, yaw: Math.PI / 2 },
];
