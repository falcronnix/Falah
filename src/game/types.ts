export type GameState = 'title' | 'playing' | 'paused' | 'gameover';

export type WeaponId =
  | 'assault_rifle'
  | 'ak_rifle'
  | 'sniper'
  | 'shotgun'
  | 'smg'
  | 'pistol'
  | 'lmg'
  | 'grenade'
  | 'smoke_grenade'
  | 'flashbang'
  | 'combat_knife'
  | 'katana';

export type WeaponSlotCategory = 'primary' | 'secondary' | 'tactical' | 'melee';

export type AttachmentSlot = 'scope' | 'silencer' | 'grip' | 'muzzle' | 'magazine';
export type AttachmentId =
  | 'none'
  | 'holo_sight'
  | 'acog_4x'
  | 'tactical_silencer'
  | 'angled_grip'
  | 'vertical_grip'
  | 'compensator'
  | 'extended_mag';

export interface AttachmentDef {
  id: AttachmentId;
  slot: AttachmentSlot;
  name: string;
  description: string;
  price: number;
  damageMult?: number;
  recoilMult?: number;
  spreadMult?: number;
  magBonus?: number;
  adsFovDelta?: number;
  silenced?: boolean;
  rangeMult?: number;
}

export interface WeaponGunsmithConfig {
  scope: AttachmentId;
  silencer: AttachmentId;
  grip: AttachmentId;
  muzzle: AttachmentId;
  magazine: AttachmentId;
  skinHex: string;
  upgradeLevel: number; // 1..5
}

export interface WeaponDef {
  id: WeaponId;
  name: string;
  code: string;
  category: WeaponSlotCategory;
  role: string;
  damage: number;
  headshotMult: number;
  fireRateRpm: number;
  recoil: number;
  spread: number;
  adsSpreadMult: number;
  magSize: number;
  reserveAmmo: number;
  reloadTime: number;
  range: number;
  pellets: number;
  isAutomatic: boolean;
  isProjectile: boolean;
  isMelee?: boolean;
  tacticalEffect?: 'frag' | 'smoke' | 'flash';
  explosionRadius?: number;
  penetrationPower?: number; // 0..1
  adsFov: number;
  moveSpeedMult: number;
  unlockCost: number;
  accentHex: string;
}

export type MapId =
  | 'tropical_island'
  | 'modern_city'
  | 'military_base'
  | 'desert_arena'
  | 'snow_outpost'
  | 'cyber_metro'
  | 'emerald_forest'
  | 'harbor_port';

export type WeatherType = 'clear' | 'rain' | 'storm' | 'fog';
export type TimeOfDay = 'auto' | 'day' | 'dusk' | 'night';

export interface MapDef {
  id: MapId;
  name: string;
  subtitle: string;
  climate: string;
  arenaRadius: number;
  skyTop: number;
  skyBottom: number;
  fogColor: number;
  fogDensity: number;
  sunColor: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  groundColor: string;
  accentColor: string;
  defaultWeather: WeatherType;
}

export type GameModeId =
  | 'tdm'
  | 'ffa'
  | 'battle_royale'
  | 'zombie_survival'
  | 'training';

export interface GameModeDef {
  id: GameModeId;
  name: string;
  shortName: string;
  description: string;
  winRule: string;
  targetKills: number;
  durationSec: number;
  botCount: number;
  hasTeams: boolean;
  allowRespawn: boolean;
}

export type MultiplayerModeId = 'mp_solo' | 'mp_duo' | 'mp_squad' | 'mp_tdm' | 'mp_custom';
export type AnyModeId = GameModeId | MultiplayerModeId;
export type TeamColor = 'blue' | 'red';
export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting' | 'lost';

export interface MultiplayerModeDef {
  id: MultiplayerModeId;
  name: string;
  shortName: string;
  description: string;
  hasTeams: boolean;
  teamSize: number;
  maxPlayers: number;
  allowRespawn: boolean;
  allowRevive: boolean;
  targetKills: number;
  durationSec: number;
}

export interface AuthUser {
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
}

export interface DbFriend {
  id: string;
  playerCode: string;
  callsign: string;
  level: number;
  wins: number;
  kills: number;
  presence: 'online' | 'in-lobby' | 'in-match' | 'offline';
}

export interface RoomInvite {
  id: string;
  roomId: string;
  roomCode: string;
  roomName: string;
  mapId: MapId;
  modeId: MultiplayerModeId;
  hasPassword: boolean;
  fromCallsign: string;
  fromPlayerCode: string;
}

export interface RemoteMarker3D {
  id: string;
  label: string;
  screenX: number; // 0..1 viewport
  screenY: number; // 0..1 viewport
  team: TeamColor;
  isTeammate: boolean;
  hp: number;
  maxHp: number;
  downed: boolean;
  distMeters: number;
}

export interface PingMarkerHud {
  id: string;
  label: string;
  senderCallsign: string;
  screenX: number;
  screenY: number;
  onScreen: boolean;
  x: number;
  z: number;
  distMeters: number;
}

export interface TeammateHudStatus {
  id: string;
  callsign: string;
  hp: number;
  maxHp: number;
  alive: boolean;
  downed: boolean;
  bleedoutTimer: number;
  connected: boolean;
}

export type CharacterId =
  | 'vanguard'
  | 'spectre'
  | 'titan'
  | 'nomad'
  | 'valkyrie'
  | 'phantom'
  | 'pyro'
  | 'medic'
  | 'cipher'
  | 'ronin';

export type AccessoryId = 'none' | 'visor' | 'beret' | 'helmet' | 'exopack' | 'hood';

export type HeroSkillEffect =
  | 'recon_scan'
  | 'tactical_dash'
  | 'aegis_shield'
  | 'med_stim'
  | 'overdrive'
  | 'cloak'
  | 'incendiary_wave'
  | 'emp_pulse'
  | 'blade_fury'
  | 'smoke_screen';

export interface HeroSkillDef {
  id: HeroSkillEffect;
  name: string;
  description: string;
  cooldownSec: number;
  durationSec: number;
  colorHex: string;
}

export interface CharacterDef {
  id: CharacterId;
  name: string;
  callsign: string;
  role: string;
  bio: string;
  baseArmor: number;
  speedBonus: number;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  defaultAccessory: AccessoryId;
  unlockCost: number;
  skill: HeroSkillDef;
}

export interface CharacterCustomization {
  selectedCharacter: CharacterId;
  skinColorByChar: Record<CharacterId, string>;
  accentColorByChar: Record<CharacterId, string>;
  accessoryByChar: Record<CharacterId, AccessoryId>;
}

export type VehicleType = 'jeep' | 'sports_car' | 'motorcycle' | 'tank' | 'helicopter';

export interface VehicleDef {
  type: VehicleType;
  name: string;
  maxHp: number;
  maxSpeed: number;
  accel: number;
  turnSpeed: number;
  isAir?: boolean;
  hasCannon?: boolean;
  cannonDamage?: number;
  cannonCooldown?: number;
  seatHeight: number;
  radius: number;
  accentHex: string;
}

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';
export type CameraMode = 'fps' | 'tps';

export interface GameSettings {
  quality: GraphicsQuality;
  sensitivity: number;
  musicVolume: number;
  sfxVolume: number;
  muted: boolean;
  fov: number;
  cameraMode: CameraMode;
  touchControls: boolean;
  weather: WeatherType;
  timeOfDay: TimeOfDay;
}

export interface WeaponSlotState {
  weaponId: WeaponId;
  mag: number;
  reserve: number;
}

export interface KillFeedEntry {
  id: number;
  killer: string;
  victim: string;
  weaponName: string;
  headshot: boolean;
  killerTeam: 'ally' | 'enemy' | 'neutral';
  time: number;
}

export interface ScoreboardRow {
  id: string;
  name: string;
  team: 'ally' | 'enemy';
  kills: number;
  deaths: number;
  score: number;
  alive: boolean;
  isPlayer: boolean;
}

export interface MinimapActor {
  x: number;
  z: number;
  team: 'ally' | 'enemy' | 'loot' | 'vehicle' | 'airdrop';
  alive: boolean;
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  isDead: boolean;
  respawnTimer: number;
  activeSlot: number;
  slots: WeaponSlotState[];
  isReloading: boolean;
  reloadProgress: number;
  isAiming: boolean;
  isCrouching: boolean;
  isSprinting: boolean;
  nearbyPickup: { id: string; weaponId: WeaponId; label: string } | null;
  nearbyDoorPrompt: string | null;
  nearbyVehiclePrompt: string | null;
  activeVehicle: {
    type: VehicleType;
    name: string;
    hp: number;
    maxHp: number;
    speedKmh: number;
    hasCannon: boolean;
  } | null;
  isParachuting: boolean;
  parachuteAltitude: number;
  canDropFromPlane: boolean;
  skillName: string;
  skillCooldown: number;
  skillMaxCooldown: number;
  skillActiveTimer: number;
  flashbangIntensity: number;
  airdropAlert: string | null;
  weatherLabel: string;
  timeOfDayLabel: string;
  killReplayActive: boolean;
  playerScore: number;
  playerKills: number;
  playerDeaths: number;
  allyScore: number;
  enemyScore: number;
  timeRemaining: number;
  aliveCount: number;
  totalCombatants: number;
  waveNumber: number;
  brZoneRadius: number;
  brZoneCenter: { x: number; z: number };
  inZoneDanger: boolean;
  headingDeg: number;
  playerPos: { x: number; z: number };
  arenaRadius: number;
  minimapActors: MinimapActor[];
  killFeed: KillFeedEntry[];
  scoreboard: ScoreboardRow[];
  hitMarker: 'none' | 'body' | 'head';
  damageFlash: number;
  pointerLocked: boolean;
  cameraMode: CameraMode;
  fps: number;
  // Online Multiplayer HUD fields
  isMultiplayer: boolean;
  mpModeId?: MultiplayerModeId;
  roomCode: string | null;
  connectionStatus: ConnectionStatus;
  pingMs: number;
  myTeam: TeamColor | null;
  isDowned: boolean;
  bleedoutTimer: number;
  revivePrompt: string | null;
  blueScore: number;
  redScore: number;
  teammates: TeammateHudStatus[];
  remoteMarkers: RemoteMarker3D[];
  pingMarkers: PingMarkerHud[];
}

export type RankTier = 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond' | 'Master';

export interface MatchHistoryRecord {
  id: string;
  timestamp: number;
  modeId: AnyModeId;
  mapId: MapId;
  victory: boolean;
  ranked: boolean;
  rpDelta: number;
  kills: number;
  deaths: number;
  score: number;
  mvpName: string;
}

export interface MatchOutcome {
  victory: boolean;
  modeId: AnyModeId;
  mapId: MapId;
  ranked: boolean;
  rpDelta: number;
  mvpName: string;
  isPlayerMvp: boolean;
  reason: string;
  kills: number;
  deaths: number;
  headshots: number;
  damageDealt: number;
  score: number;
  waveReached: number;
  placement: number;
  durationSec: number;
  xpEarned: number;
  coinsEarned: number;
  isMultiplayer?: boolean;
  scoreboard?: ScoreboardRow[];
}

export interface DailyMission {
  id: string;
  title: string;
  target: number;
  progress: number;
  rewardCoins: number;
  rewardXp: number;
  claimed: boolean;
  type: 'kills' | 'headshots' | 'matches' | 'wins' | 'damage';
}

export interface AchievementDef {
  id: string;
  title: string;
  description: string;
  target: number;
  statKey: 'totalKills' | 'totalHeadshots' | 'totalWins' | 'matchesPlayed' | 'level';
  rewardCoins: number;
}

export interface ShopItem {
  id: string;
  name: string;
  type: 'weapon' | 'character' | 'skin' | 'attachment';
  refId: string;
  colorHex?: string;
  price: number;
  description: string;
}

export interface FriendEntry {
  id: string;
  callsign: string;
  rank: RankTier;
  status: 'online' | 'in-match' | 'offline';
  inParty: boolean;
}

export interface ClanInfo {
  name: string;
  tag: string;
  level: number;
  points: number;
  members: Array<{ callsign: string; role: 'Commander' | 'Officer' | 'Member'; rp: number }>;
}

export interface TournamentMatch {
  id: string;
  round: 'Quarterfinal' | 'Semifinal' | 'Grand Final';
  opponent: string;
  mapId: MapId;
  modeId: GameModeId;
  rewardCoins: number;
  status: 'ready' | 'won' | 'locked';
}

export interface PlayerProgression {
  callsign: string;
  xp: number;
  level: number;
  coins: number;
  rp: number;
  rankTier: RankTier;
  mvpCount: number;
  battlePassXp: number;
  claimedBpTiers: number[];
  unlockedWeapons: WeaponId[];
  unlockedCharacters: CharacterId[];
  unlockedSkins: string[];
  unlockedAttachments: AttachmentId[];
  gunsmith: Record<WeaponId, WeaponGunsmithConfig>;
  loadout: [WeaponId, WeaponId, WeaponId, WeaponId];
  customization: CharacterCustomization;
  stats: {
    matchesPlayed: number;
    totalWins: number;
    totalKills: number;
    totalDeaths: number;
    totalHeadshots: number;
    totalDamage: number;
    bestScore: number;
  };
  matchHistory: MatchHistoryRecord[];
  friends: FriendEntry[];
  clan: ClanInfo | null;
  tournament: TournamentMatch[];
  missions: DailyMission[];
  claimedAchievements: string[];
  leaderboard: Array<{
    name: string;
    level: number;
    rp: number;
    kills: number;
    wins: number;
    score: number;
    isPlayer?: boolean;
  }>;
}
