import * as THREE from 'three';
import { CHARACTERS, WEAPONS } from './catalog';
import { AccessoryId, CharacterId, WeaponGunsmithConfig, WeaponId } from './types';

export interface CharacterRig {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  weaponMount: THREE.Group;
  muzzleFlash: THREE.Object3D;
  hitMeshes: THREE.Mesh[];
  weaponGroup: THREE.Group | null;
}

export function buildWeaponModel(
  weaponId: WeaponId,
  gunsmith?: WeaponGunsmithConfig,
): {
  group: THREE.Group;
  muzzleTip: THREE.Vector3;
  muzzleFlash: THREE.Group;
} {
  const def = WEAPONS[weaponId];
  const group = new THREE.Group();

  const skinColor = gunsmith?.skinHex ? new THREE.Color(gunsmith.skinHex) : new THREE.Color(0x2a313b);

  const gunMetal = new THREE.MeshStandardMaterial({
    color: skinColor,
    roughness: 0.24,
    metalness: 0.85,
  });
  const darkSteel = new THREE.MeshStandardMaterial({
    color: 0x1a1f26,
    roughness: 0.34,
    metalness: 0.82,
  });
  const polymer = new THREE.MeshStandardMaterial({
    color: 0x15181e,
    roughness: 0.82,
    metalness: 0.08,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x824d27,
    roughness: 0.64,
    metalness: 0.04,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(def.accentHex),
    roughness: 0.22,
    metalness: 0.55,
    emissive: new THREE.Color(def.accentHex),
    emissiveIntensity: 0.55,
  });
  const opticGlassMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: new THREE.Color(def.accentHex),
    emissiveIntensity: 0.65,
    roughness: 0.08,
    metalness: 0.9,
    transparent: true,
    opacity: 0.78,
  });

  let muzzleZ = -0.58;
  let muzzleY = 0.04;

  if (weaponId === 'grenade' || weaponId === 'smoke_grenade' || weaponId === 'flashbang') {
    const bodyColor =
      weaponId === 'smoke_grenade' ? 0x64748b : weaponId === 'flashbang' ? 0x334155 : 0x2f4d38;
    const isCanister = weaponId === 'smoke_grenade' || weaponId === 'flashbang';
    const body = new THREE.Mesh(
      isCanister ? new THREE.CylinderGeometry(0.05, 0.05, 0.16, 12) : new THREE.SphereGeometry(0.068, 14, 12),
      new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.52, metalness: 0.38 }),
    );
    if (!isCanister) body.scale.set(1, 1.18, 1);
    const eqRing = new THREE.Mesh(
      new THREE.TorusGeometry(isCanister ? 0.052 : 0.066, 0.009, 6, 18),
      accentMat,
    );
    eqRing.rotation.x = Math.PI / 2;
    const fuseNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.035, 10), gunMetal);
    fuseNeck.position.y = 0.082;
    const spoon = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.092, 0.026), gunMetal);
    spoon.position.set(0, 0.058, 0.024);
    spoon.rotation.x = 0.14;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.004, 6, 14), gunMetal);
    ring.position.set(0.024, 0.096, 0);
    group.add(body, eqRing, fuseNeck, spoon, ring);
    muzzleZ = -0.1;
    muzzleY = 0.02;
  } else if (weaponId === 'combat_knife' || weaponId === 'katana') {
    const isKatana = weaponId === 'katana';
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.022, isKatana ? 0.24 : 0.14, 10),
      polymer,
    );
    handle.rotation.x = Math.PI / 4;
    handle.position.set(0, -0.02, 0.04);
    const guard = new THREE.Mesh(
      new THREE.BoxGeometry(isKatana ? 0.09 : 0.065, 0.018, isKatana ? 0.09 : 0.04),
      accentMat,
    );
    guard.rotation.x = Math.PI / 4;
    guard.position.set(0, 0.04, -0.02);
    const bladeLen = isKatana ? 0.68 : 0.26;
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(0.012, isKatana ? 0.038 : 0.046, bladeLen),
      new THREE.MeshStandardMaterial({
        color: isKatana ? 0xe0f2fe : 0xd1d5db,
        roughness: 0.14,
        metalness: 0.94,
        emissive: isKatana ? new THREE.Color(def.accentHex) : new THREE.Color(0x000000),
        emissiveIntensity: isKatana ? 0.45 : 0,
      }),
    );
    blade.rotation.x = -0.35;
    blade.position.set(0, isKatana ? 0.16 : 0.09, -bladeLen * 0.45);
    group.add(handle, guard, blade);
    muzzleZ = -bladeLen;
    muzzleY = 0.08;
  } else if (weaponId === 'pistol') {
    const slide = new THREE.Mesh(new THREE.BoxGeometry(0.052, 0.056, 0.29), gunMetal);
    slide.position.set(0, 0.044, -0.06);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.034, 0.25), polymer);
    frame.position.set(0, 0.006, -0.04);
    const triggerGuard = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.04, 0.065), polymer);
    triggerGuard.position.set(0, -0.025, -0.01);
    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.132, 0.064), polymer);
    grip.position.set(0, -0.062, 0.052);
    grip.rotation.x = 0.24;
    const magBase = new THREE.Mesh(new THREE.BoxGeometry(0.046, 0.018, 0.066), darkSteel);
    magBase.position.set(0, -0.125, 0.068);
    magBase.rotation.x = 0.24;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.075, 10), darkSteel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.042, -0.225);
    const sightFront = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.016, 0.018), accentMat);
    sightFront.position.set(0, 0.078, -0.185);
    group.add(slide, frame, triggerGuard, grip, magBase, barrel, sightFront);
    muzzleZ = -0.27;
    muzzleY = 0.042;
    if (gunsmith?.silencer === 'tactical_silencer') {
      const sup = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.16, 12), darkSteel);
      sup.rotation.x = Math.PI / 2;
      sup.position.set(0, 0.042, -0.32);
      group.add(sup);
      muzzleZ = -0.4;
    }
  } else {
    const isLong = weaponId === 'sniper' || weaponId === 'lmg';
    const isCompact = weaponId === 'smg';
    const isShotgun = weaponId === 'shotgun';
    const receiverLen = isCompact ? 0.28 : isLong ? 0.45 : 0.36;

    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.088, receiverLen), gunMetal);
    receiver.position.set(0, 0.02, -0.02);

    const upperRail = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.018, receiverLen + 0.14), darkSteel);
    upperRail.position.set(0, 0.07, -0.08);

    const handguardLen = isCompact ? 0.17 : isLong ? 0.3 : 0.25;
    const handguard = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.068, handguardLen),
      weaponId === 'ak_rifle' ? woodMat : polymer,
    );
    handguard.position.set(0, 0.02, -receiverLen * 0.5 - handguardLen * 0.45);

    const barrelLen = weaponId === 'sniper' ? 0.52 : weaponId === 'smg' ? 0.17 : isShotgun ? 0.34 : 0.31;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, barrelLen, 12), darkSteel);
    barrel.rotation.x = Math.PI / 2;
    const barrelStartZ = -receiverLen * 0.5 - handguardLen * 0.72;
    barrel.position.set(0, 0.032, barrelStartZ - barrelLen * 0.5);

    const hasSilencer = gunsmith?.silencer === 'tactical_silencer';
    const hasComp = gunsmith?.muzzle === 'compensator';
    const muzzleBrake = new THREE.Mesh(
      new THREE.CylinderGeometry(
        hasSilencer ? 0.026 : isShotgun ? 0.024 : 0.022,
        hasSilencer ? 0.026 : isShotgun ? 0.024 : 0.02,
        hasSilencer ? 0.22 : hasComp ? 0.11 : 0.075,
        12,
      ),
      hasSilencer ? darkSteel : gunMetal,
    );
    muzzleBrake.rotation.x = Math.PI / 2;
    muzzleBrake.position.set(0, 0.032, barrelStartZ - barrelLen - (hasSilencer ? 0.09 : 0.02));

    if (isShotgun) {
      const pumpTube = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, barrelLen * 0.85, 10), gunMetal);
      pumpTube.rotation.x = Math.PI / 2;
      pumpTube.position.set(0, -0.004, barrelStartZ - barrelLen * 0.42);
      const pumpGrip = new THREE.Mesh(new THREE.BoxGeometry(0.056, 0.048, 0.15), polymer);
      pumpGrip.position.set(0, -0.012, barrelStartZ - 0.14);
      group.add(pumpTube, pumpGrip);
    }

    if (!isShotgun) {
      const isVerticalGrip = gunsmith?.grip === 'vertical_grip';
      const foregrip = new THREE.Mesh(
        new THREE.BoxGeometry(0.036, isVerticalGrip ? 0.115 : 0.088, 0.044),
        isVerticalGrip ? darkSteel : polymer,
      );
      foregrip.position.set(0, isVerticalGrip ? -0.062 : -0.048, -receiverLen * 0.5 - 0.1);
      foregrip.rotation.x = isVerticalGrip ? 0 : -0.22;
      group.add(foregrip);
    }

    const stockLen = isCompact ? 0.14 : 0.25;
    const stock = new THREE.Mesh(
      new THREE.BoxGeometry(0.048, 0.094, stockLen),
      weaponId === 'ak_rifle' ? woodMat : polymer,
    );
    stock.position.set(0, 0.006, receiverLen * 0.5 + stockLen * 0.44);

    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.122, 0.056), polymer);
    grip.position.set(0, -0.066, 0.084);
    grip.rotation.x = 0.28;

    const extMag = gunsmith?.magazine === 'extended_mag';
    const mag = new THREE.Mesh(
      extMag && weaponId !== 'lmg'
        ? new THREE.CylinderGeometry(0.055, 0.055, 0.11, 12)
        : new THREE.BoxGeometry(
            weaponId === 'lmg' ? 0.115 : 0.04,
            weaponId === 'lmg' ? 0.125 : 0.165,
            weaponId === 'lmg' ? 0.135 : 0.068,
          ),
      weaponId === 'lmg' ? darkSteel : gunMetal,
    );
    if (extMag && weaponId !== 'lmg') {
      mag.rotation.z = Math.PI / 2;
    }
    mag.position.set(0, -0.095, -0.075);
    if (weaponId === 'ak_rifle' && !extMag) mag.rotation.x = -0.26;

    const optic = new THREE.Group();
    const useLongScope = weaponId === 'sniper' || gunsmith?.scope === 'acog_4x';
    if (useLongScope) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.28, 14), darkSteel);
      tube.rotation.x = Math.PI / 2;
      const bellFront = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.026, 0.06, 14), gunMetal);
      bellFront.rotation.x = Math.PI / 2;
      bellFront.position.z = -0.15;
      const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.01, 14), opticGlassMat);
      lens.rotation.x = Math.PI / 2;
      lens.position.z = -0.18;
      optic.add(tube, bellFront, lens);
      optic.position.set(0, 0.105, -0.04);
    } else {
      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.044, 0.038, 0.088), darkSteel);
      const lens = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.028, 0.012), opticGlassMat);
      lens.position.y = 0.008;
      optic.add(hood, lens);
      optic.position.set(0, 0.092, -0.03);
    }

    const trim = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.012, 0.15), accentMat);
    trim.position.set(0, 0.038, -0.02);

    group.add(receiver, upperRail, handguard, barrel, muzzleBrake, stock, grip, mag, optic, trim);
    muzzleZ = barrelStartZ - barrelLen - (hasSilencer ? 0.2 : 0.055);
    muzzleY = 0.032;
  }

  const muzzleFlash = new THREE.Group();
  const flashMat = new THREE.MeshBasicMaterial({
    color: 0xffd166,
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const coreConeGeo = new THREE.ConeGeometry(0.085, 0.28, 8);
  coreConeGeo.rotateX(-Math.PI / 2);
  const coreCone = new THREE.Mesh(coreConeGeo, flashMat);
  coreCone.userData.isMuzzleFlash = true;

  const starGeo = new THREE.PlaneGeometry(0.24, 0.24);
  const starA = new THREE.Mesh(starGeo, flashMat);
  starA.userData.isMuzzleFlash = true;
  const starB = new THREE.Mesh(starGeo, flashMat);
  starB.rotation.z = Math.PI / 4;
  starB.userData.isMuzzleFlash = true;

  muzzleFlash.add(coreCone, starA, starB);
  muzzleFlash.position.set(0, muzzleY, muzzleZ - 0.1);
  muzzleFlash.visible = false;
  group.add(muzzleFlash);

  return {
    group,
    muzzleTip: new THREE.Vector3(0, muzzleY, muzzleZ),
    muzzleFlash,
  };
}

export function buildCharacterModel(params: {
  characterId: CharacterId;
  skinColor?: string;
  accentColor?: string;
  accessory?: AccessoryId;
  weaponId: WeaponId;
  isZombie?: boolean;
  contactShadowTex?: THREE.Texture;
}): CharacterRig {
  const def = CHARACTERS[params.characterId];
  const primaryHex = params.isZombie ? '#4b6344' : params.skinColor || def.primaryColor;
  const accentHex = params.isZombie ? '#84cc16' : params.accentColor || def.accentColor;
  const accessory = params.isZombie ? 'none' : params.accessory || def.defaultAccessory;

  const armorMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(primaryHex),
    roughness: 0.52,
    metalness: 0.28,
  });
  const underMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(def.secondaryColor),
    roughness: 0.85,
    metalness: 0.06,
  });
  const metalMat = new THREE.MeshStandardMaterial({
    color: 0x353d4c,
    roughness: 0.26,
    metalness: 0.86,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(accentHex),
    roughness: 0.2,
    metalness: 0.55,
    emissive: new THREE.Color(accentHex),
    emissiveIntensity: params.isZombie ? 0.65 : 0.35,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: params.isZombie ? 0x6b8c5a : 0xc69c7a,
    roughness: 0.72,
    metalness: 0.02,
  });

  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  if (params.contactShadowTex) {
    const shadowDisc = new THREE.Mesh(
      new THREE.CircleGeometry(0.68, 22),
      new THREE.MeshBasicMaterial({
        map: params.contactShadowTex,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
      }),
    );
    shadowDisc.rotation.x = -Math.PI / 2;
    shadowDisc.position.y = 0.02;
    root.add(shadowDisc);
  }

  const bulk =
    params.characterId === 'titan' || params.characterId === 'pyro'
      ? 1.15
      : params.characterId === 'spectre' || params.characterId === 'phantom' || params.characterId === 'ronin'
        ? 0.92
        : 1.0;

  const makeLeg = (side: -1 | 1) => {
    const legGroup = new THREE.Group();
    legGroup.position.set(side * 0.16 * bulk, 0.82, 0);
    const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.2 * bulk, 0.4, 0.22 * bulk), underMat);
    thigh.position.y = -0.2;
    const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.16 * bulk, 0.1, 0.07), metalMat);
    kneePad.position.set(0, -0.4, -0.11 * bulk);
    const shin = new THREE.Mesh(new THREE.BoxGeometry(0.18 * bulk, 0.36, 0.2 * bulk), armorMat);
    shin.position.y = -0.58;
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.2 * bulk, 0.14, 0.29), metalMat);
    boot.position.set(0, -0.75, -0.035);
    thigh.castShadow = true;
    shin.castShadow = true;
    boot.castShadow = true;
    legGroup.add(thigh, kneePad, shin, boot);
    return legGroup;
  };

  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  bodyPivot.add(leftLeg, rightLeg);

  const torso = new THREE.Group();
  torso.position.set(0, 0.84, 0);
  bodyPivot.add(torso);

  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.46 * bulk, 0.18, 0.29 * bulk), underMat);
  pelvis.position.y = 0.06;
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.5 * bulk, 0.08, 0.32 * bulk), metalMat);
  belt.position.y = 0.14;
  const chest = new THREE.Mesh(new THREE.BoxGeometry(0.55 * bulk, 0.48, 0.33 * bulk), armorMat);
  chest.position.y = 0.38;
  chest.castShadow = true;
  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.47 * bulk, 0.32, 0.37 * bulk), metalMat);
  chestPlate.position.set(0, 0.39, -0.01);
  const coreStripe = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.22, 0.385 * bulk), accentMat);
  coreStripe.position.set(0, 0.39, -0.012);
  torso.add(pelvis, belt, chest, chestPlate, coreStripe);

  // Character-unique backpacks/silhouettes for all 10 heroes
  if (params.characterId === 'valkyrie' || accessory === 'exopack') {
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.38, 0.17), metalMat);
    pack.position.set(0, 0.4, 0.22);
    const wingL = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.05), accentMat);
    wingL.position.set(-0.27, 0.54, 0.24);
    wingL.rotation.z = 0.42;
    const wingR = wingL.clone();
    wingR.position.x = 0.27;
    wingR.rotation.z = -0.42;
    torso.add(pack, wingL, wingR);
  } else if (params.characterId === 'titan' || params.characterId === 'pyro') {
    const collar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.17, 0.4), metalMat);
    collar.position.set(0, 0.62, 0);
    const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.34, 10), accentMat);
    tank.position.set(0, 0.4, 0.22);
    torso.add(collar, tank);
  } else if (params.characterId === 'ronin') {
    const scabbard = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.72, 0.06), accentMat);
    scabbard.position.set(0, 0.42, 0.22);
    scabbard.rotation.z = 0.55;
    torso.add(scabbard);
  } else if (params.characterId === 'medic' || params.characterId === 'cipher') {
    const medPack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.36, 0.16), armorMat);
    medPack.position.set(0, 0.4, 0.21);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.04), accentMat);
    crossH.position.set(0, 0.42, 0.29);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.18, 0.04), accentMat);
    crossV.position.set(0, 0.42, 0.29);
    torso.add(medPack, crossH, crossV);
  } else {
    const pack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.14), metalMat);
    pack.position.set(0, 0.4, 0.2);
    const packTrim = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.04), accentMat);
    packTrim.position.set(0, 0.42, 0.27);
    torso.add(pack, packTrim);
  }

  const head = new THREE.Group();
  head.position.set(0, 0.68, 0);
  torso.add(head);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.1, 10), underMat);
  neck.position.y = 0.02;
  const cranium = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.32, 0.3), skinMat);
  cranium.position.y = 0.17;
  cranium.castShadow = true;
  head.add(neck, cranium);

  if (accessory === 'helmet') {
    const dome = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.24, 0.35), armorMat);
    dome.position.y = 0.23;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.1, 0.06), accentMat);
    visor.position.set(0, 0.18, -0.16);
    head.add(dome, visor);
  } else if (accessory === 'visor') {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.12, 0.33), metalMat);
    band.position.y = 0.23;
    const lens = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.085, 0.06), accentMat);
    lens.position.set(0, 0.19, -0.16);
    head.add(band, lens);
  } else if (accessory === 'beret') {
    const beret = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.18, 0.1, 14), accentMat);
    beret.position.set(0.03, 0.34, 0);
    beret.rotation.z = -0.18;
    const shades = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.06, 0.05), metalMat);
    shades.position.set(0, 0.2, -0.155);
    head.add(beret, shades);
  } else if (accessory === 'hood') {
    const hood = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.36), armorMat);
    hood.position.set(0, 0.19, 0.02);
    const mask = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.14, 0.06), accentMat);
    mask.position.set(0, 0.18, -0.155);
    head.add(hood, mask);
  }

  const makeArm = (side: -1 | 1) => {
    const armGroup = new THREE.Group();
    armGroup.position.set(side * 0.34 * bulk, 0.52, 0);
    const pauldron = new THREE.Mesh(new THREE.BoxGeometry(0.23 * bulk, 0.17, 0.25 * bulk), armorMat);
    pauldron.position.y = -0.02;
    const pauldronTrim = new THREE.Mesh(new THREE.BoxGeometry(0.24 * bulk, 0.035, 0.26 * bulk), accentMat);
    pauldronTrim.position.y = 0.04;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16 * bulk, 0.45, 0.16 * bulk), underMat);
    arm.position.y = -0.25;
    arm.castShadow = true;
    const bracer = new THREE.Mesh(new THREE.BoxGeometry(0.18 * bulk, 0.18, 0.18 * bulk), metalMat);
    bracer.position.y = -0.36;
    armGroup.add(pauldron, pauldronTrim, arm, bracer);
    return armGroup;
  };

  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  torso.add(leftArm, rightArm);

  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.42, -0.16);
  rightArm.add(weaponMount);

  const builtWeapon = buildWeaponModel(params.weaponId);
  weaponMount.add(builtWeapon.group);

  const hitMeshes: THREE.Mesh[] = [];
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      if (!m.userData.isMuzzleFlash) {
        hitMeshes.push(m);
      }
    }
  });

  return {
    root,
    bodyPivot,
    torso,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    weaponMount,
    muzzleFlash: builtWeapon.muzzleFlash,
    hitMeshes,
    weaponGroup: builtWeapon.group,
  };
}

export function buildWeaponPickupMesh(weaponId: WeaponId): THREE.Group {
  const def = WEAPONS[weaponId];
  const group = new THREE.Group();
  const accentColor = new THREE.Color(def.accentHex);

  const baseRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.48, 0.045, 8, 28),
    new THREE.MeshStandardMaterial({
      color: accentColor,
      emissive: accentColor,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    }),
  );
  baseRing.rotation.x = Math.PI / 2;
  baseRing.position.y = 0.08;

  const holoColumn = new THREE.Mesh(
    new THREE.CylinderGeometry(0.38, 0.44, 1.05, 16, 1, true),
    new THREE.MeshBasicMaterial({
      color: accentColor,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  holoColumn.position.y = 0.56;

  const built = buildWeaponModel(weaponId);
  built.group.scale.setScalar(1.38);
  built.group.position.set(0, 0.58, 0);
  built.group.rotation.z = 0.22;

  group.add(baseRing, holoColumn, built.group);
  return group;
}

export function buildAirdropCrateMesh(): { group: THREE.Group; chute: THREE.Group } {
  const group = new THREE.Group();
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.42, metalness: 0.55 });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.7,
    roughness: 0.3,
  });
  const flareMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const box = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.3, 1.5), crateMat);
  box.position.y = 0.65;
  const band = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.22, 1.56), trimMat);
  band.position.y = 0.65;
  const beaconBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.45, 14, 12, 1, true), flareMat);
  beaconBeam.position.y = 7.5;
  group.add(box, band, beaconBeam);

  const chute = new THREE.Group();
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(2.4, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55),
    new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.7, side: THREE.DoubleSide }),
  );
  canopy.position.y = 4.2;
  const strapMat = new THREE.MeshBasicMaterial({ color: 0xcbd5e1 });
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 3.2, 5), strapMat);
    cord.position.set(Math.cos(angle) * 0.9, 2.7, Math.sin(angle) * 0.9);
    cord.rotation.z = -Math.cos(angle) * 0.34;
    cord.rotation.x = Math.sin(angle) * 0.34;
    chute.add(cord);
  }
  chute.add(canopy);
  group.add(chute);

  return { group, chute };
}

export function buildTransportPlaneMesh(): THREE.Group {
  const plane = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.38, metalness: 0.72 });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xf59e0b,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.7,
  });

  const fuselage = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 14, 12), hullMat);
  fuselage.rotation.x = Math.PI / 2;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(1.4, 3.2, 12), hullMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.z = -8.6;
  const wings = new THREE.Mesh(new THREE.BoxGeometry(16, 0.3, 3.2), hullMat);
  wings.position.set(0, 0.4, -0.5);
  const tailWing = new THREE.Mesh(new THREE.BoxGeometry(5.5, 0.25, 1.8), hullMat);
  tailWing.position.set(0, 0.5, 6.2);
  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.8, 2.2), accentMat);
  tailFin.position.set(0, 1.8, 6.0);
  plane.add(fuselage, nose, wings, tailWing, tailFin);
  return plane;
}
