import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { soundEngine } from './audio';
import {
  CHARACTER_LIST,
  CHARACTERS,
  createDefaultGunsmithMap,
  GAME_MODES,
  MAPS,
  MP_MODES,
  VEHICLES,
  WEAPONS,
} from './catalog';
import { buildArenaMap, BuiltArena, groundHeightAt } from './maps';
import {
  buildAirdropCrateMesh,
  buildCharacterModel,
  buildTransportPlaneMesh,
  buildWeaponModel,
  buildWeaponPickupMesh,
  CharacterRig,
} from './models';
import {
  ArenaSocketClient,
  RemotePlayerState,
  ServerPingMarker,
  sharedSocketClient,
} from './network';
import {
  calculateDamage,
  calculateExplosionDamage,
  calculatePenetrationDamage,
  calculateRankChange,
  calculateVehicleDamage,
  computeBattleRoyaleZoneRadius,
  computeEffectiveWeaponStats,
  createWeaponSlotState,
  determineMatchMvp,
  evaluateMatchState,
  performReload,
  rayIntersectsBox,
  resolveCylinderBoxCollision,
  swapGroundWeapon,
} from './rules';
import { createContactShadowTexture } from './textures';
import {
  CameraMode,
  CharacterCustomization,
  CharacterId,
  ConnectionStatus,
  GameModeId,
  GameSettings,
  GameState,
  HudSnapshot,
  KillFeedEntry,
  MapId,
  MatchOutcome,
  MinimapActor,
  MultiplayerModeId,
  PingMarkerHud,
  RemoteMarker3D,
  ScoreboardRow,
  TeamColor,
  TeammateHudStatus,
  TimeOfDay,
  WeaponGunsmithConfig,
  WeaponId,
  WeaponSlotState,
  WeatherType,
} from './types';
import { buildVehicleModel, VehicleEntity } from './vehicles';
import { DestructibleEntity, DoorEntity, SmokeCloudEntity, WeatherAndCycleController } from './worldFx';

type BotPolicy = 'flanker' | 'kiter' | 'rusher';

interface BotEntity {
  id: string;
  name: string;
  characterId: CharacterId;
  team: 'ally' | 'enemy';
  policy: BotPolicy;
  isZombie: boolean;
  rig: CharacterRig;
  x: number;
  y: number;
  z: number;
  vy: number;
  yaw: number;
  hp: number;
  maxHp: number;
  armor: number;
  maxArmor: number;
  alive: boolean;
  respawnTimer: number;
  koTimer: number;
  hitFlashTimer: number;
  stunTimer: number;
  flashTimer: number;
  weaponId: WeaponId;
  fireCooldown: number;
  windupTimer: number;
  strafeDir: number;
  strafeSwitchTimer: number;
  walkPhase: number;
  kills: number;
  deaths: number;
  score: number;
  muzzleTimer: number;
  patrolTarget: THREE.Vector3;
}

interface PickupEntity {
  id: string;
  weaponId: WeaponId;
  mesh: THREE.Group;
  x: number;
  y: number;
  z: number;
  active: boolean;
  respawnTimer: number;
}

interface AirdropEntity {
  id: string;
  weaponId: WeaponId;
  mesh: THREE.Group;
  chute: THREE.Group;
  x: number;
  y: number;
  z: number;
  targetY: number;
  landed: boolean;
  active: boolean;
}

interface GrenadeEntity {
  active: boolean;
  kind: 'frag' | 'smoke' | 'flash';
  mesh: THREE.Group;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fuse: number;
  ownerIsPlayer: boolean;
  ownerTeam: 'ally' | 'enemy';
}

interface ParticleSlot {
  active: boolean;
  life: number;
  maxLife: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  scale: number;
  color: THREE.Color;
}

interface TracerSlot {
  active: boolean;
  life: number;
  mesh: THREE.Mesh;
}

interface ShockwaveSlot {
  active: boolean;
  life: number;
  maxLife: number;
  mesh: THREE.Mesh;
}

interface ReplayFrame {
  px: number;
  py: number;
  pz: number;
  pyaw: number;
  ppitch: number;
  bots: Array<{ id: string; x: number; y: number; z: number; yaw: number; alive: boolean }>;
}

// Pre-allocated scratch math objects (Zero-GC loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _euler = new THREE.Euler();

export class BattleArenaEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private keyLight: THREE.DirectionalLight;
  private rimLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private muzzleLight: THREE.PointLight;
  private muzzleLightTimer = 0;
  private skyMaterial: THREE.ShaderMaterial;
  private skyMesh: THREE.Mesh;
  private contactShadowTex: THREE.CanvasTexture;
  private weatherController: WeatherAndCycleController;

  private arena: BuiltArena | null = null;
  private mapId: MapId = 'tropical_island';
  private modeId: GameModeId = 'tdm';
  private gameState: GameState = 'title';
  private settings: GameSettings;
  private customization: CharacterCustomization;
  private loadout: [WeaponId, WeaponId, WeaponId, WeaponId];
  private gunsmith: Record<WeaponId, WeaponGunsmithConfig>;
  private callsign: string;
  private ranked = false;
  private customRoomId: string | null = null;

  // Callbacks
  private onHudUpdate: (hud: HudSnapshot) => void;
  private onMatchEnd: (outcome: MatchOutcome) => void;
  private onPauseRequest: () => void;
  private onScoreboardToggle: (open: boolean) => void;
  private onChatOpenRequest?: () => void;

  // Player state
  private playerPos = new THREE.Vector3(0, 0, 32);
  private playerVel = new THREE.Vector3();
  private playerYaw = 0;
  private playerPitch = 0;
  private playerGrounded = true;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private playerHp = 100;
  private playerMaxHp = 100;
  private playerArmor = 50;
  private playerMaxArmor = 50;
  private playerDead = false;
  private playerRespawnTimer = 0;
  private playerKills = 0;
  private playerDeaths = 0;
  private playerHeadshots = 0;
  private playerDamageDealt = 0;
  private playerScore = 0;
  private playerWalkPhase = 0;
  private footstepAccum = 0;
  private damageFlash = 0;
  private flashbangIntensity = 0;
  private hitMarker: 'none' | 'body' | 'head' = 'none';
  private hitMarkerTimer = 0;
  private cameraTrauma = 0;
  private recoilOffset = 0;
  private hitstopTimer = 0;

  // Hero Active Skill [Q]
  private skillCooldown = 0;
  private skillActiveTimer = 0;

  // Weapons & Viewmodel
  private slots: WeaponSlotState[] = [];
  private activeSlot = 0;
  private fireCooldown = 0;
  private meleeSwingTimer = 0;
  private isReloading = false;
  private reloadTimer = 0;
  private viewModelPivot = new THREE.Group();
  private viewModelWeapon: THREE.Group | null = null;
  private viewModelMuzzle: THREE.Object3D | null = null;
  private viewModelMuzzleTimer = 0;
  private thirdPersonRig: CharacterRig | null = null;

  // World entities
  private bots: BotEntity[] = [];
  private pickups: PickupEntity[] = [];
  private vehicles: VehicleEntity[] = [];
  private activeVehicle: VehicleEntity | null = null;
  private doors: DoorEntity[] = [];
  private destructibles: DestructibleEntity[] = [];
  private smokeClouds: SmokeCloudEntity[] = [];
  private airdrops: AirdropEntity[] = [];
  private remotePlayers = new Map<
    string,
    {
      state: RemotePlayerState;
      rig: CharacterRig;
      currentWeaponId: WeaponId;
      smoothX: number;
      smoothY: number;
      smoothZ: number;
      smoothYaw: number;
      walkPhase: number;
      muzzleTimer: number;
    }
  >();

  // Online Authoritative Multiplayer State
  private isMultiplayer = false;
  private mpModeId: MultiplayerModeId | undefined = undefined;
  private mpRoomCode: string | null = null;
  private myTeam: TeamColor = 'blue';
  private mpBlueScore = 0;
  private mpRedScore = 0;
  private mpFriendlyFire = false;
  private mpAllowRespawn = true;
  private mpAllowRevive = false;
  private isDowned = false;
  private bleedoutTimer = 0;
  private connectionStatus: ConnectionStatus = 'disconnected';
  private pingMs = 0;
  private inLobbyPreview = false;
  private lobbyPreviewPlayers: RemotePlayerState[] = [];
  private serverPings: ServerPingMarker[] = [];
  private pingMeshes = new Map<string, THREE.Group>();
  private mpEndedEmitted = false;

  // Battle Royale Plane, Parachute & Zone
  private isParachuting = false;
  private canDropFromPlane = false;
  private planeMesh: THREE.Group | null = null;
  private planeProgress = 0;
  private playerChuteMesh: THREE.Group | null = null;
  private airdropTimer = 38;
  private airdropAlert: string | null = null;
  private airdropAlertTimer = 0;

  // Match & Mode state
  private matchTimeRemaining = 240;
  private matchElapsed = 0;
  private allyScore = 0;
  private enemyScore = 0;
  private waveNumber = 1;
  private zombiesRemainingInWave = 0;
  private killFeed: KillFeedEntry[] = [];
  private killFeedCounter = 1;
  private brZoneRadius = 66;
  private brZoneCenter = { x: 0, z: 0 };
  private brZoneRingMesh: THREE.Mesh | null = null;
  private brZoneTickTimer = 0;
  private weatherLabel = 'Clear';
  private timeOfDayLabel = 'Daylight';
  private lastVictory = false;
  private victoryOrbitAngle = 0;

  // Kill Replay Buffer (3 seconds @ 15Hz = 45 frames)
  private replayFrames: ReplayFrame[] = [];
  private replayRecordAccum = 0;
  private killReplayActive = false;
  private killReplayIndex = 0;
  private killReplayStepAccum = 0;

  // Pooled FX
  private particles: ParticleSlot[] = [];
  private particleInstanced: THREE.InstancedMesh;
  private particleCursor = 0;
  private tracers: TracerSlot[] = [];
  private tracerCursor = 0;
  private shockwaves: ShockwaveSlot[] = [];
  private shockwaveCursor = 0;
  private grenades: GrenadeEntity[] = [];

  // Input
  private keys = new Set<string>();
  private justPressed = new Set<string>();
  private mouseDownLeft = false;
  private mouseDownRight = false;
  private touchMove = { x: 0, y: 0 };
  private touchLookDelta = { x: 0, y: 0 };
  private touchFiring = false;
  private touchAiming = false;
  private touchCrouching = false;

  // Loop & Perf
  private frameId = 0;
  private lastTime = performance.now();
  private hudEmitTimer = 0;
  private netSyncTimer = 0;
  private fpsCounter = 60;
  private fpsFrames = 0;
  private fpsTimer = 0;
  private flyoverAngle = 0;
  private disposed = false;
  private socketClient: ArenaSocketClient;
  private unsubSocket: (() => void) | null = null;

  constructor(params: {
    container: HTMLElement;
    settings: GameSettings;
    customization: CharacterCustomization;
    loadout: [WeaponId, WeaponId, WeaponId, WeaponId];
    gunsmith?: Record<WeaponId, WeaponGunsmithConfig>;
    callsign: string;
    mapId: MapId;
    modeId: GameModeId;
    ranked?: boolean;
    socketClient?: ArenaSocketClient;
    onHudUpdate: (hud: HudSnapshot) => void;
    onMatchEnd: (outcome: MatchOutcome) => void;
    onPauseRequest: () => void;
    onScoreboardToggle: (open: boolean) => void;
    onChatOpenRequest?: () => void;
  }) {
    this.container = params.container;
    this.settings = { ...params.settings };
    this.customization = params.customization;
    this.loadout = [...params.loadout] as [WeaponId, WeaponId, WeaponId, WeaponId];
    this.gunsmith = params.gunsmith || createDefaultGunsmithMap();
    this.callsign = params.callsign;
    this.mapId = params.mapId;
    this.modeId = params.modeId;
    this.ranked = Boolean(params.ranked);
    this.socketClient = params.socketClient || sharedSocketClient;
    this.onHudUpdate = params.onHudUpdate;
    this.onMatchEnd = params.onMatchEnd;
    this.onPauseRequest = params.onPauseRequest;
    this.onScoreboardToggle = params.onScoreboardToggle;
    this.onChatOpenRequest = params.onChatOpenRequest;

    this.isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl && this.settings.quality !== 'low',
      powerPreference: 'high-performance',
      preserveDrawingBuffer: this.isSoftwareGl,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.applyRendererQuality();

    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(this.settings.fov, width / height, 0.1, 360);
    this.scene.add(this.camera);
    this.camera.add(this.viewModelPivot);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.skyMaterial = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTopColor: { value: new THREE.Color(0x0f4c9c) },
        uBottomColor: { value: new THREE.Color(0x93d5fa) },
        uSunColor: { value: new THREE.Color(0xfff1cf) },
        uSunDir: { value: new THREE.Vector3(42, 68, 36).normalize() },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uBottomColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        uniform float uTime;
        varying vec3 vWorldDir;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float noise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 3; i++) {
            v += a * noise2(p);
            p *= 2.03;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 sky = mix(uBottomColor, uTopColor, pow(h, 0.62));
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          sky += uSunColor * pow(sunDot, 10.0) * 0.28;
          sky += uSunColor * smoothstep(0.9965, 0.9992, sunDot) * 1.1;
          if (dir.y > 0.04) {
            vec2 cloudUv = dir.xz / (dir.y + 0.22) * 1.3 + vec2(uTime * 0.012, uTime * 0.006);
            float c = fbm(cloudUv);
            float mask = smoothstep(0.54, 0.82, c) * smoothstep(0.04, 0.28, dir.y);
            vec3 cloudCol = mix(uBottomColor * 1.15, vec3(1.0, 0.98, 0.95), 0.72);
            sky = mix(sky, cloudCol, mask * 0.42);
          }
          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(280, 28, 18), this.skyMaterial);
    this.skyMesh.frustumCulled = false;
    this.scene.add(this.skyMesh);

    this.hemiLight = new THREE.HemisphereLight(0x8ad4ff, 0x6f5a3c, 0.75);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff3d6, 2.25);
    this.keyLight.position.set(42, 68, 36);
    this.keyLight.castShadow = !this.isSoftwareGl && this.settings.quality !== 'low';
    const smSize = this.settings.quality === 'high' || this.settings.quality === 'ultra' ? 2048 : 1024;
    this.keyLight.shadow.mapSize.set(smSize, smSize);
    this.keyLight.shadow.camera.near = 10;
    this.keyLight.shadow.camera.far = 175;
    const d = 68;
    this.keyLight.shadow.camera.left = -d;
    this.keyLight.shadow.camera.right = d;
    this.keyLight.shadow.camera.top = d;
    this.keyLight.shadow.camera.bottom = -d;
    this.keyLight.shadow.bias = -0.0005;
    this.keyLight.shadow.normalBias = 0.02;
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x93c5fd, 0.78);
    this.rimLight.position.set(-44, 34, -48);
    this.scene.add(this.rimLight);

    this.muzzleLight = new THREE.PointLight(0xffb703, 0, 15, 1.6);
    this.scene.add(this.muzzleLight);

    this.contactShadowTex = createContactShadowTexture();
    this.weatherController = new WeatherAndCycleController(this.scene);

    // Pooled particle InstancedMesh (160 slots)
    const pGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
    const pMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.particleInstanced = new THREE.InstancedMesh(pGeo, pMat, 160);
    this.particleInstanced.frustumCulled = false;
    this.scene.add(this.particleInstanced);
    for (let i = 0; i < 160; i++) {
      this.particles.push({
        active: false,
        life: 0,
        maxLife: 0.4,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        scale: 0,
        color: new THREE.Color(0xf59e0b),
      });
      _mat4.makeScale(0, 0, 0);
      this.particleInstanced.setMatrixAt(i, _mat4);
      this.particleInstanced.setColorAt(i, this.particles[i].color);
    }

    // Pooled volumetric glowing tracer bolts (24 slots)
    const tracerGeo = new THREE.CylinderGeometry(0.028, 0.012, 1, 6);
    for (let i = 0; i < 24; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfde047,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(tracerGeo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.scene.add(mesh);
      this.tracers.push({ active: false, life: 0, mesh });
    }

    // Pooled explosion shockwave rings (4 slots)
    const swGeo = new THREE.RingGeometry(0.75, 1.0, 28);
    swGeo.rotateX(-Math.PI / 2);
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xfb923c,
        transparent: true,
        opacity: 0.85,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(swGeo, mat);
      mesh.visible = false;
      this.scene.add(mesh);
      this.shockwaves.push({ active: false, life: 0, maxLife: 0.38, mesh });
    }

    // Pooled grenade entities (8 slots)
    for (let i = 0; i < 8; i++) {
      const built = buildWeaponModel('grenade');
      built.group.scale.setScalar(1.6);
      built.group.visible = false;
      this.scene.add(built.group);
      this.grenades.push({
        active: false,
        kind: 'frag',
        mesh: built.group,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        fuse: 0,
        ownerIsPlayer: false,
        ownerTeam: 'ally',
      });
    }

    // BR Safe Zone translucent cylinder wall
    const ringGeo = new THREE.CylinderGeometry(1, 1, 28, 48, 1, true);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.brZoneRingMesh = new THREE.Mesh(ringGeo, ringMat);
    this.brZoneRingMesh.visible = false;
    this.scene.add(this.brZoneRingMesh);

    this.unsubSocket = this.socketClient.onEvent((evt) => {
      if (evt.type === 'status') {
        this.connectionStatus = evt.status;
        this.pingMs = evt.pingMs;
        if (this.gameState === 'playing') this.emitHud(false);
      } else if (evt.type === 'state') {
        this.mpBlueScore = evt.blueScore;
        this.mpRedScore = evt.redScore;
        this.serverPings = evt.pings || [];
        if (this.isMultiplayer || this.inLobbyPreview) {
          this.syncRemotePlayers(evt.players);
        }
        if (this.isMultiplayer && this.gameState === 'playing') {
          this.matchTimeRemaining = evt.matchTimer;
          const me = evt.players.find((p) => p.id === this.socketClient.playerId);
          if (me) {
            this.playerHp = me.hp;
            this.playerArmor = me.armor ?? this.playerArmor;
            this.playerDead = !me.alive;
            this.isDowned = Boolean(me.downed);
            this.bleedoutTimer = me.bleedoutTimer || 0;
            this.playerRespawnTimer = me.respawnTimer || 0;
            this.playerKills = me.kills || 0;
            this.playerDeaths = me.deaths || 0;
            this.playerScore = me.score || 0;
            this.myTeam = me.team;
          }
        }
      } else if (evt.type === 'shot' && evt.playerId !== this.socketClient.playerId) {
        const start = new THREE.Vector3(...evt.origin);
        const end = start.clone().addScaledVector(new THREE.Vector3(...evt.dir), 48);
        const rp = this.remotePlayers.get(evt.playerId);
        const isAlly = rp ? this.isTeammate(rp.state) : false;
        this.spawnTracer(start, end, isAlly ? 0x38bdf8 : 0xf87171);
        if (rp) {
          rp.muzzleTimer = 0.06;
          rp.rig.muzzleFlash.visible = true;
        }
        const dist = start.distanceTo(this.playerPos);
        if (dist < 58 && this.gameState === 'playing') {
          soundEngine.playShot((evt.weaponId as WeaponId) || 'assault_rifle', Math.max(0.12, 1 - dist / 58));
        }
      } else if (evt.type === 'grenade_thrown' && evt.playerId !== this.socketClient.playerId) {
        const orig = new THREE.Vector3(...evt.origin);
        const dir = new THREE.Vector3(...evt.dir);
        const wId = (evt.weaponId as WeaponId) || 'grenade';
        const kind = WEAPONS[wId]?.tacticalEffect || 'frag';
        this.spawnGrenade(orig, dir, false, 'enemy', kind);
      } else if (evt.type === 'explosion') {
        const pos = new THREE.Vector3(evt.x, evt.y, evt.z);
        const dist = pos.distanceTo(this.playerPos);
        soundEngine.playExplosion(Math.max(0.15, 1 - dist / 75));
        this.spawnParticleBurst(pos, 28, 0xf97316, 11);
        this.spawnShockwave(pos);
        if (dist < 22) {
          this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.65 * (1 - dist / 22));
        }
      } else if (evt.type === 'hit_confirm' && this.isMultiplayer) {
        this.hitMarker = evt.headshot ? 'head' : 'body';
        this.hitMarkerTimer = 0.17;
        this.playerDamageDealt += evt.damage;
        if (evt.killed && evt.headshot) this.playerHeadshots += 1;
        soundEngine.playHitMarker(evt.headshot);
        this.emitHud(true);
      } else if (evt.type === 'damaged' && this.isMultiplayer) {
        this.playerHp = evt.hp;
        this.playerArmor = evt.armor;
        this.playerDead = !evt.alive;
        this.isDowned = evt.downed;
        this.playerRespawnTimer = evt.respawnTimer;
        this.damageFlash = 0.9;
        this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.35);
        soundEngine.playPlayerHurt();
        if (!evt.alive && this.activeVehicle) {
          this.activeVehicle.occupiedByPlayer = false;
          this.activeVehicle = null;
        }
        this.updateCameraViewModelVisibility();
        this.emitHud(true);
      } else if (evt.type === 'revived' && this.isMultiplayer) {
        if (evt.targetId === this.socketClient.playerId) {
          this.isDowned = false;
          this.bleedoutTimer = 0;
          this.playerHp = evt.hp;
          soundEngine.playPickup();
          this.emitHud(true);
        }
      } else if (evt.type === 'respawned' && this.isMultiplayer) {
        const gy = groundHeightAt(this.mapId, evt.x, evt.z);
        this.playerPos.set(evt.x, gy, evt.z);
        this.playerYaw = evt.yaw;
        this.playerPitch = 0;
        this.playerVel.set(0, 0, 0);
        this.playerHp = evt.hp;
        this.playerArmor = evt.armor;
        this.playerDead = false;
        this.isDowned = false;
        this.bleedoutTimer = 0;
        this.flashbangIntensity = 0;
        this.updateCameraViewModelVisibility();
        this.emitHud(true);
      } else if (evt.type === 'server_correction' && this.isMultiplayer) {
        const gy = groundHeightAt(this.mapId, evt.x, evt.z);
        this.playerPos.set(evt.x, Math.max(evt.y, gy), evt.z);
        this.playerVel.set(0, 0, 0);
      } else if (evt.type === 'kill_feed' && this.isMultiplayer) {
        const kTeam = evt.killerTeam === this.myTeam ? 'ally' : 'enemy';
        this.pushKillFeed(evt.killer, evt.victim, evt.weaponName, evt.headshot, kTeam);
        this.emitHud(true);
      } else if (evt.type === 'ping_marker' && this.isMultiplayer) {
        if (!this.serverPings.some((pg) => pg.id === evt.marker.id)) {
          this.serverPings.push(evt.marker);
        }
        soundEngine.playAirdropChime();
        this.emitHud(true);
      } else if (evt.type === 'door') {
        const door = this.doors.find((dr) => dr.id === evt.doorId);
        if (door) {
          door.open = evt.open;
          door.collider.disabled = evt.open;
        }
      } else if (evt.type === 'match_result' && this.isMultiplayer && !this.mpEndedEmitted) {
        this.finishMultiplayerMatch(evt);
      }
    });

    this.bindEvents();
    this.loadArena(this.mapId);
    this.setupMatchState(false);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.updateTitleFlyover(0);
    this.renderer.render(this.scene, this.camera);
    this.lastTime = performance.now();
    this.scheduleNextTick();
  }

  private applyRendererQuality() {
    const q = this.settings.quality;
    const dprCap = q === 'ultra' ? 2 : q === 'high' ? 1.5 : q === 'medium' ? 1.2 : 1;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, dprCap));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && q !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height, false);
  }

  public updateSettings(next: GameSettings) {
    const prevQuality = this.settings.quality;
    this.settings = { ...next };
    soundEngine.updateSettings(this.settings);
    if (prevQuality !== next.quality) {
      this.applyRendererQuality();
      if (this.keyLight) {
        this.keyLight.castShadow = !this.isSoftwareGl && next.quality !== 'low';
      }
    }
    this.updateCameraViewModelVisibility();
  }

  public setCustomization(next: CharacterCustomization, callsign: string) {
    this.customization = next;
    this.callsign = callsign;
    this.rebuildThirdPersonRig();
  }

  public setGunsmith(next: Record<WeaponId, WeaponGunsmithConfig>) {
    this.gunsmith = next;
    if (this.gameState === 'title') {
      this.slots = this.loadout.map((w) => createWeaponSlotState(w, this.gunsmith[w]));
      this.rebuildViewModelWeapon();
    }
  }

  public setRanked(ranked: boolean) {
    this.ranked = ranked;
  }

  public setRoomId(roomId: string | null) {
    this.customRoomId = roomId;
  }

  public setLoadout(loadout: [WeaponId, WeaponId, WeaponId, WeaponId]) {
    this.loadout = [...loadout] as [WeaponId, WeaponId, WeaponId, WeaponId];
    if (this.gameState === 'title') {
      this.slots = this.loadout.map((w) => createWeaponSlotState(w, this.gunsmith[w]));
      this.activeSlot = 0;
      this.rebuildViewModelWeapon();
    }
  }

  public setCameraMode(mode: CameraMode) {
    this.settings.cameraMode = mode;
    this.updateCameraViewModelVisibility();
    if (this.gameState === 'playing') {
      this.updateCamera(1);
      this.renderer.render(this.scene, this.camera);
    }
  }

  public getMinimapRects(): Array<{ x: number; z: number; w: number; d: number; color: string }> {
    return this.arena ? this.arena.minimapRects : [];
  }

  public setMapAndMode(mapId: MapId, modeId: GameModeId) {
    const mapChanged = mapId !== this.mapId;
    this.mapId = mapId;
    this.modeId = modeId;
    if (mapChanged) {
      this.loadArena(mapId);
    }
    if (this.gameState === 'title') {
      this.setupMatchState(false);
      this.updateTitleFlyover(0);
      this.renderer.render(this.scene, this.camera);
    }
  }

  public setLobbyPreview(active: boolean, players?: RemotePlayerState[]) {
    this.inLobbyPreview = active;
    if (players) {
      this.lobbyPreviewPlayers = players;
      this.syncRemotePlayers(players);
    }
    if (!active && !this.isMultiplayer) {
      for (const [, rp] of this.remotePlayers) this.scene.remove(rp.rig.root);
      this.remotePlayers.clear();
    }
  }

  public startMatch(mapId?: MapId, modeId?: GameModeId, fromUserGesture = true, roomId?: string | null) {
    this.isMultiplayer = false;
    this.mpModeId = undefined;
    this.mpRoomCode = null;
    this.mpEndedEmitted = false;
    this.inLobbyPreview = false;

    if (mapId && mapId !== this.mapId) {
      this.mapId = mapId;
      this.loadArena(mapId);
    } else if (mapId) {
      this.mapId = mapId;
    }
    if (modeId) this.modeId = modeId;
    if (roomId !== undefined) this.customRoomId = roomId;

    this.killReplayActive = false;
    this.gameState = 'playing';
    this.setupMatchState(true);
    this.updateCamera(1);
    this.renderer.render(this.scene, this.camera);

    if (fromUserGesture) {
      soundEngine.unlock();
      soundEngine.startMusic();
      this.requestPointerLockSafe();
    }
    this.emitHud(true);
  }

  public startMultiplayerMatch(params: {
    mapId: MapId;
    modeId: MultiplayerModeId;
    roomCode: string;
    weather?: WeatherType;
    timeOfDay?: TimeOfDay;
    friendlyFire: boolean;
    allowRespawn: boolean;
    allowRevive: boolean;
    spawn: { x: number; y: number; z: number; yaw: number; team: TeamColor };
    fromUserGesture?: boolean;
  }) {
    this.isMultiplayer = true;
    this.mpModeId = params.modeId;
    this.mpRoomCode = params.roomCode;
    this.myTeam = params.spawn.team;
    this.mpFriendlyFire = params.friendlyFire;
    this.mpAllowRespawn = params.allowRespawn;
    this.mpAllowRevive = params.allowRevive;
    this.mpBlueScore = 0;
    this.mpRedScore = 0;
    this.isDowned = false;
    this.bleedoutTimer = 0;
    this.serverPings = [];
    this.mpEndedEmitted = false;
    this.inLobbyPreview = false;

    if (params.weather) this.settings.weather = params.weather;
    if (params.timeOfDay) this.settings.timeOfDay = params.timeOfDay;
    if (params.mapId !== this.mapId) {
      this.mapId = params.mapId;
      this.loadArena(params.mapId);
    }

    this.killReplayActive = false;
    this.gameState = 'playing';
    this.setupMatchState(true);

    const gy = groundHeightAt(this.mapId, params.spawn.x, params.spawn.z);
    this.playerPos.set(params.spawn.x, gy, params.spawn.z);
    this.playerYaw = params.spawn.yaw;
    this.playerPitch = 0;

    this.updateCamera(1);
    this.renderer.render(this.scene, this.camera);

    this.socketClient.sendPlayerTransform(this.playerPos.x, this.playerPos.y, this.playerPos.z, this.playerYaw, {
      pitch: this.playerPitch,
      crouching: false,
      sprinting: false,
      weaponId: this.slots[this.activeSlot]?.weaponId || this.loadout[0],
      characterId: this.customization.selectedCharacter,
      vehicleType: null,
    });

    if (params.fromUserGesture !== false) {
      soundEngine.unlock();
      soundEngine.startMusic();
      this.requestPointerLockSafe();
    }
    this.emitHud(true);
  }

  public setGameState(state: GameState) {
    this.gameState = state;
    if (state !== 'playing') {
      this.clearHeldInputs();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock?.();
      }
      if (state === 'paused' || state === 'gameover') {
        soundEngine.stopMusic();
      }
    } else {
      soundEngine.unlock();
      soundEngine.startMusic();
      this.requestPointerLockSafe();
    }
    this.updateCameraViewModelVisibility();
    this.emitHud(true);
  }

  public requestPointerLockSafe() {
    if (this.settings.touchControls) return;
    try {
      const res = this.renderer.domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (res && typeof res.catch === 'function') {
        res.catch(() => {});
      }
    } catch {
      // Ignore in headless/non-gesture contexts
    }
  }

  public playKillReplay() {
    if (this.replayFrames.length < 4) return;
    this.killReplayActive = true;
    this.killReplayIndex = 0;
    this.killReplayStepAccum = 0;
    this.gameState = 'playing';
    if (this.thirdPersonRig) this.thirdPersonRig.root.visible = true;
    this.viewModelPivot.visible = false;
    this.emitHud(true);
  }

  // Mobile / Touch & HUD actions
  public setTouchMove(x: number, y: number) {
    this.touchMove.x = x;
    this.touchMove.y = y;
  }
  public addTouchLook(dx: number, dy: number) {
    this.touchLookDelta.x += dx;
    this.touchLookDelta.y += dy;
  }
  public setTouchFire(active: boolean) {
    this.touchFiring = active;
  }
  public setTouchAim(active: boolean) {
    this.touchAiming = active;
  }
  public triggerTouchJump() {
    if (this.canDropFromPlane) {
      this.dropParachute();
      return;
    }
    this.jumpBufferTimer = 0.14;
  }
  public triggerTouchReload() {
    this.beginReload();
  }
  public toggleTouchCrouch() {
    this.touchCrouching = !this.touchCrouching;
  }
  public triggerPickup() {
    if (this.isMultiplayer && this.mpAllowRevive) {
      const downedAlly = this.findNearbyDownedTeammate();
      if (downedAlly) {
        this.socketClient.sendRevive(downedAlly.state.id);
        soundEngine.playPickup();
        return;
      }
    }
    if (!this.tryPickupNearbyWeapon()) {
      this.triggerDoorInteract();
    }
  }

  public triggerPingMarker() {
    if (this.gameState !== 'playing' || !this.isMultiplayer || !this.arena || this.playerDead) return;
    _rayOrigin.copy(this.camera.position);
    _rayDir.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    let dist = 85;
    for (const box of this.arena.colliders) {
      const hit = rayIntersectsBox(_rayOrigin.x, _rayOrigin.y, _rayOrigin.z, _rayDir.x, _rayDir.y, _rayDir.z, box, dist);
      if (hit !== null && hit < dist) dist = hit;
    }
    const px = _rayOrigin.x + _rayDir.x * dist;
    const pz = _rayOrigin.z + _rayDir.z * dist;
    const py = Math.max(groundHeightAt(this.mapId, px, pz) + 0.5, _rayOrigin.y + _rayDir.y * dist);
    this.socketClient.sendPingMarker(px, py, pz, 'ENEMY SPOTTED');
  }
  public triggerDoorInteract() {
    if (this.playerDead || this.activeVehicle) return;
    const door = this.findNearbyDoor();
    if (!door) return;
    door.open = !door.open;
    door.collider.disabled = door.open;
    soundEngine.playDoorToggle();
    this.socketClient.sendDoorToggle(door.id, door.open);
    this.emitHud(true);
  }
  public triggerHeroSkill() {
    if (this.gameState !== 'playing' || this.playerDead || this.killReplayActive) return;
    if (this.skillCooldown > 0) return;
    const charDef = CHARACTERS[this.customization.selectedCharacter];
    const sk = charDef.skill;
    this.skillCooldown = sk.cooldownSec;
    this.skillActiveTimer = sk.durationSec;
    soundEngine.playSkillCast();

    const fxPos = this.playerPos.clone().add(new THREE.Vector3(0, 1.1, 0));
    this.spawnParticleBurst(fxPos, 18, new THREE.Color(sk.colorHex).getHex(), 6.5);

    if (sk.id === 'aegis_shield') {
      this.playerArmor = Math.min(this.playerMaxArmor + 60, this.playerArmor + 60);
    } else if (sk.id === 'med_stim') {
      this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 55);
      this.flashbangIntensity = 0;
    } else if (sk.id === 'smoke_screen') {
      this.spawnSmokeCloud(this.playerPos.clone().add(new THREE.Vector3(0, 0.8, 0)), 4.8, 10);
      soundEngine.playSmokeHiss();
    } else if (sk.id === 'tactical_dash') {
      const sinY = Math.sin(this.playerYaw);
      const cosY = Math.cos(this.playerYaw);
      this.playerVel.x = -sinY * 24;
      this.playerVel.z = -cosY * 24;
      this.playerVel.y = Math.max(this.playerVel.y, 4.2);
    } else if (sk.id === 'incendiary_wave') {
      this.spawnShockwave(this.playerPos);
      for (const bot of this.bots) {
        if (!bot.alive) continue;
        if (this.modeId === 'tdm' && bot.team === 'ally') continue;
        const d = Math.hypot(bot.x - this.playerPos.x, bot.z - this.playerPos.z);
        if (d < 10.5) {
          this.applyDamageToBot(bot, Math.round(62 * (1 - d / 12)), false, this.callsign, this.loadout[0], true, 'ally');
        }
      }
    } else if (sk.id === 'emp_pulse') {
      this.spawnShockwave(this.playerPos);
      for (const bot of this.bots) {
        if (!bot.alive || (this.modeId === 'tdm' && bot.team === 'ally')) continue;
        const d = Math.hypot(bot.x - this.playerPos.x, bot.z - this.playerPos.z);
        if (d < 15) {
          bot.stunTimer = 4.0;
          this.applyDamageToBot(bot, 22, false, this.callsign, this.loadout[0], true, 'ally');
        }
      }
      for (const v of this.vehicles) {
        if (v.destroyed || v === this.activeVehicle) continue;
        const d = Math.hypot(v.x - this.playerPos.x, v.z - this.playerPos.z);
        if (d < 16) {
          this.damageVehicle(v, 95);
        }
      }
    }
    this.emitHud(true);
  }

  public triggerVehicleToggle() {
    if (this.gameState !== 'playing' || this.playerDead || this.isParachuting || this.killReplayActive) return;
    if (this.activeVehicle) {
      // Exit safely on side of vehicle
      const exitX = this.activeVehicle.x + Math.cos(this.activeVehicle.yaw) * 3.2;
      const exitZ = this.activeVehicle.z - Math.sin(this.activeVehicle.yaw) * 3.2;
      this.playerPos.set(exitX, groundHeightAt(this.mapId, exitX, exitZ), exitZ);
      this.playerVel.set(0, 0, 0);
      this.activeVehicle.occupiedByPlayer = false;
      this.activeVehicle = null;
      this.updateCameraViewModelVisibility();
      soundEngine.playDoorToggle();
      this.emitHud(true);
      return;
    }

    const nearby = this.findNearbyVehicle();
    if (!nearby) return;
    this.activeVehicle = nearby;
    nearby.occupiedByPlayer = true;
    this.isReloading = false;
    this.updateCameraViewModelVisibility();
    soundEngine.playDoorToggle();
    this.emitHud(true);
  }

  public dropParachute() {
    if (!this.canDropFromPlane) return;
    this.canDropFromPlane = false;
    this.isParachuting = true;
    this.playerPos.y = Math.min(this.playerPos.y, 38.5);
    this.playerVel.set(0, -8.5, -5.5);
    if (this.playerChuteMesh) this.playerChuteMesh.visible = true;
    soundEngine.playPickup();
    this.emitHud(true);
  }

  public switchSlot(idx: number) {
    if (idx < 0 || idx >= this.slots.length || idx === this.activeSlot || this.activeVehicle) return;
    this.activeSlot = idx;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = 0.14;
    this.rebuildViewModelWeapon();
    this.rebuildThirdPersonRig();
    this.emitHud(true);
  }

  private loadArena(mapId: MapId) {
    if (this.arena) {
      this.scene.remove(this.arena.group);
      this.arena.disposables.forEach((d) => d.dispose());
      this.arena = null;
    }

    const def = MAPS[mapId];
    this.scene.background = new THREE.Color(def.skyBottom);
    this.scene.fog = new THREE.FogExp2(def.fogColor, def.fogDensity);
    this.hemiLight.color.setHex(def.hemiSky);
    this.hemiLight.groundColor.setHex(def.hemiGround);
    this.keyLight.color.setHex(def.sunColor);
    this.keyLight.intensity = def.sunIntensity;

    if (mapId === 'modern_city' || mapId === 'cyber_metro') {
      this.keyLight.position.set(52, 34, -42);
      this.rimLight.color.setHex(0x38bdf8);
      this.rimLight.intensity = 0.95;
    } else if (mapId === 'desert_arena') {
      this.keyLight.position.set(54, 42, 28);
      this.rimLight.color.setHex(0xfdba74);
      this.rimLight.intensity = 0.72;
    } else if (mapId === 'military_base' || mapId === 'harbor_port') {
      this.keyLight.position.set(36, 58, 34);
      this.rimLight.color.setHex(0x94a3b8);
      this.rimLight.intensity = 0.8;
    } else {
      this.keyLight.position.set(42, 68, 36);
      this.rimLight.color.setHex(0x7dd3fc);
      this.rimLight.intensity = 0.75;
    }

    this.skyMaterial.uniforms.uTopColor.value.setHex(def.skyTop);
    this.skyMaterial.uniforms.uBottomColor.value.setHex(def.skyBottom);
    this.skyMaterial.uniforms.uSunColor.value.setHex(def.sunColor);
    this.skyMaterial.uniforms.uSunDir.value.copy(this.keyLight.position).normalize();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.arena = buildArenaMap(mapId, maxAniso, this.isSoftwareGl);
    this.doors = this.arena.doors;
    this.destructibles = this.arena.destructibles;
    this.scene.add(this.arena.group);
  }

  private setupMatchState(isPlayingMatch: boolean) {
    if (!this.arena) return;
    const mode =
      this.isMultiplayer && this.mpModeId
        ? MP_MODES[this.mpModeId]
        : GAME_MODES[this.modeId];
    const charDef = CHARACTERS[this.customization.selectedCharacter];

    // Clear old actors & dynamic props
    for (const bot of this.bots) this.scene.remove(bot.rig.root);
    this.bots = [];
    for (const p of this.pickups) this.scene.remove(p.mesh);
    this.pickups = [];
    for (const v of this.vehicles) this.scene.remove(v.mesh);
    this.vehicles = [];
    this.activeVehicle = null;
    for (const ad of this.airdrops) this.scene.remove(ad.mesh);
    this.airdrops = [];
    for (const sc of this.smokeClouds) this.scene.remove(sc.mesh);
    this.smokeClouds = [];
    for (const [, pm] of this.pingMeshes) this.scene.remove(pm);
    this.pingMeshes.clear();
    if (!this.isMultiplayer) {
      for (const [, rp] of this.remotePlayers) this.scene.remove(rp.rig.root);
      this.remotePlayers.clear();
    }

    if (this.planeMesh) {
      this.scene.remove(this.planeMesh);
      this.planeMesh = null;
    }
    if (this.playerChuteMesh) {
      this.scene.remove(this.playerChuteMesh);
      this.playerChuteMesh = null;
    }

    for (const g of this.grenades) {
      g.active = false;
      g.mesh.visible = false;
    }

    // Reset doors & destructibles
    for (const d of this.doors) {
      d.open = false;
      d.angle = 0;
      d.hinge.rotation.y = 0;
      d.collider.disabled = false;
    }
    for (const dest of this.destructibles) {
      dest.hp = dest.maxHp;
      dest.destroyed = false;
      dest.mesh.visible = true;
      dest.collider.disabled = false;
    }

    // Player stats
    this.playerPos.copy(this.arena.playerSpawn);
    this.playerVel.set(0, 0, 0);
    this.playerYaw = 0;
    this.playerPitch = 0;
    this.playerHp = 100;
    this.playerMaxHp = 100;
    this.playerArmor = charDef.baseArmor;
    this.playerMaxArmor = charDef.baseArmor;
    this.playerDead = false;
    this.playerRespawnTimer = 0;
    this.playerKills = 0;
    this.playerDeaths = 0;
    this.playerHeadshots = 0;
    this.playerDamageDealt = 0;
    this.playerScore = 0;
    this.damageFlash = 0;
    this.flashbangIntensity = 0;
    this.hitMarker = 'none';
    this.cameraTrauma = 0;
    this.recoilOffset = 0;
    this.skillCooldown = 0;
    this.skillActiveTimer = 0;
    this.replayFrames = [];
    this.killReplayActive = false;

    this.slots = this.loadout.map((w) => createWeaponSlotState(w, this.gunsmith[w]));
    this.activeSlot = 0;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.fireCooldown = 0;

    this.matchTimeRemaining = mode.durationSec;
    this.matchElapsed = 0;
    this.allyScore = 0;
    this.enemyScore = 0;
    this.waveNumber = 1;
    this.zombiesRemainingInWave = this.modeId === 'zombie_survival' ? 8 : 0;
    this.killFeed = [];

    this.brZoneRadius = MAPS[this.mapId].arenaRadius - 2;
    this.brZoneCenter = { x: 0, z: 0 };
    if (this.brZoneRingMesh) {
      this.brZoneRingMesh.visible = this.modeId === 'battle_royale' && isPlayingMatch;
      this.brZoneRingMesh.scale.set(this.brZoneRadius, 1, this.brZoneRadius);
    }

    // Battle Royale Parachute Landing from Transport Plane
    this.isParachuting = false;
    this.canDropFromPlane = false;
    this.airdropTimer = 36;
    this.airdropAlert = null;
    this.airdropAlertTimer = 0;

    if (this.modeId === 'battle_royale' && isPlayingMatch) {
      this.planeMesh = buildTransportPlaneMesh();
      this.planeProgress = 0;
      this.planeMesh.position.set(0, 48, 56);
      this.scene.add(this.planeMesh);

      const chuteOnly = buildAirdropCrateMesh();
      this.playerChuteMesh = chuteOnly.chute;
      this.playerChuteMesh.visible = false;
      this.scene.add(this.playerChuteMesh);

      this.canDropFromPlane = true;
      this.playerPos.set(0, 46.5, 56);
    }

    // Spawn vehicles
    for (const vs of this.arena.vehicleSpawns) {
      const built = buildVehicleModel(vs.type);
      built.group.position.set(vs.x, vs.y, vs.z);
      built.group.rotation.y = vs.yaw;
      this.scene.add(built.group);
      const vDef = VEHICLES[vs.type];
      this.vehicles.push({
        id: vs.id,
        type: vs.type,
        mesh: built.group,
        turret: built.turret,
        rotor: built.rotor,
        tailRotor: built.tailRotor,
        x: vs.x,
        y: vs.y,
        z: vs.z,
        yaw: vs.yaw,
        speed: 0,
        hp: vDef.maxHp,
        maxHp: vDef.maxHp,
        occupiedByPlayer: false,
        destroyed: false,
        cannonCooldown: 0,
        smokeTimer: 0,
      });
    }

    // Spawn ground pickups (plus extra random BR ground loot)
    const brExtraWeapons: WeaponId[] = ['ak_rifle', 'sniper', 'shotgun', 'lmg', 'smoke_grenade', 'flashbang', 'katana'];
    const spawns = [...this.arena.pickupSpawns];
    if (this.modeId === 'battle_royale') {
      for (let i = 0; i < 6; i++) {
        const angle = (i / 6) * Math.PI * 2 + 0.4;
        const r = 18 + (i % 3) * 11;
        const px = Math.cos(angle) * r;
        const pz = Math.sin(angle) * r;
        spawns.push({
          id: `br_loot_${i}`,
          weaponId: brExtraWeapons[Math.floor(Math.random() * brExtraWeapons.length)],
          x: px,
          y: groundHeightAt(this.mapId, px, pz),
          z: pz,
        });
      }
    }

    spawns.forEach((ps) => {
      const mesh = buildWeaponPickupMesh(ps.weaponId);
      mesh.position.set(ps.x, ps.y, ps.z);
      this.scene.add(mesh);
      this.pickups.push({
        id: ps.id,
        weaponId: ps.weaponId,
        mesh,
        x: ps.x,
        y: ps.y,
        z: ps.z,
        active: true,
        respawnTimer: 0,
      });
    });

    if (!this.isMultiplayer) {
      this.spawnInitialBots();
    }
    this.rebuildViewModelWeapon();
    this.rebuildThirdPersonRig();
    this.updateCameraViewModelVisibility();
    this.emitHud(true);
  }

  private spawnInitialBots() {
    if (!this.arena) return;
    const mode = GAME_MODES[this.modeId];
    const policies: BotPolicy[] = ['flanker', 'kiter', 'rusher'];
    const botWeapons: WeaponId[] = ['assault_rifle', 'ak_rifle', 'smg', 'sniper', 'shotgun', 'lmg'];
    const names = [
      'VIPER', 'REX', 'KESTREL', 'ECHO', 'BLITZ', 'ORION',
      'FALCON', 'DRAKE', 'SAGE', 'TALON', 'RAZOR',
    ];

    for (let i = 0; i < mode.botCount; i++) {
      let team: 'ally' | 'enemy' = 'enemy';
      if (this.modeId === 'tdm' && i < 4) team = 'ally';
      const isZombie = this.modeId === 'zombie_survival';
      const policy: BotPolicy = isZombie ? 'rusher' : policies[i % policies.length];
      const charId = CHARACTER_LIST[i % CHARACTER_LIST.length].id;
      const weaponId: WeaponId = isZombie ? 'pistol' : policy === 'kiter' ? 'sniper' : botWeapons[i % botWeapons.length];

      const spawnList = team === 'ally' ? this.arena.allySpawns : this.arena.enemySpawns;
      const spawn = spawnList[i % spawnList.length];

      const rig = buildCharacterModel({
        characterId: charId,
        skinColor: isZombie ? '#4b6344' : team === 'ally' ? '#1d4ed8' : '#991b1b',
        accentColor: isZombie ? '#84cc16' : team === 'ally' ? '#38bdf8' : '#ef4444',
        accessory: isZombie ? 'none' : CHARACTERS[charId].defaultAccessory,
        weaponId,
        isZombie,
        contactShadowTex: this.contactShadowTex,
      });
      rig.root.position.copy(spawn);
      this.scene.add(rig.root);

      const maxHp = isZombie ? 75 + this.waveNumber * 12 : 100;
      const maxArmor = isZombie ? 0 : 35;

      this.bots.push({
        id: `bot_${i}`,
        name: isZombie ? `INFECTED-${i + 1}` : `${team === 'ally' ? 'ALLY' : 'BOT'}-${names[i % names.length]}`,
        characterId: charId,
        team,
        policy,
        isZombie,
        rig,
        x: spawn.x + (Math.random() - 0.5) * 2,
        y: spawn.y,
        z: spawn.z + (Math.random() - 0.5) * 2,
        vy: 0,
        yaw: team === 'ally' ? 0 : Math.PI,
        hp: maxHp,
        maxHp,
        armor: maxArmor,
        maxArmor,
        alive: true,
        respawnTimer: 0,
        koTimer: 0,
        hitFlashTimer: 0,
        stunTimer: 0,
        flashTimer: 0,
        weaponId,
        fireCooldown: 0.5 + Math.random() * 1.2,
        windupTimer: 0,
        strafeDir: i % 2 === 0 ? 1 : -1,
        strafeSwitchTimer: 1.5 + Math.random() * 2,
        walkPhase: Math.random() * Math.PI * 2,
        kills: 0,
        deaths: 0,
        score: 0,
        muzzleTimer: 0,
        patrolTarget: new THREE.Vector3((Math.random() - 0.5) * 36, 0, (Math.random() - 0.5) * 36),
      });
    }
  }

  private isTeammate(p: RemotePlayerState): boolean {
    if (!this.isMultiplayer) return p.team === 'blue';
    const mpSpec = this.mpModeId ? MP_MODES[this.mpModeId] : null;
    if (mpSpec && !mpSpec.hasTeams) return false;
    return p.team === this.myTeam;
  }

  private findNearbyDownedTeammate() {
    let best: { state: RemotePlayerState; dist: number } | null = null;
    for (const [, rp] of this.remotePlayers) {
      if (!rp.state.alive || !rp.state.downed || !this.isTeammate(rp.state)) continue;
      const dist = Math.hypot(rp.smoothX - this.playerPos.x, rp.smoothZ - this.playerPos.z);
      if (dist < 3.6 && (!best || dist < best.dist)) {
        best = { state: rp.state, dist };
      }
    }
    return best;
  }

  private syncRemotePlayers(players: RemotePlayerState[]) {
    const seen = new Set<string>();
    for (const p of players) {
      if (p.id === this.socketClient.playerId) continue;
      seen.add(p.id);
      const charId = (CHARACTERS[p.characterId as CharacterId] ? p.characterId : 'vanguard') as CharacterId;
      const wId = (WEAPONS[p.weaponId as WeaponId] ? p.weaponId : 'assault_rifle') as WeaponId;
      let entry = this.remotePlayers.get(p.id);

      if (!entry || entry.currentWeaponId !== wId) {
        if (entry) {
          this.scene.remove(entry.rig.root);
        }
        const rig = buildCharacterModel({
          characterId: charId,
          skinColor: p.team === 'blue' ? '#1d4ed8' : '#b91c1c',
          accentColor: p.team === 'blue' ? '#38bdf8' : '#f87171',
          accessory: CHARACTERS[charId].defaultAccessory,
          weaponId: wId,
          contactShadowTex: this.contactShadowTex,
        });
        const sx = entry ? entry.smoothX : p.x;
        const sy = entry ? entry.smoothY : groundHeightAt(this.mapId, p.x, p.z);
        const sz = entry ? entry.smoothZ : p.z;
        const syaw = entry ? entry.smoothYaw : p.yaw;
        rig.root.position.set(sx, sy, sz);
        rig.root.rotation.y = syaw;
        this.scene.add(rig.root);
        entry = {
          state: p,
          rig,
          currentWeaponId: wId,
          smoothX: sx,
          smoothY: sy,
          smoothZ: sz,
          smoothYaw: syaw,
          walkPhase: entry ? entry.walkPhase : 0,
          muzzleTimer: entry ? entry.muzzleTimer : 0,
        };
        this.remotePlayers.set(p.id, entry);
      } else {
        entry.state = p;
      }

      if (this.inLobbyPreview && this.gameState === 'title') {
        entry.rig.root.visible = true;
      } else {
        entry.rig.root.visible = p.alive && !p.vehicleType && (p.connected !== false);
      }
    }
    for (const [id, rp] of this.remotePlayers.entries()) {
      if (!seen.has(id)) {
        this.scene.remove(rp.rig.root);
        this.remotePlayers.delete(id);
      }
    }
  }

  private updateRemotePlayers(dt: number) {
    const lerpT = 1 - Math.exp(-16 * dt);
    for (const [, rp] of this.remotePlayers) {
      const p = rp.state;
      if (rp.muzzleTimer > 0) {
        rp.muzzleTimer -= dt;
        if (rp.muzzleTimer <= 0) rp.rig.muzzleFlash.visible = false;
      }
      if (!p.alive || p.vehicleType || p.connected === false) {
        rp.rig.root.visible = false;
        continue;
      }
      rp.rig.root.visible = true;

      const prevX = rp.smoothX;
      const prevZ = rp.smoothZ;
      const targetY = p.y !== 0 ? p.y : groundHeightAt(this.mapId, p.x, p.z);
      rp.smoothX = THREE.MathUtils.lerp(rp.smoothX, p.x, lerpT);
      rp.smoothY = THREE.MathUtils.lerp(rp.smoothY, targetY, lerpT);
      rp.smoothZ = THREE.MathUtils.lerp(rp.smoothZ, p.z, lerpT);

      // Shortest-arc yaw interpolation
      let dyaw = p.yaw - rp.smoothYaw;
      while (dyaw > Math.PI) dyaw -= Math.PI * 2;
      while (dyaw < -Math.PI) dyaw += Math.PI * 2;
      rp.smoothYaw += dyaw * lerpT;

      const stepDist = Math.hypot(rp.smoothX - prevX, rp.smoothZ - prevZ);
      rp.walkPhase += stepDist * 2.3;
      const speed = stepDist / Math.max(0.001, dt);

      rp.rig.root.position.set(rp.smoothX, rp.smoothY, rp.smoothZ);
      rp.rig.root.rotation.y = rp.smoothYaw;

      if (p.downed) {
        rp.rig.bodyPivot.rotation.x = 0.65;
        rp.rig.bodyPivot.position.y = -0.62;
      } else {
        rp.rig.bodyPivot.rotation.x = 0;
        this.animateCharacterRig(
          rp.rig,
          rp.walkPhase,
          speed,
          Boolean(p.crouching),
          rp.muzzleTimer > 0,
          false,
        );
      }
    }
  }

  private updatePingMarkers(dt: number) {
    const now = Date.now();
    this.serverPings = this.serverPings.filter((pg) => pg.expiresAt > now);
    const activeIds = new Set(this.serverPings.map((pg) => pg.id));

    for (const [id, mesh] of this.pingMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(mesh);
        this.pingMeshes.delete(id);
      }
    }

    for (const pg of this.serverPings) {
      let group = this.pingMeshes.get(pg.id);
      if (!group) {
        group = new THREE.Group();
        const beamMat = new THREE.MeshBasicMaterial({
          color: pg.team === this.myTeam ? 0x38bdf8 : 0xf59e0b,
          transparent: true,
          opacity: 0.48,
          depthWrite: false,
        });
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 12, 8), beamMat);
        beam.position.y = 6;
        const diamond = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.45, 0),
          new THREE.MeshBasicMaterial({ color: pg.team === this.myTeam ? 0x38bdf8 : 0xf59e0b }),
        );
        diamond.position.y = 2.6;
        group.add(beam, diamond);
        group.position.set(pg.x, pg.y, pg.z);
        this.scene.add(group);
        this.pingMeshes.set(pg.id, group);
      }
      group.rotation.y += dt * 2.4;
    }
  }

  private rebuildViewModelWeapon() {
    if (this.viewModelWeapon) {
      this.viewModelPivot.remove(this.viewModelWeapon);
      this.viewModelWeapon = null;
      this.viewModelMuzzle = null;
    }
    const slot = this.slots[this.activeSlot];
    if (!slot) return;
    const built = buildWeaponModel(slot.weaponId, this.gunsmith[slot.weaponId]);
    this.viewModelWeapon = built.group;
    this.viewModelMuzzle = built.muzzleFlash;
    this.viewModelWeapon.position.set(0.24, -0.22, -0.44);
    this.viewModelPivot.add(this.viewModelWeapon);
  }

  private rebuildThirdPersonRig() {
    if (this.thirdPersonRig) {
      this.scene.remove(this.thirdPersonRig.root);
      this.thirdPersonRig = null;
    }
    const charId = this.customization.selectedCharacter;
    const activeWeapon = this.slots[this.activeSlot]?.weaponId || 'assault_rifle';
    this.thirdPersonRig = buildCharacterModel({
      characterId: charId,
      skinColor: this.customization.skinColorByChar[charId],
      accentColor: this.customization.accentColorByChar[charId],
      accessory: this.customization.accessoryByChar[charId],
      weaponId: activeWeapon,
      contactShadowTex: this.contactShadowTex,
    });
    this.thirdPersonRig.root.position.copy(this.playerPos);
    this.thirdPersonRig.root.rotation.y = this.playerYaw;
    this.animateCharacterRig(this.thirdPersonRig, this.playerWalkPhase, 0, false, false, false);
    this.scene.add(this.thirdPersonRig.root);
    this.updateCameraViewModelVisibility();
  }

  private updateCameraViewModelVisibility() {
    const isPlaying = this.gameState === 'playing';
    const isTps = this.settings.cameraMode === 'tps';
    const inVehOrChute = Boolean(this.activeVehicle) || this.isParachuting || this.canDropFromPlane || this.killReplayActive;
    this.viewModelPivot.visible = isPlaying && !isTps && !this.playerDead && !inVehOrChute;
    if (this.thirdPersonRig) {
      this.thirdPersonRig.root.visible =
        this.gameState === 'title' ||
        this.gameState === 'gameover' ||
        (isPlaying && (isTps || this.isParachuting || this.killReplayActive) && !this.activeVehicle && !this.canDropFromPlane);
    }
  }

  private bindEvents() {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.clearHeldInputs);
    document.addEventListener('visibilitychange', this.handleVisibility);
    document.addEventListener('pointerlockchange', this.handlePointerLockChange);
    window.addEventListener('mousemove', this.handleMouseMove);
    this.renderer.domElement.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    this.renderer.domElement.addEventListener('contextmenu', this.handleContextMenu);
  }

  private handleResize = () => {
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.renderer.render(this.scene, this.camera);
  };

  private handleVisibility = () => {
    if (document.hidden) this.clearHeldInputs();
  };

  private handlePointerLockChange = () => {
    this.emitHud(true);
  };

  private clearHeldInputs = () => {
    this.keys.clear();
    this.justPressed.clear();
    this.mouseDownLeft = false;
    this.mouseDownRight = false;
    this.touchFiring = false;
  };

  private handleContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    if (this.gameState !== 'playing') return;
    // Ignore game keybinds while typing inside chat input
    if (
      document.activeElement &&
      (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA')
    ) {
      return;
    }

    if (e.code === 'Tab') {
      e.preventDefault();
      this.onScoreboardToggle(true);
      return;
    }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      if (this.killReplayActive) {
        this.killReplayActive = false;
        this.gameState = 'gameover';
        this.emitHud(true);
        return;
      }
      this.onPauseRequest();
      return;
    }
    if (this.killReplayActive) return;

    if (!this.keys.has(e.code)) this.justPressed.add(e.code);
    this.keys.add(e.code);

    if (e.code === 'Digit1') this.switchSlot(0);
    else if (e.code === 'Digit2') this.switchSlot(1);
    else if (e.code === 'Digit3') this.switchSlot(2);
    else if (e.code === 'Digit4') this.switchSlot(3);
    else if (e.code === 'KeyR') this.beginReload();
    else if (e.code === 'KeyE') this.triggerPickup();
    else if (e.code === 'KeyG') this.triggerPingMarker();
    else if (e.code === 'KeyF') this.triggerVehicleToggle();
    else if (e.code === 'KeyQ') this.triggerHeroSkill();
    else if (e.code === 'KeyT') {
      e.preventDefault();
      this.onChatOpenRequest?.();
    } else if (e.code === 'KeyV') {
      this.setCameraMode(this.settings.cameraMode === 'fps' ? 'tps' : 'fps');
      this.emitHud(true);
    } else if (e.code === 'Space') {
      if (this.canDropFromPlane) {
        this.dropParachute();
      } else {
        this.jumpBufferTimer = 0.13;
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
    if (e.code === 'Tab') this.onScoreboardToggle(false);
  };

  private handleMouseMove = (e: MouseEvent) => {
    if (this.gameState !== 'playing' || this.playerDead || this.killReplayActive) return;
    const locked = document.pointerLockElement === this.renderer.domElement;
    if (!locked && !this.mouseDownLeft && !this.mouseDownRight) return;

    const sens = 0.0022 * this.settings.sensitivity * (this.isAiming() ? 0.55 : 1);
    this.playerYaw -= e.movementX * sens;
    this.playerPitch = THREE.MathUtils.clamp(
      this.playerPitch - e.movementY * sens,
      -Math.PI * 0.44,
      Math.PI * 0.44,
    );
  };

  private handleMouseDown = (e: MouseEvent) => {
    if (this.gameState !== 'playing' || this.killReplayActive) return;
    soundEngine.unlock();
    if (document.pointerLockElement !== this.renderer.domElement && !this.settings.touchControls) {
      this.requestPointerLockSafe();
    }
    if (e.button === 0) {
      this.mouseDownLeft = true;
      this.justPressed.add('MouseLeft');
    } else if (e.button === 2) {
      this.mouseDownRight = true;
    }
  };

  private handleMouseUp = (e: MouseEvent) => {
    if (e.button === 0) this.mouseDownLeft = false;
    else if (e.button === 2) this.mouseDownRight = false;
  };

  private isAiming(): boolean {
    return (this.mouseDownRight || this.touchAiming) && !this.playerDead && !this.isReloading && !this.activeVehicle && !this.isParachuting;
  }

  private beginReload() {
    if (this.playerDead || this.isReloading || this.activeVehicle) return;
    const slot = this.slots[this.activeSlot];
    if (!slot) return;
    const def = WEAPONS[slot.weaponId];
    if (def.isMelee) return;
    const stats = computeEffectiveWeaponStats(slot.weaponId, this.gunsmith[slot.weaponId]);
    if (slot.mag >= stats.magSize || slot.reserve <= 0) return;
    this.isReloading = true;
    const overdriveBonus =
      this.skillActiveTimer > 0 && CHARACTERS[this.customization.selectedCharacter].skill.id === 'overdrive'
        ? 0.65
        : 1;
    this.reloadTimer = def.reloadTime * overdriveBonus;
    soundEngine.playReload();
    this.emitHud(true);
  }

  private tryPickupNearbyWeapon(): boolean {
    if (this.playerDead || this.activeVehicle) return false;
    // Also check nearby airdrop crates
    for (const ad of this.airdrops) {
      if (!ad.active || !ad.landed) continue;
      if (Math.hypot(ad.x - this.playerPos.x, ad.z - this.playerPos.z) < 3.4) {
        const res = swapGroundWeapon(this.slots, this.activeSlot, ad.weaponId);
        this.slots = res.nextSlots;
        this.activeSlot = res.nextActiveIndex;
        this.playerArmor = Math.min(this.playerMaxArmor + 40, this.playerArmor + 40);
        this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 35);
        ad.active = false;
        ad.mesh.visible = false;
        soundEngine.playPickup();
        this.rebuildViewModelWeapon();
        this.rebuildThirdPersonRig();
        this.emitHud(true);
        return true;
      }
    }

    const nearby = this.findNearbyPickup();
    if (!nearby) return false;

    const res = swapGroundWeapon(this.slots, this.activeSlot, nearby.weaponId);
    this.slots = res.nextSlots;
    this.activeSlot = res.nextActiveIndex;
    this.isReloading = false;
    this.reloadTimer = 0;

    nearby.active = false;
    nearby.respawnTimer = 18;
    nearby.mesh.visible = false;

    soundEngine.playPickup();
    this.rebuildViewModelWeapon();
    this.rebuildThirdPersonRig();
    this.emitHud(true);
    return true;
  }

  private findNearbyPickup(): PickupEntity | null {
    for (const ad of this.airdrops) {
      if (ad.active && ad.landed && Math.hypot(ad.x - this.playerPos.x, ad.z - this.playerPos.z) < 3.4) {
        return {
          id: ad.id,
          weaponId: ad.weaponId,
          mesh: ad.mesh,
          x: ad.x,
          y: ad.y,
          z: ad.z,
          active: true,
          respawnTimer: 0,
        };
      }
    }
    let best: PickupEntity | null = null;
    let bestDistSq = 9.0;
    for (const p of this.pickups) {
      if (!p.active) continue;
      const dx = p.x - this.playerPos.x;
      const dz = p.z - this.playerPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = p;
      }
    }
    return best;
  }

  private findNearbyDoor(): DoorEntity | null {
    let best: DoorEntity | null = null;
    let bestDistSq = 13.0;
    for (const d of this.doors) {
      const dx = d.cx - this.playerPos.x;
      const dz = d.cz - this.playerPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = d;
      }
    }
    return best;
  }

  private findNearbyVehicle(): VehicleEntity | null {
    let best: VehicleEntity | null = null;
    let bestDistSq = 18.0; // within ~4.2m
    for (const v of this.vehicles) {
      if (v.destroyed) continue;
      const dx = v.x - this.playerPos.x;
      const dz = v.z - this.playerPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = v;
      }
    }
    return best;
  }

  private scheduleNextTick() {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || !gl.fenceSync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const dt = Math.min(rawDt, 0.05);

    this.fpsFrames++;
    this.fpsTimer += rawDt;
    if (this.fpsTimer >= 0.5) {
      this.fpsCounter = Math.round(this.fpsFrames / this.fpsTimer);
      this.fpsFrames = 0;
      this.fpsTimer = 0;
    }

    this.skyMaterial.uniforms.uTime.value += dt;
    this.skyMesh.position.copy(this.camera.position);
    if (this.muzzleLightTimer > 0) {
      this.muzzleLightTimer -= dt;
      if (this.muzzleLightTimer <= 0) this.muzzleLight.intensity = 0;
    }

    const wStatus = this.weatherController.update(
      dt,
      this.matchElapsed,
      this.playerPos,
      this.settings.weather || MAPS[this.mapId].defaultWeather || 'clear',
      this.settings.timeOfDay || 'auto',
      MAPS[this.mapId],
      this.scene,
      this.skyMaterial,
      this.keyLight,
      this.hemiLight,
    );
    this.weatherLabel = wStatus.weatherLabel;
    this.timeOfDayLabel = wStatus.timeLabel;
    if (wStatus.thunderTriggered && this.gameState === 'playing') {
      soundEngine.playThunder();
    }

    if (this.gameState === 'title') {
      this.updateTitleFlyover(dt);
      this.updateBots(dt, true);
      this.updatePickups(dt);
      this.updateParticles(dt);
      this.updateTracers(dt);
      this.updateShockwaves(dt);
    } else if (this.gameState === 'playing') {
      if (this.killReplayActive) {
        this.updateKillReplay(dt);
      } else if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        this.updatePlaying(dt);
      }
      this.updateParticles(dt);
      this.updateTracers(dt);
      this.updateShockwaves(dt);
    } else if (this.gameState === 'gameover' && this.lastVictory) {
      this.updateVictoryShowcase(dt);
      this.updateParticles(dt);
    }

    this.renderer.render(this.scene, this.camera);
    this.justPressed.clear();
    this.scheduleNextTick();
  };

  private updateTitleFlyover(dt: number) {
    if (this.inLobbyPreview && this.arena) {
      const sp = this.arena.playerSpawn;
      this.flyoverAngle += dt * 0.25;
      const camX = sp.x + Math.sin(this.flyoverAngle * 0.35) * 1.4;
      const camZ = sp.z - 6.8;
      const gy = groundHeightAt(this.mapId, camX, camZ);
      this.camera.position.set(camX, Math.max(sp.y, gy) + 2.35, camZ);
      this.camera.lookAt(sp.x, sp.y + 1.3, sp.z);

      if (this.thirdPersonRig) {
        this.thirdPersonRig.root.visible = true;
        this.thirdPersonRig.root.position.set(sp.x, sp.y, sp.z);
        this.thirdPersonRig.root.rotation.y = Math.PI;
        this.animateCharacterRig(this.thirdPersonRig, 0, 0, false, false, false);
      }

      // Position squadmates in 3D formation behind the lobby modal
      let idx = 0;
      const offsets = [-2.2, 2.2, -4.1, 4.1, -6.0, 6.0];
      for (const [, rp] of this.remotePlayers) {
        const ox = offsets[idx % offsets.length];
        const oz = Math.floor(idx / 2) * 1.1 + 0.8;
        const pPosX = sp.x + ox;
        const pPosZ = sp.z + oz;
        const pY = groundHeightAt(this.mapId, pPosX, pPosZ);
        rp.rig.root.visible = true;
        rp.rig.root.position.set(pPosX, pY, pPosZ);
        rp.rig.root.rotation.y = Math.PI - ox * 0.08;
        this.animateCharacterRig(rp.rig, 0, 0, false, false, false);
        idx++;
      }
      return;
    }

    this.flyoverAngle += dt * 0.16;
    const radius = 38;
    const camX = Math.sin(this.flyoverAngle) * radius;
    const camZ = Math.cos(this.flyoverAngle) * radius;
    const gy = groundHeightAt(this.mapId, camX, camZ);
    this.camera.position.set(camX, gy + 14.5 + Math.sin(this.flyoverAngle * 2) * 1.5, camZ);
    this.camera.lookAt(0, 3.5, -6);

    if (this.thirdPersonRig && this.arena) {
      this.thirdPersonRig.root.position.copy(this.arena.playerSpawn);
      this.thirdPersonRig.root.rotation.y = this.flyoverAngle * 0.5;
    }
  }

  private updateVictoryShowcase(dt: number) {
    if (!this.thirdPersonRig) return;
    this.victoryOrbitAngle += dt * 0.75;
    this.thirdPersonRig.root.visible = true;
    this.thirdPersonRig.root.position.copy(this.playerPos);
    this.thirdPersonRig.root.rotation.y = this.victoryOrbitAngle * 0.5;
    // Celebratory salute/idle wave
    this.thirdPersonRig.rightArm.rotation.x = -2.3 + Math.sin(this.victoryOrbitAngle * 3) * 0.18;
    this.camera.position.set(
      this.playerPos.x + Math.sin(this.victoryOrbitAngle) * 4.4,
      this.playerPos.y + 2.3,
      this.playerPos.z + Math.cos(this.victoryOrbitAngle) * 4.4,
    );
    this.camera.lookAt(this.playerPos.x, this.playerPos.y + 1.35, this.playerPos.z);
  }

  private updateKillReplay(dt: number) {
    this.killReplayStepAccum += dt;
    if (this.killReplayStepAccum >= 0.066) {
      this.killReplayStepAccum = 0;
      const frame = this.replayFrames[this.killReplayIndex];
      if (!frame) {
        this.killReplayActive = false;
        this.gameState = 'gameover';
        this.emitHud(true);
        return;
      }
      this.playerPos.set(frame.px, frame.py, frame.pz);
      this.playerYaw = frame.pyaw;
      this.playerPitch = frame.ppitch;
      if (this.thirdPersonRig) {
        this.thirdPersonRig.root.position.copy(this.playerPos);
        this.thirdPersonRig.root.rotation.y = this.playerYaw;
      }
      for (const bSnap of frame.bots) {
        const bot = this.bots.find((b) => b.id === bSnap.id);
        if (bot) {
          bot.rig.root.visible = bSnap.alive;
          bot.rig.root.position.set(bSnap.x, bSnap.y, bSnap.z);
          bot.rig.root.rotation.y = bSnap.yaw;
        }
      }
      this.camera.position.set(frame.px + 3.5, frame.py + 3.0, frame.pz + 4.0);
      this.camera.lookAt(frame.px, frame.py + 1.2, frame.pz);
      this.killReplayIndex++;
      this.emitHud(false);
    }
  }

  private updatePlaying(dt: number) {
    if (!this.arena) return;
    this.matchElapsed += dt;
    this.matchTimeRemaining = Math.max(0, this.matchTimeRemaining - dt);

    if (this.damageFlash > 0) this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);
    if (this.flashbangIntensity > 0) this.flashbangIntensity = Math.max(0, this.flashbangIntensity - dt * 0.42);
    if (this.skillCooldown > 0) this.skillCooldown = Math.max(0, this.skillCooldown - dt);
    if (this.skillActiveTimer > 0) this.skillActiveTimer = Math.max(0, this.skillActiveTimer - dt);
    if (this.airdropAlertTimer > 0) {
      this.airdropAlertTimer -= dt;
      if (this.airdropAlertTimer <= 0) this.airdropAlert = null;
    }
    if (this.hitMarkerTimer > 0) {
      this.hitMarkerTimer -= dt;
      if (this.hitMarkerTimer <= 0) this.hitMarker = 'none';
    }
    if (this.cameraTrauma > 0) this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 2.1);
    this.recoilOffset = THREE.MathUtils.damp(this.recoilOffset, 0, 14, dt);

    if (this.viewModelMuzzleTimer > 0) {
      this.viewModelMuzzleTimer -= dt;
      if (this.viewModelMuzzleTimer <= 0 && this.viewModelMuzzle) {
        this.viewModelMuzzle.visible = false;
      }
    }

    // Animate doors smoothly
    for (const d of this.doors) {
      const targetAngle = d.open ? Math.PI * 0.48 : 0;
      d.angle = THREE.MathUtils.damp(d.angle, targetAngle, 10, dt);
      d.hinge.rotation.y = d.angle;
    }

    // Update smoke clouds
    for (let i = this.smokeClouds.length - 1; i >= 0; i--) {
      const sc = this.smokeClouds[i];
      sc.life -= dt;
      sc.mesh.rotation.y += dt * 0.4;
      const mat = sc.mesh.material as THREE.MeshStandardMaterial;
      if (sc.life < 1.5) mat.opacity = Math.max(0, (sc.life / 1.5) * 0.72);
      if (sc.life <= 0) {
        this.scene.remove(sc.mesh);
        sc.mesh.geometry.dispose();
        mat.dispose();
        this.smokeClouds.splice(i, 1);
      }
    }

    // Battle Royale Plane, Parachute, Airdrops & Safe Zone
    if (!this.isMultiplayer && this.modeId === 'battle_royale') {
      if (this.planeMesh) {
        this.planeProgress += dt / 10.5;
        const pz = 56 - this.planeProgress * 120;
        this.planeMesh.position.set(0, 48, pz);
        if (this.canDropFromPlane) {
          this.playerPos.set(0, 46.5, pz);
          if (pz <= -4) {
            this.dropParachute();
          }
        }
        if (this.planeProgress >= 1.25) {
          this.scene.remove(this.planeMesh);
          this.planeMesh = null;
        }
      }

      // Periodic Airdrop crates
      this.airdropTimer -= dt;
      if (this.airdropTimer <= 0) {
        this.airdropTimer = 42;
        this.spawnAirdropCrate();
      }
      for (const ad of this.airdrops) {
        if (!ad.active) continue;
        if (!ad.landed) {
          ad.y -= 7.5 * dt;
          if (ad.y <= ad.targetY) {
            ad.y = ad.targetY;
            ad.landed = true;
            ad.chute.visible = false;
          }
          ad.mesh.position.set(ad.x, ad.y, ad.z);
        } else {
          ad.mesh.rotation.y += dt * 0.6;
        }
      }

      const initialR = MAPS[this.mapId].arenaRadius - 2;
      this.brZoneRadius = computeBattleRoyaleZoneRadius(this.matchElapsed, initialR, 10);
      if (this.brZoneRingMesh) {
        this.brZoneRingMesh.scale.set(this.brZoneRadius, 1, this.brZoneRadius);
      }
      this.brZoneTickTimer += dt;
      if (this.brZoneTickTimer >= 1.0) {
        this.brZoneTickTimer = 0;
        const pDist = Math.hypot(this.playerPos.x - this.brZoneCenter.x, this.playerPos.z - this.brZoneCenter.z);
        if (!this.playerDead && !this.canDropFromPlane && !this.isParachuting && pDist > this.brZoneRadius) {
          this.applyDamageToPlayer(8, 'SAFE ZONE', 'pistol', false, 'enemy');
        }
        for (const bot of this.bots) {
          if (!bot.alive) continue;
          const bDist = Math.hypot(bot.x - this.brZoneCenter.x, bot.z - this.brZoneCenter.z);
          if (bDist > this.brZoneRadius) {
            this.applyDamageToBot(bot, 8, false, 'SAFE ZONE', 'pistol', false, 'enemy');
          }
        }
      }
    }

    // Update vehicles (rotor spin & smoke)
    this.updateVehiclesPassive(dt);

    // Player update
    if (this.playerDead) {
      if (!this.isMultiplayer) {
        this.playerRespawnTimer -= dt;
        if (this.playerRespawnTimer <= 0 && GAME_MODES[this.modeId].allowRespawn) {
          this.respawnPlayer();
        }
      } else {
        this.playerRespawnTimer = Math.max(0, this.playerRespawnTimer - dt);
        this.updateLookOnly();
      }
    } else if (this.canDropFromPlane) {
      this.updateLookOnly();
    } else if (this.isParachuting) {
      this.updateParachuteGlide(dt);
    } else if (this.activeVehicle) {
      this.updateVehicleControl(dt, this.activeVehicle);
    } else {
      this.updatePlayerMovement(dt);
      if (!this.isDowned) {
        this.updatePlayerWeapon(dt);
      }
    }

    this.updateCamera(dt);
    if (this.isMultiplayer) {
      this.updateRemotePlayers(dt);
      this.updatePingMarkers(dt);
    } else {
      this.updateBots(dt, false);
    }
    this.updateGrenades(dt);
    this.updatePickups(dt);

    // Record Kill Replay Ring Buffer (~15Hz)
    this.replayRecordAccum += dt;
    if (this.replayRecordAccum >= 0.066) {
      this.replayRecordAccum = 0;
      this.replayFrames.push({
        px: this.playerPos.x,
        py: this.playerPos.y,
        pz: this.playerPos.z,
        pyaw: this.playerYaw,
        ppitch: this.playerPitch,
        bots: this.bots.map((b) => ({ id: b.id, x: b.x, y: b.y, z: b.z, yaw: b.yaw, alive: b.alive })),
      });
      if (this.replayFrames.length > 45) this.replayFrames.shift();
    }

    // Broadcast player transform over WebSocket at 20Hz during multiplayer
    this.netSyncTimer += dt;
    if (this.isMultiplayer && this.netSyncTimer >= 0.05 && this.socketClient.connected) {
      this.netSyncTimer = 0;
      const isCrouch =
        this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.keys.has('KeyC') || this.touchCrouching;
      const isSprint =
        (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && !isCrouch && !this.isAiming();
      this.socketClient.sendPlayerTransform(this.playerPos.x, this.playerPos.y, this.playerPos.z, this.playerYaw, {
        pitch: this.playerPitch,
        crouching: isCrouch,
        sprinting: isSprint,
        weaponId: this.slots[this.activeSlot]?.weaponId,
        characterId: this.customization.selectedCharacter,
        vehicleType: this.activeVehicle?.type || null,
      });
    }

    if (!this.isMultiplayer) {
      // Check offline match end conditions
      const topBotKills = this.bots.reduce((m, b) => Math.max(m, b.kills), 0);
      const aliveEnemies = this.bots.filter((b) => b.team === 'enemy' && b.alive).length;
      const outcomeCheck = evaluateMatchState({
        modeId: this.modeId,
        timeRemaining: this.matchTimeRemaining,
        playerKills: this.playerKills,
        playerAlive: !this.playerDead,
        allyScore: this.allyScore,
        enemyScore: this.enemyScore,
        topBotKills,
        aliveEnemies,
        waveNumber: this.waveNumber,
        totalZombiesRemaining: this.zombiesRemainingInWave + aliveEnemies,
      });

      if (outcomeCheck.ended) {
        this.finishMatch(outcomeCheck.victory, outcomeCheck.reason);
        return;
      }
    }

    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.065) {
      this.hudEmitTimer = 0;
      this.emitHud(false);
    }
  }

  private spawnAirdropCrate() {
    const angle = Math.random() * Math.PI * 2;
    const r = 10 + Math.random() * Math.max(8, this.brZoneRadius * 0.5);
    const ax = Math.cos(angle) * r;
    const az = Math.sin(angle) * r;
    const targetY = groundHeightAt(this.mapId, ax, az);
    const rarePool: WeaponId[] = ['sniper', 'lmg', 'ak_rifle', 'katana'];
    const weaponId = rarePool[Math.floor(Math.random() * rarePool.length)];
    const built = buildAirdropCrateMesh();
    built.group.position.set(ax, 42, az);
    this.scene.add(built.group);
    this.airdrops.push({
      id: `airdrop_${Date.now().toString(36)}`,
      weaponId,
      mesh: built.group,
      chute: built.chute,
      x: ax,
      y: 42,
      z: az,
      targetY,
      landed: false,
      active: true,
    });
    this.airdropAlert = `Supply Airdrop Incoming (${WEAPONS[weaponId].name})`;
    this.airdropAlertTimer = 5.5;
    soundEngine.playAirdropChime();
  }

  private updateLookOnly() {
    if (this.touchLookDelta.x !== 0 || this.touchLookDelta.y !== 0) {
      const sens = 0.004 * this.settings.sensitivity;
      this.playerYaw -= this.touchLookDelta.x * sens;
      this.playerPitch = THREE.MathUtils.clamp(
        this.playerPitch - this.touchLookDelta.y * sens,
        -Math.PI * 0.44,
        Math.PI * 0.44,
      );
      this.touchLookDelta.x = 0;
      this.touchLookDelta.y = 0;
    }
  }

  private updateParachuteGlide(dt: number) {
    this.updateLookOnly();
    let fwd = 0;
    let right = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fwd += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fwd -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) right += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) right -= 1;
    right += this.touchMove.x;
    fwd += -this.touchMove.y;

    const sinY = Math.sin(this.playerYaw);
    const cosY = Math.cos(this.playerYaw);
    const glideSpeed = 14.5;
    const vx = (-sinY * fwd + cosY * right) * glideSpeed;
    const vz = (-cosY * fwd - sinY * right) * glideSpeed;

    this.playerPos.x += vx * dt;
    this.playerPos.z += vz * dt;
    this.playerPos.y -= (fwd > 0.2 ? 8.2 : 6.2) * dt;

    const rLimit = MAPS[this.mapId].arenaRadius - 4;
    const rDist = Math.hypot(this.playerPos.x, this.playerPos.z);
    if (rDist > rLimit) {
      this.playerPos.x = (this.playerPos.x / rDist) * rLimit;
      this.playerPos.z = (this.playerPos.z / rDist) * rLimit;
    }

    if (this.playerChuteMesh) {
      this.playerChuteMesh.position.set(this.playerPos.x, this.playerPos.y + 0.6, this.playerPos.z);
    }
    if (this.thirdPersonRig) {
      this.thirdPersonRig.root.position.copy(this.playerPos);
      this.thirdPersonRig.root.rotation.y = this.playerYaw;
    }

    const gy = groundHeightAt(this.mapId, this.playerPos.x, this.playerPos.z);
    if (this.playerPos.y <= gy) {
      this.playerPos.y = gy;
      this.isParachuting = false;
      if (this.playerChuteMesh) this.playerChuteMesh.visible = false;
      this.updateCameraViewModelVisibility();
      soundEngine.playFootstep(true);
      this.emitHud(true);
    }
  }

  private updateVehiclesPassive(dt: number) {
    for (const v of this.vehicles) {
      if (v.cannonCooldown > 0) v.cannonCooldown = Math.max(0, v.cannonCooldown - dt);
      if (v.destroyed) continue;
      if (v.type === 'helicopter' && v.rotor && v.tailRotor) {
        const spin = v.occupiedByPlayer ? 18 : 2.5;
        v.rotor.rotation.y += dt * spin;
        v.tailRotor.rotation.x += dt * spin * 1.4;
      }
      if (v.hp < v.maxHp * 0.45) {
        v.smokeTimer -= dt;
        if (v.smokeTimer <= 0) {
          v.smokeTimer = 0.2;
          this.spawnParticleBurst(new THREE.Vector3(v.x, v.y + 1.4, v.z), 3, 0x475569, 2.2);
        }
      }
    }
  }

  private updateVehicleControl(dt: number, v: VehicleEntity) {
    if (!this.arena) return;
    this.updateLookOnly();
    const def = VEHICLES[v.type];

    let throttle = 0;
    let steer = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) throttle += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) throttle -= 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) steer += 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) steer -= 1;
    throttle += -this.touchMove.y;
    steer -= this.touchMove.x;

    if (throttle !== 0) {
      v.speed = THREE.MathUtils.clamp(v.speed + throttle * def.accel * dt, -def.maxSpeed * 0.45, def.maxSpeed);
    } else {
      v.speed = THREE.MathUtils.damp(v.speed, 0, 4.5, dt);
    }

    const turnFactor = def.isAir ? 1 : Math.abs(v.speed) > 0.6 ? Math.sign(v.speed) : 0.65;
    v.yaw += steer * def.turnSpeed * turnFactor * dt;

    const sinY = Math.sin(v.yaw);
    const cosY = Math.cos(v.yaw);
    const nextX = v.x - sinY * v.speed * dt;
    const nextZ = v.z - cosY * v.speed * dt;

    if (def.isAir) {
      // Helicopter altitude control via Space / Control
      let altDelta = 0;
      if (this.keys.has('Space')) altDelta += 11;
      if (this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.keys.has('KeyC')) altDelta -= 10;
      const minAirY = groundHeightAt(this.mapId, nextX, nextZ);
      v.y = THREE.MathUtils.clamp(v.y + altDelta * dt, minAirY, 34);
      v.x = nextX;
      v.z = nextZ;
    } else {
      const col = resolveCylinderBoxCollision(nextX, v.y, nextZ, def.radius * 0.72, 2.2, this.arena.colliders);
      v.x = col.x;
      v.z = col.z;
      v.y = groundHeightAt(this.mapId, v.x, v.z);
    }

    const rLimit = MAPS[this.mapId].arenaRadius - 3.5;
    const rDist = Math.hypot(v.x, v.z);
    if (rDist > rLimit) {
      v.x = (v.x / rDist) * rLimit;
      v.z = (v.z / rDist) * rLimit;
    }

    v.mesh.position.set(v.x, v.y, v.z);
    v.mesh.rotation.y = v.yaw;
    if (v.turret) {
      v.turret.rotation.y = this.playerYaw - v.yaw;
    }

    this.playerPos.set(v.x, v.y, v.z);

    // Roadkill bots at high speed
    if (!def.isAir && Math.abs(v.speed) > 9) {
      for (const bot of this.bots) {
        if (!bot.alive || (this.modeId === 'tdm' && bot.team === 'ally')) continue;
        if (Math.hypot(bot.x - v.x, bot.z - v.z) < def.radius + 0.8) {
          this.applyDamageToBot(bot, 95, false, this.callsign, this.loadout[0], true, 'ally');
        }
      }
    }

    // Tank Cannon / Gunship Autocannon firing on LMB
    if (def.hasCannon && (this.mouseDownLeft || this.touchFiring) && v.cannonCooldown <= 0) {
      v.cannonCooldown = def.cannonCooldown || 1.2;
      soundEngine.playShot(v.type === 'tank' ? 'sniper' : 'lmg', 1);
      _rayOrigin.set(v.x, v.y + def.seatHeight + 0.35, v.z);
      _rayDir.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
      this.performHitscanShot(
        _rayOrigin,
        _rayOrigin,
        _rayDir,
        160,
        def.cannonDamage || 60,
        1.4,
        v.type === 'tank' ? 'sniper' : 'lmg',
        true,
        'ally',
        this.callsign,
        0.9,
      );
      this.cameraTrauma = Math.min(1, this.cameraTrauma + (v.type === 'tank' ? 0.55 : 0.12));
    }
  }

  private damageVehicle(v: VehicleEntity, dmg: number) {
    if (v.destroyed) return;
    const res = calculateVehicleDamage(v.hp, dmg);
    v.hp = res.hpAfter;
    if (res.destroyed) {
      v.destroyed = true;
      soundEngine.playExplosion(1);
      const pos = new THREE.Vector3(v.x, v.y + 1.0, v.z);
      this.spawnParticleBurst(pos, 28, 0xf97316, 11);
      this.spawnShockwave(pos);
      v.mesh.visible = false;
      if (this.activeVehicle === v) {
        this.activeVehicle = null;
        v.occupiedByPlayer = false;
        this.playerPos.set(v.x + 2.5, groundHeightAt(this.mapId, v.x + 2.5, v.z), v.z);
        this.applyDamageToPlayer(35, 'VEHICLE BLAST', 'grenade', false, 'enemy');
        this.updateCameraViewModelVisibility();
      }
    }
  }

  private updatePlayerMovement(dt: number) {
    if (!this.arena) return;
    const charDef = CHARACTERS[this.customization.selectedCharacter];
    const slot = this.slots[this.activeSlot];
    const wDef = slot ? WEAPONS[slot.weaponId] : WEAPONS.assault_rifle;

    this.updateLookOnly();

    let moveForward = 0;
    let moveRight = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveForward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveForward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;

    moveRight += this.touchMove.x;
    moveForward += -this.touchMove.y;

    const inputLen = Math.hypot(moveForward, moveRight);
    if (inputLen > 1) {
      moveForward /= inputLen;
      moveRight /= inputLen;
    }

    const isCrouch =
      this.keys.has('ControlLeft') ||
      this.keys.has('ControlRight') ||
      this.keys.has('KeyC') ||
      this.touchCrouching;
    const isSprint =
      (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) &&
      moveForward > 0.2 &&
      !isCrouch &&
      !this.isAiming();

    const furyBoost =
      this.skillActiveTimer > 0 &&
      (charDef.skill.id === 'blade_fury' || charDef.skill.id === 'tactical_dash')
        ? 1.3
        : 1.0;

    const baseSpeed =
      8.4 * charDef.speedBonus * wDef.moveSpeedMult * furyBoost * (this.isDowned ? 0.36 : 1.0);
    const speed = isCrouch ? baseSpeed * 0.56 : isSprint ? baseSpeed * 1.42 : baseSpeed;

    const sinY = Math.sin(this.playerYaw);
    const cosY = Math.cos(this.playerYaw);
    const wishX = -sinY * moveForward + cosY * moveRight;
    const wishZ = -cosY * moveForward - sinY * moveRight;

    const accel = this.playerGrounded ? 16 : 6;
    this.playerVel.x = THREE.MathUtils.damp(this.playerVel.x, wishX * speed, accel, dt);
    this.playerVel.z = THREE.MathUtils.damp(this.playerVel.z, wishZ * speed, accel, dt);

    if (this.playerGrounded) this.coyoteTimer = 0.1;
    else this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);

    if (this.jumpBufferTimer > 0) this.jumpBufferTimer -= dt;

    if (this.jumpBufferTimer > 0 && this.coyoteTimer > 0 && !this.isDowned) {
      this.playerVel.y = 8.4;
      this.playerGrounded = false;
      this.coyoteTimer = 0;
      this.jumpBufferTimer = 0;
      soundEngine.playFootstep(true);
    }

    this.playerVel.y -= 22.0 * dt;

    const nextX = this.playerPos.x + this.playerVel.x * dt;
    const nextY = this.playerPos.y + this.playerVel.y * dt;
    const nextZ = this.playerPos.z + this.playerVel.z * dt;

    const actorHeight = isCrouch ? 1.25 : 1.85;
    const col = resolveCylinderBoxCollision(nextX, nextY, nextZ, 0.48, actorHeight, this.arena.colliders);

    const terrainY = groundHeightAt(this.mapId, col.x, col.z);
    if (col.y <= terrainY) {
      col.y = terrainY;
      this.playerVel.y = 0;
      this.playerGrounded = true;
    } else if (col.grounded) {
      this.playerVel.y = 0;
      this.playerGrounded = true;
    } else {
      this.playerGrounded = false;
    }

    const rLimit = MAPS[this.mapId].arenaRadius - 2.5;
    const rDist = Math.hypot(col.x, col.z);
    if (rDist > rLimit) {
      col.x = (col.x / rDist) * rLimit;
      col.z = (col.z / rDist) * rLimit;
    }

    const horizDist = Math.hypot(col.x - this.playerPos.x, col.z - this.playerPos.z);
    this.playerPos.set(col.x, col.y, col.z);

    if (this.playerGrounded && horizDist > 0.002) {
      this.playerWalkPhase += horizDist * 2.2;
      this.footstepAccum += horizDist;
      if (this.footstepAccum >= (isSprint ? 2.5 : 2.1)) {
        this.footstepAccum = 0;
        soundEngine.playFootstep(isSprint);
      }
    }

    if (this.thirdPersonRig) {
      this.thirdPersonRig.root.position.copy(this.playerPos);
      this.thirdPersonRig.root.rotation.y = this.playerYaw;
      this.animateCharacterRig(
        this.thirdPersonRig,
        this.playerWalkPhase,
        horizDist / dt,
        isCrouch,
        this.fireCooldown > 0.05,
        this.isReloading,
      );
    }
  }

  private updatePlayerWeapon(dt: number) {
    const slot = this.slots[this.activeSlot];
    if (!slot) return;
    const def = WEAPONS[slot.weaponId];
    const gs = this.gunsmith[slot.weaponId];

    if (this.fireCooldown > 0) this.fireCooldown -= dt;
    if (this.meleeSwingTimer > 0) this.meleeSwingTimer = Math.max(0, this.meleeSwingTimer - dt);

    if (this.isReloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.slots[this.activeSlot] = performReload(slot, gs);
        this.isReloading = false;
        this.reloadTimer = 0;
        this.emitHud(true);
      }
    }

    const wantsFire = def.isAutomatic
      ? this.mouseDownLeft || this.touchFiring
      : this.justPressed.has('MouseLeft') || (this.touchFiring && this.fireCooldown <= 0);

    if (wantsFire && !this.isReloading && this.fireCooldown <= 0) {
      if (def.isMelee) {
        this.performMeleeAttack();
      } else if (slot.mag <= 0) {
        this.beginReload();
      } else {
        this.firePlayerWeapon();
      }
    }

    if (this.viewModelWeapon) {
      const aiming = this.isAiming();
      const targetX = aiming ? 0.0 : 0.24;
      const targetY = aiming ? -0.155 : -0.22;
      const targetZ = aiming ? -0.34 : -0.44;
      const bobX = Math.cos(this.playerWalkPhase * 0.5) * (aiming ? 0.004 : 0.014);
      const bobY = Math.abs(Math.sin(this.playerWalkPhase * 0.5)) * (aiming ? 0.004 : 0.015);
      const reloadDip = this.isReloading ? Math.sin((this.reloadTimer / def.reloadTime) * Math.PI) * 0.16 : 0;
      const slashRot = this.meleeSwingTimer > 0 ? Math.sin((this.meleeSwingTimer / 0.25) * Math.PI) * 1.15 : 0;

      this.viewModelWeapon.position.x = THREE.MathUtils.damp(this.viewModelWeapon.position.x, targetX + bobX - slashRot * 0.18, 16, dt);
      this.viewModelWeapon.position.y = THREE.MathUtils.damp(this.viewModelWeapon.position.y, targetY - bobY - reloadDip, 16, dt);
      this.viewModelWeapon.position.z = THREE.MathUtils.damp(this.viewModelWeapon.position.z, targetZ + this.recoilOffset * 1.4 - slashRot * 0.2, 18, dt);
      this.viewModelWeapon.rotation.x = THREE.MathUtils.damp(
        this.viewModelWeapon.rotation.x,
        this.recoilOffset * 2.4 - (this.isReloading ? 0.55 : 0) - slashRot,
        16,
        dt,
      );
      this.viewModelWeapon.rotation.y = THREE.MathUtils.damp(this.viewModelWeapon.rotation.y, slashRot * 0.7, 16, dt);
    }
  }

  private performMeleeAttack() {
    const slot = this.slots[this.activeSlot];
    if (!slot) return;
    const def = WEAPONS[slot.weaponId];
    const furyBoost =
      this.skillActiveTimer > 0 && CHARACTERS[this.customization.selectedCharacter].skill.id === 'blade_fury'
        ? 1.5
        : 1.0;

    this.fireCooldown = 60 / def.fireRateRpm;
    this.meleeSwingTimer = 0.25;
    soundEngine.playMeleeSlash();

    _rayOrigin.copy(this.camera.position);
    _rayDir.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();

    let hitSomething = false;
    if (this.isMultiplayer) {
      this.socketClient.sendShot(
        [_rayOrigin.x, _rayOrigin.y, _rayOrigin.z],
        [_rayDir.x, _rayDir.y, _rayDir.z],
        def.id,
      );
    }
    for (const bot of this.bots) {
      if (!bot.alive || (this.modeId === 'tdm' && bot.team === 'ally')) continue;
      _v1.set(bot.x - this.playerPos.x, bot.y + 1.0 - _rayOrigin.y, bot.z - this.playerPos.z);
      const dist = _v1.length();
      if (dist <= def.range) {
        _v1.normalize();
        if (_v1.dot(_rayDir) > 0.35 || dist < 1.5) {
          this.applyDamageToBot(
            bot,
            Math.round(def.damage * furyBoost),
            false,
            this.callsign,
            def.id,
            true,
            'ally',
          );
          this.spawnParticleBurst(new THREE.Vector3(bot.x, bot.y + 1.1, bot.z), 8, 0xf59e0b, 4.5);
          hitSomething = true;
        }
      }
    }

    for (const dest of this.destructibles) {
      if (dest.destroyed) continue;
      if (Math.hypot(dest.x - this.playerPos.x, dest.z - this.playerPos.z) <= def.range + 0.5) {
        this.damageDestructible(dest, def.damage);
        hitSomething = true;
      }
    }

    if (hitSomething) {
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.18);
    }
  }

  private firePlayerWeapon() {
    const slot = this.slots[this.activeSlot];
    if (!slot || slot.mag <= 0) return;
    const def = WEAPONS[slot.weaponId];
    const stats = computeEffectiveWeaponStats(slot.weaponId, this.gunsmith[slot.weaponId]);
    const skillId = CHARACTERS[this.customization.selectedCharacter].skill.id;

    const rpmMult = this.skillActiveTimer > 0 && skillId === 'overdrive' ? 1.35 : 1.0;
    const dmgMult = this.skillActiveTimer > 0 && skillId === 'blade_fury' ? 1.5 : 1.0;

    slot.mag -= 1;
    this.fireCooldown = 60 / (def.fireRateRpm * rpmMult);
    soundEngine.playShot(def.id, 1, stats.silenced);

    this.recoilOffset = Math.min(0.14, this.recoilOffset + stats.recoil * 1.4);
    this.playerPitch = Math.min(Math.PI * 0.44, this.playerPitch + stats.recoil * 0.45);
    this.cameraTrauma = Math.min(1, this.cameraTrauma + stats.recoil * 4.5);

    if (this.viewModelMuzzle && !stats.silenced) {
      this.viewModelMuzzle.visible = true;
      this.viewModelMuzzle.rotation.z = Math.random() * Math.PI * 2;
      this.viewModelMuzzleTimer = 0.055;
    }

    _rayOrigin.copy(this.camera.position);
    _rayDir.set(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    if (!this.isSoftwareGl && !stats.silenced) {
      this.muzzleLight.position.copy(_rayOrigin).addScaledVector(_rayDir, 1.1);
      this.muzzleLight.color.setHex(0xffb703);
      this.muzzleLight.intensity = 4.5;
      this.muzzleLightTimer = 0.055;
    }

    if (def.isProjectile) {
      const kind = def.tacticalEffect || 'frag';
      if (this.isMultiplayer) {
        this.socketClient.sendThrowGrenade(
          [_rayOrigin.x, _rayOrigin.y, _rayOrigin.z],
          [_rayDir.x, _rayDir.y, _rayDir.z],
          def.id,
        );
      }
      this.spawnGrenade(_rayOrigin, _rayDir, true, 'ally', kind);
      this.emitHud(true);
      return;
    }

    if (this.isMultiplayer) {
      this.socketClient.sendShot(
        [_rayOrigin.x, _rayOrigin.y, _rayOrigin.z],
        [_rayDir.x, _rayDir.y, _rayDir.z],
        def.id,
      );
    }

    const spread = stats.spread * (this.isAiming() ? def.adsSpreadMult : 1);
    const muzzleStart = _v3.copy(_rayOrigin).addScaledVector(_rayDir, 0.8);
    if (this.settings.cameraMode === 'fps') muzzleStart.y -= 0.14;

    for (let p = 0; p < def.pellets; p++) {
      const sx = (Math.random() - 0.5) * spread * 2;
      const sy = (Math.random() - 0.5) * spread * 2;
      const sz = (Math.random() - 0.5) * spread * 2;
      _v2.copy(_rayDir).add(_v1.set(sx, sy, sz)).normalize();
      this.performHitscanShot(
        muzzleStart,
        _rayOrigin,
        _v2,
        stats.range,
        Math.round(stats.damage * dmgMult),
        def.headshotMult,
        def.id,
        true,
        'ally',
        this.callsign,
        stats.penetrationPower,
      );
    }

    if (slot.mag === 0 && slot.reserve > 0) {
      this.beginReload();
    }
    this.emitHud(true);
  }

  private damageDestructible(dest: DestructibleEntity, dmg: number) {
    if (dest.destroyed) return;
    dest.hp -= dmg;
    if (dest.hp <= 0) {
      dest.destroyed = true;
      dest.mesh.visible = false;
      dest.collider.disabled = true;
      const p = new THREE.Vector3(dest.x, dest.y + 0.8, dest.z);
      if (dest.kind === 'barrel') {
        soundEngine.playExplosion(1);
        this.spawnParticleBurst(p, 26, 0xf97316, 10.5);
        this.spawnShockwave(p);
        for (const bot of this.bots) {
          if (!bot.alive) continue;
          const d = Math.hypot(bot.x - dest.x, bot.z - dest.z);
          const expDmg = calculateExplosionDamage(95, 8.5, d);
          if (expDmg > 0) {
            this.applyDamageToBot(bot, expDmg, false, this.callsign, 'grenade', true, 'ally');
          }
        }
      } else {
        this.spawnParticleBurst(p, 14, 0x92400e, 5.5);
      }
    }
  }

  private performHitscanShot(
    tracerStart: THREE.Vector3,
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    maxRange: number,
    baseDamage: number,
    headshotMult: number,
    weaponId: WeaponId,
    isPlayer: boolean,
    attackerTeam: 'ally' | 'enemy',
    attackerName: string,
    penetrationPower = 0.5,
  ) {
    if (!this.arena) return;
    let solidWorldDist = maxRange;
    let firstPenetrableDist: number | null = null;
    let firstPenetrableTag: string | undefined;

    for (let i = 0; i < this.arena.colliders.length; i++) {
      const box = this.arena.colliders[i];
      const dist = rayIntersectsBox(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, box, solidWorldDist);
      if (dist !== null && dist < solidWorldDist) {
        if (box.penetrable && penetrationPower > 0.3) {
          if (firstPenetrableDist === null || dist < firstPenetrableDist) {
            firstPenetrableDist = dist;
            firstPenetrableTag = box.tag;
          }
        } else {
          solidWorldDist = dist;
        }
      }
    }

    const steps = 14;
    for (let s = 1; s <= steps; s++) {
      const d = (s / steps) * solidWorldDist;
      const tx = origin.x + dir.x * d;
      const ty = origin.y + dir.y * d;
      const tz = origin.z + dir.z * d;
      if (ty <= groundHeightAt(this.mapId, tx, tz)) {
        solidWorldDist = d;
        break;
      }
    }

    if (firstPenetrableDist !== null && firstPenetrableDist < solidWorldDist) {
      const hitPt = _v1.copy(origin).addScaledVector(dir, firstPenetrableDist);
      this.spawnParticleBurst(hitPt, 4, 0xb45309, 3.0);
      if (firstPenetrableTag?.startsWith('destructible:')) {
        const destId = firstPenetrableTag.replace('destructible:', '');
        const dest = this.destructibles.find((d) => d.id === destId);
        if (dest) this.damageDestructible(dest, baseDamage);
      }
    }

    let closestDist = solidWorldDist;
    let hitType: 'none' | 'world' | 'bot' | 'player' | 'vehicle' = solidWorldDist < maxRange ? 'world' : 'none';
    let hitBot: BotEntity | null = null;
    let hitVehicle: VehicleEntity | null = null;
    let hitHead = false;

    for (const bot of this.bots) {
      if (!bot.alive) continue;
      if (this.modeId === 'tdm' && bot.team === attackerTeam) continue;
      if (this.modeId === 'zombie_survival' && bot.team === attackerTeam) continue;

      const bodyBox = {
        minX: bot.x - 0.45,
        maxX: bot.x + 0.45,
        minY: bot.y,
        maxY: bot.y + 1.48,
        minZ: bot.z - 0.45,
        maxZ: bot.z + 0.45,
      };
      const headBox = {
        minX: bot.x - 0.25,
        maxX: bot.x + 0.25,
        minY: bot.y + 1.48,
        maxY: bot.y + 1.92,
        minZ: bot.z - 0.25,
        maxZ: bot.z + 0.25,
      };

      const dHead = rayIntersectsBox(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, headBox, closestDist);
      if (dHead !== null && dHead < closestDist) {
        closestDist = dHead;
        hitType = 'bot';
        hitBot = bot;
        hitHead = true;
      }

      const dBody = rayIntersectsBox(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, bodyBox, closestDist);
      if (dBody !== null && dBody < closestDist) {
        closestDist = dBody;
        hitType = 'bot';
        hitBot = bot;
        hitHead = false;
      }
    }

    // Check vehicle hitboxes
    for (const v of this.vehicles) {
      if (v.destroyed) continue;
      if (isPlayer && v === this.activeVehicle) continue;
      const rad = VEHICLES[v.type].radius;
      const vBox = {
        minX: v.x - rad,
        maxX: v.x + rad,
        minY: v.y,
        maxY: v.y + 2.5,
        minZ: v.z - rad,
        maxZ: v.z + rad,
      };
      const dVeh = rayIntersectsBox(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, vBox, closestDist);
      if (dVeh !== null && dVeh < closestDist) {
        closestDist = dVeh;
        hitType = 'vehicle';
        hitVehicle = v;
      }
    }

    // Visual hit-stop against remote players in multiplayer (damage remains 100% server-authoritative)
    if (this.isMultiplayer && isPlayer) {
      for (const [, rp] of this.remotePlayers) {
        if (!rp.state.alive) continue;
        const rBox = {
          minX: rp.smoothX - 0.45,
          maxX: rp.smoothX + 0.45,
          minY: rp.smoothY,
          maxY: rp.smoothY + (rp.state.downed || rp.state.crouching ? 1.25 : 1.9),
          minZ: rp.smoothZ - 0.45,
          maxZ: rp.smoothZ + 0.45,
        };
        const dRemote = rayIntersectsBox(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, rBox, closestDist);
        if (dRemote !== null && dRemote < closestDist) {
          closestDist = dRemote;
          hitType = 'world';
        }
      }
    }

    if (!isPlayer && !this.playerDead && !this.activeVehicle && (this.modeId !== 'tdm' || attackerTeam === 'enemy')) {
      const pBox = {
        minX: this.playerPos.x - 0.42,
        maxX: this.playerPos.x + 0.42,
        minY: this.playerPos.y,
        maxY: this.playerPos.y + 1.85,
        minZ: this.playerPos.z - 0.42,
        maxZ: this.playerPos.z + 0.42,
      };
      const dPlayer = rayIntersectsBox(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, pBox, closestDist);
      if (dPlayer !== null && dPlayer < closestDist) {
        closestDist = dPlayer;
        hitType = 'player';
        hitHead = origin.y + dir.y * dPlayer > this.playerPos.y + 1.42;
      }
    }

    const penetrated = firstPenetrableDist !== null && closestDist > firstPenetrableDist;
    const effectiveBaseDmg = penetrated
      ? calculatePenetrationDamage(baseDamage, penetrationPower, 1)
      : baseDamage;

    const endPt = _v1.copy(origin).addScaledVector(dir, closestDist);
    this.spawnTracer(tracerStart, endPt, isPlayer ? 0xfde047 : 0xf87171);

    if (hitType === 'world') {
      this.spawnParticleBurst(endPt, 5, 0xd4d4d8, 3.2);
    } else if (hitType === 'vehicle' && hitVehicle) {
      this.spawnParticleBurst(endPt, 6, 0xfacc15, 4.0);
      this.damageVehicle(hitVehicle, effectiveBaseDmg);
      if (isPlayer) {
        this.hitMarker = 'body';
        this.hitMarkerTimer = 0.14;
        soundEngine.playHitMarker(false);
      }
    } else if (hitType === 'bot' && hitBot) {
      const dmg = calculateDamage(
        effectiveBaseDmg,
        hitHead,
        headshotMult,
        closestDist,
        maxRange,
        hitBot.hp,
        hitBot.armor,
      );
      this.spawnParticleBurst(endPt, hitHead ? 12 : 7, hitHead ? 0xef4444 : 0xf59e0b, 4.5);
      this.applyDamageToBot(
        hitBot,
        dmg.hpDamage + dmg.armorDamage,
        hitHead,
        attackerName,
        weaponId,
        isPlayer,
        attackerTeam,
        dmg.hpAfter,
        dmg.armorAfter,
      );
    } else if (hitType === 'player') {
      const dmg = calculateDamage(
        effectiveBaseDmg,
        hitHead,
        1.45,
        closestDist,
        maxRange,
        this.playerHp,
        this.playerArmor,
      );
      this.applyDamageToPlayer(dmg.hpDamage, attackerName, weaponId, hitHead, attackerTeam, dmg.hpAfter, dmg.armorAfter);
    }
  }

  private applyDamageToBot(
    bot: BotEntity,
    rawTotal: number,
    headshot: boolean,
    attackerName: string,
    weaponId: WeaponId,
    isPlayerAttacker: boolean,
    attackerTeam: 'ally' | 'enemy',
    preHpAfter?: number,
    preArmorAfter?: number,
  ) {
    if (!bot.alive) return;
    if (preHpAfter !== undefined && preArmorAfter !== undefined) {
      bot.hp = preHpAfter;
      bot.armor = preArmorAfter;
    } else {
      const res = calculateDamage(rawTotal, false, 1, 5, 100, bot.hp, bot.armor);
      bot.hp = res.hpAfter;
      bot.armor = res.armorAfter;
    }

    bot.hitFlashTimer = 0.06;
    this.setBotHitFlash(bot, true);

    if (isPlayerAttacker) {
      this.playerDamageDealt += rawTotal;
      this.hitMarker = headshot ? 'head' : 'body';
      this.hitMarkerTimer = 0.16;
      soundEngine.playHitMarker(headshot);
    }

    if (bot.hp <= 0) {
      bot.alive = false;
      bot.koTimer = 0.42;
      bot.deaths += 1;
      bot.respawnTimer = GAME_MODES[this.modeId].allowRespawn ? (this.modeId === 'training' ? 2.0 : 3.5) : 9999;

      if (isPlayerAttacker) {
        this.playerKills += 1;
        if (headshot) this.playerHeadshots += 1;
        this.playerScore += headshot ? 150 : 100;
        this.hitstopTimer = 0.04;
        if (this.modeId === 'tdm') this.allyScore += 1;
      } else {
        const killerBot = this.bots.find((b) => b.name === attackerName);
        if (killerBot) {
          killerBot.kills += 1;
          killerBot.score += 100;
        }
        if (attackerTeam === 'ally') this.allyScore += 1;
        else this.enemyScore += 1;
      }

      this.pushKillFeed(attackerName, bot.name, WEAPONS[weaponId].name, headshot, attackerTeam);

      if (this.modeId === 'zombie_survival' && bot.isZombie) {
        this.zombiesRemainingInWave = Math.max(0, this.zombiesRemainingInWave - 1);
        const aliveZombies = this.bots.filter((b) => b.alive && b.isZombie).length;
        if (this.zombiesRemainingInWave > 0) {
          bot.respawnTimer = 2.0;
        } else if (aliveZombies === 0 && this.waveNumber < 5) {
          this.waveNumber += 1;
          this.zombiesRemainingInWave = 6 + this.waveNumber * 3;
          this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 25);
          this.bots.forEach((b) => {
            b.respawnTimer = 1.6;
            b.maxHp = 75 + this.waveNumber * 15;
          });
        }
      }
      this.emitHud(true);
    }
  }

  private applyDamageToPlayer(
    hpDamage: number,
    attackerName: string,
    weaponId: WeaponId,
    headshot: boolean,
    attackerTeam: 'ally' | 'enemy',
    preHpAfter?: number,
    preArmorAfter?: number,
  ) {
    if (this.playerDead) return;
    if (preHpAfter !== undefined && preArmorAfter !== undefined) {
      this.playerHp = preHpAfter;
      this.playerArmor = preArmorAfter;
    } else {
      const res = calculateDamage(hpDamage, false, 1, 5, 100, this.playerHp, this.playerArmor);
      this.playerHp = res.hpAfter;
      this.playerArmor = res.armorAfter;
    }

    this.damageFlash = 0.85;
    this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.35);
    soundEngine.playPlayerHurt();

    if (this.playerHp <= 0) {
      this.playerHp = 0;
      this.playerDead = true;
      this.playerDeaths += 1;
      this.playerRespawnTimer = 3.0;
      if (this.activeVehicle) {
        this.activeVehicle.occupiedByPlayer = false;
        this.activeVehicle = null;
      }
      if (this.modeId === 'tdm') this.enemyScore += 1;
      this.pushKillFeed(attackerName, this.callsign, WEAPONS[weaponId].name, headshot, attackerTeam);
      this.updateCameraViewModelVisibility();
      this.emitHud(true);
    }
  }

  private respawnPlayer() {
    if (!this.arena) return;
    const charDef = CHARACTERS[this.customization.selectedCharacter];
    this.playerPos.copy(this.arena.playerSpawn);
    this.playerVel.set(0, 0, 0);
    this.playerHp = this.playerMaxHp;
    this.playerArmor = charDef.baseArmor;
    this.playerDead = false;
    this.playerYaw = 0;
    this.playerPitch = 0;
    this.flashbangIntensity = 0;
    this.updateCameraViewModelVisibility();
    this.emitHud(true);
  }

  private spawnSmokeCloud(pos: THREE.Vector3, radius: number, life: number) {
    const geo = new THREE.SphereGeometry(radius, 12, 10);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 1,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(pos);
    this.scene.add(mesh);
    this.smokeClouds.push({ pos: pos.clone(), radius, life, mesh });
  }

  private spawnGrenade(
    origin: THREE.Vector3,
    dir: THREE.Vector3,
    ownerIsPlayer: boolean,
    ownerTeam: 'ally' | 'enemy',
    kind: 'frag' | 'smoke' | 'flash' = 'frag',
  ) {
    const slot = this.grenades.find((g) => !g.active);
    if (!slot) return;
    slot.active = true;
    slot.kind = kind;
    slot.ownerIsPlayer = ownerIsPlayer;
    slot.ownerTeam = ownerTeam;
    slot.fuse = kind === 'flash' ? 1.1 : 1.45;
    slot.pos.copy(origin).addScaledVector(dir, 0.8);
    slot.vel.copy(dir).multiplyScalar(21);
    slot.vel.y += 5.2;
    slot.mesh.position.copy(slot.pos);
    slot.mesh.visible = true;
  }

  private updateGrenades(dt: number) {
    if (!this.arena) return;
    for (const g of this.grenades) {
      if (!g.active) continue;
      g.fuse -= dt;
      g.vel.y -= 20 * dt;
      g.pos.addScaledVector(g.vel, dt);
      g.mesh.rotation.x += dt * 8;
      g.mesh.rotation.z += dt * 6;

      const gy = groundHeightAt(this.mapId, g.pos.x, g.pos.z) + 0.12;
      if (g.pos.y <= gy) {
        g.pos.y = gy;
        g.vel.y = Math.abs(g.vel.y) * 0.45;
        g.vel.x *= 0.72;
        g.vel.z *= 0.72;
      }

      g.mesh.position.copy(g.pos);
      if (g.fuse <= 0) {
        g.active = false;
        g.mesh.visible = false;
        this.detonateGrenade(g);
      }
    }
  }

  private detonateGrenade(g: GrenadeEntity) {
    if (g.kind === 'smoke') {
      soundEngine.playSmokeHiss();
      this.spawnSmokeCloud(g.pos.clone().add(new THREE.Vector3(0, 1.4, 0)), 4.6, 11);
      this.spawnSmokeCloud(g.pos.clone().add(new THREE.Vector3(1.6, 1.2, -1.2)), 3.8, 11);
      this.spawnSmokeCloud(g.pos.clone().add(new THREE.Vector3(-1.5, 1.2, 1.2)), 3.8, 11);
      return;
    }

    if (g.kind === 'flash') {
      soundEngine.playFlashbangRing();
      this.spawnParticleBurst(g.pos, 22, 0xfef9c3, 9.5);
      this.spawnShockwave(g.pos);
      for (const bot of this.bots) {
        if (!bot.alive) continue;
        const d = Math.hypot(bot.x - g.pos.x, bot.z - g.pos.z);
        if (d < 12) {
          bot.flashTimer = 3.6;
          this.applyDamageToBot(bot, 14, false, g.ownerIsPlayer ? this.callsign : 'BOT', 'flashbang', g.ownerIsPlayer, g.ownerTeam);
        }
      }
      const distP = g.pos.distanceTo(this.playerPos);
      if (distP < 12 && !g.ownerIsPlayer) {
        this.flashbangIntensity = Math.min(1, 1 - distP / 13);
      }
      return;
    }

    // In authoritative multiplayer, server triggers explosion damage & FX via 'explosion' event
    if (this.isMultiplayer) {
      if (g.kind === 'smoke') {
        soundEngine.playSmokeHiss();
        this.spawnSmokeCloud(g.pos.clone().add(new THREE.Vector3(0, 1.4, 0)), 4.6, 11);
      } else if (g.kind === 'flash') {
        soundEngine.playFlashbangRing();
        this.spawnParticleBurst(g.pos, 22, 0xfef9c3, 9.5);
        this.spawnShockwave(g.pos);
        const distP = g.pos.distanceTo(this.playerPos);
        if (distP < 12 && !g.ownerIsPlayer) {
          this.flashbangIntensity = Math.min(1, 1 - distP / 13);
        }
      }
      return;
    }

    // Frag grenade explosion (offline mode)
    const radius = WEAPONS.grenade.explosionRadius || 9.5;
    const distToPlayer = g.pos.distanceTo(this.playerPos);
    const atten = Math.max(0.15, 1 - distToPlayer / 75);
    soundEngine.playExplosion(atten);
    this.spawnParticleBurst(g.pos, 32, 0xf97316, 11.5);
    this.spawnParticleBurst(g.pos, 16, 0xfef08a, 7.5);
    this.spawnShockwave(g.pos);
    if (!this.isSoftwareGl) {
      this.muzzleLight.position.copy(g.pos).add(new THREE.Vector3(0, 0.8, 0));
      this.muzzleLight.color.setHex(0xf97316);
      this.muzzleLight.intensity = 9;
      this.muzzleLightTimer = 0.14;
    }

    if (distToPlayer < radius * 2.2) {
      this.cameraTrauma = Math.min(1, this.cameraTrauma + 0.75 * (1 - distToPlayer / (radius * 2.2)));
    }

    for (const bot of this.bots) {
      if (!bot.alive) continue;
      const d = Math.hypot(bot.x - g.pos.x, bot.y + 0.9 - g.pos.y, bot.z - g.pos.z);
      const dmg = calculateExplosionDamage(WEAPONS.grenade.damage, radius, d);
      if (dmg > 0) {
        this.applyDamageToBot(
          bot,
          dmg,
          false,
          g.ownerIsPlayer ? this.callsign : 'GRENADIER',
          'grenade',
          g.ownerIsPlayer,
          g.ownerTeam,
        );
      }
    }

    for (const dest of this.destructibles) {
      if (dest.destroyed) continue;
      const d = Math.hypot(dest.x - g.pos.x, dest.z - g.pos.z);
      const dmg = calculateExplosionDamage(WEAPONS.grenade.damage, radius, d);
      if (dmg > 0) this.damageDestructible(dest, dmg);
    }

    for (const v of this.vehicles) {
      if (v.destroyed) continue;
      const d = Math.hypot(v.x - g.pos.x, v.z - g.pos.z);
      const dmg = calculateExplosionDamage(WEAPONS.grenade.damage * 1.4, radius, d);
      if (dmg > 0) this.damageVehicle(v, dmg);
    }

    if (!this.playerDead) {
      const dmg = calculateExplosionDamage(WEAPONS.grenade.damage * 0.75, radius, distToPlayer);
      if (dmg > 0) {
        this.applyDamageToPlayer(dmg, g.ownerIsPlayer ? this.callsign : 'BOT', 'grenade', false, g.ownerTeam);
      }
    }
  }

  private isLineBlockedBySmoke(ax: number, az: number, bx: number, bz: number): boolean {
    for (const sc of this.smokeClouds) {
      const dx = bx - ax;
      const dz = bz - az;
      const lenSq = dx * dx + dz * dz;
      if (lenSq < 0.01) continue;
      const t = Math.max(0, Math.min(1, ((sc.pos.x - ax) * dx + (sc.pos.z - az) * dz) / lenSq));
      const cx = ax + t * dx;
      const cz = az + t * dz;
      if (Math.hypot(cx - sc.pos.x, cz - sc.pos.z) < sc.radius * 0.9) return true;
    }
    return false;
  }

  private updateBots(dt: number, titleMode: boolean) {
    if (!this.arena) return;
    const playerCloaked =
      this.skillActiveTimer > 0 && CHARACTERS[this.customization.selectedCharacter].skill.id === 'cloak';

    for (const bot of this.bots) {
      if (!bot.alive) {
        if (bot.koTimer > 0) {
          bot.koTimer -= dt;
          bot.rig.bodyPivot.rotation.x = THREE.MathUtils.damp(bot.rig.bodyPivot.rotation.x, Math.PI * 0.48, 12, dt);
          bot.rig.bodyPivot.position.y = THREE.MathUtils.damp(bot.rig.bodyPivot.position.y, -0.5, 12, dt);
        } else {
          bot.rig.root.visible = false;
        }
        bot.respawnTimer -= dt;
        if (
          bot.respawnTimer <= 0 &&
          (titleMode || GAME_MODES[this.modeId].allowRespawn || (this.modeId === 'zombie_survival' && this.zombiesRemainingInWave > 0))
        ) {
          this.respawnBot(bot);
        }
        continue;
      }

      if (bot.hitFlashTimer > 0) {
        bot.hitFlashTimer -= dt;
        if (bot.hitFlashTimer <= 0) this.setBotHitFlash(bot, false);
      }
      if (bot.stunTimer > 0) bot.stunTimer = Math.max(0, bot.stunTimer - dt);
      if (bot.flashTimer > 0) bot.flashTimer = Math.max(0, bot.flashTimer - dt);
      if (bot.muzzleTimer > 0) {
        bot.muzzleTimer -= dt;
        if (bot.muzzleTimer <= 0) bot.rig.muzzleFlash.visible = false;
      }

      if (bot.stunTimer > 0) {
        bot.rig.root.rotation.y += dt * 4;
        continue;
      }

      let targetX = bot.patrolTarget.x;
      let targetY = 1.1;
      let targetZ = bot.patrolTarget.z;
      let hasCombatTarget = false;
      let targetDist = 999;

      if (!titleMode && bot.flashTimer <= 0) {
        if (!this.playerDead && !this.canDropFromPlane && !this.isParachuting && (bot.team === 'enemy' || !GAME_MODES[this.modeId].hasTeams)) {
          const d = Math.hypot(this.playerPos.x - bot.x, this.playerPos.z - bot.z);
          const detectCap = playerCloaked ? 9 : 120;
          if (d < targetDist && d < detectCap) {
            targetDist = d;
            targetX = this.playerPos.x;
            targetY = this.playerPos.y + 1.25;
            targetZ = this.playerPos.z;
            hasCombatTarget = true;
          }
        }
        for (const other of this.bots) {
          if (other === bot || !other.alive) continue;
          if (GAME_MODES[this.modeId].hasTeams && other.team === bot.team) continue;
          const d = Math.hypot(other.x - bot.x, other.z - bot.z);
          if (d < targetDist) {
            targetDist = d;
            targetX = other.x;
            targetY = other.y + 1.25;
            targetZ = other.z;
            hasCombatTarget = true;
          }
        }
      } else {
        const dPatrol = Math.hypot(bot.patrolTarget.x - bot.x, bot.patrolTarget.z - bot.z);
        if (dPatrol < 3) {
          bot.patrolTarget.set((Math.random() - 0.5) * 48, 0, (Math.random() - 0.5) * 48);
        }
      }

      const dx = targetX - bot.x;
      const dz = targetZ - bot.z;
      const dist = Math.max(0.01, Math.hypot(dx, dz));
      bot.yaw = Math.atan2(-dx, -dz);

      bot.strafeSwitchTimer -= dt;
      if (bot.strafeSwitchTimer <= 0) {
        bot.strafeSwitchTimer = 1.2 + Math.random() * 1.8;
        bot.strafeDir *= -1;
      }

      let moveX = 0;
      let moveZ = 0;
      let speed = bot.isZombie ? 5.9 + this.waveNumber * 0.35 : this.modeId === 'training' ? 3.5 : 5.2;

      if (this.modeId === 'battle_royale' && Math.hypot(bot.x, bot.z) > this.brZoneRadius - 4) {
        moveX = -bot.x / Math.max(1, Math.hypot(bot.x, bot.z));
        moveZ = -bot.z / Math.max(1, Math.hypot(bot.x, bot.z));
      } else if (hasCombatTarget) {
        const dirX = dx / dist;
        const dirZ = dz / dist;
        const perpX = -dirZ * bot.strafeDir;
        const perpZ = dirX * bot.strafeDir;

        if (bot.policy === 'rusher') {
          moveX = dirX + perpX * 0.25;
          moveZ = dirZ + perpZ * 0.25;
        } else if (bot.policy === 'kiter') {
          if (dist < 14) {
            moveX = -dirX + perpX * 0.6;
            moveZ = -dirZ + perpZ * 0.6;
          } else if (dist > 28) {
            moveX = dirX * 0.8 + perpX * 0.4;
            moveZ = dirZ * 0.8 + perpZ * 0.4;
          } else {
            moveX = perpX * 0.7;
            moveZ = perpZ * 0.7;
            speed *= 0.65;
          }
        } else {
          if (dist > 16) {
            moveX = dirX * 0.75 + perpX * 0.55;
            moveZ = dirZ * 0.75 + perpZ * 0.55;
          } else {
            moveX = perpX;
            moveZ = perpZ;
          }
        }
      } else {
        moveX = dx / dist;
        moveZ = dz / dist;
        speed *= 0.7;
      }

      const mLen = Math.hypot(moveX, moveZ);
      if (mLen > 0.01) {
        moveX = (moveX / mLen) * speed;
        moveZ = (moveZ / mLen) * speed;
      }

      const col = resolveCylinderBoxCollision(bot.x + moveX * dt, bot.y, bot.z + moveZ * dt, 0.48, 1.85, this.arena.colliders);
      const stepMoved = Math.hypot(col.x - bot.x, col.z - bot.z);
      if (stepMoved < speed * dt * 0.2 && hasCombatTarget) bot.strafeDir *= -1;

      bot.x = col.x;
      bot.z = col.z;
      bot.y = Math.max(col.y, groundHeightAt(this.mapId, bot.x, bot.z));

      bot.walkPhase += stepMoved * 2.4;
      bot.rig.root.position.set(bot.x, bot.y, bot.z);
      bot.rig.root.rotation.y = bot.yaw;
      this.animateCharacterRig(bot.rig, bot.walkPhase, stepMoved / dt, false, bot.muzzleTimer > 0, false);

      if (!titleMode && hasCombatTarget && bot.flashTimer <= 0) {
        bot.fireCooldown -= dt;
        if (bot.isZombie) {
          if (dist < 2.3 && bot.fireCooldown <= 0) {
            bot.windupTimer += dt;
            bot.rig.torso.rotation.x = 0.35;
            if (bot.windupTimer >= 0.3) {
              bot.windupTimer = 0;
              bot.fireCooldown = 1.05;
              this.applyDamageToPlayer(16, bot.name, 'pistol', false, 'enemy');
            }
          } else {
            bot.windupTimer = 0;
          }
        } else if (dist < 48 && bot.fireCooldown <= 0 && !this.isLineBlockedBySmoke(bot.x, bot.z, targetX, targetZ)) {
          _rayOrigin.set(bot.x, bot.y + 1.4, bot.z);
          _rayDir.set(targetX - bot.x, targetY - (bot.y + 1.4), targetZ - bot.z).normalize();
          let blocked = false;
          for (let c = 0; c < this.arena.colliders.length; c++) {
            const hitD = rayIntersectsBox(
              _rayOrigin.x,
              _rayOrigin.y,
              _rayOrigin.z,
              _rayDir.x,
              _rayDir.y,
              _rayDir.z,
              this.arena.colliders[c],
              dist - 0.6,
            );
            if (hitD !== null) {
              blocked = true;
              break;
            }
          }
          if (!blocked) {
            const wDef = WEAPONS[bot.weaponId];
            bot.fireCooldown = bot.policy === 'kiter' ? 1.35 : 0.42 + Math.random() * 0.45;
            bot.muzzleTimer = 0.06;
            bot.rig.muzzleFlash.visible = true;

            const distToPlayer = Math.hypot(bot.x - this.playerPos.x, bot.z - this.playerPos.z);
            if (distToPlayer < 45) {
              soundEngine.playShot(bot.weaponId, Math.max(0.15, 1 - distToPlayer / 45));
            }

            const jitter = this.modeId === 'training' ? 0.14 : 0.065;
            _rayDir.x += (Math.random() - 0.5) * jitter;
            _rayDir.y += (Math.random() - 0.5) * jitter * 0.6;
            _rayDir.z += (Math.random() - 0.5) * jitter;
            _rayDir.normalize();

            const dmgScale = this.modeId === 'training' ? 0.25 : 0.45;
            this.performHitscanShot(
              _rayOrigin,
              _rayOrigin,
              _rayDir,
              wDef.range,
              Math.round(wDef.damage * dmgScale),
              1.3,
              bot.weaponId,
              false,
              bot.team,
              bot.name,
            );
          }
        }
      }
    }
  }

  private respawnBot(bot: BotEntity) {
    if (!this.arena) return;
    const list = bot.team === 'ally' ? this.arena.allySpawns : this.arena.enemySpawns;
    const sp = list[Math.floor(Math.random() * list.length)];
    bot.x = sp.x + (Math.random() - 0.5) * 3;
    bot.z = sp.z + (Math.random() - 0.5) * 3;
    bot.y = groundHeightAt(this.mapId, bot.x, bot.z);
    bot.hp = bot.maxHp;
    bot.armor = bot.maxArmor;
    bot.alive = true;
    bot.stunTimer = 0;
    bot.flashTimer = 0;
    bot.rig.root.visible = true;
    bot.rig.bodyPivot.rotation.set(0, 0, 0);
    bot.rig.bodyPivot.position.set(0, 0, 0);
    this.setBotHitFlash(bot, false);
  }

  private setBotHitFlash(bot: BotEntity, flash: boolean) {
    for (const mesh of bot.rig.hitMeshes) {
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat && mat.emissive) {
        if (flash) {
          mat.emissive.setHex(0xffffff);
          mat.emissiveIntensity = 0.85;
        } else {
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
      }
    }
  }

  private animateCharacterRig(
    rig: CharacterRig,
    walkPhase: number,
    speed: number,
    crouch: boolean,
    shooting: boolean,
    reloading: boolean,
  ) {
    const moving = speed > 0.4;
    const swing = moving ? Math.sin(walkPhase) * 0.55 : 0;
    rig.leftLeg.rotation.x = swing;
    rig.rightLeg.rotation.x = -swing;
    rig.leftArm.rotation.x = moving ? -swing * 0.45 : 0.25;
    rig.rightArm.rotation.x = reloading ? -0.45 : shooting ? -1.42 : -1.2;
    rig.weaponMount.rotation.x = -rig.rightArm.rotation.x;
    rig.bodyPivot.position.y = crouch ? -0.35 : moving ? Math.abs(Math.sin(walkPhase)) * 0.05 : 0;
    rig.torso.rotation.x = crouch ? 0.2 : 0;
  }

  private updateCamera(dt: number) {
    if (!this.arena) return;
    const slot = this.slots[this.activeSlot];
    const stats = slot ? computeEffectiveWeaponStats(slot.weaponId, this.gunsmith[slot.weaponId]) : null;
    const isCrouch =
      this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.keys.has('KeyC') || this.touchCrouching;
    const eyeHeight = isCrouch ? 1.12 : 1.66;

    const targetFov = this.isAiming() && stats ? stats.adsFov : this.settings.fov;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 14, dt);
      this.camera.updateProjectionMatrix();
    }

    const shake = this.cameraTrauma * this.cameraTrauma * 0.045;
    const shakeX = (Math.random() - 0.5) * shake;
    const shakeY = (Math.random() - 0.5) * shake;

    const useTps =
      this.settings.cameraMode === 'tps' ||
      Boolean(this.activeVehicle) ||
      this.isParachuting ||
      this.canDropFromPlane;

    if (!useTps) {
      _camDesired.set(this.playerPos.x, this.playerPos.y + eyeHeight, this.playerPos.z);
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-28 * dt));
      _euler.set(this.playerPitch + shakeY, this.playerYaw + shakeX, 0, 'YXZ');
      this.camera.quaternion.setFromEuler(_euler);
    } else if (this.canDropFromPlane) {
      const sinY = Math.sin(this.playerYaw);
      const cosY = Math.cos(this.playerYaw);
      const sinP = Math.sin(this.playerPitch);
      _camDesired.set(
        this.playerPos.x + sinY * 14 + cosY * 7.5,
        this.playerPos.y + 10.5,
        this.playerPos.z + cosY * 14 - sinY * 7.5,
      );
      this.camera.position.lerp(_camDesired, 1 - Math.exp(-14 * dt));
      _v3.set(
        this.playerPos.x - sinY * 20,
        14 + sinP * 10,
        this.playerPos.z - cosY * 20,
      );
      this.camera.lookAt(_v3);
    } else {
      const targetYOff = this.activeVehicle ? VEHICLES[this.activeVehicle.type].seatHeight + 0.8 : eyeHeight + 0.15;
      _camTarget.set(this.playerPos.x, this.playerPos.y + targetYOff, this.playerPos.z);
      const backDist = this.isParachuting ? 6.4 : this.activeVehicle ? 7.8 : this.isAiming() ? 2.2 : 3.6;
      const rightOffset = this.activeVehicle || this.isParachuting ? 0 : 0.72;

      const camYaw = this.activeVehicle ? this.activeVehicle.yaw + this.playerYaw * 0.35 : this.playerYaw;
      const cosP = Math.cos(this.playerPitch);
      const sinP = Math.sin(this.playerPitch);
      const sinY = Math.sin(camYaw);
      const cosY = Math.cos(camYaw);

      const camOffX = sinY * cosP * backDist + cosY * rightOffset;
      const camOffY = this.isParachuting
        ? 3.1 - sinP * backDist * 0.7
        : -sinP * backDist + (this.activeVehicle ? 2.1 : 0.45);
      const camOffZ = cosY * cosP * backDist - sinY * rightOffset;

      _v1.set(camOffX, camOffY, camOffZ);
      const maxD = _v1.length();
      _v2.copy(_v1).normalize();
      let safeD = maxD;
      if (!this.isParachuting) {
        for (let i = 0; i < this.arena.colliders.length; i++) {
          const hitD = rayIntersectsBox(
            _camTarget.x,
            _camTarget.y,
            _camTarget.z,
            _v2.x,
            _v2.y,
            _v2.z,
            this.arena.colliders[i],
            safeD,
          );
          if (hitD !== null && hitD < safeD) safeD = Math.max(0.65, hitD - 0.25);
        }
      }
      _camDesired.copy(_camTarget).addScaledVector(_v2, safeD);
      const minY = groundHeightAt(this.mapId, _camDesired.x, _camDesired.z) + 0.5;
      if (_camDesired.y < minY) _camDesired.y = minY;

      this.camera.position.lerp(_camDesired, 1 - Math.exp(-18 * dt));
      const lookYOffset = this.isParachuting ? -4.2 : 0;
      _v3.set(
        _camTarget.x - sinY * cosP * 14,
        _camTarget.y + lookYOffset + sinP * 14,
        _camTarget.z - cosY * cosP * 14,
      );
      this.camera.lookAt(_v3);
    }
  }

  private updatePickups(dt: number) {
    for (const p of this.pickups) {
      if (!p.active) {
        p.respawnTimer -= dt;
        if (p.respawnTimer <= 0) {
          p.active = true;
          p.mesh.visible = true;
        }
        continue;
      }
      p.mesh.rotation.y += dt * 1.4;
    }
  }

  private spawnParticleBurst(origin: THREE.Vector3, count: number, colorHex: number, speed: number) {
    for (let i = 0; i < count; i++) {
      const slot = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.particles.length;
      slot.active = true;
      slot.life = 0.28 + Math.random() * 0.28;
      slot.maxLife = slot.life;
      slot.pos.copy(origin);
      slot.vel.set((Math.random() - 0.5) * speed * 2, Math.random() * speed * 1.3, (Math.random() - 0.5) * speed * 2);
      slot.scale = 0.6 + Math.random() * 0.8;
      slot.color.setHex(colorHex);
      this.particleInstanced.setColorAt(
        this.particleCursor === 0 ? this.particles.length - 1 : this.particleCursor - 1,
        slot.color,
      );
    }
    if (this.particleInstanced.instanceColor) this.particleInstanced.instanceColor.needsUpdate = true;
  }

  private updateParticles(dt: number) {
    let dirty = false;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      dirty = true;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        this.particleInstanced.setMatrixAt(i, _mat4);
        continue;
      }
      p.vel.y -= 12 * dt;
      p.pos.addScaledVector(p.vel, dt);
      const s = p.scale * (p.life / p.maxLife);
      _scale.set(s, s, s);
      _mat4.compose(p.pos, _quat, _scale);
      this.particleInstanced.setMatrixAt(i, _mat4);
    }
    if (dirty) this.particleInstanced.instanceMatrix.needsUpdate = true;
  }

  private spawnTracer(start: THREE.Vector3, end: THREE.Vector3, colorHex: number) {
    const t = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % this.tracers.length;
    _v1.subVectors(end, start);
    const len = _v1.length();
    if (len < 0.1) return;
    _v2.copy(_v1).divideScalar(len);
    _quat.setFromUnitVectors(_upAxis, _v2);

    t.active = true;
    t.life = 0.085;
    t.mesh.position.copy(start).addScaledVector(_v1, 0.5);
    t.mesh.quaternion.copy(_quat);
    t.mesh.scale.set(1, len, 1);
    (t.mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
    (t.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9;
    t.mesh.visible = true;
  }

  private updateTracers(dt: number) {
    for (const t of this.tracers) {
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.active = false;
        t.mesh.visible = false;
      } else {
        (t.mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(0.95, t.life / 0.085);
      }
    }
  }

  private spawnShockwave(pos: THREE.Vector3) {
    const sw = this.shockwaves[this.shockwaveCursor];
    this.shockwaveCursor = (this.shockwaveCursor + 1) % this.shockwaves.length;
    sw.active = true;
    sw.life = sw.maxLife;
    sw.mesh.position.set(pos.x, pos.y + 0.18, pos.z);
    sw.mesh.scale.setScalar(1);
    (sw.mesh.material as THREE.MeshBasicMaterial).opacity = 0.85;
    sw.mesh.visible = true;
  }

  private updateShockwaves(dt: number) {
    for (const sw of this.shockwaves) {
      if (!sw.active) continue;
      sw.life -= dt;
      if (sw.life <= 0) {
        sw.active = false;
        sw.mesh.visible = false;
      } else {
        const progress = 1 - sw.life / sw.maxLife;
        sw.mesh.scale.setScalar(1 + progress * 10.5);
        (sw.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - progress) * 0.85;
      }
    }
  }

  private pushKillFeed(
    killer: string,
    victim: string,
    weaponName: string,
    headshot: boolean,
    killerTeam: 'ally' | 'enemy' | 'neutral',
  ) {
    this.killFeed.unshift({
      id: this.killFeedCounter++,
      killer,
      victim,
      weaponName,
      headshot,
      killerTeam,
      time: performance.now(),
    });
    if (this.killFeed.length > 5) this.killFeed.length = 5;
  }

  private finishMatch(victory: boolean, reason: string) {
    this.gameState = 'gameover';
    this.lastVictory = victory;
    this.victoryOrbitAngle = 0;
    this.clearHeldInputs();
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    soundEngine.stopMusic();
    soundEngine.playMatchResult(victory);
    this.updateCameraViewModelVisibility();

    const xpEarned = 80 + this.playerKills * 28 + (victory ? 140 : 40);
    const coinsEarned = 40 + this.playerKills * 16 + (victory ? 100 : 25);
    const aliveBots = this.bots.filter((b) => b.alive).length;

    const scoreboard: ScoreboardRow[] = [
      {
        id: 'player',
        name: this.callsign,
        team: 'ally',
        kills: this.playerKills,
        deaths: this.playerDeaths,
        score: this.playerScore,
        alive: !this.playerDead,
        isPlayer: true,
      },
      ...this.bots.map((b) => ({
        id: b.id,
        name: b.name,
        team: b.team,
        kills: b.kills,
        deaths: b.deaths,
        score: b.score || b.kills * 100,
        alive: b.alive,
        isPlayer: false,
      })),
    ];
    const mvp = determineMatchMvp(scoreboard);
    const isPlayerMvp = Boolean(mvp?.isPlayer);
    const rpDelta = calculateRankChange({
      ranked: this.ranked,
      victory,
      kills: this.playerKills,
      deaths: this.playerDeaths,
      isMvp: isPlayerMvp,
    });

    const outcome: MatchOutcome = {
      victory,
      modeId: this.modeId,
      mapId: this.mapId,
      ranked: this.ranked,
      rpDelta,
      mvpName: mvp?.name || this.callsign,
      isPlayerMvp,
      reason,
      kills: this.playerKills,
      deaths: this.playerDeaths,
      headshots: this.playerHeadshots,
      damageDealt: this.playerDamageDealt,
      score: this.playerScore,
      waveReached: this.waveNumber,
      placement: victory ? 1 : aliveBots + 1,
      durationSec: Math.round(this.matchElapsed),
      xpEarned,
      coinsEarned,
    };

    this.emitHud(true);
    this.onMatchEnd(outcome);
  }

  private finishMultiplayerMatch(evt: {
    modeId: MultiplayerModeId;
    mapId: MapId;
    winnerTeam: TeamColor | null;
    winnerPlayerId: string | null;
    mvpName: string;
    reason: string;
    durationSec: number;
    scoreboard: Array<{
      userId: string;
      callsign: string;
      team: TeamColor;
      kills: number;
      deaths: number;
      score: number;
      victory: boolean;
    }>;
  }) {
    this.mpEndedEmitted = true;
    const myEntry = evt.scoreboard.find((s) => s.userId === this.socketClient.playerId);
    const victory = myEntry
      ? myEntry.victory
      : evt.winnerTeam !== null
        ? evt.winnerTeam === this.myTeam
        : evt.winnerPlayerId === this.socketClient.playerId;

    this.gameState = 'gameover';
    this.lastVictory = victory;
    this.victoryOrbitAngle = 0;
    this.clearHeldInputs();
    if (document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    soundEngine.stopMusic();
    soundEngine.playMatchResult(victory);
    this.updateCameraViewModelVisibility();

    const kills = myEntry?.kills ?? this.playerKills;
    const deaths = myEntry?.deaths ?? this.playerDeaths;
    const score = myEntry?.score ?? this.playerScore;
    const xpEarned = 100 + kills * 35 + (victory ? 160 : 50);
    const coinsEarned = 50 + kills * 20 + (victory ? 120 : 35);
    const isPlayerMvp = evt.mvpName === (myEntry?.callsign || this.callsign);

    const scoreboard: ScoreboardRow[] = evt.scoreboard.map((s) => ({
      id: s.userId,
      name: s.callsign,
      team: s.team === this.myTeam ? 'ally' : 'enemy',
      kills: s.kills,
      deaths: s.deaths,
      score: s.score,
      alive: true,
      isPlayer: s.userId === this.socketClient.playerId,
    }));

    const outcome: MatchOutcome = {
      victory,
      modeId: evt.modeId,
      mapId: evt.mapId,
      ranked: this.ranked,
      rpDelta: calculateRankChange({
        ranked: this.ranked,
        victory,
        kills,
        deaths,
        isMvp: isPlayerMvp,
      }),
      mvpName: evt.mvpName,
      isPlayerMvp,
      reason: evt.reason,
      kills,
      deaths,
      headshots: this.playerHeadshots,
      damageDealt: this.playerDamageDealt,
      score,
      waveReached: 1,
      placement: Math.max(1, scoreboard.findIndex((r) => r.isPlayer) + 1),
      durationSec: evt.durationSec,
      xpEarned,
      coinsEarned,
      isMultiplayer: true,
      scoreboard,
    };

    this.emitHud(true);
    this.onMatchEnd(outcome);
  }

  private emitHud(force: boolean) {
    if (!force && this.disposed) return;
    const activeSlotObj = this.slots[this.activeSlot];
    const activeDef = activeSlotObj ? WEAPONS[activeSlotObj.weaponId] : WEAPONS.assault_rifle;
    const nearby = this.findNearbyPickup();
    const nearbyDoor = !this.activeVehicle ? this.findNearbyDoor() : null;
    const nearbyVeh = !this.activeVehicle ? this.findNearbyVehicle() : null;
    const downedAlly = this.isMultiplayer && this.mpAllowRevive ? this.findNearbyDownedTeammate() : null;
    const charDef = CHARACTERS[this.customization.selectedCharacter];
    const reconActive = this.skillActiveTimer > 0 && charDef.skill.id === 'recon_scan';

    let minimapActors: MinimapActor[];
    let scoreboard: ScoreboardRow[];
    const remoteMarkers: RemoteMarker3D[] = [];
    const pingMarkers: PingMarkerHud[] = [];
    const teammates: TeammateHudStatus[] = [];

    if (this.isMultiplayer) {
      minimapActors = [];
      for (const [, rp] of this.remotePlayers) {
        const p = rp.state;
        const mate = this.isTeammate(p);
        if (mate) {
          teammates.push({
            id: p.id,
            callsign: p.callsign,
            hp: p.hp,
            maxHp: p.maxHp || 100,
            alive: p.alive,
            downed: Boolean(p.downed),
            bleedoutTimer: p.bleedoutTimer || 0,
            connected: p.connected !== false,
          });
        }
        if (p.alive && p.connected !== false) {
          const dist = Math.hypot(rp.smoothX - this.playerPos.x, rp.smoothZ - this.playerPos.z);
          if (mate || reconActive || dist < 44) {
            minimapActors.push({
              x: rp.smoothX,
              z: rp.smoothZ,
              team: mate ? 'ally' : 'enemy',
              alive: true,
            });
          }
          // Project 3D overhead marker onto screen
          if (mate || dist < 38 || reconActive) {
            _v1.set(rp.smoothX, rp.smoothY + (p.downed ? 1.4 : 2.18), rp.smoothZ);
            _v1.project(this.camera);
            if (_v1.z >= -1 && _v1.z <= 1) {
              const sx = (_v1.x + 1) * 0.5;
              const sy = (1 - _v1.y) * 0.5;
              if (sx >= 0.02 && sx <= 0.98 && sy >= 0.02 && sy <= 0.95) {
                remoteMarkers.push({
                  id: p.id,
                  label: p.callsign,
                  screenX: sx,
                  screenY: sy,
                  team: p.team,
                  isTeammate: mate,
                  hp: p.hp,
                  maxHp: p.maxHp || 100,
                  downed: Boolean(p.downed),
                  distMeters: Math.round(dist),
                });
              }
            }
          }
        }
      }

      for (const pg of this.serverPings) {
        const dist = Math.hypot(pg.x - this.playerPos.x, pg.z - this.playerPos.z);
        _v1.set(pg.x, pg.y + 1.8, pg.z);
        _v1.project(this.camera);
        const inFront = _v1.z >= -1 && _v1.z <= 1;
        let sx = inFront ? (_v1.x + 1) * 0.5 : 1 - (_v1.x + 1) * 0.5;
        let sy = inFront ? (1 - _v1.y) * 0.5 : 0.9;
        const onScreen = inFront && sx >= 0.05 && sx <= 0.95 && sy >= 0.05 && sy <= 0.92;
        sx = Math.max(0.06, Math.min(0.94, sx));
        sy = Math.max(0.08, Math.min(0.9, sy));
        pingMarkers.push({
          id: pg.id,
          label: pg.label,
          senderCallsign: pg.senderCallsign,
          screenX: sx,
          screenY: sy,
          onScreen,
          x: pg.x,
          z: pg.z,
          distMeters: Math.round(dist),
        });
      }

      scoreboard = [
        {
          id: this.socketClient.playerId || 'player',
          name: this.callsign,
          team: 'ally' as const,
          kills: this.playerKills,
          deaths: this.playerDeaths,
          score: this.playerScore,
          alive: !this.playerDead,
          isPlayer: true,
        },
        ...Array.from(this.remotePlayers.values()).map(({ state: p }) => ({
          id: p.id,
          name: p.callsign,
          team: this.isTeammate(p) ? ('ally' as const) : ('enemy' as const),
          kills: p.kills || 0,
          deaths: p.deaths || 0,
          score: p.score || 0,
          alive: p.alive,
          isPlayer: false,
        })),
      ].sort((a, b) => b.score - a.score || b.kills - a.kills);
    } else {
      minimapActors = this.bots.map((b) => ({
        x: b.x,
        z: b.z,
        team: b.team,
        alive: b.alive && (b.team === 'ally' || reconActive || Math.hypot(b.x - this.playerPos.x, b.z - this.playerPos.z) < 42),
      }));
      scoreboard = [
        {
          id: 'player',
          name: this.callsign,
          team: 'ally' as const,
          kills: this.playerKills,
          deaths: this.playerDeaths,
          score: this.playerScore,
          alive: !this.playerDead,
          isPlayer: true,
        },
        ...this.bots.map((b) => ({
          id: b.id,
          name: b.name,
          team: b.team,
          kills: b.kills,
          deaths: b.deaths,
          score: b.score || b.kills * 100,
          alive: b.alive,
          isPlayer: false,
        })),
      ].sort((a, b) => b.score - a.score || b.kills - a.kills);
    }

    for (const p of this.pickups) {
      if (p.active) minimapActors.push({ x: p.x, z: p.z, team: 'loot', alive: true });
    }
    for (const v of this.vehicles) {
      if (!v.destroyed) minimapActors.push({ x: v.x, z: v.z, team: 'vehicle', alive: true });
    }
    for (const ad of this.airdrops) {
      if (ad.active) minimapActors.push({ x: ad.x, z: ad.z, team: 'airdrop', alive: true });
    }

    const aliveEnemies = this.isMultiplayer
      ? Array.from(this.remotePlayers.values()).filter((rp) => rp.state.alive && !this.isTeammate(rp.state)).length
      : this.bots.filter((b) => b.team === 'enemy' && b.alive).length;
    const totalCombatants = this.isMultiplayer ? this.remotePlayers.size + 1 : this.bots.length + 1;
    const headingDeg = ((THREE.MathUtils.radToDeg(-this.playerYaw) % 360) + 360) % 360;
    const inZoneDanger =
      !this.isMultiplayer &&
      this.modeId === 'battle_royale' &&
      !this.canDropFromPlane &&
      Math.hypot(this.playerPos.x - this.brZoneCenter.x, this.playerPos.z - this.brZoneCenter.z) > this.brZoneRadius;

    this.onHudUpdate({
      hp: Math.round(this.playerHp),
      maxHp: this.playerMaxHp,
      armor: Math.round(this.playerArmor),
      maxArmor: this.playerMaxArmor,
      isDead: this.playerDead,
      respawnTimer: Math.max(0, this.playerRespawnTimer),
      activeSlot: this.activeSlot,
      slots: this.slots.map((s) => ({ ...s })),
      isReloading: this.isReloading,
      reloadProgress: this.isReloading ? 1 - this.reloadTimer / activeDef.reloadTime : 0,
      isAiming: this.isAiming(),
      isCrouching:
        this.keys.has('ControlLeft') || this.keys.has('ControlRight') || this.keys.has('KeyC') || this.touchCrouching,
      isSprinting: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
      nearbyPickup: nearby ? { id: nearby.id, weaponId: nearby.weaponId, label: WEAPONS[nearby.weaponId].name } : null,
      nearbyDoorPrompt: nearbyDoor ? (nearbyDoor.open ? 'Close Door' : 'Open Door') : null,
      nearbyVehiclePrompt: nearbyVeh ? `Drive ${VEHICLES[nearbyVeh.type].name}` : null,
      activeVehicle: this.activeVehicle
        ? {
            type: this.activeVehicle.type,
            name: VEHICLES[this.activeVehicle.type].name,
            hp: Math.round(this.activeVehicle.hp),
            maxHp: this.activeVehicle.maxHp,
            speedKmh: Math.round(Math.abs(this.activeVehicle.speed) * 3.6),
            hasCannon: Boolean(VEHICLES[this.activeVehicle.type].hasCannon),
          }
        : null,
      isParachuting: this.isParachuting,
      parachuteAltitude: Math.max(0, Math.round(this.playerPos.y - groundHeightAt(this.mapId, this.playerPos.x, this.playerPos.z))),
      canDropFromPlane: this.canDropFromPlane,
      skillName: charDef.skill.name,
      skillCooldown: this.skillCooldown,
      skillMaxCooldown: charDef.skill.cooldownSec,
      skillActiveTimer: this.skillActiveTimer,
      flashbangIntensity: this.flashbangIntensity,
      airdropAlert: this.airdropAlert,
      weatherLabel: this.weatherLabel,
      timeOfDayLabel: this.timeOfDayLabel,
      killReplayActive: this.killReplayActive,
      playerScore: this.playerScore,
      playerKills: this.playerKills,
      playerDeaths: this.playerDeaths,
      allyScore: this.isMultiplayer ? (this.myTeam === 'blue' ? this.mpBlueScore : this.mpRedScore) : this.allyScore,
      enemyScore: this.isMultiplayer ? (this.myTeam === 'blue' ? this.mpRedScore : this.mpBlueScore) : this.enemyScore,
      timeRemaining: Math.ceil(this.matchTimeRemaining),
      aliveCount: aliveEnemies + (this.playerDead ? 0 : 1),
      totalCombatants,
      waveNumber: this.waveNumber,
      brZoneRadius: this.brZoneRadius,
      brZoneCenter: this.brZoneCenter,
      inZoneDanger,
      headingDeg,
      playerPos: { x: this.playerPos.x, z: this.playerPos.z },
      arenaRadius: MAPS[this.mapId].arenaRadius,
      minimapActors,
      killFeed: [...this.killFeed],
      scoreboard,
      hitMarker: this.hitMarker,
      damageFlash: this.damageFlash,
      pointerLocked: document.pointerLockElement === this.renderer.domElement,
      cameraMode: this.settings.cameraMode,
      fps: this.fpsCounter,
      isMultiplayer: this.isMultiplayer,
      mpModeId: this.mpModeId,
      roomCode: this.mpRoomCode,
      connectionStatus: this.connectionStatus,
      pingMs: this.pingMs,
      myTeam: this.isMultiplayer ? this.myTeam : null,
      isDowned: this.isDowned,
      bleedoutTimer: this.bleedoutTimer,
      revivePrompt: downedAlly ? `Revive ${downedAlly.state.callsign} [E]` : null,
      blueScore: this.mpBlueScore,
      redScore: this.mpRedScore,
      teammates,
      remoteMarkers,
      pingMarkers,
    });
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    soundEngine.stopMusic();
    this.unsubSocket?.();
    this.weatherController.dispose();

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.clearHeldInputs);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChange);
    window.removeEventListener('mousemove', this.handleMouseMove);
    this.renderer.domElement.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    this.renderer.domElement.removeEventListener('contextmenu', this.handleContextMenu);

    if (this.arena) {
      this.arena.disposables.forEach((d) => d.dispose());
    }
    this.contactShadowTex.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentElement === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
