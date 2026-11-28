import React, { useEffect, useState } from 'react';
import { Crown, Plus, Radio, Send, Shield, Swords, Trophy, UserPlus, Users, X } from 'lucide-react';
import { getModeLabel, MAP_LIST, MAPS, MP_MODE_LIST } from '../game/catalog';
import { RoomSummary, sharedSocketClient } from '../game/network';
import {
  GameModeId,
  GameSettings,
  MapId,
  MultiplayerModeId,
  PlayerProgression,
  TournamentMatch,
} from '../game/types';
import { MenuTab } from './TitleOverlay';

interface SocialCompetitiveModalsProps {
  activeMenu: MenuTab;
  progression: PlayerProgression;
  selectedMap: MapId;
  selectedMode: GameModeId;
  settings: GameSettings;
  ranked: boolean;
  onClose: () => void;
  onToggleFriendParty: (friendId: string) => void;
  onAddFriend: (callsign: string) => void;
  onLaunchRoomMatch: (mapId: MapId, modeId: GameModeId, roomId: string) => void;
  onPlayTournamentMatch: (match: TournamentMatch) => void;
  onUpdateClanName: (name: string, tag: string) => void;
}

const RANK_THRESHOLDS = [
  { tier: 'Bronze', minRp: 0, color: '#cd7f32' },
  { tier: 'Silver', minRp: 900, color: '#cbd5e1' },
  { tier: 'Gold', minRp: 1200, color: '#f59e0b' },
  { tier: 'Platinum', minRp: 1550, color: '#22d3ee' },
  { tier: 'Diamond', minRp: 1900, color: '#818cf8' },
  { tier: 'Master', minRp: 2300, color: '#f43f5e' },
];

export const SocialCompetitiveModals: React.FC<SocialCompetitiveModalsProps> = ({
  activeMenu,
  progression,
  selectedMap,
  selectedMode,
  settings,
  ranked,
  onClose,
  onToggleFriendParty,
  onAddFriend,
  onLaunchRoomMatch,
  onPlayTournamentMatch,
  onUpdateClanName,
}) => {
  const [socialTab, setSocialTab] = useState<'party' | 'rooms'>('party');
  const [compTab, setCompTab] = useState<'ranked' | 'clan' | 'tournament'>('ranked');

  // Friends & Party state
  const [newFriendName, setNewFriendName] = useState('');
  const [chatInput, setChatInput] = useState('');
  const [chatLog, setChatLog] = useState<Array<{ id: number; sender: string; text: string }>>([
    { id: 1, sender: 'SYSTEM', text: 'Party & WebSocket Room channel ready.' },
  ]);

  // WebSocket Custom Rooms state
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [roomNameInput, setRoomNameInput] = useState(`${progression.callsign} Squad Room`);
  const [roomMap, setRoomMap] = useState<MapId>(selectedMap);
  const [roomMode, setRoomMode] = useState<MultiplayerModeId>('mp_tdm');
  const [joinedRoomId, setJoinedRoomId] = useState<string | null>(sharedSocketClient.roomId);
  const [wsConnected, setWsConnected] = useState(sharedSocketClient.connected);
  const [isReady, setIsReady] = useState(false);

  // Clan editor
  const [clanNameEdit, setClanNameEdit] = useState(progression.clan?.name || 'Vanguard Strike Force');
  const [clanTagEdit, setClanTagEdit] = useState(progression.clan?.tag || 'VSF');

  useEffect(() => {
    if (activeMenu !== 'social') return;

    // Fetch active rooms via REST endpoint on initial open
    fetch('/api/rooms')
      .then((r) => (r.ok ? r.json() : { rooms: [] }))
      .then((data) => {
        if (Array.isArray(data?.rooms)) setRooms(data.rooms);
      })
      .catch(() => {});

    const unsub = sharedSocketClient.onEvent((evt) => {
      if (evt.type === 'welcome' || evt.type === 'rooms') {
        setRooms(evt.rooms);
        setWsConnected(true);
      } else if (evt.type === 'connected') {
        setWsConnected(true);
        setJoinedRoomId(evt.roomId);
      } else if (evt.type === 'disconnected') {
        setWsConnected(false);
        setJoinedRoomId(null);
      } else if (evt.type === 'chat') {
        setChatLog((prev) => [
          ...prev.slice(-18),
          { id: Date.now() + Math.random(), sender: evt.sender, text: evt.text },
        ]);
      }
    });
    return unsub;
  }, [activeMenu]);

  if (activeMenu !== 'social' && activeMenu !== 'competitive') return null;

  const kdRatio =
    progression.stats.totalDeaths > 0
      ? (progression.stats.totalKills / progression.stats.totalDeaths).toFixed(2)
      : progression.stats.totalKills.toFixed(2);

  const sendPartyChat = () => {
    const clean = chatInput.trim();
    if (!clean) return;
    if (sharedSocketClient.connected) {
      sharedSocketClient.sendChat(clean, 'party');
    } else {
      setChatLog((prev) => [
        ...prev.slice(-18),
        { id: Date.now(), sender: progression.callsign, text: clean },
      ]);
    }
    setChatInput('');
  };

  const handleCreateRoom = () => {
    sharedSocketClient.createRoom({
      roomName: roomNameInput.trim() || `${progression.callsign} Room`,
      isPrivate: false,
      mapId: roomMap,
      modeId: roomMode,
      weather: settings.weather,
      timeOfDay: settings.timeOfDay,
      ranked,
      maxPlayers: roomMode === 'mp_solo' ? 12 : roomMode === 'mp_duo' ? 8 : 10,
      friendlyFire: false,
      callsign: progression.callsign,
      characterId: progression.customization.selectedCharacter,
      weaponId: progression.loadout[0],
    });
  };

  const handleJoinRoom = (r: RoomSummary) => {
    sharedSocketClient.joinRoom({
      roomCode: r.roomCode,
      roomId: r.id,
      callsign: progression.callsign,
      characterId: progression.customization.selectedCharacter,
      weaponId: progression.loadout[0],
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div
        role="dialog"
        aria-label={activeMenu === 'social' ? 'Social, Party & Custom Rooms' : 'Competitive Hub'}
        className="w-full max-w-4xl max-h-[88vh] bg-zinc-950 border border-zinc-700 flex flex-col shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800 shrink-0">
          <div>
            <h2 className="font-display text-2xl font-extrabold uppercase tracking-wide text-white">
              {activeMenu === 'social' ? 'Squad Lobby & Multiplayer Rooms' : 'Competitive Ranked, Clan & Cup'}
            </h2>
            <p className="text-xs text-zinc-400 font-mono-num mt-0.5">
              {progression.callsign} · {progression.rankTier} ({progression.rp} RP) · K/D {kdRatio}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close Menu"
            onClick={onClose}
            className="p-2 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto arena-scroll space-y-5">
          {activeMenu === 'social' && (
            <>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setSocialTab('party')}
                  className={`px-4 py-2 text-xs font-bold uppercase border cursor-pointer flex items-center gap-1.5 ${
                    socialTab === 'party'
                      ? 'bg-amber-500 text-zinc-950 border-amber-400'
                      : 'bg-zinc-900 text-zinc-300 border-zinc-800'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>Friends & Party</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSocialTab('rooms')}
                  className={`px-4 py-2 text-xs font-bold uppercase border cursor-pointer flex items-center gap-1.5 ${
                    socialTab === 'rooms'
                      ? 'bg-amber-500 text-zinc-950 border-amber-400'
                      : 'bg-zinc-900 text-zinc-300 border-zinc-800'
                  }`}
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>Custom Rooms (/ws)</span>
                </button>
              </div>

              {socialTab === 'party' ? (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Friend List & Party Invites */}
                  <div className="bg-zinc-900 border border-zinc-800 p-4 space-y-3">
                    <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                      Friends List ({progression.friends.length})
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        maxLength={16}
                        value={newFriendName}
                        onChange={(e) => setNewFriendName(e.target.value.toUpperCase())}
                        placeholder="Add friend callsign..."
                        className="flex-1 px-3 py-1.5 bg-zinc-950 border border-zinc-700 text-xs text-white uppercase"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (newFriendName.trim()) {
                            onAddFriend(newFriendName.trim());
                            setNewFriendName('');
                          }
                        }}
                        className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-bold uppercase flex items-center gap-1 cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>Add</span>
                      </button>
                    </div>

                    <div className="space-y-2 max-h-64 overflow-y-auto">
                      {progression.friends.map((fr) => (
                        <div
                          key={fr.id}
                          className="p-2.5 bg-zinc-950 border border-zinc-800 flex items-center justify-between gap-2"
                        >
                          <div>
                            <div className="text-sm font-bold text-white">{fr.callsign}</div>
                            <div className="text-[11px] font-mono-num text-zinc-400">
                              {fr.rank} ·{' '}
                              <span
                                className={
                                  fr.status === 'online'
                                    ? 'text-emerald-400'
                                    : fr.status === 'in-match'
                                      ? 'text-amber-400'
                                      : 'text-zinc-500'
                                }
                              >
                                {fr.status.toUpperCase()}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => onToggleFriendParty(fr.id)}
                            className={`px-3 py-1.5 text-xs font-bold uppercase cursor-pointer ${
                              fr.inParty
                                ? 'bg-emerald-950 text-emerald-300 border border-emerald-700'
                                : 'bg-zinc-800 hover:bg-zinc-700 text-white'
                            }`}
                          >
                            {fr.inParty ? 'In Party' : 'Invite'}
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Party Lobby & Squad Chat */}
                  <div className="bg-zinc-900 border border-zinc-800 p-4 flex flex-col justify-between gap-3">
                    <div className="space-y-2">
                      <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                        Active Party Lobby
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <div className="px-3 py-1.5 bg-amber-500/15 border border-amber-400 text-xs font-bold text-amber-300">
                          {progression.callsign} (Leader)
                        </div>
                        {progression.friends
                          .filter((f) => f.inParty)
                          .map((f) => (
                            <div
                              key={f.id}
                              className="px-3 py-1.5 bg-sky-500/15 border border-sky-400 text-xs font-bold text-sky-300"
                            >
                              {f.callsign}
                            </div>
                          ))}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                        Squad Chat
                      </div>
                      <div className="h-36 bg-zinc-950 border border-zinc-800 p-2.5 overflow-y-auto space-y-1 text-xs">
                        {chatLog.map((c) => (
                          <div key={c.id}>
                            <span className="text-sky-400 font-bold mr-1.5">[{c.sender}]</span>
                            <span className="text-zinc-200">{c.text}</span>
                          </div>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={chatInput}
                          onChange={(e) => setChatInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') sendPartyChat();
                          }}
                          placeholder="Message squad..."
                          className="flex-1 px-3 py-1.5 bg-zinc-950 border border-zinc-700 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={sendPartyChat}
                          className="px-3 py-1.5 bg-sky-500 hover:bg-sky-400 text-zinc-950 text-xs font-bold uppercase flex items-center gap-1 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Create Custom Room */}
                  <div className="bg-zinc-900 border border-zinc-800 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                        Host Custom WebSocket Room
                      </span>
                      <span
                        className={`text-[10px] font-mono-num font-bold ${
                          wsConnected ? 'text-emerald-400' : 'text-zinc-400'
                        }`}
                      >
                        {wsConnected ? `CONNECTED (${joinedRoomId || 'LOBBY'})` : 'OFFLINE READY'}
                      </span>
                    </div>

                    <input
                      type="text"
                      value={roomNameInput}
                      onChange={(e) => setRoomNameInput(e.target.value)}
                      placeholder="Room Name"
                      className="w-full px-3 py-2 bg-zinc-950 border border-zinc-700 text-xs text-white"
                    />

                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={roomMap}
                        onChange={(e) => setRoomMap(e.target.value as MapId)}
                        className="px-2.5 py-2 bg-zinc-950 border border-zinc-700 text-xs text-white"
                      >
                        {MAP_LIST.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                      <select
                        value={roomMode}
                        onChange={(e) => setRoomMode(e.target.value as MultiplayerModeId)}
                        className="px-2.5 py-2 bg-zinc-950 border border-zinc-700 text-xs text-white"
                      >
                        {MP_MODE_LIST.map((gm) => (
                          <option key={gm.id} value={gm.id}>
                            {gm.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={handleCreateRoom}
                      className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold uppercase flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Create & Enter Room</span>
                    </button>

                    {joinedRoomId && (
                      <div className="pt-2 border-t border-zinc-800 flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            const next = !isReady;
                            setIsReady(next);
                            sharedSocketClient.sendReady(next);
                          }}
                          className={`flex-1 py-2 text-xs font-bold uppercase border cursor-pointer ${
                            isReady
                              ? 'bg-emerald-600 text-white border-emerald-400'
                              : 'bg-zinc-950 text-zinc-300 border-zinc-700'
                          }`}
                        >
                          {isReady ? 'Ready!' : 'Mark Ready'}
                        </button>
                        <button
                          type="button"
                          onClick={() => sharedSocketClient.sendStartRoom()}
                          className="flex-1 py-2 bg-sky-500 hover:bg-sky-400 text-zinc-950 text-xs font-extrabold uppercase cursor-pointer"
                        >
                          Launch Room Match
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Active Rooms Directory */}
                  <div className="bg-zinc-900 border border-zinc-800 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                        Active Server Rooms ({rooms.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => sharedSocketClient.requestRoomList()}
                        className="text-xs text-amber-400 hover:text-amber-300 cursor-pointer"
                      >
                        Refresh
                      </button>
                    </div>
                    <div className="space-y-2 max-h-60 overflow-y-auto">
                      {rooms.length === 0 ? (
                        <div className="p-4 bg-zinc-950 border border-zinc-800 text-xs text-zinc-400">
                          No live custom rooms open yet. Click Create & Enter Room to host on /ws.
                        </div>
                      ) : (
                        rooms.map((r) => (
                          <div
                            key={r.id}
                            className="p-3 bg-zinc-950 border border-zinc-800 flex items-center justify-between gap-2"
                          >
                            <div>
                              <div className="text-xs font-bold text-white">{r.name}</div>
                              <div className="text-[11px] text-zinc-400 font-mono-num">
                                {MAPS[r.mapId]?.name} · {getModeLabel(r.modeId).shortName} · {r.playerCount}/{r.maxPlayers}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleJoinRoom(r)}
                              className="px-3 py-1.5 bg-sky-500 hover:bg-sky-400 text-zinc-950 text-xs font-bold uppercase cursor-pointer"
                            >
                              Join
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
            </>
          )}

          {activeMenu === 'competitive' && (
            <>
              <div className="flex gap-2">
                {[
                  { id: 'ranked', label: 'Ranked & History', icon: Swords },
                  { id: 'clan', label: 'Clan HQ', icon: Shield },
                  { id: 'tournament', label: 'Tournament Cup', icon: Trophy },
                ].map((t) => {
                  const Icon = t.icon;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setCompTab(t.id as 'ranked' | 'clan' | 'tournament')}
                      className={`px-4 py-2 text-xs font-bold uppercase border cursor-pointer flex items-center gap-1.5 ${
                        compTab === t.id
                          ? 'bg-amber-500 text-zinc-950 border-amber-400'
                          : 'bg-zinc-900 text-zinc-300 border-zinc-800'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      <span>{t.label}</span>
                    </button>
                  );
                })}
              </div>

              {compTab === 'ranked' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                    {RANK_THRESHOLDS.map((rt) => {
                      const active = progression.rankTier === rt.tier;
                      return (
                        <div
                          key={rt.tier}
                          className={`p-3 border text-center ${
                            active ? 'bg-zinc-900 border-amber-400' : 'bg-zinc-950 border-zinc-800 opacity-65'
                          }`}
                        >
                          <div className="text-xs font-extrabold uppercase" style={{ color: rt.color }}>
                            {rt.tier}
                          </div>
                          <div className="text-[11px] font-mono-num text-zinc-400 mt-0.5">{rt.minRp}+ RP</div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono-num">
                    <div className="p-3 bg-zinc-900 border border-zinc-800">
                      <div className="text-xs text-zinc-400 font-sans">Current RP</div>
                      <div className="text-2xl font-bold text-sky-400">{progression.rp}</div>
                    </div>
                    <div className="p-3 bg-zinc-900 border border-zinc-800">
                      <div className="text-xs text-zinc-400 font-sans">K/D Ratio</div>
                      <div className="text-2xl font-bold text-white">{kdRatio}</div>
                    </div>
                    <div className="p-3 bg-zinc-900 border border-zinc-800">
                      <div className="text-xs text-zinc-400 font-sans">MVP Awards</div>
                      <div className="text-2xl font-bold text-amber-400">{progression.mvpCount}</div>
                    </div>
                    <div className="p-3 bg-zinc-900 border border-zinc-800">
                      <div className="text-xs text-zinc-400 font-sans">Best Score</div>
                      <div className="text-2xl font-bold text-emerald-400">{progression.stats.bestScore}</div>
                    </div>
                  </div>

                  <div>
                    <div className="text-xs font-bold uppercase tracking-wider text-zinc-400 mb-2">
                      Recent Match History
                    </div>
                    {progression.matchHistory.length === 0 ? (
                      <div className="p-4 bg-zinc-900 border border-zinc-800 text-xs text-zinc-400">
                        No matches recorded yet. Deploy in Casual or Ranked to log combat performance.
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="text-zinc-500 uppercase border-b border-zinc-800">
                              <th className="py-2 pr-2">Result</th>
                              <th className="py-2 px-2">Mode / Map</th>
                              <th className="py-2 px-2">K / D</th>
                              <th className="py-2 px-2">MVP</th>
                              <th className="py-2 pl-2 text-right">RP Delta</th>
                            </tr>
                          </thead>
                          <tbody>
                            {progression.matchHistory.map((mh) => (
                              <tr key={mh.id} className="border-b border-zinc-900 font-mono-num">
                                <td className={`py-2 pr-2 font-bold ${mh.victory ? 'text-amber-400' : 'text-red-400'}`}>
                                  {mh.victory ? 'WIN' : 'LOSS'}
                                </td>
                                <td className="py-2 px-2 font-sans text-zinc-200">
                                  {getModeLabel(mh.modeId).shortName} · {MAPS[mh.mapId]?.name}
                                </td>
                                <td className="py-2 px-2 text-zinc-300">
                                  {mh.kills} / {mh.deaths}
                                </td>
                                <td className="py-2 px-2 font-sans text-sky-300">{mh.mvpName}</td>
                                <td className="py-2 pl-2 text-right font-bold">
                                  {mh.ranked ? (
                                    <span className={mh.rpDelta >= 0 ? 'text-emerald-400' : 'text-red-400'}>
                                      {mh.rpDelta >= 0 ? `+${mh.rpDelta}` : mh.rpDelta} RP
                                    </span>
                                  ) : (
                                    <span className="text-zinc-500">CASUAL</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {compTab === 'clan' && progression.clan && (
                <div className="space-y-4">
                  <div className="bg-zinc-900 border border-zinc-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <div className="text-xl font-display font-extrabold text-white uppercase">
                        [{progression.clan.tag}] {progression.clan.name}
                      </div>
                      <div className="text-xs font-mono-num text-amber-400">
                        CLAN LEVEL {progression.clan.level} · {progression.clan.points} CLAN POINTS
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        maxLength={5}
                        value={clanTagEdit}
                        onChange={(e) => setClanTagEdit(e.target.value.toUpperCase())}
                        className="w-16 px-2 py-1.5 bg-zinc-950 border border-zinc-700 text-xs text-white uppercase font-mono-num"
                      />
                      <input
                        type="text"
                        maxLength={24}
                        value={clanNameEdit}
                        onChange={(e) => setClanNameEdit(e.target.value)}
                        className="px-2.5 py-1.5 bg-zinc-950 border border-zinc-700 text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() => onUpdateClanName(clanNameEdit.trim() || 'Vanguard', clanTagEdit.trim() || 'VSF')}
                        className="px-3 py-1.5 bg-amber-500 text-zinc-950 text-xs font-bold uppercase cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {progression.clan.members.map((m) => (
                      <div
                        key={m.callsign}
                        className="p-3 bg-zinc-900 border border-zinc-800 flex items-center justify-between text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <Crown className="w-4 h-4 text-amber-400" />
                          <span className="font-bold text-white">{m.callsign}</span>
                          <span className="text-zinc-400">· {m.role}</span>
                        </div>
                        <span className="font-mono-num text-sky-400 font-bold">{m.rp} RP</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {compTab === 'tournament' && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {progression.tournament.map((tm) => (
                    <div
                      key={tm.id}
                      className={`p-4 border flex flex-col justify-between gap-4 ${
                        tm.status === 'won'
                          ? 'bg-emerald-950/30 border-emerald-600'
                          : tm.status === 'ready'
                            ? 'bg-amber-500/10 border-amber-400'
                            : 'bg-zinc-900 border-zinc-800 opacity-70'
                      }`}
                    >
                      <div>
                        <div className="text-[11px] font-bold uppercase tracking-wider text-amber-400">
                          {tm.round}
                        </div>
                        <div className="text-lg font-display font-extrabold text-white uppercase mt-1">
                          vs {tm.opponent}
                        </div>
                        <div className="text-xs text-zinc-300 mt-1">
                          {MAPS[tm.mapId]?.name} · {getModeLabel(tm.modeId).shortName}
                        </div>
                        <div className="text-xs font-mono-num text-emerald-400 mt-2">
                          Prize: +{tm.rewardCoins} Coins
                        </div>
                      </div>

                      {tm.status === 'won' ? (
                        <div className="py-2 bg-emerald-950 border border-emerald-700 text-emerald-300 text-xs font-bold text-center uppercase">
                          Round Cleared
                        </div>
                      ) : tm.status === 'ready' ? (
                        <button
                          type="button"
                          onClick={() => onPlayTournamentMatch(tm)}
                          className="w-full py-2.5 bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-extrabold uppercase cursor-pointer"
                        >
                          Enter Cup Match
                        </button>
                      ) : (
                        <div className="py-2 bg-zinc-950 border border-zinc-800 text-zinc-500 text-xs font-bold text-center uppercase">
                          Locked
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
