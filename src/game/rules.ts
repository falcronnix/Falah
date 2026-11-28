import { ACHIEVEMENTS, ATTACHMENTS, GAME_MODES, WEAPONS } from './catalog';
import {
  GameModeId,
  MatchOutcome,
  PlayerProgression,
  RankTier,
  ScoreboardRow,
  WeaponGunsmithConfig,
  WeaponId,
  WeaponSlotState,
} from './types';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  tag?: string;
  penetrable?: boolean;
  disabled?: boolean;
}

export interface DamageResult {
  hpAfter: number;
  armorAfter: number;
  hpDamage: number;
  armorDamage: number;
  killed: boolean;
}

export interface EffectiveWeaponStats {
  damage: number;
  recoil: number;
  spread: number;
  magSize: number;
  range: number;
  adsFov: number;
  silenced: boolean;
  penetrationPower: number;
}

export function computeEffectiveWeaponStats(
  weaponId: WeaponId,
  gunsmith?: WeaponGunsmithConfig,
): EffectiveWeaponStats {
  const base = WEAPONS[weaponId];
  const cfg = gunsmith;
  const upgradeLv = cfg ? Math.max(1, Math.min(5, cfg.upgradeLevel)) : 1;
  const upgradeDamageMult = 1 + (upgradeLv - 1) * 0.05;
  const upgradeRecoilMult = 1 - (upgradeLv - 1) * 0.03;

  let damageMult = upgradeDamageMult;
  let recoilMult = upgradeRecoilMult;
  let spreadMult = 1;
  let magBonus = 0;
  let rangeMult = 1;
  let adsFovDelta = 0;
  let silenced = false;

  if (cfg) {
    const parts = [cfg.scope, cfg.silencer, cfg.grip, cfg.muzzle, cfg.magazine];
    for (const partId of parts) {
      const att = ATTACHMENTS[partId];
      if (!att) continue;
      if (att.damageMult) damageMult *= att.damageMult;
      if (att.recoilMult) recoilMult *= att.recoilMult;
      if (att.spreadMult) spreadMult *= att.spreadMult;
      if (att.magBonus) magBonus += att.magBonus;
      if (att.rangeMult) rangeMult *= att.rangeMult;
      if (att.adsFovDelta) adsFovDelta += att.adsFovDelta;
      if (att.silenced) silenced = true;
    }
  }

  return {
    damage: Math.round(base.damage * damageMult),
    recoil: Math.max(0.004, base.recoil * recoilMult),
    spread: Math.max(0, base.spread * spreadMult),
    magSize: Math.max(1, Math.round(base.magSize * (1 + magBonus))),
    range: Math.round(base.range * rangeMult),
    adsFov: Math.max(16, base.adsFov + adsFovDelta),
    silenced,
    penetrationPower: base.penetrationPower ?? 0.5,
  };
}

export function calculateDamage(
  baseDamage: number,
  headshot: boolean,
  headshotMult: number,
  distance: number,
  maxRange: number,
  currentHp: number,
  currentArmor: number,
): DamageResult {
  const falloff =
    distance <= maxRange * 0.45
      ? 1
      : Math.max(0.45, 1 - ((distance - maxRange * 0.45) / (maxRange * 0.65)) * 0.55);

  const rawDamage = Math.round(baseDamage * (headshot ? headshotMult : 1) * falloff);
  // Armor absorbs 55% of incoming damage until depleted
  const armorAbsorb = Math.min(currentArmor, Math.round(rawDamage * 0.55));
  const hpDamage = Math.max(1, rawDamage - armorAbsorb);
  const armorAfter = Math.max(0, currentArmor - armorAbsorb);
  const hpAfter = Math.max(0, currentHp - hpDamage);

  return {
    hpAfter,
    armorAfter,
    hpDamage,
    armorDamage: armorAbsorb,
    killed: hpAfter <= 0,
  };
}

export function calculatePenetrationDamage(
  rawDamage: number,
  penetrationPower: number,
  surfacesPenetrated: number,
): number {
  if (surfacesPenetrated <= 0) return rawDamage;
  const factor = Math.pow(Math.max(0.25, Math.min(0.85, penetrationPower * 0.8)), surfacesPenetrated);
  return Math.max(1, Math.round(rawDamage * factor));
}

export function calculateVehicleDamage(
  vehicleHp: number,
  incomingDamage: number,
): { hpAfter: number; destroyed: boolean } {
  const hpAfter = Math.max(0, vehicleHp - Math.max(1, Math.round(incomingDamage)));
  return { hpAfter, destroyed: hpAfter <= 0 };
}

export function calculateExplosionDamage(
  maxDamage: number,
  radius: number,
  distance: number,
): number {
  if (distance >= radius) return 0;
  const ratio = 1 - distance / radius;
  return Math.round(maxDamage * Math.pow(ratio, 0.85));
}

export function performReload(
  slot: WeaponSlotState,
  gunsmith?: WeaponGunsmithConfig,
): WeaponSlotState {
  const stats = computeEffectiveWeaponStats(slot.weaponId, gunsmith);
  const needed = Math.max(0, stats.magSize - slot.mag);
  if (needed === 0 || slot.reserve <= 0) {
    return slot;
  }
  const transfer = Math.min(needed, slot.reserve);
  return {
    ...slot,
    mag: slot.mag + transfer,
    reserve: slot.reserve - transfer,
  };
}

export function createWeaponSlotState(
  weaponId: WeaponId,
  gunsmith?: WeaponGunsmithConfig,
): WeaponSlotState {
  const def = WEAPONS[weaponId];
  const stats = computeEffectiveWeaponStats(weaponId, gunsmith);
  return {
    weaponId,
    mag: stats.magSize,
    reserve: def.reserveAmmo,
  };
}

export function swapGroundWeapon(
  slots: WeaponSlotState[],
  activeSlotIndex: number,
  groundWeaponId: WeaponId,
): { nextSlots: WeaponSlotState[]; droppedWeaponId: WeaponId; nextActiveIndex: number } {
  const groundDef = WEAPONS[groundWeaponId];
  const nextSlots = slots.map((s) => ({ ...s }));
  const existingIdx = nextSlots.findIndex((s) => s.weaponId === groundWeaponId);
  if (existingIdx !== -1) {
    nextSlots[existingIdx].reserve += Math.ceil(groundDef.magSize * 1.5);
    return {
      nextSlots,
      droppedWeaponId: groundWeaponId,
      nextActiveIndex: existingIdx,
    };
  }

  let replaceIdx = activeSlotIndex;
  if (groundDef.category === 'secondary') {
    replaceIdx = Math.min(2, nextSlots.length - 1);
  } else if (groundDef.category === 'tactical' || groundDef.category === 'melee') {
    replaceIdx = Math.min(3, nextSlots.length - 1);
  } else if (activeSlotIndex >= 2) {
    replaceIdx = 0;
  }

  const droppedWeaponId = nextSlots[replaceIdx].weaponId;
  nextSlots[replaceIdx] = createWeaponSlotState(groundWeaponId);
  return {
    nextSlots,
    droppedWeaponId,
    nextActiveIndex: replaceIdx,
  };
}

export function resolveCylinderBoxCollision(
  x: number,
  y: number,
  z: number,
  radius: number,
  height: number,
  colliders: BoxCollider[],
): { x: number; y: number; z: number; grounded: boolean } {
  let outX = x;
  let outY = y;
  let outZ = z;
  let grounded = false;

  for (let i = 0; i < colliders.length; i++) {
    const b = colliders[i];
    if (b.disabled) continue;
    // Vertical overlap check
    if (outY + height <= b.minY + 0.01 || outY >= b.maxY - 0.01) {
      continue;
    }

    const closestX = Math.max(b.minX, Math.min(outX, b.maxX));
    const closestZ = Math.max(b.minZ, Math.min(outZ, b.maxZ));
    const dx = outX - closestX;
    const dz = outZ - closestZ;
    const distSq = dx * dx + dz * dz;

    if (distSq < radius * radius) {
      // Allow smooth step-up onto low curbs/platforms (<= 0.55m above feet)
      if (b.maxY - outY <= 0.55 && b.maxY > outY) {
        outY = b.maxY;
        grounded = true;
        continue;
      }

      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        const push = radius - dist;
        outX += (dx / dist) * push;
        outZ += (dz / dist) * push;
      } else {
        // Inside AABB: push along shallowest horizontal axis
        const penLeft = Math.abs(outX - b.minX);
        const penRight = Math.abs(b.maxX - outX);
        const penFront = Math.abs(outZ - b.minZ);
        const penBack = Math.abs(b.maxZ - outZ);
        const minPen = Math.min(penLeft, penRight, penFront, penBack);
        if (minPen === penLeft) outX = b.minX - radius;
        else if (minPen === penRight) outX = b.maxX + radius;
        else if (minPen === penFront) outZ = b.minZ - radius;
        else outZ = b.maxZ + radius;
      }
    }
  }

  return { x: outX, y: outY, z: outZ, grounded };
}

export function rayIntersectsBox(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  box: BoxCollider,
  maxDist: number,
): number | null {
  if (box.disabled) return null;
  let tmin = 0;
  let tmax = maxDist;

  const invDx = Math.abs(dx) > 1e-6 ? 1 / dx : 1e9;
  let t1 = (box.minX - ox) * invDx;
  let t2 = (box.maxX - ox) * invDx;
  if (t1 > t2) [t1, t2] = [t2, t1];
  tmin = Math.max(tmin, t1);
  tmax = Math.min(tmax, t2);
  if (tmin > tmax) return null;

  const invDy = Math.abs(dy) > 1e-6 ? 1 / dy : 1e9;
  t1 = (box.minY - oy) * invDy;
  t2 = (box.maxY - oy) * invDy;
  if (t1 > t2) [t1, t2] = [t2, t1];
  tmin = Math.max(tmin, t1);
  tmax = Math.min(tmax, t2);
  if (tmin > tmax) return null;

  const invDz = Math.abs(dz) > 1e-6 ? 1 / dz : 1e9;
  t1 = (box.minZ - oz) * invDz;
  t2 = (box.maxZ - oz) * invDz;
  if (t1 > t2) [t1, t2] = [t2, t1];
  tmin = Math.max(tmin, t1);
  tmax = Math.min(tmax, t2);
  if (tmin > tmax) return null;

  return tmin >= 0 && tmin <= maxDist ? tmin : null;
}

export function computeBattleRoyaleZoneRadius(
  elapsedSec: number,
  initialRadius: number,
  minRadius = 10,
): number {
  if (elapsedSec <= 18) return initialRadius;
  const shrinkProgress = Math.min(1, (elapsedSec - 18) / 145);
  return initialRadius - (initialRadius - minRadius) * shrinkProgress;
}

export function evaluateMatchState(params: {
  modeId: GameModeId;
  timeRemaining: number;
  playerKills: number;
  playerAlive: boolean;
  allyScore: number;
  enemyScore: number;
  topBotKills: number;
  aliveEnemies: number;
  waveNumber: number;
  totalZombiesRemaining: number;
}): { ended: boolean; victory: boolean; reason: string } {
  const mode = GAME_MODES[params.modeId];

  if (params.modeId === 'tdm') {
    if (params.allyScore >= mode.targetKills) {
      return { ended: true, victory: true, reason: 'Squad reached elimination target' };
    }
    if (params.enemyScore >= mode.targetKills) {
      return { ended: true, victory: false, reason: 'Hostile squad reached elimination target' };
    }
    if (params.timeRemaining <= 0) {
      return {
        ended: true,
        victory: params.allyScore >= params.enemyScore,
        reason: params.allyScore >= params.enemyScore ? 'Time expired with squad lead' : 'Time expired behind on score',
      };
    }
    return { ended: false, victory: false, reason: '' };
  }

  if (params.modeId === 'ffa') {
    if (params.playerKills >= mode.targetKills) {
      return { ended: true, victory: true, reason: 'Elimination limit reached' };
    }
    if (params.topBotKills >= mode.targetKills) {
      return { ended: true, victory: false, reason: 'Rival operative reached elimination limit' };
    }
    if (params.timeRemaining <= 0) {
      return {
        ended: true,
        victory: params.playerKills >= params.topBotKills,
        reason: params.playerKills >= params.topBotKills ? 'Top eliminations when time expired' : 'Outscored when time expired',
      };
    }
    return { ended: false, victory: false, reason: '' };
  }

  if (params.modeId === 'battle_royale') {
    if (!params.playerAlive) {
      return { ended: true, victory: false, reason: 'Eliminated in the Battle Royale' };
    }
    if (params.aliveEnemies <= 0) {
      return { ended: true, victory: true, reason: 'Last Operative Standing' };
    }
    if (params.timeRemaining <= 0) {
      return { ended: true, victory: true, reason: 'Survived until extraction' };
    }
    return { ended: false, victory: false, reason: '' };
  }

  if (params.modeId === 'zombie_survival') {
    if (!params.playerAlive) {
      return { ended: true, victory: false, reason: `Overrun on Wave ${params.waveNumber}` };
    }
    if (params.waveNumber >= 5 && params.totalZombiesRemaining <= 0) {
      return { ended: true, victory: true, reason: 'All 5 Infection Waves Cleared' };
    }
    return { ended: false, victory: false, reason: '' };
  }

  // Training mode
  if (params.playerKills >= mode.targetKills) {
    return { ended: true, victory: true, reason: 'Training drill completed' };
  }
  if (params.timeRemaining <= 0) {
    return { ended: true, victory: true, reason: 'Training session concluded' };
  }
  return { ended: false, victory: false, reason: '' };
}

export function xpForLevel(level: number): number {
  return 250 + (level - 1) * 150;
}

export function getRankTierForRp(rp: number): RankTier {
  if (rp >= 2100) return 'Master';
  if (rp >= 1750) return 'Diamond';
  if (rp >= 1400) return 'Platinum';
  if (rp >= 1100) return 'Gold';
  if (rp >= 800) return 'Silver';
  return 'Bronze';
}

export function calculateRankChange(params: {
  ranked: boolean;
  victory: boolean;
  kills: number;
  deaths: number;
  isMvp: boolean;
}): number {
  if (!params.ranked) return 0;
  const base = params.victory ? 28 : -16;
  const kdaBonus = Math.min(18, Math.max(-8, (params.kills - params.deaths) * 2));
  const mvpBonus = params.isMvp ? 10 : 0;
  return base + kdaBonus + mvpBonus;
}

export function determineMatchMvp(rows: ScoreboardRow[]): ScoreboardRow | null {
  if (rows.length === 0) return null;
  return [...rows].sort((a, b) => b.score - a.score || b.kills - a.kills)[0];
}

export function applyMatchOutcomeToProgression(
  prev: PlayerProgression,
  outcome: MatchOutcome,
): PlayerProgression {
  let xp = prev.xp + outcome.xpEarned;
  let level = prev.level;
  while (xp >= xpForLevel(level)) {
    xp -= xpForLevel(level);
    level += 1;
  }

  const missions = prev.missions.map((m) => {
    if (m.claimed) return m;
    let delta = 0;
    if (m.type === 'kills') delta = outcome.kills;
    else if (m.type === 'headshots') delta = outcome.headshots;
    else if (m.type === 'matches') delta = 1;
    else if (m.type === 'wins') delta = outcome.victory ? 1 : 0;
    else if (m.type === 'damage') delta = outcome.damageDealt;
    return {
      ...m,
      progress: Math.min(m.target, m.progress + delta),
    };
  });

  const stats = {
    matchesPlayed: prev.stats.matchesPlayed + 1,
    totalWins: prev.stats.totalWins + (outcome.victory ? 1 : 0),
    totalKills: prev.stats.totalKills + outcome.kills,
    totalDeaths: prev.stats.totalDeaths + outcome.deaths,
    totalHeadshots: prev.stats.totalHeadshots + outcome.headshots,
    totalDamage: prev.stats.totalDamage + outcome.damageDealt,
    bestScore: Math.max(prev.stats.bestScore, outcome.score),
  };

  const nextRp = Math.max(100, prev.rp + (outcome.rpDelta || 0));
  const nextRankTier = getRankTierForRp(nextRp);

  const historyEntry = {
    id: `m_${Date.now().toString(36)}`,
    timestamp: Date.now(),
    modeId: outcome.modeId,
    mapId: outcome.mapId,
    victory: outcome.victory,
    ranked: outcome.ranked,
    rpDelta: outcome.rpDelta,
    kills: outcome.kills,
    deaths: outcome.deaths,
    score: outcome.score,
    mvpName: outcome.mvpName,
  };

  const leaderboard = prev.leaderboard
    .map((entry) =>
      entry.isPlayer
        ? {
            ...entry,
            name: prev.callsign,
            level,
            rp: nextRp,
            kills: stats.totalKills,
            wins: stats.totalWins,
            score: entry.score + outcome.score,
          }
        : entry,
    )
    .sort((a, b) => b.score - a.score);

  return {
    ...prev,
    xp,
    level,
    rp: nextRp,
    rankTier: nextRankTier,
    mvpCount: prev.mvpCount + (outcome.isPlayerMvp ? 1 : 0),
    coins: prev.coins + outcome.coinsEarned,
    battlePassXp: prev.battlePassXp + Math.round(outcome.xpEarned * 0.9),
    stats,
    missions,
    matchHistory: [historyEntry, ...(prev.matchHistory || [])].slice(0, 20),
    leaderboard,
  };
}

export function getAchievementProgress(
  progression: PlayerProgression,
  statKey: (typeof ACHIEVEMENTS)[number]['statKey'],
): number {
  if (statKey === 'level') return progression.level;
  return progression.stats[statKey];
}

export function assignBalancedTeam(blueCount: number, redCount: number): 'blue' | 'red' {
  return blueCount <= redCount ? 'blue' : 'red';
}

export function clampAuthoritativeMove(params: {
  prevX: number;
  prevY: number;
  prevZ: number;
  nextX: number;
  nextY: number;
  nextZ: number;
  dtSec: number;
  maxSpeed: number;
}): { x: number; y: number; z: number; corrected: boolean } {
  const cx = Math.max(-118, Math.min(118, params.nextX));
  const cy = Math.max(-3, Math.min(62, params.nextY));
  const cz = Math.max(-118, Math.min(118, params.nextZ));
  const allowed = params.maxSpeed * Math.max(0.02, params.dtSec) + 5.0;
  const dist = Math.hypot(cx - params.prevX, cz - params.prevZ);
  if (dist > allowed) {
    return { x: params.prevX, y: params.prevY, z: params.prevZ, corrected: true };
  }
  return { x: cx, y: cy, z: cz, corrected: false };
}

export function evaluateMultiplayerWin(params: {
  hasTeams: boolean;
  targetKills: number;
  timeRemaining: number;
  blueKills: number;
  redKills: number;
  topSoloKills: number;
}): { ended: boolean; winnerTeam: 'blue' | 'red' | null } {
  if (params.hasTeams) {
    if (params.blueKills >= params.targetKills) return { ended: true, winnerTeam: 'blue' };
    if (params.redKills >= params.targetKills) return { ended: true, winnerTeam: 'red' };
    if (params.timeRemaining <= 0) {
      return { ended: true, winnerTeam: params.blueKills >= params.redKills ? 'blue' : 'red' };
    }
    return { ended: false, winnerTeam: null };
  }
  if (params.topSoloKills >= params.targetKills || params.timeRemaining <= 0) {
    return { ended: true, winnerTeam: null };
  }
  return { ended: false, winnerTeam: null };
}

