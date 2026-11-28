import * as THREE from 'three';
import { BoxCollider } from './rules';
import { MapDef, TimeOfDay, WeatherType } from './types';

export interface DoorEntity {
  id: string;
  hinge: THREE.Group;
  collider: BoxCollider;
  open: boolean;
  angle: number;
  cx: number;
  cy: number;
  cz: number;
}

export interface DestructibleEntity {
  id: string;
  kind: 'barrel' | 'barricade';
  mesh: THREE.Group;
  collider: BoxCollider;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  x: number;
  y: number;
  z: number;
}

export interface SmokeCloudEntity {
  pos: THREE.Vector3;
  radius: number;
  life: number;
  mesh: THREE.Mesh;
}

export class WeatherAndCycleController {
  private rainMesh: THREE.InstancedMesh;
  private rainDrops: Array<{ x: number; y: number; z: number; speed: number }> = [];
  private mat4 = new THREE.Matrix4();
  private quat = new THREE.Quaternion();
  private scale = new THREE.Vector3(1, 1, 1);
  private pos = new THREE.Vector3();
  private lightningTimer = 7;
  private lightningFlash = 0;

  constructor(scene: THREE.Scene) {
    const dropGeo = new THREE.BoxGeometry(0.04, 1.15, 0.04);
    const dropMat = new THREE.MeshBasicMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const count = 420;
    this.rainMesh = new THREE.InstancedMesh(dropGeo, dropMat, count);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    for (let i = 0; i < count; i++) {
      this.rainDrops.push({
        x: (Math.random() - 0.5) * 90,
        y: Math.random() * 28,
        z: (Math.random() - 0.5) * 90,
        speed: 22 + Math.random() * 14,
      });
    }
    this.rainMesh.computeBoundingSphere();
    scene.add(this.rainMesh);
  }

  public update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    weather: WeatherType,
    timeOfDay: TimeOfDay,
    mapDef: MapDef,
    scene: THREE.Scene,
    skyMaterial: THREE.ShaderMaterial,
    keyLight: THREE.DirectionalLight,
    hemiLight: THREE.HemisphereLight,
  ): { weatherLabel: string; timeLabel: string; thunderTriggered: boolean } {
    // Determine normalized day factor (0 = noon, 0.5 = dusk, 1 = night)
    let nightFactor = 0;
    let timeLabel = 'Daylight';
    if (timeOfDay === 'day') {
      nightFactor = 0;
      timeLabel = 'Daylight';
    } else if (timeOfDay === 'dusk') {
      nightFactor = 0.5;
      timeLabel = 'Dusk';
    } else if (timeOfDay === 'night') {
      nightFactor = 0.92;
      timeLabel = 'Midnight';
    } else {
      // Smooth auto cycle (~180s full period)
      const cycle = (Math.sin(elapsed * 0.035 - Math.PI / 2) + 1) * 0.5;
      nightFactor = cycle * 0.72;
      timeLabel = nightFactor < 0.25 ? 'Daylight' : nightFactor < 0.52 ? 'Golden Dusk' : 'Night Ops';
    }

    const skyTopBase = new THREE.Color(mapDef.skyTop);
    const skyBotBase = new THREE.Color(mapDef.skyBottom);
    const fogBase = new THREE.Color(mapDef.fogColor);
    const nightSky = new THREE.Color(0x050914);
    const duskTint = new THREE.Color(0x7c2d12);

    const topC = skyTopBase.clone().lerp(nightSky, nightFactor);
    const botC = skyBotBase
      .clone()
      .lerp(duskTint, Math.max(0, 1 - Math.abs(nightFactor - 0.45) * 3) * 0.45)
      .lerp(nightSky, nightFactor * 0.82);

    skyMaterial.uniforms.uTopColor.value.copy(topC);
    skyMaterial.uniforms.uBottomColor.value.copy(botC);

    // Sun angle & intensity
    const sunAngle = 0.95 - nightFactor * 0.75;
    keyLight.position.set(Math.cos(sunAngle) * 55, Math.max(12, Math.sin(sunAngle) * 65), 35);
    keyLight.intensity = Math.max(0.65, mapDef.sunIntensity * (1 - nightFactor * 0.62));
    hemiLight.intensity = Math.max(0.45, 0.9 * (1 - nightFactor * 0.45));

    // Weather particles & fog
    let weatherLabel = 'Clear';
    let thunderTriggered = false;
    const isRain = weather === 'rain' || weather === 'storm';
    this.rainMesh.visible = isRain;

    if (isRain) {
      weatherLabel = weather === 'storm' ? 'Thunderstorm' : 'Rain';
      for (let i = 0; i < this.rainDrops.length; i++) {
        const d = this.rainDrops[i];
        d.y -= d.speed * dt;
        if (d.y < 0) {
          d.y = 26 + Math.random() * 6;
          d.x = playerPos.x + (Math.random() - 0.5) * 75;
          d.z = playerPos.z + (Math.random() - 0.5) * 75;
        }
        this.pos.set(d.x, d.y, d.z);
        this.mat4.compose(this.pos, this.quat, this.scale);
        this.rainMesh.setMatrixAt(i, this.mat4);
      }
      this.rainMesh.instanceMatrix.needsUpdate = true;
    }

    if (weather === 'storm') {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 6 + Math.random() * 8;
        this.lightningFlash = 1.0;
        thunderTriggered = true;
      }
      if (this.lightningFlash > 0) {
        this.lightningFlash = Math.max(0, this.lightningFlash - dt * 4.5);
        keyLight.intensity += this.lightningFlash * 3.8;
      }
    } else if (weather === 'fog') {
      weatherLabel = 'Dense Fog';
    }

    const targetFog = fogBase.clone().lerp(nightSky, nightFactor * 0.78);
    if (scene.fog instanceof THREE.FogExp2) {
      scene.fog.color.copy(targetFog);
      const densityMult = weather === 'fog' ? 2.45 : weather === 'storm' ? 1.65 : weather === 'rain' ? 1.35 : 1.0;
      scene.fog.density = mapDef.fogDensity * densityMult;
    }

    return { weatherLabel, timeLabel, thunderTriggered };
  }

  public dispose() {
    this.rainMesh.geometry.dispose();
    (this.rainMesh.material as THREE.Material).dispose();
  }
}

export function buildInteractiveDoor(
  id: string,
  cx: number,
  cy: number,
  cz: number,
  width = 3.1,
  height = 3.1,
  accentHex = '#38bdf8',
): DoorEntity {
  const hinge = new THREE.Group();
  hinge.position.set(cx - width / 2, cy, cz);

  const doorPanel = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, 0.22),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.68 }),
  );
  doorPanel.position.set(width / 2, height / 2, 0);

  const strip = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.75, 0.14, 0.26),
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(accentHex),
      emissive: new THREE.Color(accentHex),
      emissiveIntensity: 0.75,
    }),
  );
  strip.position.set(width / 2, height * 0.56, 0);
  hinge.add(doorPanel, strip);

  const collider: BoxCollider = {
    minX: cx - width / 2,
    maxX: cx + width / 2,
    minY: cy,
    maxY: cy + height,
    minZ: cz - 0.25,
    maxZ: cz + 0.25,
    tag: `door:${id}`,
    disabled: false,
  };

  return { id, hinge, collider, open: false, angle: 0, cx, cy, cz };
}

export function buildDestructibleProp(
  id: string,
  kind: 'barrel' | 'barricade',
  x: number,
  y: number,
  z: number,
): DestructibleEntity {
  const group = new THREE.Group();
  group.position.set(x, y, z);

  if (kind === 'barrel') {
    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.58, 0.58, 1.45, 14),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.42, metalness: 0.55 }),
    );
    body.position.y = 0.725;
    const stripe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.6, 0.6, 0.24, 14),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.5 }),
    );
    stripe.position.y = 0.75;
    group.add(body, stripe);
    return {
      id,
      kind,
      mesh: group,
      collider: {
        minX: x - 0.65,
        maxX: x + 0.65,
        minY: y,
        maxY: y + 1.5,
        minZ: z - 0.65,
        maxZ: z + 0.65,
        tag: `destructible:${id}`,
        penetrable: true,
      },
      hp: 45,
      maxHp: 45,
      destroyed: false,
      x,
      y,
      z,
    };
  }

  // wooden barricade (penetrable + destructible)
  const plankMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.8 });
  const postMat = new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.85 });
  const board = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.35, 0.35), plankMat);
  board.position.y = 0.85;
  const postL = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.55, 0.42), postMat);
  postL.position.set(-1.25, 0.77, 0);
  const postR = postL.clone();
  postR.position.x = 1.25;
  group.add(board, postL, postR);

  return {
    id,
    kind,
    mesh: group,
    collider: {
      minX: x - 1.45,
      maxX: x + 1.45,
      minY: y,
      maxY: y + 1.55,
      minZ: z - 0.25,
      maxZ: z + 0.25,
      tag: `destructible:${id}`,
      penetrable: true,
    },
    hp: 90,
    maxHp: 90,
    destroyed: false,
    x,
    y,
    z,
  };
}
