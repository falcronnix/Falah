import * as THREE from 'three';
import { VEHICLES } from './catalog';
import { VehicleType } from './types';

export interface VehicleEntity {
  id: string;
  type: VehicleType;
  mesh: THREE.Group;
  turret?: THREE.Group;
  rotor?: THREE.Group;
  tailRotor?: THREE.Group;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  hp: number;
  maxHp: number;
  occupiedByPlayer: boolean;
  destroyed: boolean;
  cannonCooldown: number;
  smokeTimer: number;
}

export function buildVehicleModel(type: VehicleType): {
  group: THREE.Group;
  turret?: THREE.Group;
  rotor?: THREE.Group;
  tailRotor?: THREE.Group;
} {
  const def = VEHICLES[type];
  const group = new THREE.Group();

  const accentMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(def.accentHex),
    roughness: 0.32,
    metalness: 0.65,
  });
  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x1e242d,
    roughness: 0.42,
    metalness: 0.78,
  });
  const armorMat = new THREE.MeshStandardMaterial({
    color: type === 'tank' ? 0x4b5542 : type === 'helicopter' ? 0x334155 : 0x2b3340,
    roughness: 0.52,
    metalness: 0.48,
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x0f172a,
    roughness: 0.1,
    metalness: 0.9,
  });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.88 });
  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xfef08a,
    emissive: 0xfde047,
    emissiveIntensity: 0.9,
  });

  if (type === 'jeep') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.85, 4.1), armorMat);
    body.position.y = 0.82;
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.52, 1.3), accentMat);
    hood.position.set(0, 0.96, -1.25);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.76, 1.85), glassMat);
    cabin.position.set(0, 1.56, 0.22);
    const rollbar = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.14, 1.96), darkMetal);
    rollbar.position.set(0, 1.98, 0.22);
    group.add(body, hood, cabin, rollbar);

    [[-1.05, 1.3], [1.05, 1.3], [-1.05, -1.3], [1.05, -1.3]].forEach(([wx, wz]) => {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.34, 14), wheelMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.48, wz);
      group.add(w);
    });
    const hl = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.18, 0.08), headLightMat);
    hl.position.set(0, 0.88, -2.06);
    group.add(hl);
    return { group };
  }

  if (type === 'sports_car') {
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.62, 4.35), accentMat);
    chassis.position.y = 0.56;
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.56, 2.0), glassMat);
    cabin.position.set(0, 1.08, 0.15);
    const spoiler = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.1, 0.35), darkMetal);
    spoiler.position.set(0, 1.15, 1.98);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.03, 4.32), darkMetal);
    stripe.position.set(0, 0.88, 0);
    group.add(chassis, cabin, spoiler, stripe);

    [[-1.02, 1.35], [1.02, 1.35], [-1.02, -1.35], [1.02, -1.35]].forEach(([wx, wz]) => {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 14), wheelMat);
      w.rotation.z = Math.PI / 2;
      w.position.set(wx, 0.4, wz);
      group.add(w);
    });
    const hl = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 0.08), headLightMat);
    hl.position.set(0, 0.6, -2.18);
    group.add(hl);
    return { group };
  }

  if (type === 'motorcycle') {
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.56, 1.75), accentMat);
    frame.position.set(0, 0.68, 0);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.2, 0.78), darkMetal);
    seat.position.set(0, 0.98, 0.24);
    const handlebar = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.08, 0.1), darkMetal);
    handlebar.position.set(0, 1.18, -0.58);
    const frontWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.18, 14), wheelMat);
    frontWheel.rotation.z = Math.PI / 2;
    frontWheel.position.set(0, 0.4, -0.82);
    const rearWheel = frontWheel.clone();
    rearWheel.position.z = 0.78;
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.1), headLightMat);
    hl.position.set(0, 0.96, -0.84);
    group.add(frame, seat, handlebar, frontWheel, rearWheel, hl);
    return { group };
  }

  if (type === 'tank') {
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.2, 1.05, 5.1), armorMat);
    hull.position.y = 0.78;
    const treadL = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.85, 5.35), darkMetal);
    treadL.position.set(-1.55, 0.45, 0);
    const treadR = treadL.clone();
    treadR.position.x = 1.55;
    const turret = new THREE.Group();
    turret.position.set(0, 1.52, 0.1);
    const turretBody = new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.74, 2.55), armorMat);
    const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.48, 0.22, 12), accentMat);
    hatch.position.set(0.35, 0.44, 0.2);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 3.6, 12), darkMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.08, -2.55);
    turret.add(turretBody, hatch, barrel);
    group.add(hull, treadL, treadR, turret);
    return { group, turret };
  }

  // helicopter
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.45, 3.8), armorMat);
  cabin.position.set(0, 1.4, -0.3);
  const noseGlass = new THREE.Mesh(new THREE.BoxGeometry(1.65, 1.05, 1.15), glassMat);
  noseGlass.position.set(0, 1.35, -2.35);
  const tailBoom = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.65, 3.6), armorMat);
  tailBoom.position.set(0, 1.65, 3.1);
  const skidL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 4.2), darkMetal);
  skidL.position.set(-1.05, 0.15, -0.2);
  const skidR = skidL.clone();
  skidR.position.x = 1.05;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.6, 10), darkMetal);
  mast.position.set(0, 2.38, -0.2);

  const rotor = new THREE.Group();
  rotor.position.set(0, 2.68, -0.2);
  const blade1 = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.06, 0.34), accentMat);
  const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.06, 7.2), darkMetal);
  rotor.add(blade1, blade2);

  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.38, 1.8, 4.75);
  const tBlade = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.5, 0.18), accentMat);
  tailRotor.add(tBlade);

  group.add(cabin, noseGlass, tailBoom, skidL, skidR, mast, rotor, tailRotor);
  return { group, rotor, tailRotor };
}
