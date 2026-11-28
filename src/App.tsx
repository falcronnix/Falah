import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHUD } from './components/GameHUD';
import { MenuModals } from './components/MenuModals';
import { ActiveRoomInfo, MultiplayerLobbyModal } from './components/MultiplayerLobbyModal';
import {
  ConnectionLostModal,
  GameOverModal,
  LoadingScreen,
  PauseModal,
  RoomInviteToast,
  ScoreboardModal,
} from './components/Overlays';
import { SocialCompetitiveModals } from './components/SocialCompetitiveModals';
import { MenuTab, TitleOverlay } from './components/TitleOverlay';
import {
  ACHIEVEMENTS,
  BATTLE_PASS_TIERS,
  createInitialProgression,
  DEFAULT_SETTINGS,
  MAPS,
} from './game/catalog';
import { BattleArenaEngine } from './game/engine';
import { authClient, RemotePlayerState, sharedSocketClient } from './game/network';
import { applyMatchOutcomeToProgression, xpForLevel } from './game/rules';
import {
  AccessoryId,
  AttachmentId,
  AuthUser,
  CharacterId,
  ConnectionStatus,
  GameModeId,
  GameSettings,
  GameState,
  HudSnapshot,
  MapId,
  MatchOutcome,
  MultiplayerModeId,
  PlayerProgression,
  RoomInvite,
  ShopItem,
  TournamentMatch,
  WeaponGunsmithConfig,
  WeaponId,
} from './game/types';

const PROGRESSION_STORAGE_KEY = 'battle_arena_3d_progression_v1';
const SETTINGS_STORAGE_KEY = 'battle_arena_3d_settings_v1';

function loadProgression(): PlayerProgression {
  const base = createInitialProgression();
  try {
    const raw = localStorage.getItem(PROGRESSION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PlayerProgression>;
      return {
        ...base,
        ...parsed,
        gunsmith: { ...base.gunsmith, ...(parsed.gunsmith || {}) },
        customization: {
          ...base.customization,
          ...(parsed.customization || {}),
          skinColorByChar: {
            ...base.customization.skinColorByChar,
            ...(parsed.customization?.skinColorByChar || {}),
          },
          accentColorByChar: {
            ...base.customization.accentColorByChar,
            ...(parsed.customization?.accentColorByChar || {}),
          },
          accessoryByChar: {
            ...base.customization.accessoryByChar,
            ...(parsed.customization?.accessoryByChar || {}),
          },
        },
        stats: { ...base.stats, ...(parsed.stats || {}) },
        unlockedWeapons: parsed.unlockedWeapons?.length ? parsed.unlockedWeapons : base.unlockedWeapons,
        unlockedCharacters: parsed.unlockedCharacters?.length
          ? parsed.unlockedCharacters
          : base.unlockedCharacters,
        unlockedAttachments: parsed.unlockedAttachments?.length
          ? parsed.unlockedAttachments
          : base.unlockedAttachments,
        friends: parsed.friends?.length ? parsed.friends : base.friends,
        clan: parsed.clan !== undefined ? parsed.clan : base.clan,
        tournament: parsed.tournament?.length ? parsed.tournament : base.tournament,
        matchHistory: Array.isArray(parsed.matchHistory) ? parsed.matchHistory : base.matchHistory,
      };
    }
  } catch {
    // ignore storage failures
  }
  return base;
}

function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    const parsed = raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : { ...DEFAULT_SETTINGS };
    if (typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) {
      parsed.touchControls = true;
    }
    return parsed;
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<BattleArenaEngine | null>(null);
  const loadingTimerRef = useRef<number | null>(null);
  const watchingReplayRef = useRef(false);

  const [gameState, setGameState] = useState<GameState>('title');
  const [selectedMap, setSelectedMap] = useState<MapId>('tropical_island');
  const [selectedMode, setSelectedMode] = useState<GameModeId>('tdm');
  const [ranked, setRanked] = useState(false);
  const [activeMenu, setActiveMenu] = useState<MenuTab>(null);
  const [progression, setProgression] = useState<PlayerProgression>(loadProgression);
  const [settings, setSettings] = useState<GameSettings>(loadSettings);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [scoreboardOpen, setScoreboardOpen] = useState(false);
  const [matchOutcome, setMatchOutcome] = useState<MatchOutcome | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [chatOpen, setChatOpen] = useState(false);
  const [activeTournamentId, setActiveTournamentId] = useState<string | null>(null);

  // Online Multiplayer & Auth State
  const [authUser, setAuthUser] = useState<AuthUser | null>(authClient.user);
  const [mpOpen, setMpOpen] = useState(false);
  const [activeRoom, setActiveRoom] = useState<ActiveRoomInfo | null>(null);
  const [roomPlayers, setRoomPlayers] = useState<RemotePlayerState[]>([]);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [roomInvites, setRoomInvites] = useState<RoomInvite[]>([]);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>(sharedSocketClient.connectionStatus);
  const [pingMs, setPingMs] = useState<number>(sharedSocketClient.pingMs);
  const [activeMpMode, setActiveMpMode] = useState<MultiplayerModeId | null>(null);
  const [mpLoadingCode, setMpLoadingCode] = useState<string | null>(null);

  // Sync document.body.dataset.state cleanly
  useEffect(() => {
    document.body.dataset.state = gameState;
  }, [gameState]);

  // Persist progression & settings
  useEffect(() => {
    try {
      localStorage.setItem(PROGRESSION_STORAGE_KEY, JSON.stringify(progression));
    } catch {
      // ignore
    }
  }, [progression]);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // ignore
    }
    engineRef.current?.updateSettings(settings);
  }, [settings]);

  useEffect(() => {
    engineRef.current?.setRanked(ranked);
  }, [ranked]);

  // Keep refs for engine callbacks
  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;
  const activeTournamentIdRef = useRef(activeTournamentId);
  activeTournamentIdRef.current = activeTournamentId;
  const mpOpenRef = useRef(mpOpen);
  mpOpenRef.current = mpOpen;

  const handleMatchEnd = useCallback((outcome: MatchOutcome) => {
    watchingReplayRef.current = false;
    setChatOpen(false);
    setMatchOutcome(outcome);
    setGameState('gameover');
    setScoreboardOpen(false);
    if (outcome.isMultiplayer) {
      authClient.refreshProfile().catch(() => {});
    }

    const tournId = activeTournamentIdRef.current;
    setActiveTournamentId(null);

    setProgression((prev) => {
      let next = applyMatchOutcomeToProgression(prev, outcome);
      if (tournId && outcome.victory) {
        const idx = next.tournament.findIndex((t) => t.id === tournId);
        if (idx !== -1) {
          const prize = next.tournament[idx].rewardCoins;
          const updatedT = next.tournament.map((t, i) => {
            if (i === idx) return { ...t, status: 'won' as const };
            if (i === idx + 1 && t.status === 'locked') return { ...t, status: 'ready' as const };
            return t;
          });
          next = {
            ...next,
            coins: next.coins + prize,
            tournament: updatedT,
          };
        }
      }
      return next;
    });
  }, []);

  const handlePauseRequest = useCallback(() => {
    if (gameStateRef.current === 'playing') {
      setChatOpen(false);
      setGameState('paused');
      setScoreboardOpen(false);
      engineRef.current?.setGameState('paused');
    }
  }, []);

  // Mount Three.js engine once in isolated container
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    const engine = new BattleArenaEngine({
      container: el,
      settings,
      customization: progression.customization,
      loadout: progression.loadout,
      gunsmith: progression.gunsmith,
      callsign: progression.callsign,
      mapId: selectedMap,
      modeId: selectedMode,
      ranked,
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
        if (watchingReplayRef.current && !snapshot.killReplayActive) {
          watchingReplayRef.current = false;
          setGameState('gameover');
        }
      },
      onMatchEnd: handleMatchEnd,
      onPauseRequest: handlePauseRequest,
      onScoreboardToggle: (open) => setScoreboardOpen(open),
      onChatOpenRequest: () => setChatOpen(true),
    });
    engineRef.current = engine;

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      setGameState('playing');
      engine.startMatch(selectedMap, selectedMode, false);
    }

    return () => {
      if (loadingTimerRef.current !== null) {
        window.clearTimeout(loadingTimerRef.current);
      }
      engine.dispose();
      engineRef.current = null;
    };
    // Mount WebGL canvas once
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Initialize guest/account auth + subscribe to authoritative multiplayer socket events
  useEffect(() => {
    const unsubAuth = authClient.subscribe(setAuthUser);
    authClient.ensureGuestSession(progression.callsign).catch(() => {});

    const unsubSocket = sharedSocketClient.onEvent((evt) => {
      if (evt.type === 'status') {
        setConnectionStatus(evt.status);
        setPingMs(evt.pingMs);
      } else if (evt.type === 'connected') {
        setRoomError(null);
        setActiveRoom({
          roomId: evt.roomId,
          roomCode: evt.roomCode,
          hostId: evt.hostId,
          phase: evt.phase,
          ...evt.roomConfig,
        });
      } else if (evt.type === 'left_room') {
        setActiveRoom(null);
        setRoomPlayers([]);
        engineRef.current?.setLobbyPreview(false);
      } else if (evt.type === 'disconnected' && evt.reason === 'closed') {
        setActiveRoom(null);
        setRoomPlayers([]);
        engineRef.current?.setLobbyPreview(false);
      } else if (evt.type === 'error') {
        setRoomError(evt.message);
      } else if (evt.type === 'state') {
        setRoomPlayers(evt.players);
        setActiveRoom((prev) =>
          prev && prev.roomCode === evt.roomCode
            ? { ...prev, hostId: evt.hostId, phase: evt.phase }
            : prev,
        );
        if (mpOpenRef.current && gameStateRef.current === 'title') {
          engineRef.current?.setLobbyPreview(true, evt.players);
        }
      } else if (evt.type === 'room_started') {
        if (loadingTimerRef.current !== null) {
          window.clearTimeout(loadingTimerRef.current);
        }
        watchingReplayRef.current = false;
        setMpOpen(false);
        setActiveMenu(null);
        setMatchOutcome(null);
        setScoreboardOpen(false);
        setChatOpen(false);
        setSelectedMap(evt.mapId);
        setActiveMpMode(evt.modeId);
        setMpLoadingCode(evt.roomCode);
        document.body.dataset.state = 'playing';
        setGameState('playing');
        setIsLoading(true);
        engineRef.current?.startMultiplayerMatch({
          mapId: evt.mapId,
          modeId: evt.modeId,
          roomCode: evt.roomCode,
          weather: evt.weather,
          timeOfDay: evt.timeOfDay,
          friendlyFire: evt.friendlyFire,
          allowRespawn: evt.allowRespawn,
          allowRevive: evt.allowRevive,
          spawn: evt.spawn,
          fromUserGesture: true,
        });
        loadingTimerRef.current = window.setTimeout(() => {
          setIsLoading(false);
          loadingTimerRef.current = null;
        }, 380);
      } else if (evt.type === 'room_invite') {
        setRoomInvites((prev) => [
          ...prev.slice(-3),
          {
            id: `${evt.roomId}_${Date.now()}`,
            roomId: evt.roomId,
            roomCode: evt.roomCode,
            roomName: evt.roomName,
            mapId: evt.mapId,
            modeId: evt.modeId,
            hasPassword: evt.hasPassword,
            fromCallsign: evt.fromCallsign,
            fromPlayerCode: evt.fromPlayerCode,
          },
        ]);
      }
    });

    return () => {
      unsubAuth();
      unsubSocket();
    };
    // Run once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const launchMatch = useCallback(
    (mapId: MapId, modeId: GameModeId, roomId?: string | null, fromUserGesture = true) => {
      if (loadingTimerRef.current !== null) {
        window.clearTimeout(loadingTimerRef.current);
      }
      watchingReplayRef.current = false;
      setActiveMpMode(null);
      setMpLoadingCode(null);
      setActiveMenu(null);
      setMatchOutcome(null);
      setScoreboardOpen(false);
      setChatOpen(false);
      document.body.dataset.state = 'playing';
      setGameState('playing');
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }

      setIsLoading(true);
      engineRef.current?.startMatch(mapId, modeId, fromUserGesture, roomId);
      loadingTimerRef.current = window.setTimeout(() => {
        setIsLoading(false);
        loadingTimerRef.current = null;
      }, 420);
    },
    [],
  );

  const handleStartMatch = useCallback(() => {
    setActiveTournamentId(null);
    launchMatch(selectedMap, selectedMode, null, true);
  }, [selectedMap, selectedMode, launchMatch]);

  // Enter / Space shortcut on Title Screen + KeyM Mute toggle
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        document.activeElement &&
        (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA')
      ) {
        return;
      }
      if (e.code === 'KeyM' && !activeMenu && !mpOpen) {
        setSettings((s) => ({ ...s, muted: !s.muted }));
        return;
      }
      if (gameState === 'title' && !activeMenu && !mpOpen && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        handleStartMatch();
      } else if (gameState === 'paused' && (e.code === 'Escape' || e.code === 'KeyP') && !activeMenu) {
        e.preventDefault();
        setGameState('playing');
        engineRef.current?.setGameState('playing');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [gameState, activeMenu, mpOpen, handleStartMatch]);

  const handleSelectMap = (mapId: MapId) => {
    setSelectedMap(mapId);
    engineRef.current?.setMapAndMode(mapId, selectedMode);
  };

  const handleSelectMode = (modeId: GameModeId) => {
    setSelectedMode(modeId);
    engineRef.current?.setMapAndMode(selectedMap, modeId);
  };

  const handleUpdateLoadout = (slotIdx: number, weaponId: WeaponId) => {
    setProgression((prev) => {
      const next = [...prev.loadout] as [WeaponId, WeaponId, WeaponId, WeaponId];
      next[slotIdx] = weaponId;
      engineRef.current?.setLoadout(next);
      return { ...prev, loadout: next };
    });
  };

  const handleUpdateGunsmith = (weaponId: WeaponId, patch: Partial<WeaponGunsmithConfig>) => {
    setProgression((prev) => {
      const nextGunsmith = {
        ...prev.gunsmith,
        [weaponId]: { ...prev.gunsmith[weaponId], ...patch },
      };
      engineRef.current?.setGunsmith(nextGunsmith);
      return { ...prev, gunsmith: nextGunsmith };
    });
  };

  const handleUpgradeWeapon = (weaponId: WeaponId) => {
    setProgression((prev) => {
      const cur = prev.gunsmith[weaponId];
      if (!cur || cur.upgradeLevel >= 5) return prev;
      const cost = cur.upgradeLevel * 200;
      if (prev.coins < cost) return prev;
      const nextGunsmith = {
        ...prev.gunsmith,
        [weaponId]: { ...cur, upgradeLevel: cur.upgradeLevel + 1 },
      };
      engineRef.current?.setGunsmith(nextGunsmith);
      return {
        ...prev,
        coins: prev.coins - cost,
        gunsmith: nextGunsmith,
      };
    });
  };

  const handleSelectCharacter = (charId: CharacterId) => {
    setProgression((prev) => {
      const nextCust = { ...prev.customization, selectedCharacter: charId };
      engineRef.current?.setCustomization(nextCust, prev.callsign);
      return { ...prev, customization: nextCust };
    });
  };

  const handleUpdateCharacterStyle = (
    charId: CharacterId,
    patch: { skin?: string; accent?: string; accessory?: AccessoryId },
  ) => {
    setProgression((prev) => {
      const nextCust = {
        ...prev.customization,
        skinColorByChar: patch.skin
          ? { ...prev.customization.skinColorByChar, [charId]: patch.skin }
          : prev.customization.skinColorByChar,
        accentColorByChar: patch.accent
          ? { ...prev.customization.accentColorByChar, [charId]: patch.accent }
          : prev.customization.accentColorByChar,
        accessoryByChar: patch.accessory
          ? { ...prev.customization.accessoryByChar, [charId]: patch.accessory }
          : prev.customization.accessoryByChar,
      };
      engineRef.current?.setCustomization(nextCust, prev.callsign);
      return { ...prev, customization: nextCust };
    });
  };

  const handleBuyItem = (item: ShopItem) => {
    setProgression((prev) => {
      if (prev.coins < item.price) return prev;
      const next = { ...prev, coins: prev.coins - item.price };
      if (item.type === 'weapon' && !prev.unlockedWeapons.includes(item.refId as WeaponId)) {
        next.unlockedWeapons = [...prev.unlockedWeapons, item.refId as WeaponId];
      } else if (item.type === 'character' && !prev.unlockedCharacters.includes(item.refId as CharacterId)) {
        next.unlockedCharacters = [...prev.unlockedCharacters, item.refId as CharacterId];
      } else if (item.type === 'skin' && !prev.unlockedSkins.includes(item.refId)) {
        next.unlockedSkins = [...prev.unlockedSkins, item.refId];
      } else if (
        item.type === 'attachment' &&
        !prev.unlockedAttachments.includes(item.refId as AttachmentId)
      ) {
        next.unlockedAttachments = [...prev.unlockedAttachments, item.refId as AttachmentId];
      }
      return next;
    });
  };

  const handleClaimMission = (missionId: string) => {
    setProgression((prev) => {
      const target = prev.missions.find((m) => m.id === missionId);
      if (!target || target.claimed || target.progress < target.target) return prev;
      let xp = prev.xp + target.rewardXp;
      let level = prev.level;
      while (xp >= xpForLevel(level)) {
        xp -= xpForLevel(level);
        level += 1;
      }
      return {
        ...prev,
        xp,
        level,
        coins: prev.coins + target.rewardCoins,
        missions: prev.missions.map((m) => (m.id === missionId ? { ...m, claimed: true } : m)),
      };
    });
  };

  const handleClaimBpTier = (tier: number) => {
    const bp = BATTLE_PASS_TIERS.find((t) => t.tier === tier);
    if (!bp) return;
    setProgression((prev) => {
      if (prev.battlePassXp < bp.xpRequired || prev.claimedBpTiers.includes(tier)) return prev;
      return {
        ...prev,
        coins: prev.coins + bp.coins,
        claimedBpTiers: [...prev.claimedBpTiers, tier],
      };
    });
  };

  const handleClaimAchievement = (achId: string) => {
    const ach = ACHIEVEMENTS.find((a) => a.id === achId);
    if (!ach) return;
    setProgression((prev) => {
      if (prev.claimedAchievements.includes(achId)) return prev;
      return {
        ...prev,
        coins: prev.coins + ach.rewardCoins,
        claimedAchievements: [...prev.claimedAchievements, achId],
      };
    });
  };

  const handleUpdateCallsign = (name: string) => {
    const clean = name.trim() || 'STRIKER-01';
    authClient.updateCallsign(clean).catch(() => {});
    setProgression((prev) => {
      engineRef.current?.setCustomization(prev.customization, clean);
      return {
        ...prev,
        callsign: clean,
        leaderboard: prev.leaderboard.map((r) => (r.isPlayer ? { ...r, name: clean } : r)),
      };
    });
  };

  const handleToggleFriendParty = (friendId: string) => {
    setProgression((prev) => ({
      ...prev,
      friends: prev.friends.map((f) => (f.id === friendId ? { ...f, inParty: !f.inParty } : f)),
    }));
  };

  const handleAddFriend = (callsign: string) => {
    setProgression((prev) => {
      if (prev.friends.some((f) => f.callsign === callsign)) return prev;
      return {
        ...prev,
        friends: [
          ...prev.friends,
          {
            id: `f_${Date.now()}`,
            callsign,
            rank: 'Gold',
            status: 'online',
            inParty: false,
          },
        ],
      };
    });
  };

  const handleUpdateClanName = (name: string, tag: string) => {
    setProgression((prev) => ({
      ...prev,
      clan: prev.clan
        ? { ...prev.clan, name, tag }
        : {
            name,
            tag,
            level: 1,
            points: 100,
            members: [{ callsign: prev.callsign, role: 'Commander', rp: prev.rp }],
          },
    }));
  };

  const handlePlayTournamentMatch = (tm: TournamentMatch) => {
    setSelectedMap(tm.mapId);
    setSelectedMode(tm.modeId);
    setActiveTournamentId(tm.id);
    launchMatch(tm.mapId, tm.modeId, null, true);
  };

  const handleLaunchRoomMatch = useCallback(
    (mapId: MapId, modeId: GameModeId, roomId: string) => {
      setSelectedMap(mapId);
      setSelectedMode(modeId);
      setActiveTournamentId(null);
      launchMatch(mapId, modeId, roomId, true);
    },
    [launchMatch],
  );

  const handleWatchKillReplay = () => {
    watchingReplayRef.current = true;
    setGameState('playing');
    engineRef.current?.playKillReplay();
  };

  const handleQuitToTitle = useCallback(() => {
    if (hud?.isMultiplayer || activeMpMode || activeRoom) {
      sharedSocketClient.leaveRoom();
    }
    setActiveMpMode(null);
    setMpLoadingCode(null);
    setMatchOutcome(null);
    setActiveMenu(null);
    setGameState('title');
    engineRef.current?.setGameState('title');
    engineRef.current?.setMapAndMode(selectedMap, selectedMode);
  }, [hud?.isMultiplayer, activeMpMode, activeRoom, selectedMap, selectedMode]);

  const handleOpenMultiplayer = useCallback(() => {
    setActiveMenu(null);
    setMpOpen(true);
    sharedSocketClient.ensureConnected(progression.callsign).catch(() => {});
  }, [progression.callsign]);

  const handleAcceptInvite = useCallback(
    (inv: RoomInvite) => {
      setRoomInvites((prev) => prev.filter((i) => i.id !== inv.id));
      setMpOpen(true);
      sharedSocketClient.joinRoom({
        roomCode: inv.roomCode,
        roomId: inv.roomId,
        callsign: progression.callsign,
        characterId: progression.customization.selectedCharacter,
        weaponId: progression.loadout[0],
      });
    },
    [progression.callsign, progression.customization.selectedCharacter, progression.loadout],
  );

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-zinc-950">
      {/* Isolated 3D WebGL Viewport Container */}
      <div
        ref={mountRef}
        data-testid="arena-canvas-mount"
        aria-label={`Battle Arena 3D Viewport — ${MAPS[selectedMap].name}`}
        className="absolute inset-0 w-full h-full"
      />

      {/* Title Screen */}
      {gameState === 'title' && (
        <TitleOverlay
          selectedMap={selectedMap}
          selectedMode={selectedMode}
          ranked={ranked}
          progression={progression}
          authUser={authUser}
          connectionStatus={connectionStatus}
          pingMs={pingMs}
          activeMenu={activeMenu}
          onSelectMap={handleSelectMap}
          onSelectMode={handleSelectMode}
          onToggleRanked={setRanked}
          onOpenMenu={setActiveMenu}
          onOpenMultiplayer={handleOpenMultiplayer}
          onStartMatch={handleStartMatch}
        />
      )}

      {/* Active Gameplay HUD */}
      {gameState === 'playing' && hud && (
        <GameHUD
          hud={hud}
          modeId={hud.isMultiplayer && activeMpMode ? activeMpMode : selectedMode}
          characterId={progression.customization.selectedCharacter}
          callsign={progression.callsign}
          minimapRects={engineRef.current?.getMinimapRects() || []}
          muted={settings.muted}
          touchControls={settings.touchControls}
          chatOpen={chatOpen}
          onToggleChat={setChatOpen}
          onToggleMute={() => setSettings((s) => ({ ...s, muted: !s.muted }))}
          onToggleCamera={() =>
            setSettings((s) => ({ ...s, cameraMode: s.cameraMode === 'fps' ? 'tps' : 'fps' }))
          }
          onPause={handlePauseRequest}
          onSwitchSlot={(idx) => engineRef.current?.switchSlot(idx)}
          onPickup={() => engineRef.current?.triggerPickup()}
          onTriggerDoor={() => engineRef.current?.triggerDoorInteract()}
          onTriggerVehicle={() => engineRef.current?.triggerVehicleToggle()}
          onTriggerSkill={() => engineRef.current?.triggerHeroSkill()}
          onTriggerPing={() => engineRef.current?.triggerPingMarker()}
          onDropParachute={() => engineRef.current?.dropParachute()}
          onTouchMove={(x, y) => engineRef.current?.setTouchMove(x, y)}
          onTouchLook={(dx, dy) => engineRef.current?.addTouchLook(dx, dy)}
          onTouchFire={(active) => engineRef.current?.setTouchFire(active)}
          onTouchAim={(active) => engineRef.current?.setTouchAim(active)}
          onTouchJump={() => engineRef.current?.triggerTouchJump()}
          onTouchReload={() => engineRef.current?.triggerTouchReload()}
          onTouchCrouch={() => engineRef.current?.toggleTouchCrouch()}
        />
      )}

      {/* Loading Screen */}
      {isLoading && (
        <LoadingScreen
          mapId={selectedMap}
          modeId={activeMpMode || selectedMode}
          characterId={progression.customization.selectedCharacter}
          isMultiplayer={Boolean(activeMpMode)}
          roomCode={mpLoadingCode}
        />
      )}

      {/* Tab Scoreboard */}
      {gameState === 'playing' && scoreboardOpen && hud && <ScoreboardModal hud={hud} />}

      {/* Pause Modal */}
      {gameState === 'paused' && !activeMenu && (
        <PauseModal
          onResume={() => {
            setGameState('playing');
            engineRef.current?.setGameState('playing');
          }}
          onRestart={() => {
            if (hud?.isMultiplayer || activeMpMode) {
              setGameState('playing');
              engineRef.current?.setGameState('playing');
            } else {
              handleStartMatch();
            }
          }}
          onOpenSettings={() => setActiveMenu('settings')}
          onQuitToTitle={handleQuitToTitle}
        />
      )}

      {/* Victory / Defeat Modal */}
      {gameState === 'gameover' && matchOutcome && (
        <GameOverModal
          outcome={matchOutcome}
          onPlayAgain={() => {
            if (matchOutcome.isMultiplayer) {
              setMatchOutcome(null);
              setActiveMpMode(null);
              setMpLoadingCode(null);
              setGameState('title');
              engineRef.current?.setGameState('title');
              engineRef.current?.setMapAndMode(selectedMap, selectedMode);
              setMpOpen(true);
            } else {
              handleStartMatch();
            }
          }}
          onWatchKillReplay={handleWatchKillReplay}
          onQuitToTitle={handleQuitToTitle}
        />
      )}

      {/* Online Multiplayer Lobby Modal */}
      <MultiplayerLobbyModal
        open={mpOpen && gameState === 'title'}
        authUser={authUser}
        progression={progression}
        settings={settings}
        connectionStatus={connectionStatus}
        pingMs={pingMs}
        activeRoom={activeRoom}
        roomPlayers={roomPlayers}
        roomError={roomError}
        onClearError={() => setRoomError(null)}
        onClose={() => {
          setMpOpen(false);
          engineRef.current?.setLobbyPreview(false);
        }}
        onUpdateCallsign={handleUpdateCallsign}
        onRefreshLobbyPreview={(active, players) => {
          engineRef.current?.setLobbyPreview(active, players);
        }}
      />

      {/* Sub-Menu Modals (Arsenal/Gunsmith, Heroes, Maps/Weather, Modes, Shop, Missions, Profile, Leaderboard, Settings) */}
      <MenuModals
        activeMenu={activeMenu}
        selectedMap={selectedMap}
        selectedMode={selectedMode}
        progression={progression}
        settings={settings}
        onClose={() => setActiveMenu(null)}
        onSelectMap={handleSelectMap}
        onSelectMode={handleSelectMode}
        onUpdateLoadout={handleUpdateLoadout}
        onUpdateGunsmith={handleUpdateGunsmith}
        onUpgradeWeapon={handleUpgradeWeapon}
        onSelectCharacter={handleSelectCharacter}
        onUpdateCharacterStyle={handleUpdateCharacterStyle}
        onBuyItem={handleBuyItem}
        onClaimMission={handleClaimMission}
        onClaimBpTier={handleClaimBpTier}
        onClaimAchievement={handleClaimAchievement}
        onUpdateCallsign={handleUpdateCallsign}
        onUpdateSettings={setSettings}
      />

      {/* Social, Party, WebSocket Custom Rooms, Ranked, Clan & Tournament Modals */}
      <SocialCompetitiveModals
        activeMenu={activeMenu}
        progression={progression}
        selectedMap={selectedMap}
        selectedMode={selectedMode}
        settings={settings}
        ranked={ranked}
        onClose={() => setActiveMenu(null)}
        onToggleFriendParty={handleToggleFriendParty}
        onAddFriend={handleAddFriend}
        onLaunchRoomMatch={handleLaunchRoomMatch}
        onPlayTournamentMatch={handlePlayTournamentMatch}
        onUpdateClanName={handleUpdateClanName}
      />

      {/* Reconnect / Connection Lost Overlay (only during MP room/match) */}
      {(mpOpen || Boolean(activeRoom) || Boolean(hud?.isMultiplayer)) && (
        <ConnectionLostModal
          status={connectionStatus}
          onRetry={() => {
            sharedSocketClient.retryReconnect().catch(() => {});
          }}
          onBackToMenu={() => {
            sharedSocketClient.disconnect();
            setMpOpen(false);
            handleQuitToTitle();
          }}
        />
      )}

      {/* Real-time Room Invite Toasts */}
      <RoomInviteToast
        invites={roomInvites}
        onAccept={handleAcceptInvite}
        onDecline={(id) => setRoomInvites((prev) => prev.filter((i) => i.id !== id))}
      />
    </div>
  );
}
