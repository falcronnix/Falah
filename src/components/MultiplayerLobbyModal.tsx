import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Globe,
  Lock,
  LogIn,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Send,
  Shield,
  Swords,
  UserPlus,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import { CHARACTERS, MAP_LIST, MAPS, MP_MODE_LIST, MP_MODES, WEAPONS } from '../game/catalog';
import { authClient, RemotePlayerState, RoomSummary, sharedSocketClient } from '../game/network';
import {
  AuthUser,
  CharacterId,
  ConnectionStatus,
  DbFriend,
  GameSettings,
  MapId,
  MultiplayerModeId,
  PlayerProgression,
  TeamColor,
  WeaponId,
} from '../game/types';

export interface ActiveRoomInfo {
  roomId: string;
  roomCode: string;
  hostId: string;
  phase: 'lobby' | 'playing' | 'ended';
  name: string;
  isPrivate: boolean;
  hasPassword: boolean;
  mapId: MapId;
  modeId: MultiplayerModeId;
  maxPlayers: number;
  friendlyFire: boolean;
  allowRespawn: boolean;
  allowRevive: boolean;
  hasTeams: boolean;
}

interface MultiplayerLobbyModalProps {
  open: boolean;
  authUser: AuthUser | null;
  progression: PlayerProgression;
  settings: GameSettings;
  connectionStatus: ConnectionStatus;
  pingMs: number;
  activeRoom: ActiveRoomInfo | null;
  roomPlayers: RemotePlayerState[];
  roomError: string | null;
  onClearError: () => void;
  onClose: () => void;
  onUpdateCallsign: (name: string) => void;
  onRefreshLobbyPreview: (active: boolean, players?: RemotePlayerState[]) => void;
}

export const MultiplayerLobbyModal: React.FC<MultiplayerLobbyModalProps> = ({
  open,
  authUser,
  progression,
  settings,
  connectionStatus,
  pingMs,
  activeRoom,
  roomPlayers,
  roomError,
  onClearError,
  onClose,
  onUpdateCallsign,
  onRefreshLobbyPreview,
}) => {
  const [tab, setTab] = useState<'quick' | 'create' | 'join' | 'friends'>('quick');
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [friends, setFriends] = useState<DbFriend[]>([]);
  const [friendQuery, setFriendQuery] = useState('');
  const [friendMsg, setFriendMsg] = useState<string | null>(null);

  // Auth / Account switch
  const [authPanel, setAuthPanel] = useState<'none' | 'login' | 'register'>('none');
  const [authUsername, setAuthUsername] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [busyAuth, setBusyAuth] = useState(false);

  // Quick Match options
  const [quickMode, setQuickMode] = useState<MultiplayerModeId>('mp_tdm');
  const [quickMap, setQuickMap] = useState<MapId>('tropical_island');

  // Create Room options
  const [roomName, setRoomName] = useState(`${progression.callsign} Squad`);
  const [isPrivate, setIsPrivate] = useState(false);
  const [roomPassword, setRoomPassword] = useState('');
  const [createMode, setCreateMode] = useState<MultiplayerModeId>('mp_tdm');
  const [createMap, setCreateMap] = useState<MapId>('tropical_island');
  const [maxPlayers, setMaxPlayers] = useState(10);
  const [friendlyFire, setFriendlyFire] = useState(false);
  const [allowRespawn, setAllowRespawn] = useState(true);
  const [allowRevive, setAllowRevive] = useState(false);

  // Join Room options
  const [joinCode, setJoinCode] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  // Room Chat
  const [chatInput, setChatInput] = useState('');
  const [chatLog, setChatLog] = useState<Array<{ id: number; sender: string; text: string; team?: TeamColor }>>([
    { id: 1, sender: 'SYSTEM', text: 'Online Multiplayer Room Chat ready.' },
  ]);

  const loadRoomsAndFriends = () => {
    fetch('/api/rooms')
      .then((r) => (r.ok ? r.json() : { rooms: [] }))
      .then((d) => {
        if (Array.isArray(d?.rooms)) setRooms(d.rooms);
      })
      .catch(() => {});
    authClient.fetchFriends().then(setFriends).catch(() => {});
  };

  useEffect(() => {
    if (!open) {
      onRefreshLobbyPreview(false);
      return;
    }
    loadRoomsAndFriends();
    onRefreshLobbyPreview(Boolean(activeRoom), roomPlayers);
  }, [open, activeRoom, roomPlayers, onRefreshLobbyPreview]);

  useEffect(() => {
    if (!open) return;
    const unsub = sharedSocketClient.onEvent((evt) => {
      if (evt.type === 'welcome' || evt.type === 'rooms') {
        setRooms(evt.rooms);
      } else if (evt.type === 'chat') {
        setChatLog((prev) => [
          ...prev.slice(-24),
          { id: Date.now() + Math.random(), sender: evt.sender, text: evt.text, team: evt.team },
        ]);
      }
    });
    return unsub;
  }, [open]);

  if (!open) return null;

  const myPlayerId = sharedSocketClient.playerId || authUser?.id || '';
  const meInRoom = roomPlayers.find((p) => p.id === myPlayerId);
  const isHost = activeRoom ? activeRoom.hostId === myPlayerId : false;

  const handleModeSelect = (m: MultiplayerModeId) => {
    setCreateMode(m);
    const spec = MP_MODES[m];
    setMaxPlayers(spec.maxPlayers);
    setAllowRespawn(spec.allowRespawn);
    setAllowRevive(spec.allowRevive);
  };

  const handleQuickMatch = async () => {
    onClearError();
    await sharedSocketClient.quickMatch({
      modeId: quickMode,
      mapId: quickMap,
      callsign: progression.callsign,
      characterId: progression.customization.selectedCharacter,
      weaponId: progression.loadout[0],
    });
  };

  const handleCreateRoom = async () => {
    onClearError();
    await sharedSocketClient.createRoom({
      roomName: roomName.trim() || `${progression.callsign} Room`,
      isPrivate,
      password: roomPassword.trim() || undefined,
      mapId: createMap,
      modeId: createMode,
      weather: settings.weather,
      timeOfDay: settings.timeOfDay,
      ranked: false,
      maxPlayers,
      friendlyFire,
      allowRespawn,
      allowRevive,
      callsign: progression.callsign,
      characterId: progression.customization.selectedCharacter,
      weaponId: progression.loadout[0],
    });
  };

  const handleJoinByCode = async (codeOverride?: string) => {
    onClearError();
    const targetCode = (codeOverride || joinCode).trim().toUpperCase();
    if (!targetCode) return;
    await sharedSocketClient.joinRoom({
      roomCode: targetCode,
      password: joinPassword.trim() || undefined,
      callsign: progression.callsign,
      characterId: progression.customization.selectedCharacter,
      weaponId: progression.loadout[0],
    });
  };

  const handleAddFriend = async () => {
    const q = friendQuery.trim();
    if (!q) return;
    setFriendMsg(null);
    const res = await authClient.addFriend(q);
    if (!res.ok) {
      setFriendMsg(res.error || 'Operative not found');
      return;
    }
    setFriendQuery('');
    setFriendMsg(`Added ${res.friend?.callsign} (${res.friend?.playerCode})!`);
    const list = await authClient.fetchFriends();
    setFriends(list);
  };

  const handleAuthSubmit = async () => {
    setAuthError(null);
    setBusyAuth(true);
    try {
      const res =
        authPanel === 'register'
          ? await authClient.register(authUsername, authPassword, progression.callsign)
          : await authClient.login(authUsername, authPassword);
      if (!res.ok) {
        setAuthError(res.error);
      } else {
        onUpdateCallsign(res.user.callsign);
        setAuthPanel('none');
        setAuthPassword('');
        // Re-authenticate active WebSocket with the new account token
        if (sharedSocketClient.connected) {
          sharedSocketClient.disconnect();
        }
        await sharedSocketClient.ensureConnected(res.user.callsign);
        loadRoomsAndFriends();
      }
    } finally {
      setBusyAuth(false);
    }
  };

  const sendRoomChat = () => {
    const clean = chatInput.trim();
    if (!clean) return;
    sharedSocketClient.sendChat(clean, 'all');
    setChatInput('');
  };

  const copyRoomCode = () => {
    if (!activeRoom) return;
    navigator.clipboard?.writeText(activeRoom.roomCode).catch(() => {});
    setCopiedCode(true);
    window.setTimeout(() => setCopiedCode(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 sm:p-5">
      <div
        role="dialog"
        aria-label="Online Multiplayer Lobby"
        className="w-full max-w-5xl max-h-[90vh] bg-zinc-950/96 border border-zinc-700 border-t-amber-500 flex flex-col shadow-2xl"
      >
        {/* Top Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-zinc-800 shrink-0">
          <div className="flex items-center gap-3">
            <Radio className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="font-display text-2xl font-extrabold uppercase tracking-wide text-white leading-none">
                Multiplayer Online
              </h2>
              <div className="text-xs font-mono-num text-zinc-400 mt-1 flex flex-wrap items-center gap-2">
                <span className="text-amber-300 font-bold">{authUser?.callsign || progression.callsign}</span>
                <span>ID: {authUser?.playerCode || 'BA-GUEST'}</span>
                <span className="px-1.5 py-0.5 bg-zinc-900 border border-zinc-700 text-[10px] uppercase">
                  {authUser?.isGuest === false ? 'Account' : 'Guest'}
                </span>
                <span
                  className={`flex items-center gap-1 ${
                    connectionStatus === 'connected'
                      ? 'text-emerald-400'
                      : connectionStatus === 'reconnecting' || connectionStatus === 'connecting'
                        ? 'text-amber-400'
                        : 'text-zinc-500'
                  }`}
                >
                  <Wifi className="w-3 h-3" />
                  {connectionStatus.toUpperCase()}
                  {connectionStatus === 'connected' && pingMs > 0 ? ` · ${pingMs}ms` : ''}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setAuthPanel(authPanel === 'login' ? 'none' : 'login')}
              className="px-3 py-1.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-xs font-semibold text-zinc-200 flex items-center gap-1.5 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5 text-sky-400" />
              <span>{authUser?.isGuest === false ? 'Switch Account' : 'Sign In / Save Account'}</span>
            </button>
            <button
              type="button"
              aria-label="Close Multiplayer"
              onClick={onClose}
              className="p-2 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Inline Account Sign In / Register Drawer */}
        {authPanel !== 'none' && (
          <div className="px-5 py-3 bg-zinc-900 border-b border-zinc-800 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setAuthPanel('login')}
              className={`px-2.5 py-1 text-xs font-bold uppercase cursor-pointer ${
                authPanel === 'login' ? 'bg-amber-500 text-zinc-950' : 'bg-zinc-950 text-zinc-400'
              }`}
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => setAuthPanel('register')}
              className={`px-2.5 py-1 text-xs font-bold uppercase cursor-pointer ${
                authPanel === 'register' ? 'bg-amber-500 text-zinc-950' : 'bg-zinc-950 text-zinc-400'
              }`}
            >
              Upgrade Guest / Register
            </button>
            <input
              type="text"
              placeholder="Username (3-20 chars)"
              value={authUsername}
              onChange={(e) => setAuthUsername(e.target.value)}
              className="px-2.5 py-1 bg-zinc-950 border border-zinc-700 text-xs text-white"
            />
            <input
              type="password"
              placeholder="Password (min 6 chars)"
              value={authPassword}
              onChange={(e) => setAuthPassword(e.target.value)}
              className="px-2.5 py-1 bg-zinc-950 border border-zinc-700 text-xs text-white"
            />
            <button
              type="button"
              disabled={busyAuth}
              onClick={handleAuthSubmit}
              className="px-3 py-1 bg-sky-500 hover:bg-sky-400 text-zinc-950 text-xs font-extrabold uppercase cursor-pointer"
            >
              {busyAuth ? 'Working...' : authPanel === 'register' ? 'Save Account' : 'Login'}
            </button>
            {authError && <span className="text-xs text-red-400">{authError}</span>}
          </div>
        )}

        {/* Error Banner */}
        {roomError && (
          <div className="px-5 py-2 bg-red-950/90 border-b border-red-700 flex items-center justify-between text-xs text-red-200">
            <span>{roomError}</span>
            <button type="button" onClick={onClearError} className="underline cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        {/* Main Content */}
        <div className="p-5 overflow-y-auto arena-scroll space-y-5 flex-1">
          {!activeRoom ? (
            <>
              {/* Lobby Navigation Tabs */}
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'quick', label: 'Quick Match', icon: Swords },
                  { id: 'create', label: 'Create Room', icon: Plus },
                  { id: 'join', label: 'Join Room / Browse', icon: Globe },
                  { id: 'friends', label: `Friends (${friends.length})`, icon: Users },
                ].map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        setTab(t.id as typeof tab);
                        if (t.id === 'join' || t.id === 'friends') loadRoomsAndFriends();
                      }}
                      className={`px-4 py-2 text-xs font-bold uppercase border flex items-center gap-1.5 cursor-pointer ${
                        tab === t.id
                          ? 'bg-amber-500 text-zinc-950 border-amber-400'
                          : 'bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-600'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* QUICK MATCH */}
              {tab === 'quick' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <div className="bg-zinc-900 border border-zinc-800 p-4 space-y-4">
                    <div>
                      <div className="text-xs font-bold uppercase text-zinc-400 mb-2">
                        Select Multiplayer Mode
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                        {MP_MODE_LIST.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setQuickMode(m.id)}
                            className={`p-2.5 border text-left cursor-pointer ${
                              quickMode === m.id
                                ? 'bg-amber-500/20 border-amber-400 text-white'
                                : 'bg-zinc-950 border-zinc-800 text-zinc-300 hover:border-zinc-600'
                            }`}
                          >
                            <div className="text-xs font-extrabold uppercase">{m.shortName}</div>
                            <div className="text-[10px] text-zinc-400 font-mono-num">
                              Max {m.maxPlayers}
                            </div>
                          </button>
                        ))}
                      </div>
                      <p className="text-xs text-zinc-400 mt-2">{MP_MODES[quickMode].description}</p>
                    </div>

                    <div>
                      <div className="text-xs font-bold uppercase text-zinc-400 mb-2">
                        Preferred Map
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                        {MAP_LIST.map((mp) => (
                          <button
                            key={mp.id}
                            type="button"
                            onClick={() => setQuickMap(mp.id)}
                            className={`px-2 py-1.5 text-xs border text-left truncate cursor-pointer ${
                              quickMap === mp.id
                                ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                                : 'bg-zinc-950 border-zinc-800 text-zinc-300'
                            }`}
                          >
                            {mp.name}
                          </button>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      data-testid="quick-match-btn"
                      onClick={handleQuickMatch}
                      className="w-full py-3.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display text-xl font-extrabold uppercase tracking-wider cursor-pointer"
                    >
                      Quick Match Now
                    </button>
                  </div>

                  {/* Quick Join by Code Card */}
                  <div className="bg-zinc-900 border border-zinc-800 p-4 flex flex-col justify-between gap-4">
                    <div className="space-y-3">
                      <div className="text-xs font-bold uppercase text-zinc-400">
                        Have a Friend's Room Code?
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          maxLength={8}
                          value={joinCode}
                          onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                          placeholder="Enter 6-char Code..."
                          className="flex-1 px-3 py-2 bg-zinc-950 border border-zinc-700 text-sm font-mono-num font-bold text-white uppercase tracking-widest"
                        />
                        <button
                          type="button"
                          onClick={() => handleJoinByCode()}
                          className="px-4 py-2 bg-sky-500 hover:bg-sky-400 text-zinc-950 text-xs font-extrabold uppercase cursor-pointer"
                        >
                          Join Code
                        </button>
                      </div>
                      <input
                        type="password"
                        value={joinPassword}
                        onChange={(e) => setJoinPassword(e.target.value)}
                        placeholder="Room password (if private/locked)"
                        className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 text-xs text-white"
                      />
                    </div>

                    <div className="p-3 bg-zinc-950 border border-zinc-800 text-xs text-zinc-400 space-y-1">
                      <div className="text-zinc-200 font-bold uppercase">Server Authoritative Combat</div>
                      <p>
                        All HP, armor, hit detection, headshots, downed/revive [E], ping markers [G], and match scores are verified live on the Node.js server.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* CREATE ROOM */}
              {tab === 'create' && (
                <div className="bg-zinc-900 border border-zinc-800 p-5 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-bold uppercase text-zinc-400 mb-1">
                          Room Name
                        </label>
                        <input
                          type="text"
                          maxLength={32}
                          value={roomName}
                          onChange={(e) => setRoomName(e.target.value)}
                          className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 text-xs text-white"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-xs font-bold uppercase text-zinc-400 mb-1">
                            Mode
                          </label>
                          <select
                            value={createMode}
                            onChange={(e) => handleModeSelect(e.target.value as MultiplayerModeId)}
                            className="w-full px-2.5 py-2 bg-zinc-950 border border-zinc-700 text-xs text-white"
                          >
                            {MP_MODE_LIST.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-bold uppercase text-zinc-400 mb-1">
                            Map
                          </label>
                          <select
                            value={createMap}
                            onChange={(e) => setCreateMap(e.target.value as MapId)}
                            className="w-full px-2.5 py-2 bg-zinc-950 border border-zinc-700 text-xs text-white"
                          >
                            {MAP_LIST.map((mp) => (
                              <option key={mp.id} value={mp.id}>
                                {mp.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block text-xs font-bold uppercase text-zinc-400 mb-1">
                            Room Visibility
                          </label>
                          <div className="grid grid-cols-2 gap-1">
                            <button
                              type="button"
                              onClick={() => setIsPrivate(false)}
                              className={`py-2 text-xs font-bold uppercase border cursor-pointer ${
                                !isPrivate
                                  ? 'bg-sky-500 text-zinc-950 border-sky-400'
                                  : 'bg-zinc-950 text-zinc-400 border-zinc-700'
                              }`}
                            >
                              Public
                            </button>
                            <button
                              type="button"
                              onClick={() => setIsPrivate(true)}
                              className={`py-2 text-xs font-bold uppercase border cursor-pointer ${
                                isPrivate
                                  ? 'bg-amber-500 text-zinc-950 border-amber-400'
                                  : 'bg-zinc-950 text-zinc-400 border-zinc-700'
                              }`}
                            >
                              Private
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold uppercase text-zinc-400 mb-1">
                            Room Password (Optional)
                          </label>
                          <input
                            type="password"
                            value={roomPassword}
                            onChange={(e) => setRoomPassword(e.target.value)}
                            placeholder="No password"
                            className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 text-xs text-white"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="space-y-3 bg-zinc-950 border border-zinc-800 p-4">
                      <div className="text-xs font-bold uppercase text-zinc-400">Match Rules</div>
                      <div>
                        <div className="flex justify-between text-xs mb-1">
                          <span className="text-zinc-300">Max Players</span>
                          <span className="font-mono-num text-amber-400 font-bold">{maxPlayers}</span>
                        </div>
                        <input
                          type="range"
                          min={2}
                          max={20}
                          value={maxPlayers}
                          onChange={(e) => setMaxPlayers(Number(e.target.value))}
                          className="w-full accent-amber-500"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setFriendlyFire(!friendlyFire)}
                          className={`py-2 px-2 text-xs font-bold border cursor-pointer ${
                            friendlyFire
                              ? 'bg-red-500/20 border-red-400 text-red-200'
                              : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                          }`}
                        >
                          Friendly Fire: {friendlyFire ? 'ON' : 'OFF'}
                        </button>
                        <button
                          type="button"
                          disabled={createMode !== 'mp_custom'}
                          onClick={() => setAllowRespawn(!allowRespawn)}
                          className={`py-2 px-2 text-xs font-bold border ${
                            allowRespawn
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                              : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                          } ${createMode !== 'mp_custom' ? 'opacity-65' : 'cursor-pointer'}`}
                        >
                          Respawn: {allowRespawn ? 'ON' : 'OFF'}
                        </button>
                        <button
                          type="button"
                          disabled={createMode !== 'mp_custom'}
                          onClick={() => setAllowRevive(!allowRevive)}
                          className={`py-2 px-2 text-xs font-bold border ${
                            allowRevive
                              ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                              : 'bg-zinc-900 border-zinc-700 text-zinc-400'
                          } ${createMode !== 'mp_custom' ? 'opacity-65' : 'cursor-pointer'}`}
                        >
                          Revive [E]: {allowRevive ? 'ON' : 'OFF'}
                        </button>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    data-testid="create-room-submit"
                    onClick={handleCreateRoom}
                    className="w-full py-3.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display text-xl font-extrabold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Plus className="w-5 h-5" />
                    <span>Create Room & Enter Lobby</span>
                  </button>
                </div>
              )}

              {/* JOIN ROOM / PUBLIC DIRECTORY */}
              {tab === 'join' && (
                <div className="space-y-4">
                  <div className="bg-zinc-900 border border-zinc-800 p-4 flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      maxLength={8}
                      data-testid="join-room-code-input"
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      placeholder="Room Code (e.g. K7M9P2)"
                      className="flex-1 min-w-[180px] px-3 py-2 bg-zinc-950 border border-zinc-700 text-sm font-mono-num font-bold text-white uppercase tracking-widest"
                    />
                    <input
                      type="password"
                      value={joinPassword}
                      onChange={(e) => setJoinPassword(e.target.value)}
                      placeholder="Password (if needed)"
                      className="px-3 py-2 bg-zinc-950 border border-zinc-700 text-xs text-white"
                    />
                    <button
                      type="button"
                      data-testid="join-room-code-btn"
                      onClick={() => handleJoinByCode()}
                      className="px-5 py-2 bg-sky-500 hover:bg-sky-400 text-zinc-950 text-xs font-extrabold uppercase cursor-pointer"
                    >
                      Join Room
                    </button>
                    <button
                      type="button"
                      onClick={loadRoomsAndFriends}
                      className="p-2 bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 cursor-pointer"
                      title="Refresh Rooms"
                    >
                      <RefreshCw className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {rooms.length === 0 ? (
                      <div className="col-span-full p-6 bg-zinc-900 border border-zinc-800 text-center text-xs text-zinc-400">
                        No public rooms active right now. Create a room or click Quick Match!
                      </div>
                    ) : (
                      rooms.map((r) => (
                        <div
                          key={r.id}
                          className="p-4 bg-zinc-900 border border-zinc-800 flex items-center justify-between gap-3"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              {r.hasPassword && <Lock className="w-3.5 h-3.5 text-amber-400" />}
                              <span className="text-sm font-bold text-white">{r.name}</span>
                              <span className="px-1.5 py-0.5 bg-zinc-950 border border-zinc-700 font-mono-num text-[10px] text-amber-300">
                                {r.roomCode}
                              </span>
                            </div>
                            <div className="text-xs text-zinc-400 font-mono-num mt-1">
                              {MP_MODES[r.modeId as MultiplayerModeId]?.shortName || r.modeId} ·{' '}
                              {MAPS[r.mapId]?.name || r.mapId} · {r.playerCount}/{r.maxPlayers} Players
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleJoinByCode(r.roomCode)}
                            className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold uppercase cursor-pointer"
                          >
                            Join
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {/* FRIENDS & ADD BY ID */}
              {tab === 'friends' && (
                <div className="bg-zinc-900 border border-zinc-800 p-4 space-y-4">
                  <div className="flex flex-wrap gap-2">
                    <input
                      type="text"
                      value={friendQuery}
                      onChange={(e) => setFriendQuery(e.target.value.toUpperCase())}
                      placeholder="Add friend by Player ID (BA-XXXX) or Callsign..."
                      className="flex-1 min-w-[220px] px-3 py-2 bg-zinc-950 border border-zinc-700 text-xs text-white uppercase"
                    />
                    <button
                      type="button"
                      onClick={handleAddFriend}
                      className="px-4 py-2 bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold uppercase flex items-center gap-1.5 cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Add Friend</span>
                    </button>
                  </div>
                  {friendMsg && <div className="text-xs text-sky-300">{friendMsg}</div>}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {friends.length === 0 ? (
                      <div className="col-span-full p-4 bg-zinc-950 border border-zinc-800 text-xs text-zinc-400">
                        Share your Player ID (<span className="text-amber-300 font-mono-num">{authUser?.playerCode}</span>) with friends so they can add and invite you!
                      </div>
                    ) : (
                      friends.map((fr) => (
                        <div
                          key={fr.id}
                          className="p-3 bg-zinc-950 border border-zinc-800 flex items-center justify-between"
                        >
                          <div>
                            <div className="text-sm font-bold text-white">{fr.callsign}</div>
                            <div className="text-[11px] font-mono-num text-zinc-400">
                              {fr.playerCode} · LVL {fr.level} ·{' '}
                              <span
                                className={
                                  fr.presence === 'online'
                                    ? 'text-emerald-400'
                                    : fr.presence === 'in-lobby'
                                      ? 'text-sky-400'
                                      : fr.presence === 'in-match'
                                        ? 'text-amber-400'
                                        : 'text-zinc-500'
                                }
                              >
                                {fr.presence.toUpperCase()}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </>
          ) : (
            /* ACTIVE ROOM LOBBY */
            <div className="space-y-4">
              {/* Room Info Strip */}
              <div className="bg-zinc-900 border border-zinc-800 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span className="font-display text-2xl font-extrabold uppercase text-white">
                      {activeRoom.name}
                    </span>
                    <button
                      type="button"
                      onClick={copyRoomCode}
                      data-testid="room-code-badge"
                      className="px-2.5 py-1 bg-amber-500/15 border border-amber-400 text-amber-300 font-mono-num text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>CODE: {activeRoom.roomCode}</span>
                      {copiedCode ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                    {activeRoom.isPrivate && (
                      <span className="px-2 py-0.5 bg-zinc-950 border border-zinc-700 text-[10px] font-bold uppercase text-zinc-300">
                        Private
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-zinc-400 font-mono-num mt-1">
                    {MP_MODES[activeRoom.modeId]?.name} · {MAPS[activeRoom.mapId]?.name} ·{' '}
                    {roomPlayers.length}/{activeRoom.maxPlayers} Players · FF:{' '}
                    {activeRoom.friendlyFire ? 'ON' : 'OFF'} · Revive:{' '}
                    {activeRoom.allowRevive ? 'ON' : 'OFF'}
                  </div>
                </div>

                {activeRoom.hasTeams && (
                  <button
                    type="button"
                    onClick={() => sharedSocketClient.switchTeam()}
                    className="px-3.5 py-2 bg-zinc-950 hover:bg-zinc-800 border border-zinc-700 text-xs font-bold uppercase text-sky-300 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Shield className="w-3.5 h-3.5" />
                    <span>Switch Team ({meInRoom?.team?.toUpperCase() || 'BLUE'})</span>
                  </button>
                )}
              </div>

              {/* Player Roster + Friends Invite + Room Chat */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* Roster (2 cols) */}
                <div className="lg:col-span-2 bg-zinc-900 border border-zinc-800 p-4 space-y-3">
                  <div className="text-xs font-bold uppercase text-zinc-400">
                    Operatives in Room ({roomPlayers.length}/{activeRoom.maxPlayers})
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto">
                    {roomPlayers.map((p) => {
                      const isBlue = !activeRoom.hasTeams || p.team === 'blue';
                      const charName = CHARACTERS[p.characterId as CharacterId]?.callsign || p.characterId;
                      const wName = WEAPONS[p.weaponId as WeaponId]?.code || p.weaponId;
                      return (
                        <div
                          key={p.id}
                          className={`p-3 bg-zinc-950 border flex items-center justify-between gap-2 ${
                            isBlue ? 'border-l-4 border-l-sky-400 border-zinc-800' : 'border-l-4 border-l-red-400 border-zinc-800'
                          }`}
                        >
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="text-sm font-bold text-white">{p.callsign}</span>
                              {p.id === activeRoom.hostId && (
                                <span className="px-1.5 py-0.5 bg-amber-500/20 text-amber-300 text-[10px] font-bold uppercase">
                                  HOST
                                </span>
                              )}
                              {p.id === myPlayerId && (
                                <span className="text-[10px] text-sky-400 font-bold">(YOU)</span>
                              )}
                            </div>
                            <div className="text-[11px] font-mono-num text-zinc-400">
                              {activeRoom.hasTeams ? `${p.team.toUpperCase()} · ` : ''}
                              {charName} · {wName} · {p.pingMs || 12}ms
                            </div>
                          </div>
                          <span
                            className={`px-2 py-1 text-[10px] font-extrabold uppercase border ${
                              p.ready
                                ? 'bg-emerald-950 text-emerald-300 border-emerald-600'
                                : 'bg-zinc-900 text-zinc-400 border-zinc-700'
                            }`}
                          >
                            {p.ready ? 'READY' : 'WAITING'}
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Invite Friends Strip */}
                  <div className="pt-3 border-t border-zinc-800 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase text-zinc-400">
                        Invite Friends to Room
                      </span>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={friendQuery}
                          onChange={(e) => setFriendQuery(e.target.value.toUpperCase())}
                          placeholder="Add BA-XXXX"
                          className="w-28 px-2 py-1 bg-zinc-950 border border-zinc-700 text-[11px] text-white uppercase"
                        />
                        <button
                          type="button"
                          onClick={handleAddFriend}
                          className="px-2.5 py-1 bg-zinc-800 hover:bg-zinc-700 text-[11px] font-bold text-amber-300 cursor-pointer"
                        >
                          + Add
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {friends.length === 0 ? (
                        <span className="text-xs text-zinc-500">
                          Share code <span className="text-amber-300 font-mono-num">{activeRoom.roomCode}</span> or add friends by ID.
                        </span>
                      ) : (
                        friends.map((fr) => (
                          <button
                            key={fr.id}
                            type="button"
                            disabled={fr.presence === 'offline'}
                            onClick={() => sharedSocketClient.inviteFriend(fr.id)}
                            className={`px-2.5 py-1.5 border text-xs flex items-center gap-1.5 ${
                              fr.presence !== 'offline'
                                ? 'bg-zinc-950 hover:bg-zinc-800 border-zinc-700 text-zinc-200 cursor-pointer'
                                : 'bg-zinc-950 border-zinc-900 text-zinc-600 cursor-not-allowed'
                            }`}
                          >
                            <span>{fr.callsign}</span>
                            <span className="text-[10px] text-sky-400 uppercase">Invite</span>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </div>

                {/* Room Chat (1 col) */}
                <div className="bg-zinc-900 border border-zinc-800 p-4 flex flex-col justify-between gap-3">
                  <div className="text-xs font-bold uppercase text-zinc-400">Room Chat</div>
                  <div className="h-52 bg-zinc-950 border border-zinc-800 p-2.5 overflow-y-auto space-y-1 text-xs">
                    {chatLog.map((c) => (
                      <div key={c.id}>
                        <span
                          className={`font-bold mr-1.5 ${
                            c.sender === 'SYSTEM'
                              ? 'text-amber-400'
                              : c.team === 'red'
                                ? 'text-red-400'
                                : 'text-sky-400'
                          }`}
                        >
                          [{c.sender}]
                        </span>
                        <span className="text-zinc-200">{c.text}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') sendRoomChat();
                      }}
                      placeholder="Chat with room..."
                      className="flex-1 px-2.5 py-1.5 bg-zinc-950 border border-zinc-700 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={sendRoomChat}
                      className="px-3 py-1.5 bg-sky-500 hover:bg-sky-400 text-zinc-950 text-xs font-bold cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              {/* Room Actions Footer */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => sharedSocketClient.leaveRoom()}
                  className="px-4 py-2.5 bg-zinc-900 hover:bg-red-950/70 border border-zinc-700 hover:border-red-600 text-xs font-bold uppercase text-zinc-300 cursor-pointer"
                >
                  Leave Room
                </button>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    data-testid="room-ready-btn"
                    onClick={() => sharedSocketClient.sendReady(!meInRoom?.ready)}
                    className={`px-6 py-3 text-sm font-extrabold uppercase border cursor-pointer ${
                      meInRoom?.ready
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-400'
                        : 'bg-zinc-900 hover:bg-zinc-800 text-zinc-200 border-zinc-700'
                    }`}
                  >
                    {meInRoom?.ready ? 'Ready!' : 'Ready Up'}
                  </button>

                  {isHost && (
                    <button
                      type="button"
                      data-testid="room-start-btn"
                      onClick={() => sharedSocketClient.sendStartRoom()}
                      className="px-8 py-3 bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display text-xl font-extrabold uppercase tracking-wider flex items-center gap-2 cursor-pointer"
                    >
                      <Play className="w-5 h-5 fill-current" />
                      <span>Start Match</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
