import * as THREE from 'three';
import { MAPS } from './catalog';
import { BoxCollider } from './rules';
import { createGroundTextureSet, createStructureTextureSet } from './textures';
import { MapId, VehicleType, WeaponId } from './types';
import { buildDestructibleProp, buildInteractiveDoor, DestructibleEntity, DoorEntity } from './worldFx';

export interface PickupSpawn {
  id: string;
  weaponId: WeaponId;
  x: number;
  y: number;
  z: number;
}

export interface VehicleSpawn {
  id: string;
  type: VehicleType;
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export interface BuiltArena {
  group: THREE.Group;
  colliders: BoxCollider[];
  raycastMeshes: THREE.Mesh[];
  doors: DoorEntity[];
  destructibles: DestructibleEntity[];
  vehicleSpawns: VehicleSpawn[];
  playerSpawn: THREE.Vector3;
  allySpawns: THREE.Vector3[];
  enemySpawns: THREE.Vector3[];
  pickupSpawns: PickupSpawn[];
  minimapRects: Array<{ x: number; z: number; w: number; d: number; color: string }>;
  disposables: Array<{ dispose: () => void }>;
}

export function groundHeightAt(mapId: MapId, x: number, z: number): number {
  const dist = Math.hypot(x, z);
  if (mapId === 'modern_city' || mapId === 'military_base' || mapId === 'cyber_metro' || mapId === 'harbor_port') {
    if (dist < 68) return 0;
    return Math.min(8, (dist - 68) * 0.25);
  }
  if (mapId === 'tropical_island') {
    if (dist > 64) {
      return Math.max(-2.2, -0.15 * (dist - 64));
    }
    const hill = Math.sin(x * 0.045) * Math.cos(z * 0.045) * 1.1;
    const flatBlend = THREE.MathUtils.smoothstep(dist, 12, 34);
    return Math.max(0, hill * flatBlend);
  }
  if (mapId === 'snow_outpost' || mapId === 'emerald_forest') {
    if (dist > 68) {
      return Math.min(12, (dist - 68) * 0.4);
    }
    const hill = Math.sin(x * 0.04) * Math.cos(z * 0.05) * 1.25;
    const flatBlend = THREE.MathUtils.smoothstep(dist, 12, 34);
    return Math.max(0, hill * flatBlend);
  }
  // desert_arena
  if (dist > 68) {
    return Math.min(14, (dist - 68) * 0.45);
  }
  const dune = Math.sin(x * 0.05 + 0.5) * Math.sin(z * 0.04) * 1.35;
  const flatBlend = THREE.MathUtils.smoothstep(dist, 10, 32);
  return Math.max(0, dune * flatBlend);
}

export function buildArenaMap(
  mapId: MapId,
  maxAnisotropy: number,
  isSoftwareGl: boolean,
): BuiltArena {
  const def = MAPS[mapId];
  const group = new THREE.Group();
  const colliders: BoxCollider[] = [];
  const raycastMeshes: THREE.Mesh[] = [];
  const doors: DoorEntity[] = [];
  const destructibles: DestructibleEntity[] = [];
  const minimapRects: Array<{ x: number; z: number; w: number; d: number; color: string }> = [];
  const disposables: Array<{ dispose: () => void }> = [];

  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const terrainGeo = track(new THREE.PlaneGeometry(290, 290, 60, 60));
  terrainGeo.rotateX(-Math.PI / 2);
  const posAttr = terrainGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const vx = posAttr.getX(i);
    const vz = posAttr.getZ(i);
    posAttr.setY(i, groundHeightAt(mapId, vx, vz));
  }
  terrainGeo.computeVertexNormals();

  const texSet = createGroundTextureSet(mapId, maxAnisotropy);
  track(texSet.map);
  track(texSet.bumpMap);

  const terrainMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: texSet.map,
      bumpMap: texSet.bumpMap,
      bumpScale: 0.24,
      roughness: mapId === 'modern_city' || mapId === 'cyber_metro' ? 0.65 : 0.9,
      metalness: mapId === 'cyber_metro' ? 0.25 : mapId === 'modern_city' ? 0.12 : 0.04,
    }),
  );
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.receiveShadow = !isSoftwareGl;
  group.add(terrainMesh);
  raycastMeshes.push(terrainMesh);

  const concreteSet = createStructureTextureSet('concrete', maxAnisotropy);
  const woodSet = createStructureTextureSet('wood', maxAnisotropy);
  const metalSet = createStructureTextureSet('metal', maxAnisotropy);
  const sandstoneSet = createStructureTextureSet('sandstone', maxAnisotropy);
  const hazardSet = createStructureTextureSet('hazard', maxAnisotropy);
  const facadeSet = createStructureTextureSet('facade', maxAnisotropy);
  const iceSet = createStructureTextureSet('ice', maxAnisotropy);
  const cyberSet = createStructureTextureSet('cyber', maxAnisotropy);
  const containerSet = createStructureTextureSet('container', maxAnisotropy);

  [concreteSet, woodSet, metalSet, sandstoneSet, hazardSet, facadeSet, iceSet, cyberSet, containerSet].forEach((s) => {
    track(s.map);
    track(s.bumpMap);
  });

  const concreteMat = track(
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: concreteSet.map, bumpMap: concreteSet.bumpMap, bumpScale: 0.12, roughness: 0.8, metalness: 0.12 }),
  );
  const darkConcreteMat = track(
    new THREE.MeshStandardMaterial({ color: 0x3b4656, bumpMap: concreteSet.bumpMap, bumpScale: 0.1, roughness: 0.82, metalness: 0.16 }),
  );
  const woodMat = track(
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: woodSet.map, bumpMap: woodSet.bumpMap, bumpScale: 0.12, roughness: 0.74, metalness: 0.05 }),
  );
  const metalMat = track(
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: metalSet.map, bumpMap: metalSet.bumpMap, bumpScale: 0.1, roughness: 0.3, metalness: 0.82 }),
  );
  const sandstoneMat = track(
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: sandstoneSet.map, bumpMap: sandstoneSet.bumpMap, bumpScale: 0.18, roughness: 0.86, metalness: 0.04 }),
  );
  const hazardMat = track(
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: hazardSet.map, bumpMap: hazardSet.bumpMap, bumpScale: 0.09, roughness: 0.5, metalness: 0.3 }),
  );
  const facadeMat = track(
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: facadeSet.map, bumpMap: facadeSet.bumpMap, bumpScale: 0.08, roughness: 0.25, metalness: 0.65, emissive: new THREE.Color(0x1e3a5f), emissiveIntensity: 0.35 }),
  );
  const iceMat = track(
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: iceSet.map, bumpMap: iceSet.bumpMap, bumpScale: 0.14, roughness: 0.25, metalness: 0.15 }),
  );
  const cyberMat = track(
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: cyberSet.map, bumpMap: cyberSet.bumpMap, bumpScale: 0.1, roughness: 0.25, metalness: 0.68, emissive: new THREE.Color(0x3b0764), emissiveIntensity: 0.38 }),
  );
  const containerMat = track(
    new THREE.MeshStandardMaterial({ color: 0xffffff, map: containerSet.map, bumpMap: containerSet.bumpMap, bumpScale: 0.16, roughness: 0.5, metalness: 0.55 }),
  );
  const accentGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(def.accentColor),
      emissive: new THREE.Color(def.accentColor),
      emissiveIntensity: 0.85,
      roughness: 0.22,
    }),
  );

  const addBox = (
    x: number,
    yBase: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    mapColor = '#64748b',
    registerCollider = true,
    penetrable = false,
  ) => {
    const geo = track(new THREE.BoxGeometry(w, h, d));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, yBase + h / 2, z);
    mesh.castShadow = !isSoftwareGl;
    mesh.receiveShadow = !isSoftwareGl;
    group.add(mesh);
    raycastMeshes.push(mesh);

    if (registerCollider) {
      colliders.push({
        minX: x - w / 2,
        maxX: x + w / 2,
        minY: yBase,
        maxY: yBase + h,
        minZ: z - d / 2,
        maxZ: z + d / 2,
        penetrable,
      });
      minimapRects.push({ x, z, w, d, color: mapColor });
    }
    return mesh;
  };

  let doorSeq = 1;
  const addEnterableBuilding = (
    cx: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    wallMat: THREE.Material,
    roofMat: THREE.Material,
    mapColor: string,
    withInteractiveDoor = true,
  ) => {
    const gy = groundHeightAt(mapId, cx, cz);
    const t = 0.55;
    const doorW = 3.2;
    const sideW = (w - doorW) / 2;

    addBox(cx, gy, cz, w, 0.22, d, concreteMat, mapColor);
    addBox(cx, gy + h, cz, w + 0.65, 0.42, d + 0.65, roofMat, mapColor);
    addBox(cx, gy + h + 0.42, cz, w + 0.2, 0.24, d + 0.2, darkConcreteMat, mapColor, false);

    const colOffsets = [
      [-w / 2 + 0.15, -d / 2 + 0.15],
      [w / 2 - 0.15, -d / 2 + 0.15],
      [-w / 2 + 0.15, d / 2 - 0.15],
      [w / 2 - 0.15, d / 2 - 0.15],
    ];
    for (const [ox, oz] of colOffsets) {
      addBox(cx + ox, gy, cz + oz, 0.85, h + 0.15, 0.85, darkConcreteMat, mapColor, false);
    }

    addBox(cx - w / 2 + t / 2, gy + 0.22, cz, t, h - 0.22, d, wallMat, mapColor);
    addBox(cx + w / 2 - t / 2, gy + 0.22, cz, t, h - 0.22, d, wallMat, mapColor);

    addBox(cx - w / 2 + sideW / 2, gy + 0.22, cz + d / 2 - t / 2, sideW, h - 0.22, t, wallMat, mapColor);
    addBox(cx + w / 2 - sideW / 2, gy + 0.22, cz + d / 2 - t / 2, sideW, h - 0.22, t, wallMat, mapColor);
    addBox(cx - w / 2 + sideW / 2, gy + 0.22, cz - d / 2 + t / 2, sideW, h - 0.22, t, wallMat, mapColor);
    addBox(cx + w / 2 - sideW / 2, gy + 0.22, cz - d / 2 + t / 2, sideW, h - 0.22, t, wallMat, mapColor);

    addBox(cx, gy + h - 0.9, cz + d / 2 - t / 2, doorW, 0.9, t, roofMat, mapColor);
    addBox(cx, gy + h - 0.9, cz - d / 2 + t / 2, doorW, 0.9, t, roofMat, mapColor);
    addBox(cx, gy + h - 0.92, cz + d / 2 + 0.04, doorW * 0.72, 0.1, 0.08, accentGlowMat, mapColor, false);
    addBox(cx, gy + h - 0.92, cz - d / 2 - 0.04, doorW * 0.72, 0.1, 0.08, accentGlowMat, mapColor, false);

    if (withInteractiveDoor) {
      const door = buildInteractiveDoor(
        `door_${doorSeq++}`,
        cx,
        gy + 0.22,
        cz + d / 2 - t / 2,
        doorW - 0.12,
        h - 1.15,
        def.accentColor,
      );
      group.add(door.hinge);
      colliders.push(door.collider);
      doors.push(door);
    }
  };

  // Wooden crates marked penetrable for real bullet wall-bang mechanics!
  const addCrateCluster = (x: number, z: number, useHazard = false) => {
    const gy = groundHeightAt(mapId, x, z);
    addBox(x, gy, z, 2.1, 1.55, 2.1, useHazard ? hazardMat : woodMat, '#b45309', true, true);
    addBox(x + 2.2, gy, z + 0.5, 1.5, 1.15, 1.5, woodMat, '#92400e', true, true);
    addBox(x + 0.1, gy + 1.55, z - 0.1, 1.25, 1.0, 1.25, hazardMat, '#d97706', true, true);
  };

  if (mapId === 'tropical_island') {
    const shallowGeo = track(new THREE.RingGeometry(60, 82, 64));
    shallowGeo.rotateX(-Math.PI / 2);
    const shallow = new THREE.Mesh(
      shallowGeo,
      track(new THREE.MeshStandardMaterial({ color: 0x2dd4bf, roughness: 0.18, metalness: 0.35, transparent: true, opacity: 0.72 })),
    );
    shallow.position.y = -0.32;
    group.add(shallow);

    const waterGeo = track(new THREE.RingGeometry(80, 210, 64));
    waterGeo.rotateX(-Math.PI / 2);
    const water = new THREE.Mesh(
      waterGeo,
      track(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.16, metalness: 0.55, transparent: true, opacity: 0.9 })),
    );
    water.position.y = -0.36;
    group.add(water);

    const lhGroup = new THREE.Group();
    const lhBase = new THREE.Mesh(track(new THREE.CylinderGeometry(3.7, 4.7, 3.2, 16)), darkConcreteMat);
    lhBase.position.y = 1.6;
    const lhShaft = new THREE.Mesh(track(new THREE.CylinderGeometry(2.1, 3.3, 16.5, 16)), concreteMat);
    lhShaft.position.y = 11.4;
    const lhBand = new THREE.Mesh(track(new THREE.CylinderGeometry(2.45, 2.6, 3.1, 16)), hazardMat);
    lhBand.position.y = 13.5;
    const lhBeacon = new THREE.Mesh(track(new THREE.CylinderGeometry(1.65, 1.65, 2.3, 16)), accentGlowMat);
    lhBeacon.position.y = 21.1;
    const lhRoof = new THREE.Mesh(track(new THREE.ConeGeometry(2.5, 2.5, 16)), metalMat);
    lhRoof.position.y = 23.5;
    lhGroup.add(lhBase, lhShaft, lhBand, lhBeacon, lhRoof);
    lhGroup.position.set(0, groundHeightAt(mapId, 0, -34), -34);
    group.add(lhGroup);
    colliders.push({ minX: -3.6, maxX: 3.6, minY: 0, maxY: 22, minZ: -37.6, maxZ: -30.4 });
    minimapRects.push({ x: 0, z: -34, w: 7, d: 7, color: '#14b8a6' });

    addEnterableBuilding(-20, -8, 10, 4.2, 10, woodMat, darkConcreteMat, '#854d0e');
    addEnterableBuilding(20, 8, 10, 4.2, 10, woodMat, darkConcreteMat, '#854d0e');
    addEnterableBuilding(0, 4, 9, 3.8, 9, concreteMat, woodMat, '#0f766e');

    const trunkGeo = track(new THREE.CylinderGeometry(0.22, 0.44, 6.4, 8));
    trunkGeo.translate(0, 3.2, 0);
    const frondBladeGeo = track(new THREE.BoxGeometry(0.62, 0.1, 3.4));
    frondBladeGeo.translate(0, 0, 1.55);
    const trunkMat = track(new THREE.MeshStandardMaterial({ color: 0x6b4423, bumpMap: woodSet.bumpMap, bumpScale: 0.14, roughness: 0.9 }));
    const frondMat = track(new THREE.MeshStandardMaterial({ color: 0x2f8c43, roughness: 0.65 }));

    const palmCoords = [
      [-32, -26], [-42, -10], [-36, 18], [-24, 32], [32, -24], [42, -8], [34, 22], [22, 34],
      [-14, -22], [14, -20], [-12, 22], [15, 24], [-48, 2], [48, 4], [-18, 38],
      [-46, -34], [46, -32], [-44, 34], [44, 34],
    ];
    const frondsPerTree = 6;
    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmCoords.length);
    const blades = new THREE.InstancedMesh(frondBladeGeo, frondMat, palmCoords.length * frondsPerTree);
    const mat4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const qLocal = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    const topPos = new THREE.Vector3();

    palmCoords.forEach(([px, pz], idx) => {
      const py = groundHeightAt(mapId, px, pz);
      const sc = 0.88 + (idx % 4) * 0.1;
      p.set(px, py, pz);
      q.setFromEuler(new THREE.Euler(((idx % 3) - 1) * 0.05, idx * 0.7, (idx % 2 === 0 ? 1 : -1) * 0.06));
      s.set(sc, sc, sc);
      mat4.compose(p, q, s);
      trunks.setMatrixAt(idx, mat4);
      topPos.set(0, 6.25 * sc, 0).applyQuaternion(q).add(p);
      for (let f = 0; f < frondsPerTree; f++) {
        qLocal.setFromEuler(new THREE.Euler(0.44, (f / frondsPerTree) * Math.PI * 2 + idx * 0.4, 0));
        mat4.compose(topPos, qLocal, s);
        blades.setMatrixAt(idx * frondsPerTree + f, mat4);
      }
      colliders.push({ minX: px - 0.5, maxX: px + 0.5, minY: py, maxY: py + 5, minZ: pz - 0.5, maxZ: pz + 0.5 });
    });
    trunks.computeBoundingSphere();
    blades.computeBoundingSphere();
    group.add(trunks, blades);

    addCrateCluster(-10, -14, true);
    addCrateCluster(11, -12, false);
    addCrateCluster(-11, 16, false);
    addCrateCluster(12, 18, true);
  } else if (mapId === 'modern_city') {
    const roadMat = track(new THREE.MeshStandardMaterial({ color: 0x1a2230, roughness: 0.68, metalness: 0.14 }));
    const stripeMat = track(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45, polygonOffset: true, polygonOffsetFactor: -1 }));
    const roadEW = new THREE.Mesh(track(new THREE.PlaneGeometry(132, 13)), roadMat);
    roadEW.rotation.x = -Math.PI / 2;
    roadEW.position.y = 0.025;
    const roadNS = new THREE.Mesh(track(new THREE.PlaneGeometry(13, 132)), roadMat);
    roadNS.rotation.x = -Math.PI / 2;
    roadNS.position.y = 0.03;
    const crossStripe = new THREE.Mesh(track(new THREE.PlaneGeometry(114, 0.32)), stripeMat);
    crossStripe.rotation.x = -Math.PI / 2;
    crossStripe.position.y = 0.04;
    group.add(roadEW, roadNS, crossStripe);

    addBox(0, 0, -32, 11.4, 24, 11.4, facadeMat, '#0284c7');
    addBox(0, 24, -32, 8.6, 3.2, 8.6, metalMat, '#0284c7');
    addBox(0, 24.4, -32, 11.8, 0.45, 11.8, accentGlowMat, '#38bdf8', false);

    addEnterableBuilding(-18, -16, 11, 4.5, 11, concreteMat, darkConcreteMat, '#475569');
    addEnterableBuilding(18, -16, 11, 4.5, 11, concreteMat, darkConcreteMat, '#475569');
    addEnterableBuilding(-18, 16, 11, 4.5, 11, concreteMat, darkConcreteMat, '#475569');
    addEnterableBuilding(18, 16, 11, 4.5, 11, concreteMat, darkConcreteMat, '#475569');

    addCrateCluster(-8, -8, true);
    addCrateCluster(8, 9, true);

    for (let i = 0; i < 14; i++) {
      const angle = (i / 14) * Math.PI * 2;
      const r = 84 + (i % 3) * 12;
      const h = 22 + (i % 5) * 9;
      addBox(Math.cos(angle) * r, 0, Math.sin(angle) * r, 15, h, 15, facadeMat, '#1e293b', false);
    }
  } else if (mapId === 'military_base') {
    const padMat = track(new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.65, polygonOffset: true, polygonOffsetFactor: -1 }));
    const padRing = new THREE.Mesh(track(new THREE.RingGeometry(6.2, 6.9, 32)), padMat);
    padRing.rotation.x = -Math.PI / 2;
    padRing.position.set(0, 0.03, 0);
    group.add(padRing);

    addBox(0, 0, -30, 8.2, 12, 8.2, concreteMat, '#f59e0b');
    addBox(0, 12, -30, 10.2, 1.3, 10.2, metalMat, '#f59e0b');
    const dish = new THREE.Mesh(track(new THREE.ConeGeometry(3.5, 2.3, 16)), accentGlowMat);
    dish.position.set(0, 16.4, -30);
    dish.rotation.x = 0.7;
    group.add(dish);

    addEnterableBuilding(-22, -10, 11, 4.0, 11, concreteMat, metalMat, '#4b5548');
    addEnterableBuilding(22, -10, 11, 4.0, 11, concreteMat, metalMat, '#4b5548');
    addEnterableBuilding(-20, 18, 11, 4.0, 11, concreteMat, metalMat, '#4b5548');
    addEnterableBuilding(20, 18, 11, 4.0, 11, concreteMat, metalMat, '#4b5548');

    addBox(-7, 0, 2, 3.2, 3.1, 7.2, metalMat, '#d97706');
    addBox(7, 0, -2, 3.2, 3.1, 7.2, hazardMat, '#d97706');
    addCrateCluster(-12, -20, true);
    addCrateCluster(12, -20, true);
  } else if (mapId === 'desert_arena') {
    addBox(0, 0, -32, 11, 5, 11, sandstoneMat, '#f97316');
    addBox(0, 5, -32, 8.8, 10, 8.8, sandstoneMat, '#f97316');
    addBox(0, 15, -32, 6, 4.5, 6, darkConcreteMat, '#f97316');
    addBox(0, 19.5, -32, 2.2, 3.2, 2.2, accentGlowMat, '#f97316');

    addEnterableBuilding(-20, -6, 10, 4.2, 10, sandstoneMat, woodMat, '#b45309');
    addEnterableBuilding(20, 6, 10, 4.2, 10, sandstoneMat, woodMat, '#b45309');
    addEnterableBuilding(0, 18, 9, 4.0, 9, sandstoneMat, woodMat, '#b45309');

    const spireGeo = track(new THREE.CylinderGeometry(1.15, 2.5, 3.6, 7));
    const rockMat = track(new THREE.MeshStandardMaterial({ color: 0xb67a44, map: sandstoneSet.map, bumpMap: sandstoneSet.bumpMap, bumpScale: 0.22, flatShading: true, roughness: 0.92 }));
    const rockCoords = [
      [-12, -16], [13, -15], [-14, 15], [14, 16], [-34, -22], [35, -20],
      [-36, 22], [36, 24], [0, -12], [-28, 4], [28, -4], [-18, 36],
    ];
    const spires = new THREE.InstancedMesh(spireGeo, rockMat, rockCoords.length);
    const mat4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const p = new THREE.Vector3();
    rockCoords.forEach(([rx, rz], idx) => {
      const ry = groundHeightAt(mapId, rx, rz);
      const sx = 0.85 + (idx % 3) * 0.34;
      const sy = 0.75 + (idx % 4) * 0.32;
      p.set(rx, ry + 1.7 * sy, rz);
      q.setFromEuler(new THREE.Euler(0, idx * 0.9, 0));
      s.set(sx, sy, sx);
      mat4.compose(p, q, s);
      spires.setMatrixAt(idx, mat4);
      colliders.push({ minX: rx - 2.1 * sx, maxX: rx + 2.1 * sx, minY: ry, maxY: ry + 3.6 * sy, minZ: rz - 2.1 * sx, maxZ: rz + 2.1 * sx });
    });
    spires.computeBoundingSphere();
    group.add(spires);
    addCrateCluster(-8, 2, true);
    addCrateCluster(8, -2, false);
  } else if (mapId === 'snow_outpost') {
    // Snow Outpost (Salju): Arctic research dome + ice ridges + frozen pines
    addBox(0, 0, -32, 12, 7, 12, iceMat, '#38bdf8');
    addBox(0, 7, -32, 8.5, 6, 8.5, metalMat, '#38bdf8');
    addBox(0, 13, -32, 2.2, 4, 2.2, accentGlowMat, '#38bdf8');

    addEnterableBuilding(-20, -10, 11, 4.2, 11, iceMat, metalMat, '#93c5fd');
    addEnterableBuilding(20, 10, 11, 4.2, 11, iceMat, metalMat, '#93c5fd');
    addEnterableBuilding(0, 16, 10, 4.0, 10, concreteMat, iceMat, '#60a5fa');

    // Snow-capped evergreen pines (InstancedMesh)
    const pineTrunkGeo = track(new THREE.CylinderGeometry(0.25, 0.35, 3.2, 7));
    const pineConeGeo = track(new THREE.ConeGeometry(1.9, 5.2, 7));
    const pineTrunkMat = track(new THREE.MeshStandardMaterial({ color: 0x4a3420, roughness: 0.9 }));
    const pineLeafMat = track(new THREE.MeshStandardMaterial({ color: 0x1e463a, roughness: 0.8 }));
    const snowCapMat = track(new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.6 }));
    const pineCoords = [[-32, -22], [32, -22], [-34, 20], [34, 20], [-14, -22], [14, -22], [-44, 0], [44, 0], [-24, 34], [24, 34]];
    const pTrunks = new THREE.InstancedMesh(pineTrunkGeo, pineTrunkMat, pineCoords.length);
    const pCones = new THREE.InstancedMesh(pineConeGeo, pineLeafMat, pineCoords.length);
    const pSnow = new THREE.InstancedMesh(pineConeGeo, snowCapMat, pineCoords.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    const p = new THREE.Vector3();
    pineCoords.forEach(([px, pz], i) => {
      const py = groundHeightAt(mapId, px, pz);
      p.set(px, py + 1.6, pz);
      sc.set(1, 1, 1);
      m4.compose(p, q, sc);
      pTrunks.setMatrixAt(i, m4);
      p.set(px, py + 4.4, pz);
      m4.compose(p, q, sc);
      pCones.setMatrixAt(i, m4);
      p.set(px, py + 5.1, pz);
      sc.set(0.84, 0.68, 0.84);
      m4.compose(p, q, sc);
      pSnow.setMatrixAt(i, m4);
      colliders.push({ minX: px - 0.6, maxX: px + 0.6, minY: py, maxY: py + 5, minZ: pz - 0.6, maxZ: pz + 0.6 });
    });
    pTrunks.computeBoundingSphere();
    pCones.computeBoundingSphere();
    pSnow.computeBoundingSphere();
    group.add(pTrunks, pCones, pSnow);
    addCrateCluster(-10, 4, true);
    addCrateCluster(10, -4, false);
  } else if (mapId === 'cyber_metro') {
    // Cyber Metro (Kota Futuristik): Neon monoliths, glowing maglev tracks, enterable cyber hubs
    addBox(0, 0, -32, 12, 22, 12, cyberMat, '#e879f9');
    addBox(0, 22, -32, 13.5, 0.8, 13.5, accentGlowMat, '#e879f9', false);
    addBox(0, 22.8, -32, 2.2, 6, 2.2, accentGlowMat, '#22d3ee');

    addEnterableBuilding(-19, -12, 11, 4.4, 11, cyberMat, darkConcreteMat, '#a855f7');
    addEnterableBuilding(19, -12, 11, 4.4, 11, cyberMat, darkConcreteMat, '#a855f7');
    addEnterableBuilding(-19, 16, 11, 4.4, 11, cyberMat, darkConcreteMat, '#38bdf8');
    addEnterableBuilding(19, 16, 11, 4.4, 11, cyberMat, darkConcreteMat, '#38bdf8');

    // Neon energy pylons
    [[-9, 2], [9, -2], [-28, 2], [28, -2]].forEach(([nx, nz]) => {
      addBox(nx, 0, nz, 1.8, 5.2, 1.8, cyberMat, '#e879f9');
      addBox(nx, 5.2, nz, 2.1, 0.5, 2.1, accentGlowMat, '#22d3ee', false);
    });
    addCrateCluster(-8, -14, true);
    addCrateCluster(8, 14, false);
  } else if (mapId === 'emerald_forest') {
    // Emerald Forest (Hutan): Timber ranger lodges, mossy stone ruins, dense forest canopy
    addEnterableBuilding(-18, -8, 10, 4.2, 10, woodMat, darkConcreteMat, '#166534');
    addEnterableBuilding(18, 8, 10, 4.2, 10, woodMat, darkConcreteMat, '#166534');
    addEnterableBuilding(0, -20, 10, 4.2, 10, concreteMat, woodMat, '#22c55e');

    // Ancient stone monolith landmark
    addBox(0, 0, -34, 7.5, 11, 7.5, concreteMat, '#22c55e');
    addBox(0, 11, -34, 4, 2.5, 4, accentGlowMat, '#22c55e');

    const treeTrunkGeo = track(new THREE.CylinderGeometry(0.35, 0.52, 5.8, 8));
    const canopyGeo = track(new THREE.DodecahedronGeometry(2.6, 0));
    const tMat = track(new THREE.MeshStandardMaterial({ color: 0x5c4028, roughness: 0.9 }));
    const cMat = track(new THREE.MeshStandardMaterial({ color: 0x2d6a3e, flatShading: true, roughness: 0.78 }));
    const treeCoords = [
      [-10, -8], [10, -8], [-12, 12], [12, 12], [-30, -24], [30, -24], [-32, 22], [32, 22],
      [-42, -6], [42, 6], [-26, 2], [26, -2], [-18, 32], [18, 32], [-46, -26], [46, 26],
    ];
    const tMesh = new THREE.InstancedMesh(treeTrunkGeo, tMat, treeCoords.length);
    const cMesh = new THREE.InstancedMesh(canopyGeo, cMat, treeCoords.length);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    const p = new THREE.Vector3();
    treeCoords.forEach(([tx, tz], i) => {
      const ty = groundHeightAt(mapId, tx, tz);
      p.set(tx, ty + 2.9, tz);
      sc.set(1, 1, 1);
      m4.compose(p, q, sc);
      tMesh.setMatrixAt(i, m4);
      p.set(tx, ty + 6.4, tz);
      sc.set(1.1 + (i % 3) * 0.15, 0.95, 1.1 + (i % 3) * 0.15);
      m4.compose(p, q, sc);
      cMesh.setMatrixAt(i, m4);
      colliders.push({ minX: tx - 0.65, maxX: tx + 0.65, minY: ty, maxY: ty + 5, minZ: tz - 0.65, maxZ: tz + 0.65 });
    });
    tMesh.computeBoundingSphere();
    cMesh.computeBoundingSphere();
    group.add(tMesh, cMesh);
    addCrateCluster(-6, 4, false);
    addCrateCluster(6, -4, true);
  } else {
    // harbor_port (Pelabuhan): Ocean harbor edge, shipping containers, cranes, warehouses
    const sea = new THREE.Mesh(
      track(new THREE.PlaneGeometry(290, 90)),
      track(new THREE.MeshStandardMaterial({ color: 0x0369a1, roughness: 0.2, metalness: 0.65 })),
    );
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(0, -0.45, -85);
    group.add(sea);

    // Freight containers
    [
      [-10, -14, 3.2, 3.2, 8.2],
      [10, -14, 3.2, 3.2, 8.2],
      [-24, 6, 8.2, 3.2, 3.2],
      [24, -4, 8.2, 3.2, 3.2],
      [0, -2, 7.8, 3.2, 3.2],
    ].forEach(([cx, cz, cw, ch, cd], i) => {
      addBox(cx, 0, cz, cw, ch, cd, i % 2 === 0 ? containerMat : hazardMat, '#ef4444');
    });
    // Stacked container
    addBox(0, 3.2, -2, 7.6, 3.1, 3.1, metalMat, '#f59e0b');

    // Harbor Gantry Crane Landmark
    addBox(-16, 0, -34, 2.2, 18, 2.2, hazardMat, '#f59e0b');
    addBox(16, 0, -34, 2.2, 18, 2.2, hazardMat, '#f59e0b');
    addBox(0, 18, -34, 36, 2.4, 3.2, hazardMat, '#f59e0b', false);

    addEnterableBuilding(-22, -20, 11, 4.2, 11, metalMat, concreteMat, '#475569');
    addEnterableBuilding(22, 18, 11, 4.2, 11, metalMat, concreteMat, '#475569');
    addCrateCluster(-8, 12, true);
    addCrateCluster(8, 12, false);
  }

  // Place destructible fuel barrels & wooden barricades across every map
  const destructibleCoords: Array<{ kind: 'barrel' | 'barricade'; x: number; z: number }> = [
    { kind: 'barrel', x: -5, z: 10 },
    { kind: 'barrel', x: 5, z: -10 },
    { kind: 'barrel', x: -16, z: 2 },
    { kind: 'barrel', x: 16, z: -2 },
    { kind: 'barricade', x: 0, z: 11 },
    { kind: 'barricade', x: -12, z: -18 },
    { kind: 'barricade', x: 12, z: -18 },
  ];
  destructibleCoords.forEach((dc, idx) => {
    const gy = groundHeightAt(mapId, dc.x, dc.z);
    const prop = buildDestructibleProp(`dest_${idx}`, dc.kind, dc.x, gy, dc.z);
    group.add(prop.mesh);
    colliders.push(prop.collider);
    destructibles.push(prop);
    prop.mesh.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) raycastMeshes.push(o as THREE.Mesh);
    });
  });

  // Perimeter boundary wall ring
  const wallSegments = 24;
  const wallR = def.arenaRadius;
  for (let i = 0; i < wallSegments; i++) {
    const a1 = (i / wallSegments) * Math.PI * 2;
    const a2 = ((i + 1) / wallSegments) * Math.PI * 2;
    const mx = Math.cos((a1 + a2) / 2) * wallR;
    const mz = Math.sin((a1 + a2) / 2) * wallR;
    const len = 2 * wallR * Math.sin(Math.PI / wallSegments) + 1.5;
    const gy = groundHeightAt(mapId, mx, mz);
    const ridgeMesh = new THREE.Mesh(
      track(new THREE.BoxGeometry(len, 3.2, 2.4)),
      mapId === 'desert_arena' ? sandstoneMat : mapId === 'tropical_island' || mapId === 'emerald_forest' ? woodMat : darkConcreteMat,
    );
    ridgeMesh.position.set(mx, gy + 1.4, mz);
    ridgeMesh.rotation.y = -(a1 + a2) / 2 + Math.PI / 2;
    group.add(ridgeMesh);
    colliders.push({ minX: mx - 4.5, maxX: mx + 4.5, minY: gy - 1, maxY: gy + 6, minZ: mz - 4.5, maxZ: mz + 4.5 });
  }

  const spawnPos = (x: number, z: number) => new THREE.Vector3(x, groundHeightAt(mapId, x, z), z);

  const playerSpawn = spawnPos(0, 32);
  const allySpawns = [spawnPos(-12, 30), spawnPos(12, 30), spawnPos(-24, 24), spawnPos(24, 24)];
  const enemySpawns = [
    spawnPos(0, -24), spawnPos(-16, -26), spawnPos(16, -26), spawnPos(-32, -6),
    spawnPos(32, -6), spawnPos(-34, 16), spawnPos(34, 16), spawnPos(-10, -40),
    spawnPos(10, -40), spawnPos(26, -34), spawnPos(-26, -34),
  ];

  const pickupWeapons: WeaponId[] = [
    'ak_rifle', 'sniper', 'shotgun', 'lmg', 'smg', 'grenade', 'smoke_grenade', 'flashbang', 'katana',
  ];
  const pickupCoords: Array<[number, number]> = [
    [-6, 18], [6, 18], [-20, 0], [20, 0], [-12, -8], [12, -8], [0, -18], [0, 26], [14, 24],
  ];

  const pickupSpawns: PickupSpawn[] = pickupCoords.map(([px, pz], i) => ({
    id: `pickup_${i}`,
    weaponId: pickupWeapons[i % pickupWeapons.length],
    x: px,
    y: groundHeightAt(mapId, px, pz),
    z: pz,
  }));

  // 5 drivable vehicles positioned on clear lanes across the arena
  const vehicleSpawns: VehicleSpawn[] = [
    { id: 'veh_jeep', type: 'jeep', x: -12, y: groundHeightAt(mapId, -12, 24), z: 24, yaw: 0.3 },
    { id: 'veh_sports', type: 'sports_car', x: 12, y: groundHeightAt(mapId, 12, 24), z: 24, yaw: -0.3 },
    { id: 'veh_moto', type: 'motorcycle', x: -26, y: groundHeightAt(mapId, -26, 0), z: 0, yaw: 1.5 },
    { id: 'veh_tank', type: 'tank', x: 26, y: groundHeightAt(mapId, 26, 0), z: 0, yaw: -1.5 },
    { id: 'veh_heli', type: 'helicopter', x: 0, y: groundHeightAt(mapId, 0, -12), z: -12, yaw: 0 },
  ];

  return {
    group,
    colliders,
    raycastMeshes,
    doors,
    destructibles,
    vehicleSpawns,
    playerSpawn,
    allySpawns,
    enemySpawns,
    pickupSpawns,
    minimapRects,
    disposables,
  };
}
