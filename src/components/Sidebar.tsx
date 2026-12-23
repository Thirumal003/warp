import React from 'react';
import { Bell, BellOff, Crown, Gamepad2, Grid3X3, Hash, MessageSquare, Pencil, Plus, Settings, Shield, Trophy, Volume2, VolumeX, Wifi, X } from 'lucide-react';
import type { LocalIdentity, Room, UserProfile } from '../types.ts';
import { getInitials } from '../utils/format.ts';

interface SidebarProps {
  currentUser: LocalIdentity;
  rooms: Room[];
  users: UserProfile[];
  activeRoomId: string;
  unreadCounts: Record<string, number>;
  soundEnabled: boolean;
  notificationsEnabled: boolean;
  connected: boolean;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onSelectRoom: (roomId: string) => void;
  onOpenCreateRoom: () => void;
  onEditRoom: (room: Room) => void;
  onOpenShare: () => void;
  onOpenAdmin: () => void;
  onOpenRace: () => void;
  onOpenSnake: () => void;
  onOpenSudoku: () => void;
  onEditProfile: () => void;
  onToggleSound: () => void;
  onToggleNotifications: () => void;
  onStartDm: (userId: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentUser,
  rooms,
  users,
  activeRoomId,
  unreadCounts,
  soundEnabled,
  notificationsEnabled,
  connected,
  isOpenMobile,
  onCloseMobile,
  onSelectRoom,
  onOpenCreateRoom,
  onEditRoom,
  onOpenShare,
  onOpenAdmin,
  onOpenRace,
  onOpenSnake,
  onOpenSudoku,
  onEditProfile,
  onToggleSound,
  onToggleNotifications,
  onStartDm,
}) => {
  const channels = rooms.filter((r) => r.type === 'channel');
  const dmRooms = rooms.filter((r) => r.type === 'dm');
  const userMap = new Map(users.map((u) => [u.id, u]));

  const getDmPeer = (room: Room): UserProfile | undefined => {
    if (!room.dmKey) return undefined;
    const peerId = room.dmKey.split('::').find((id) => id !== currentUser.id);
    return peerId ? userMap.get(peerId) : undefined;
  };

  const otherUsers = users.filter((u) => u.id !== currentUser.id && u.id !== 'system');

  const content = (
    <aside className="flex h-full w-64 shrink-0 flex-col border-r border-zinc-800/90 bg-[#15161a]">
      {/* Server Header */}
      <div className="flex h-14 items-center justify-between border-b border-zinc-800/90 px-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm shadow-indigo-600/30">
            <MessageSquare className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-zinc-100">Warp</div>
            <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  connected ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                }`}
              />
              {connected ? 'Local Server Live' : 'Reconnecting...'}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 md:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Share & Host Admin Buttons */}
      <div className="space-y-1.5 p-3 pb-1">
        <button
          type="button"
          onClick={onOpenShare}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20"
        >
          <Wifi className="h-3.5 w-3.5" />
          Share LAN Invite Link
        </button>
        <button
          type="button"
          onClick={() => {
            onOpenRace();
            onCloseMobile();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-sky-500/25 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20"
        >
          <Trophy className="h-3.5 w-3.5" />
          Marble Race
        </button>
        <button
          type="button"
          onClick={() => {
            onOpenSnake();
            onCloseMobile();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-300 transition hover:bg-emerald-500/20"
        >
          <Gamepad2 className="h-3.5 w-3.5" />
          Snake Arena
        </button>
        <button
          type="button"
          onClick={() => {
            onOpenSudoku();
            onCloseMobile();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-violet-500/25 bg-violet-500/10 px-3 py-2 text-xs font-medium text-violet-300 transition hover:bg-violet-500/20"
        >
          <Grid3X3 className="h-3.5 w-3.5" />
          Sudoku Race
        </button>
        {currentUser.isHost && (
          <button
            type="button"
            onClick={() => {
              onOpenAdmin();
              onCloseMobile();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-300 transition hover:bg-amber-500/20"
          >
            <Shield className="h-3.5 w-3.5" />
            Host Admin Portal
          </button>
        )}
      </div>

      {/* Scrollable Navigation */}
      <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5">
        {/* Channels */}
        <div>
          <div className="mb-1.5 flex items-center justify-between px-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Channels
            </span>
            <button
              type="button"
              onClick={onOpenCreateRoom}
              title="Create channel"
              className="rounded p-0.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="space-y-0.5">
            {channels.map((room) => {
              const active = room.id === activeRoomId;
              const unread = unreadCounts[room.id] || 0;
              return (
                <div
                  key={room.id}
                  className={`group flex w-full items-center justify-between rounded-lg pr-1 text-sm transition ${
                    active
                      ? 'bg-indigo-600/20 text-indigo-200 font-medium'
                      : unread > 0
                        ? 'text-zinc-100 font-medium hover:bg-zinc-800/70'
                        : 'text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelectRoom(room.id);
                      onCloseMobile();
                    }}
                    className="flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-left"
                  >
                    <Hash
                      className={`h-4 w-4 shrink-0 ${
                        active ? 'text-indigo-400' : 'text-zinc-500 group-hover:text-zinc-400'
                      }`}
                    />
                    <span className="truncate">{room.name}</span>
                  </button>
                  <div className="flex items-center gap-1">
                    {unread > 0 && !active && (
                      <span className="rounded-full bg-indigo-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                        {unread > 99 ? '99+' : unread}
                      </span>
                    )}
                    {currentUser.isHost && (
                      <button
                        type="button"
                        onClick={() => onEditRoom(room)}
                        title={`Manage #${room.name}`}
                        className="hidden rounded p-1 text-zinc-500 hover:bg-zinc-700/70 hover:text-zinc-200 group-hover:inline-flex"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Direct Messages */}
        <div>
          <div className="mb-1.5 flex items-center justify-between px-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
              Direct Messages
            </span>
          </div>
          <div className="space-y-0.5">
            {dmRooms.map((room) => {
              const peer = getDmPeer(room);
              const active = room.id === activeRoomId;
              const unread = unreadCounts[room.id] || 0;
              const peerName = peer?.name ?? 'Direct Message';
              const peerColor = peer?.color ?? '#6366f1';
              const peerOnline = peer?.online ?? false;

              return (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => {
                    onSelectRoom(room.id);
                    onCloseMobile();
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-sm transition ${
                    active
                      ? 'bg-indigo-600/20 text-indigo-200 font-medium'
                      : unread > 0
                        ? 'text-zinc-100 font-medium hover:bg-zinc-800/70'
                        : 'text-zinc-400 hover:bg-zinc-800/60 hover:text-zinc-200'
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white" style={{ backgroundColor: peerColor }}>
                      {getInitials(peerName)}
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full ring-2 ring-[#15161a] ${
                          peerOnline ? 'bg-emerald-400' : 'bg-zinc-600'
                        }`}
                      />
                    </span>
                    <span className="truncate">{peerName}</span>
                  </span>
                  {unread > 0 && !active && (
                    <span className="ml-2 rounded-full bg-indigo-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
                      {unread > 99 ? '99+' : unread}
                    </span>
                  )}
                </button>
              );
            })}

            {dmRooms.length === 0 && otherUsers.length === 0 && (
              <p className="px-2.5 py-1 text-xs text-zinc-500">
                When others join, click their name to start a DM.
              </p>
            )}

            {/* Quick DM starters for users without an open DM room yet */}
            {otherUsers
              .filter(
                (u) => !dmRooms.some((r) => r.dmKey?.split('::').includes(u.id))
              )
              .slice(0, 5)
              .map((u) => (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => {
                    onStartDm(u.id);
                    onCloseMobile();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-sm text-zinc-500 transition hover:bg-zinc-800/60 hover:text-zinc-200"
                >
                  <span
                    className="relative flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[9px] font-bold text-white opacity-80"
                    style={{ backgroundColor: u.color }}
                  >
                    {getInitials(u.name)}
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full ring-2 ring-[#15161a] ${
                        u.online ? 'bg-emerald-400' : 'bg-zinc-600'
                      }`}
                    />
                  </span>
                  <span className="truncate">{u.name}</span>
                </button>
              ))}
          </div>
        </div>
      </div>

      {/* User Footer */}
      <div className="flex items-center justify-between border-t border-zinc-800/90 bg-[#111216] px-3 py-2.5">
        <button
          type="button"
          onClick={onEditProfile}
          title="Edit display name & color"
          className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-1 text-left transition hover:bg-zinc-800/70"
        >
          <div
            className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
            style={{ backgroundColor: currentUser.color }}
          >
            {getInitials(currentUser.name)}
            <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-2 ring-[#111216]" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 truncate text-xs font-semibold text-zinc-100">
              <span className="truncate">{currentUser.name}</span>
              {currentUser.isHost && (
                <span title="Host" className="inline-flex shrink-0">
                  <Crown className="h-3 w-3 text-amber-400" />
                </span>
              )}
            </div>
            <div className="text-[11px] text-zinc-400">
              {currentUser.isHost ? 'Host · Online' : 'Online'}
            </div>
          </div>
        </button>
        <div className="flex items-center gap-1 pl-1">
          <button
            type="button"
            onClick={onToggleNotifications}
            title={
              notificationsEnabled
                ? 'Disable desktop notifications'
                : 'Enable desktop notifications'
            }
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
          >
            {notificationsEnabled ? (
              <Bell className="h-4 w-4 text-indigo-400" />
            ) : (
              <BellOff className="h-4 w-4 text-zinc-500" />
            )}
          </button>
          <button
            type="button"
            onClick={onToggleSound}
            title={soundEnabled ? 'Mute notification chime' : 'Enable notification chime'}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4 text-zinc-500" />}
          </button>
          <button
            type="button"
            onClick={onEditProfile}
            title="Profile settings"
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden md:block h-full">{content}</div>
      {isOpenMobile && (
        <div className="fixed inset-0 z-40 flex md:hidden">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
};
