import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { Phone, PhoneOff, Video, X } from 'lucide-react';
import { AdminModal } from './components/AdminModal.tsx';
import { CallOverlay } from './components/CallOverlay.tsx';
import { ChatArea } from './components/ChatArea.tsx';
import { CreateRoomModal } from './components/CreateRoomModal.tsx';
import { EditRoomModal } from './components/EditRoomModal.tsx';
import { JoinModal } from './components/JoinModal.tsx';
import { MemberList } from './components/MemberList.tsx';
import { ShareModal } from './components/ShareModal.tsx';
import { Sidebar } from './components/Sidebar.tsx';
import type {
  Attachment,
  CallParticipant,
  ChatMessage,
  CodeSnippet,
  IncomingCallInfo,
  LocalIdentity,
  Room,
  UserProfile,
} from './types.ts';
import { AVATAR_COLORS, getInitials } from './utils/format.ts';
import { useWebRtcCall } from './utils/webrtc.ts';
import {
  isNotificationSupported,
  registerNotificationServiceWorker,
  requestDesktopNotificationPermission,
  showDesktopNotification,
} from './utils/notifications.ts';
import { playNotificationChime } from './utils/sound.ts';

const IDENTITY_STORAGE_KEY = 'warp_identity_v2';
const SOUND_STORAGE_KEY = 'warp_sound_v1';
const DESKTOP_NOTIF_STORAGE_KEY = 'warp_desktop_notif_v1';

function loadStoredIdentity(): LocalIdentity | null {
  try {
    const raw = localStorage.getItem(IDENTITY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as LocalIdentity;
    if (parsed.id && parsed.name && parsed.color && parsed.sessionToken) return parsed;
    return null;
  } catch {
    return null;
  }
}

function getInitialCodeFromUrl(): string {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('code')?.trim() || '';
  } catch {
    return '';
  }
}

export function App() {
  const [identity, setIdentity] = useState<LocalIdentity | null>(() => loadStoredIdentity());
  const [joinError, setJoinError] = useState<string | null>(null);
  const [forcePasscodeField, setForcePasscodeField] = useState(false);
  const [joining, setJoining] = useState(false);
  const [initialPasscode] = useState<string>(() => getInitialCodeFromUrl());

  const [editingProfile, setEditingProfile] = useState(false);
  const [connected, setConnected] = useState(false);

  const [rooms, setRooms] = useState<Room[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [activeRoomId, setActiveRoomId] = useState<string>('general');
  const [messagesByRoom, setMessagesByRoom] = useState<Record<string, ChatMessage[]>>({});
  const [loadingRooms, setLoadingRooms] = useState<Record<string, boolean>>({});
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
  const [typingByRoom, setTypingByRoom] = useState<Record<string, Record<string, string>>>({});
  const [activeCallsByRoom, setActiveCallsByRoom] = useState<Record<string, CallParticipant[]>>({});
  const [invitedCallLabels, setInvitedCallLabels] = useState<Record<string, string>>({});
  const [incomingCall, setIncomingCall] = useState<IncomingCallInfo | null>(null);

  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    return localStorage.getItem(SOUND_STORAGE_KEY) !== 'false';
  });
  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(() => {
    return (
      isNotificationSupported() &&
      Notification.permission === 'granted' &&
      localStorage.getItem(DESKTOP_NOTIF_STORAGE_KEY) !== 'false'
    );
  });

  const [showCreateRoom, setShowCreateRoom] = useState(false);
  const [editingRoom, setEditingRoom] = useState<Room | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showAdminModal, setShowAdminModal] = useState(false);
  const [leftDrawerOpen, setLeftDrawerOpen] = useState(false);
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false);

  const socketRef = useRef<Socket | null>(null);
  const activeRoomRef = useRef(activeRoomId);
  const identityRef = useRef(identity);
  const soundRef = useRef(soundEnabled);
  const notificationsRef = useRef(notificationsEnabled);
  const roomsRef = useRef(rooms);

  useEffect(() => {
    activeRoomRef.current = activeRoomId;
  }, [activeRoomId]);

  useEffect(() => {
    identityRef.current = identity;
  }, [identity]);

  useEffect(() => {
    soundRef.current = soundEnabled;
    localStorage.setItem(SOUND_STORAGE_KEY, String(soundEnabled));
  }, [soundEnabled]);

  useEffect(() => {
    notificationsRef.current = notificationsEnabled;
    localStorage.setItem(DESKTOP_NOTIF_STORAGE_KEY, String(notificationsEnabled));
    if (notificationsEnabled) {
      void registerNotificationServiceWorker();
    }
  }, [notificationsEnabled]);

  useEffect(() => {
    roomsRef.current = rooms;
  }, [rooms]);

  const call = useWebRtcCall({
    socket: socketRef.current,
    currentUserId: identity?.id ?? null,
    activeCallsByRoom,
  });
  const callRef = useRef(call);
  useEffect(() => {
    callRef.current = call;
  }, [call]);

  const fetchHistory = useCallback((roomId: string) => {
    const socket = socketRef.current;
    if (!socket) return;
    setLoadingRooms((prev) => ({ ...prev, [roomId]: true }));
    socket.emit(
      'room:history',
      { roomId },
      (res: { ok: boolean; messages?: ChatMessage[] }) => {
        setLoadingRooms((prev) => ({ ...prev, [roomId]: false }));
        if (res?.ok && res.messages) {
          setMessagesByRoom((prev) => ({ ...prev, [roomId]: res.messages! }));
        }
      }
    );
  }, []);

  const performJoin = useCallback(
    (params: { sessionToken?: string | null; name: string; color: string; passcode?: string }) => {
      const socket = socketRef.current;
      if (!socket) return;
      setJoining(true);
      setJoinError(null);

      socket.emit(
        'user:join',
        {
          sessionToken: params.sessionToken ?? null,
          name: params.name,
          color: params.color,
          passcode: params.passcode ?? '',
        },
        (res: {
          ok: boolean;
          error?: string;
          passcodeRequired?: boolean;
          kicked?: boolean;
          sessionToken?: string;
          user?: { id: string; name: string; color: string; isHost: boolean };
          rooms?: Room[];
          users?: UserProfile[];
        }) => {
          setJoining(false);
          if (!res?.ok || !res.user || !res.sessionToken) {
            if (res?.kicked) {
              localStorage.removeItem(IDENTITY_STORAGE_KEY);
              setIdentity(null);
            }
            if (res?.passcodeRequired) {
              setForcePasscodeField(true);
              if (params.sessionToken) {
                localStorage.removeItem(IDENTITY_STORAGE_KEY);
                setIdentity(null);
              }
            }
            setJoinError(res?.error || 'Could not join chat.');
            return;
          }

          const verifiedIdentity: LocalIdentity = {
            id: res.user.id,
            name: res.user.name,
            color: res.user.color,
            isHost: res.user.isHost,
            sessionToken: res.sessionToken,
          };

          localStorage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify(verifiedIdentity));
          setIdentity(verifiedIdentity);
          setEditingProfile(false);
          setJoinError(null);

          // Strip ?code= from URL after joining
          if (window.location.search.includes('code=')) {
            const url = new URL(window.location.href);
            url.searchParams.delete('code');
            window.history.replaceState({}, '', url.pathname + url.search);
          }

          if (res.rooms) {
            setRooms(res.rooms);
            const currentActive = activeRoomRef.current;
            const exists = res.rooms.some((r) => r.id === currentActive);
            const target = exists ? currentActive : res.rooms[0]?.id ?? 'general';
            setActiveRoomId(target);
            fetchHistory(target);
          }
          if (res.users) {
            setUsers(res.users);
          }
        }
      );
    },
    [fetchHistory]
  );

  // Initialize Socket.IO connection
  useEffect(() => {
    const socket = io({
      transports: ['websocket', 'polling'],
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      if (identityRef.current) {
        performJoin({
          sessionToken: identityRef.current.sessionToken,
          name: identityRef.current.name,
          color: identityRef.current.color,
        });
      }
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('users:update', (updatedUsers: UserProfile[]) => {
      setUsers(updatedUsers);
      const current = identityRef.current;
      if (current) {
        const me = updatedUsers.find((u) => u.id === current.id);
        if (me && me.isHost !== current.isHost) {
          const next = { ...current, isHost: me.isHost };
          localStorage.setItem(IDENTITY_STORAGE_KEY, JSON.stringify(next));
          setIdentity(next);
        }
      }
    });

    socket.on('user:kicked', (payload: { reason?: string }) => {
      localStorage.removeItem(IDENTITY_STORAGE_KEY);
      setIdentity(null);
      setRooms([]);
      setMessagesByRoom({});
      setJoinError(payload?.reason || 'You were removed from this chat by the host.');
    });

    socket.on('room:created', (newRoom: Room) => {
      setRooms((prev) => {
        if (prev.some((r) => r.id === newRoom.id)) return prev;
        return [...prev, newRoom];
      });
    });

    socket.on('room:updated', (updated: Room) => {
      setRooms((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    });

    socket.on('call:snapshot', (calls: Record<string, CallParticipant[]>) => {
      setActiveCallsByRoom(calls ?? {});
    });

    socket.on(
      'call:participants',
      (payload: { roomId: string; participants: CallParticipant[] }) => {
        setActiveCallsByRoom((prev) => {
          const next = { ...prev };
          if (!payload.participants || payload.participants.length === 0) {
            delete next[payload.roomId];
          } else {
            next[payload.roomId] = payload.participants;
          }
          return next;
        });
      }
    );

    socket.on('call:incoming', (info: IncomingCallInfo) => {
      if (callRef.current.activeRoomId === info.roomId) return;
      if (info.roomLabel) {
        setInvitedCallLabels((prev) => ({ ...prev, [info.roomId]: info.roomLabel! }));
      }
      setIncomingCall(info);
      if (soundRef.current) {
        playNotificationChime();
      }
    });

    socket.on('call:incoming:cancelled', (payload: { roomId: string }) => {
      setIncomingCall((prev) => (prev?.roomId === payload.roomId ? null : prev));
    });

    socket.on('room:deleted', (payload: { roomId: string }) => {
      if (callRef.current.activeRoomId === payload.roomId) {
        callRef.current.leaveCall();
      }
      setRooms((prev) => {
        const next = prev.filter((r) => r.id !== payload.roomId);
        if (activeRoomRef.current === payload.roomId && next.length > 0) {
          const fallback = next.find((r) => r.type === 'channel') ?? next[0];
          setActiveRoomId(fallback.id);
          fetchHistory(fallback.id);
        }
        return next;
      });
      setMessagesByRoom((prev) => {
        const next = { ...prev };
        delete next[payload.roomId];
        return next;
      });
    });

    socket.on('room:purged', (payload: { roomId: string }) => {
      setMessagesByRoom((prev) => ({ ...prev, [payload.roomId]: [] }));
    });

    socket.on('message:new', (msg: ChatMessage) => {
      setMessagesByRoom((prev) => {
        const list = prev[msg.roomId] ?? [];
        if (list.some((m) => m.id === msg.id)) return prev;
        return { ...prev, [msg.roomId]: [...list, msg] };
      });

      const isSelf = msg.authorId === identityRef.current?.id;
      const isCurrentRoom = msg.roomId === activeRoomRef.current;

      if (!isCurrentRoom && !isSelf) {
        setUnreadCounts((prev) => ({
          ...prev,
          [msg.roomId]: (prev[msg.roomId] || 0) + 1,
        }));
      }

      if (!isSelf && (document.hidden || !isCurrentRoom) && soundRef.current) {
        playNotificationChime();
      }

      if (!isSelf && (document.hidden || !isCurrentRoom) && notificationsRef.current) {
        const room = roomsRef.current.find((r) => r.id === msg.roomId);
        const roomLabel =
          room?.type === 'channel' ? `#${room.name}` : 'Direct Message';
        const bodyPreview =
          msg.content ||
          (msg.snippet
            ? `Code snippet: ${msg.snippet.title || msg.snippet.language}`
            : msg.attachments?.length
              ? `Sent ${msg.attachments.length} attachment(s)`
              : 'New message');

        void showDesktopNotification({
          title: `${msg.authorName} · ${roomLabel}`,
          body: bodyPreview.slice(0, 140),
          roomId: msg.roomId,
          messageId: msg.id,
          onFallbackClick: () => {
            setActiveRoomId(msg.roomId);
            setUnreadCounts((prev) => {
              if (!prev[msg.roomId]) return prev;
              const next = { ...prev };
              delete next[msg.roomId];
              return next;
            });
          },
        });
      }
    });

    socket.on('message:updated', (updated: ChatMessage) => {
      setMessagesByRoom((prev) => {
        const list = prev[updated.roomId];
        if (!list) return prev;
        return {
          ...prev,
          [updated.roomId]: list.map((m) => (m.id === updated.id ? updated : m)),
        };
      });
    });

    socket.on('message:deleted', (payload: { roomId: string; messageId: string }) => {
      setMessagesByRoom((prev) => {
        const list = prev[payload.roomId];
        if (!list) return prev;
        return {
          ...prev,
          [payload.roomId]: list.filter((m) => m.id !== payload.messageId),
        };
      });
    });

    socket.on('user:purged', (payload: { userId: string }) => {
      setMessagesByRoom((prev) => {
        const next: Record<string, ChatMessage[]> = {};
        for (const [roomId, list] of Object.entries(prev)) {
          next[roomId] = list.filter((m) => m.authorId !== payload.userId);
        }
        return next;
      });
    });

    socket.on(
      'typing:update',
      (payload: { roomId: string; userId: string; userName: string; isTyping: boolean }) => {
        if (payload.userId === identityRef.current?.id) return;
        setTypingByRoom((prev) => {
          const roomMap = { ...(prev[payload.roomId] ?? {}) };
          if (payload.isTyping) {
            roomMap[payload.userId] = payload.userName;
          } else {
            delete roomMap[payload.userId];
          }
          return { ...prev, [payload.roomId]: roomMap };
        });
      }
    );

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [performJoin, fetchHistory]);

  // Listen for Service Worker notification replies & focus events
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onSwMessage = (event: MessageEvent) => {
      const data = event.data as {
        type?: string;
        roomId?: string;
        messageId?: string;
        text?: string;
        emoji?: string;
      };
      if (!data?.roomId) return;

      if (data.type === 'NOTIFICATION_REACT' && data.messageId && data.emoji) {
        socketRef.current?.emit('message:react', {
          messageId: data.messageId,
          emoji: data.emoji,
        });
      } else if (data.type === 'NOTIFICATION_REPLY' && data.text) {
        socketRef.current?.emit('message:send', {
          roomId: data.roomId,
          content: data.text,
          attachments: [],
          snippet: null,
          replyToId: data.messageId ?? null,
        });
      } else if (data.type === 'NOTIFICATION_FOCUS_ROOM') {
        setActiveRoomId(data.roomId);
        setUnreadCounts((prev) => {
          if (!prev[data.roomId!]) return prev;
          const next = { ...prev };
          delete next[data.roomId!];
          return next;
        });
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onSwMessage);
  }, []);

  const handleSelectRoom = (roomId: string) => {
    setActiveRoomId(roomId);
    setUnreadCounts((prev) => {
      if (!prev[roomId]) return prev;
      const next = { ...prev };
      delete next[roomId];
      return next;
    });
    if (!messagesByRoom[roomId]) {
      fetchHistory(roomId);
    }
  };

  const handleJoinSubmit = (name: string, color: string, passcode: string) => {
    performJoin({
      sessionToken: identity?.sessionToken ?? null,
      name,
      color,
      passcode,
    });
  };

  const handleCreateRoom = (name: string, topic: string): Promise<string | null> => {
    return new Promise((resolve) => {
      const socket = socketRef.current;
      if (!socket) {
        resolve('Not connected to server.');
        return;
      }
      socket.emit(
        'room:create',
        { name, topic },
        (res: { ok: boolean; room?: Room; error?: string }) => {
          if (!res?.ok || !res.room) {
            resolve(res?.error || 'Could not create channel.');
            return;
          }
          setRooms((prev) =>
            prev.some((r) => r.id === res.room!.id) ? prev : [...prev, res.room!]
          );
          handleSelectRoom(res.room.id);
          resolve(null);
        }
      );
    });
  };

  const handleRenameRoom = (roomId: string, name: string, topic: string): Promise<string | null> => {
    return new Promise((resolve) => {
      const socket = socketRef.current;
      if (!socket) {
        resolve('Not connected to server.');
        return;
      }
      socket.emit(
        'room:rename',
        { roomId, name, topic },
        (res: { ok: boolean; room?: Room; error?: string }) => {
          if (!res?.ok) {
            resolve(res?.error || 'Could not rename channel.');
            return;
          }
          resolve(null);
        }
      );
    });
  };

  const handleDeleteRoom = (roomId: string): Promise<string | null> => {
    return new Promise((resolve) => {
      const socket = socketRef.current;
      if (!socket) {
        resolve('Not connected to server.');
        return;
      }
      socket.emit(
        'room:delete',
        { roomId },
        (res: { ok: boolean; error?: string }) => {
          if (!res?.ok) {
            resolve(res?.error || 'Could not delete channel.');
            return;
          }
          resolve(null);
        }
      );
    });
  };

  const handleKickUser = (targetUserId: string, targetName: string) => {
    if (!window.confirm(`Kick ${targetName} from Warp?`)) return;
    socketRef.current?.emit('user:kick', { targetUserId });
  };

  const handleSetPasscode = (
    passcode: string | null
  ): Promise<{ ok: boolean; passcode: string | null; error?: string }> => {
    return new Promise((resolve) => {
      const socket = socketRef.current;
      if (!socket) {
        resolve({ ok: false, passcode: null, error: 'Not connected.' });
        return;
      }
      socket.emit(
        'server:setPasscode',
        { passcode },
        (res: { ok: boolean; passcode: string | null; error?: string }) => {
          resolve(res ?? { ok: false, passcode: null, error: 'Request failed.' });
        }
      );
    });
  };

  const handleClaimHost = (hostKey: string): Promise<string | null> => {
    return new Promise((resolve) => {
      socketRef.current?.emit(
        'user:claimHost',
        { hostKey },
        (res: { ok: boolean; error?: string }) => {
          if (!res?.ok) {
            resolve(res?.error || 'Could not claim host.');
            return;
          }
          resolve(null);
        }
      );
    });
  };

  const handleTransferHost = (targetUserId: string): Promise<string | null> => {
    return new Promise((resolve) => {
      socketRef.current?.emit(
        'admin:transferHost',
        { targetUserId },
        (res: { ok: boolean; error?: string }) => {
          resolve(res?.ok ? null : res?.error || 'Could not transfer host.');
        }
      );
    });
  };

  const handlePurgeChannel = (roomId: string): Promise<string | null> => {
    return new Promise((resolve) => {
      socketRef.current?.emit(
        'admin:purgeChannel',
        { roomId },
        (res: { ok: boolean; error?: string }) => {
          resolve(res?.ok ? null : res?.error || 'Could not clear messages.');
        }
      );
    });
  };

  const handleStartDm = (targetUserId: string) => {
    const socket = socketRef.current;
    if (!socket) return;
    socket.emit('dm:open', { targetUserId }, (res: { ok: boolean; room?: Room }) => {
      if (res?.ok && res.room) {
        setRooms((prev) =>
          prev.some((r) => r.id === res.room!.id) ? prev : [...prev, res.room!]
        );
        handleSelectRoom(res.room.id);
      }
    });
  };

  const handleSendMessage = (
    content: string,
    attachments: Attachment[] = [],
    replyToId?: string | null,
    snippet: CodeSnippet | null = null
  ): Promise<void> => {
    return new Promise((resolve) => {
      socketRef.current?.emit(
        'message:send',
        { roomId: activeRoomRef.current, content, attachments, snippet, replyToId },
        () => resolve()
      );
    });
  };

  const handleEditMessage = (messageId: string, content: string): Promise<void> => {
    return new Promise((resolve) => {
      socketRef.current?.emit('message:edit', { messageId, content }, () => resolve());
    });
  };

  const handleDeleteMessage = (messageId: string): Promise<void> => {
    return new Promise((resolve) => {
      socketRef.current?.emit('message:delete', { messageId }, () => resolve());
    });
  };

  const handleReactMessage = (messageId: string, emoji: string) => {
    socketRef.current?.emit('message:react', { messageId, emoji });
  };

  const handleTypingChange = (isTyping: boolean) => {
    socketRef.current?.emit(isTyping ? 'typing:start' : 'typing:stop', {
      roomId: activeRoomRef.current,
    });
  };

  const handleToggleNotifications = async () => {
    if (!isNotificationSupported()) {
      window.alert('Desktop notifications are not supported in this browser.');
      return;
    }
    if (notificationsEnabled) {
      setNotificationsEnabled(false);
      return;
    }
    const perm = await requestDesktopNotificationPermission();
    if (perm === 'granted') {
      setNotificationsEnabled(true);
    } else {
      window.alert(
        'Notification permission was blocked. Allow notifications in your browser site settings (note: Chrome/Edge requires localhost or HTTPS).'
      );
    }
  };

  if (!identity) {
    return (
      <JoinModal
        initialColor={AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)]}
        initialPasscode={initialPasscode}
        forcePasscodeField={forcePasscodeField}
        errorMessage={joinError}
        submitting={joining}
        onSubmit={handleJoinSubmit}
      />
    );
  }

  const activeRoom = rooms.find((r) => r.id === activeRoomId) ?? rooms[0] ?? null;
  const dmPeerId =
    activeRoom?.type === 'dm' && activeRoom.dmKey
      ? activeRoom.dmKey.split('::').find((id) => id !== identity.id)
      : undefined;
  const dmPeer = dmPeerId ? users.find((u) => u.id === dmPeerId) : undefined;

  const callRoom = call.activeRoomId
    ? rooms.find((r) => r.id === call.activeRoomId) ?? null
    : null;
  const callRoomPeerId =
    callRoom?.type === 'dm' && callRoom.dmKey
      ? callRoom.dmKey.split('::').find((id) => id !== identity.id)
      : undefined;
  const callRoomPeer = callRoomPeerId ? users.find((u) => u.id === callRoomPeerId) : undefined;
  const callParticipants = call.activeRoomId ? activeCallsByRoom[call.activeRoomId] ?? [] : [];
  const callRoomLabel =
    callRoom?.type === 'dm'
      ? callParticipants.length > 2
        ? `Group call (${callParticipants.length})`
        : callRoomPeer?.name ?? 'Direct Call'
      : callRoom
        ? `#${callRoom.name}`
        : call.activeRoomId
          ? invitedCallLabels[call.activeRoomId] || `Group call (${callParticipants.length || 1})`
          : 'Call';

  const handleStartCall = (roomId: string, withVideo: boolean) => {
    setIncomingCall((prev) => (prev?.roomId === roomId ? null : prev));
    void call.joinCall(roomId, { withVideo });
  };

  const handleInviteToCall = (targetUserId: string): Promise<string | null> => {
    return new Promise((resolve) => {
      const socket = socketRef.current;
      const roomId = callRef.current.activeRoomId;
      if (!socket || !roomId) {
        resolve('Not in an active call.');
        return;
      }
      socket.emit(
        'call:invite',
        { roomId, targetUserId },
        (res: { ok: boolean; error?: string }) => {
          resolve(res?.ok ? null : res?.error || 'Could not invite member.');
        }
      );
    });
  };

  const activeMessages = activeRoom ? messagesByRoom[activeRoom.id] ?? [] : [];
  const typingUsers = activeRoom ? Object.values(typingByRoom[activeRoom.id] ?? {}) : [];
  const onlineCount = users.filter((u) => u.online && u.id !== 'system').length;
  const channelCount = rooms.filter((r) => r.type === 'channel').length;

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[#111214] text-zinc-100">
      <Sidebar
        currentUser={identity}
        rooms={rooms}
        users={users}
        activeRoomId={activeRoom?.id ?? ''}
        unreadCounts={unreadCounts}
        activeCallsByRoom={activeCallsByRoom}
        soundEnabled={soundEnabled}
        notificationsEnabled={notificationsEnabled}
        connected={connected}
        isOpenMobile={leftDrawerOpen}
        onCloseMobile={() => setLeftDrawerOpen(false)}
        onSelectRoom={handleSelectRoom}
        onOpenCreateRoom={() => setShowCreateRoom(true)}
        onEditRoom={(r) => setEditingRoom(r)}
        onOpenShare={() => setShowShareModal(true)}
        onOpenAdmin={() => setShowAdminModal(true)}
        onEditProfile={() => setEditingProfile(true)}
        onToggleSound={() => setSoundEnabled((v) => !v)}
        onToggleNotifications={() => void handleToggleNotifications()}
        onStartDm={handleStartDm}
      />

      <ChatArea
        room={activeRoom}
        dmPeer={dmPeer}
        messages={activeMessages}
        loadingHistory={Boolean(activeRoom && loadingRooms[activeRoom.id])}
        currentUser={identity}
        typingUsers={typingUsers}
        onlineCount={onlineCount}
        activeCallCount={activeRoom ? activeCallsByRoom[activeRoom.id]?.length ?? 0 : 0}
        inCallHere={Boolean(activeRoom && call.activeRoomId === activeRoom.id)}
        onStartCall={
          activeRoom ? (withVideo) => handleStartCall(activeRoom.id, withVideo) : undefined
        }
        onLeaveCall={call.leaveCall}
        onOpenLeftSidebar={() => setLeftDrawerOpen(true)}
        onOpenRightSidebar={() => setRightDrawerOpen(true)}
        onSendMessage={handleSendMessage}
        onEditMessage={handleEditMessage}
        onDeleteMessage={handleDeleteMessage}
        onReactMessage={handleReactMessage}
        onTypingChange={handleTypingChange}
      />

      <MemberList
        users={users}
        currentUserId={identity.id}
        currentUserIsHost={identity.isHost}
        isOpenMobile={rightDrawerOpen}
        onCloseMobile={() => setRightDrawerOpen(false)}
        onStartDm={handleStartDm}
        onKickUser={handleKickUser}
      />

      {call.activeRoomId && (
        <CallOverlay
          roomLabel={callRoomLabel}
          currentUserId={identity.id}
          users={users}
          participants={callParticipants}
          localCameraStream={call.localCameraStream}
          localScreenStream={call.localScreenStream}
          remoteMedia={call.remoteMedia}
          audioMuted={call.audioMuted}
          videoEnabled={call.videoEnabled}
          screenSharing={call.screenSharing}
          error={call.error}
          onToggleMute={() => void call.toggleMute()}
          onToggleVideo={() => void call.toggleVideo()}
          onToggleScreenShare={() => void call.toggleScreenShare()}
          onInviteUser={handleInviteToCall}
          onLeave={call.leaveCall}
          onClearError={call.clearError}
        />
      )}

      {!call.activeRoomId && call.error && (
        <div className="fixed bottom-4 right-4 z-50 flex max-w-sm items-center gap-3 rounded-xl border border-amber-500/35 bg-[#1a1b22] px-4 py-3 text-xs text-amber-200 shadow-2xl">
          <span>{call.error}</span>
          <button
            type="button"
            onClick={call.clearError}
            className="rounded p-0.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {incomingCall && !call.activeRoomId && (
        <div className="fixed bottom-4 right-4 z-50 w-72 rounded-2xl border border-emerald-500/35 bg-[#16171d] p-4 shadow-2xl">
          <div className="flex items-center gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ring-2 ring-emerald-400/50 animate-pulse"
              style={{ backgroundColor: incomingCall.fromColor }}
            >
              {getInitials(incomingCall.fromName)}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-zinc-100">
                {incomingCall.fromName}
              </div>
              <div className="text-xs text-emerald-300">
                {incomingCall.isGroupInvite && incomingCall.roomLabel
                  ? `Invited you to ${incomingCall.roomLabel}`
                  : `Incoming ${incomingCall.withVideo ? 'video' : 'audio'} call…`}
              </div>
            </div>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (rooms.some((r) => r.id === incomingCall.roomId)) {
                  handleSelectRoom(incomingCall.roomId);
                }
                handleStartCall(incomingCall.roomId, false);
              }}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              <Phone className="h-3.5 w-3.5" />
              Audio
            </button>
            <button
              type="button"
              onClick={() => {
                if (rooms.some((r) => r.id === incomingCall.roomId)) {
                  handleSelectRoom(incomingCall.roomId);
                }
                handleStartCall(incomingCall.roomId, true);
              }}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
            >
              <Video className="h-3.5 w-3.5" />
              Video
            </button>
            <button
              type="button"
              onClick={() => setIncomingCall(null)}
              title="Dismiss"
              className="rounded-xl bg-zinc-800 p-2 text-zinc-300 hover:bg-rose-500/20 hover:text-rose-300"
            >
              <PhoneOff className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {editingProfile && (
        <JoinModal
          isEditing
          initialName={identity.name}
          initialColor={identity.color}
          isCurrentHost={identity.isHost}
          submitting={joining}
          onSubmit={handleJoinSubmit}
          onClaimHost={handleClaimHost}
          onCancel={() => setEditingProfile(false)}
        />
      )}

      {showCreateRoom && (
        <CreateRoomModal
          onCreate={handleCreateRoom}
          onClose={() => setShowCreateRoom(false)}
        />
      )}

      {editingRoom && (
        <EditRoomModal
          room={editingRoom}
          canDelete={channelCount > 1}
          onRename={handleRenameRoom}
          onDelete={handleDeleteRoom}
          onClose={() => setEditingRoom(null)}
        />
      )}

      {showShareModal && (
        <ShareModal
          sessionToken={identity.sessionToken}
          isHost={identity.isHost}
          onSetPasscode={handleSetPasscode}
          onClose={() => setShowShareModal(false)}
        />
      )}

      {showAdminModal && identity.isHost && (
        <AdminModal
          sessionToken={identity.sessionToken}
          currentUserId={identity.id}
          users={users}
          onSetPasscode={handleSetPasscode}
          onKickUser={handleKickUser}
          onTransferHost={handleTransferHost}
          onEditRoom={(r) => setEditingRoom(r)}
          onPurgeChannel={handlePurgeChannel}
          onClose={() => setShowAdminModal(false)}
        />
      )}
    </div>
  );
}

export default App;
