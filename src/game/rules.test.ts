import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMatchOutcomeToProgression,
  assignBalancedTeam,
  calculateDamage,
  calculateExplosionDamage,
  calculatePenetrationDamage,
  calculateRankChange,
  calculateVehicleDamage,
  clampAuthoritativeMove,
  computeBattleRoyaleZoneRadius,
  computeEffectiveWeaponStats,
  createWeaponSlotState,
  determineMatchMvp,
  evaluateMatchState,
  evaluateMultiplayerWin,
  getRankTierForRp,
  performReload,
  rayIntersectsBox,
  resolveCylinderBoxCollision,
  swapGroundWeapon,
} from './rules';
import { createInitialProgression } from './catalog';

test('calculateDamage applies headshot multiplier and armor absorption', () => {
  const bodyHit = calculateDamage(30, false, 2.0, 10, 100, 100, 50);
  assert.equal(bodyHit.armorDamage, 17);
  assert.equal(bodyHit.hpDamage, 13);
  assert.equal(bodyHit.armorAfter, 33);
  assert.equal(bodyHit.hpAfter, 87);
  assert.equal(bodyHit.killed, false);

  const lethalHeadshot = calculateDamage(80, true, 2.0, 10, 100, 90, 20);
  assert.equal(lethalHeadshot.armorAfter, 0);
  assert.equal(lethalHeadshot.hpAfter, 0);
  assert.equal(lethalHeadshot.killed, true);
});

test('calculateExplosionDamage scales with distance and zeroes outside radius', () => {
  assert.equal(calculateExplosionDamage(115, 9, 0), 115);
  assert.ok(calculateExplosionDamage(115, 9, 4.5) > 40);
  assert.equal(calculateExplosionDamage(115, 9, 9.1), 0);
});

test('performReload transfers rounds cleanly from reserve to magazine', () => {
  const slot = createWeaponSlotState('assault_rifle');
  slot.mag = 10;
  slot.reserve = 45;
  const reloaded = performReload(slot);
  assert.equal(reloaded.mag, 30);
  assert.equal(reloaded.reserve, 25);

  const partial = performReload({ weaponId: 'assault_rifle', mag: 22, reserve: 4 });
  assert.equal(partial.mag, 26);
  assert.equal(partial.reserve, 0);
});

test('swapGroundWeapon replaces appropriate slot and refills reserve on duplicate', () => {
  const slots = [
    createWeaponSlotState('assault_rifle'),
    createWeaponSlotState('smg'),
    createWeaponSlotState('pistol'),
    createWeaponSlotState('grenade'),
  ];

  const dup = swapGroundWeapon(slots, 0, 'assault_rifle');
  assert.equal(dup.nextActiveIndex, 0);
  assert.ok(dup.nextSlots[0].reserve > slots[0].reserve);

  const sniperSwap = swapGroundWeapon(slots, 0, 'sniper');
  assert.equal(sniperSwap.nextSlots[0].weaponId, 'sniper');
  assert.equal(sniperSwap.droppedWeaponId, 'assault_rifle');
});

test('resolveCylinderBoxCollision pushes actor out of solid wall, skips disabled doors, and allows step-up', () => {
  const wall = { minX: 5, maxX: 7, minY: 0, maxY: 4, minZ: -2, maxZ: 2 };
  const res = resolveCylinderBoxCollision(4.8, 0, 0, 0.5, 1.8, [wall]);
  assert.ok(res.x <= 4.5001);

  const openDoor = { ...wall, disabled: true };
  const passed = resolveCylinderBoxCollision(5.5, 0, 0, 0.5, 1.8, [openDoor]);
  assert.equal(passed.x, 5.5);

  const curb = { minX: -2, maxX: 2, minY: 0, maxY: 0.4, minZ: -2, maxZ: 2 };
  const step = resolveCylinderBoxCollision(0, 0, 0, 0.5, 1.8, [curb]);
  assert.equal(step.y, 0.4);
  assert.equal(step.grounded, true);
});

test('rayIntersectsBox detects line of sight occlusion and ignores disabled boxes', () => {
  const cover = { minX: -1, maxX: 1, minY: 0, maxY: 2, minZ: 4, maxZ: 6 };
  const hitDist = rayIntersectsBox(0, 1, 0, 0, 0, 1, cover, 50);
  assert.equal(hitDist, 4);
  const miss = rayIntersectsBox(0, 3, 0, 0, 0, 1, cover, 50);
  assert.equal(miss, null);

  const openCover = { ...cover, disabled: true };
  assert.equal(rayIntersectsBox(0, 1, 0, 0, 0, 1, openCover, 50), null);
});

test('evaluateMatchState handles win/loss across modes', () => {
  const tdmWin = evaluateMatchState({
    modeId: 'tdm',
    timeRemaining: 100,
    playerKills: 10,
    playerAlive: true,
    allyScore: 25,
    enemyScore: 18,
    topBotKills: 7,
    aliveEnemies: 5,
    waveNumber: 1,
    totalZombiesRemaining: 0,
  });
  assert.equal(tdmWin.ended, true);
  assert.equal(tdmWin.victory, true);

  const brLoss = evaluateMatchState({
    modeId: 'battle_royale',
    timeRemaining: 200,
    playerKills: 2,
    playerAlive: false,
    allyScore: 0,
    enemyScore: 0,
    topBotKills: 3,
    aliveEnemies: 4,
    waveNumber: 1,
    totalZombiesRemaining: 0,
  });
  assert.equal(brLoss.ended, true);
  assert.equal(brLoss.victory, false);

  const zombieWin = evaluateMatchState({
    modeId: 'zombie_survival',
    timeRemaining: 120,
    playerKills: 45,
    playerAlive: true,
    allyScore: 45,
    enemyScore: 0,
    topBotKills: 0,
    aliveEnemies: 0,
    waveNumber: 5,
    totalZombiesRemaining: 0,
  });
  assert.equal(zombieWin.ended, true);
  assert.equal(zombieWin.victory, true);
});

test('computeBattleRoyaleZoneRadius shrinks after grace period', () => {
  assert.equal(computeBattleRoyaleZoneRadius(10, 65), 65);
  assert.ok(computeBattleRoyaleZoneRadius(90, 65) < 65);
  assert.equal(computeBattleRoyaleZoneRadius(300, 65, 10), 10);
});

test('applyMatchOutcomeToProgression increments level, coins, RP, history, and missions', () => {
  const initial = createInitialProgression();
  const updated = applyMatchOutcomeToProgression(initial, {
    victory: true,
    modeId: 'tdm',
    mapId: 'tropical_island',
    ranked: true,
    rpDelta: 38,
    mvpName: initial.callsign,
    isPlayerMvp: true,
    reason: 'Squad reached elimination target',
    kills: 14,
    deaths: 3,
    headshots: 5,
    damageDealt: 1800,
    score: 2100,
    waveReached: 1,
    placement: 1,
    durationSec: 160,
    xpEarned: 320,
    coinsEarned: 180,
  });

  assert.ok(updated.level >= 2);
  assert.equal(updated.coins, initial.coins + 180);
  assert.equal(updated.rp, initial.rp + 38);
  assert.equal(updated.mvpCount, 1);
  assert.equal(updated.matchHistory.length, 1);
  assert.equal(updated.stats.totalKills, 14);
  assert.equal(updated.stats.totalWins, 1);
  const killMission = updated.missions.find((m) => m.id === 'm_kills');
  assert.equal(killMission?.progress, 12);
});

test('computeEffectiveWeaponStats applies gunsmith attachments and upgrade level', () => {
  const base = computeEffectiveWeaponStats('assault_rifle');
  const modded = computeEffectiveWeaponStats('assault_rifle', {
    scope: 'acog_4x',
    silencer: 'tactical_silencer',
    grip: 'vertical_grip',
    muzzle: 'compensator',
    magazine: 'extended_mag',
    skinHex: '#0284c7',
    upgradeLevel: 3,
  });

  assert.ok(modded.damage > base.damage);
  assert.ok(modded.recoil < base.recoil);
  assert.ok(modded.magSize > base.magSize);
  assert.ok(modded.range > base.range);
  assert.ok(modded.adsFov < base.adsFov);
  assert.equal(modded.silenced, true);
});

test('calculatePenetrationDamage attenuates damage through thin cover', () => {
  assert.equal(calculatePenetrationDamage(40, 0.75, 0), 40);
  const pierced = calculatePenetrationDamage(40, 0.75, 1);
  assert.ok(pierced > 0 && pierced < 40);
  const doublePierced = calculatePenetrationDamage(40, 0.75, 2);
  assert.ok(doublePierced < pierced);
});

test('calculateVehicleDamage and ranked RP + MVP calculations work deterministically', () => {
  const dmg = calculateVehicleDamage(320, 140);
  assert.equal(dmg.hpAfter, 180);
  assert.equal(dmg.destroyed, false);
  const lethal = calculateVehicleDamage(100, 140);
  assert.equal(lethal.hpAfter, 0);
  assert.equal(lethal.destroyed, true);

  assert.equal(getRankTierForRp(750), 'Bronze');
  assert.equal(getRankTierForRp(1000), 'Silver');
  assert.equal(getRankTierForRp(2150), 'Master');

  const rpWin = calculateRankChange({ ranked: true, victory: true, kills: 10, deaths: 2, isMvp: true });
  assert.ok(rpWin > 30);
  assert.equal(calculateRankChange({ ranked: false, victory: true, kills: 10, deaths: 2, isMvp: true }), 0);

  const mvp = determineMatchMvp([
    { id: '1', name: 'A', team: 'ally', kills: 5, deaths: 4, score: 800, alive: true, isPlayer: false },
    { id: '2', name: 'B', team: 'ally', kills: 12, deaths: 2, score: 1950, alive: true, isPlayer: true },
  ]);
  assert.equal(mvp?.id, '2');
});

test('multiplayer rules validate team balance, movement speed bounds, and win conditions', () => {
  assert.equal(assignBalancedTeam(2, 3), 'blue');
  assert.equal(assignBalancedTeam(3, 2), 'red');

  const legal = clampAuthoritativeMove({
    prevX: 0,
    prevY: 0,
    prevZ: 0,
    nextX: 1.5,
    nextY: 0,
    nextZ: 1.2,
    dtSec: 0.2,
    maxSpeed: 15,
  });
  assert.equal(legal.corrected, false);

  const teleport = clampAuthoritativeMove({
    prevX: 0,
    prevY: 0,
    prevZ: 0,
    nextX: 60,
    nextY: 0,
    nextZ: 0,
    dtSec: 0.1,
    maxSpeed: 15,
  });
  assert.equal(teleport.corrected, true);
  assert.equal(teleport.x, 0);

  const win = evaluateMultiplayerWin({
    hasTeams: true,
    targetKills: 25,
    timeRemaining: 100,
    blueKills: 25,
    redKills: 19,
    topSoloKills: 10,
  });
  assert.equal(win.ended, true);
  assert.equal(win.winnerTeam, 'blue');
});

