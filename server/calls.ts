import type { Server, Socket } from 'socket.io';
import { getRoomById, getAllUsers, insertMessage, getBotByUserId } from './db.ts';
import type { CallParticipant, Room } from './types.ts';

interface InternalParticipant extends CallParticipant {
  socketId: string;
}

interface ActiveCall {
  roomId: string;
  roomType: 'channel' | 'dm';
  dmKey: string | null;
  startedAt: number;
  peakCount: number;
  participants: Map<string, InternalParticipant>;
  invitedUserIds: Set<string>;
}

const activeCalls = new Map<string, ActiveCall>();

function canAccessRoom(room: Room | null, userId: string): room is Room {
  if (!room) return false;
  if (room.type === 'channel') return true;
  if (!room.dmKey) return false;
  return room.dmKey.split('::').includes(userId);
}

function canAccessCall(call: ActiveCall | undefined, room: Room | null, userId: string): room is Room {
  if (!room) return false;
  if (canAccessRoom(room, userId)) return true;
  // Users explicitly invited into a DM call can join the call without gaining access to the DM's chat history
  return Boolean(call && call.invitedUserIds.has(userId));
}

function toPublicParticipants(call: ActiveCall): CallParticipant[] {
  return [...call.participants.values()].map(({ socketId: _sid, ...pub }) => pub);
}

function emitParticipants(io: Server, call: ActiveCall): void {
  const payload = {
    roomId: call.roomId,
    participants: toPublicParticipants(call),
  };
  if (call.roomType === 'channel') {
    io.emit('call:participants', payload);
  } else {
    const recipients = new Set<string>(call.dmKey ? call.dmKey.split('::') : []);
    for (const uid of call.invitedUserIds) recipients.add(uid);
    for (const uid of recipients) {
      io.to(`user:${uid}`).emit('call:participants', payload);
    }
  }
}

function formatGroupCallLabel(room: Room, participants: Iterable<InternalParticipant>): string {
  if (room.type === 'channel') return `#${room.name}`;
  const names = [...participants].map((p) => p.name);
  if (names.length === 0) return 'Group call';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} & ${names[1]}`;
  return `${names[0]}, ${names[1]} +${names.length - 2}`;
}

export function getActiveCallsForUser(userId: string): Record<string, CallParticipant[]> {
  const summary: Record<string, CallParticipant[]> = {};
  for (const call of activeCalls.values()) {
    if (call.participants.size === 0) continue;
    if (
      call.roomType === 'channel' ||
      call.dmKey?.split('::').includes(userId) ||
      call.invitedUserIds.has(userId)
    ) {
      summary[call.roomId] = toPublicParticipants(call);
    }
  }
  return summary;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(1, Math.round(ms / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hours > 0) return `${hours}h ${mins}m`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function removeParticipant(
  io: Server,
  roomId: string,
  userId: string,
  socketId?: string
): void {
  const call = activeCalls.get(roomId);
  if (!call) return;
  const existing = call.participants.get(userId);
  if (!existing) return;
  if (socketId && existing.socketId !== socketId) return;

  call.participants.delete(userId);

  if (call.participants.size === 0) {
    activeCalls.delete(roomId);
    // Cancel any unanswered ring (original DM peer or anyone invited into the call)
    const cancelTargets = new Set<string>(call.invitedUserIds);
    if (call.roomType === 'dm' && call.dmKey && call.peakCount === 1) {
      const peerId = call.dmKey.split('::').find((id) => id !== userId);
      if (peerId) cancelTargets.add(peerId);
    }
    for (const targetId of cancelTargets) {
      io.to(`user:${targetId}`).emit('call:incoming:cancelled', { roomId });
    }
    emitParticipants(io, call);

    if (call.peakCount >= 2 && getRoomById(roomId)) {
      const duration = formatDuration(Date.now() - call.startedAt);
      const message = insertMessage({
        roomId,
        authorId: 'system',
        authorName: 'WarpBot',
        authorColor: '#6366f1',
        content: `Call ended (${duration})`,
      });
      io.to(`room:${roomId}`).emit('message:new', message);
    }
    return;
  }

  emitParticipants(io, call);
}

export function registerCallHandlers(io: Server, socket: Socket): void {
  const getUserId = () => socket.data.userId as string | undefined;

  socket.on(
    'call:list',
    (ack?: (res: { ok: boolean; calls?: Record<string, CallParticipant[]> }) => void) => {
      const uid = getUserId();
      if (!uid) {
        ack?.({ ok: false });
        return;
      }
      ack?.({ ok: true, calls: getActiveCallsForUser(uid) });
    }
  );

  socket.on(
    'call:join',
    (
      payload: {
        roomId: string;
        audioMuted?: boolean;
        videoEnabled?: boolean;
        screenSharing?: boolean;
        screenStreamId?: string | null;
      },
      ack?: (res: {
        ok: boolean;
        error?: string;
        participants?: CallParticipant[];
      }) => void
    ) => {
      const uid = getUserId();
      if (!uid) {
        ack?.({ ok: false, error: 'Not joined.' });
        return;
      }

      const room = getRoomById(payload.roomId);
      const existingCall = activeCalls.get(payload.roomId);
      if (!canAccessCall(existingCall, room, uid)) {
        ack?.({ ok: false, error: 'Room not found or access denied.' });
        return;
      }

      if (room.type === 'dm' && room.dmKey && !existingCall?.invitedUserIds.has(uid)) {
        const peerId = room.dmKey.split('::').find((id) => id !== uid);
        if (peerId && getBotByUserId(peerId)) {
          ack?.({ ok: false, error: 'Cannot start a call with an AI member.' });
          return;
        }
      }

      // Leave any other active call this socket is in
      for (const [otherRoomId, otherCall] of activeCalls) {
        if (otherRoomId !== room.id && otherCall.participants.get(uid)?.socketId === socket.id) {
          removeParticipant(io, otherRoomId, uid, socket.id);
        }
      }

      let call = activeCalls.get(room.id);
      const isNewCall = !call;
      if (!call) {
        call = {
          roomId: room.id,
          roomType: room.type,
          dmKey: room.dmKey ?? null,
          startedAt: Date.now(),
          peakCount: 0,
          participants: new Map(),
          invitedUserIds: new Set(),
        };
        activeCalls.set(room.id, call);
      }

      const prev = call.participants.get(uid);
      if (prev && prev.socketId !== socket.id) {
        io.to(prev.socketId).emit('call:replaced', { roomId: room.id });
      }

      // Existing peers returned so the joiner knows who to create offers for
      const existingPeers = [...call.participants.values()]
        .filter((p) => p.userId !== uid)
        .map(({ socketId: _sid, ...pub }) => pub);

      call.participants.set(uid, {
        userId: uid,
        socketId: socket.id,
        name: String(socket.data.userName || 'Member'),
        color: String(socket.data.userColor || '#6366f1'),
        audioMuted: Boolean(payload.audioMuted),
        videoEnabled: Boolean(payload.videoEnabled),
        screenSharing: Boolean(payload.screenSharing),
        screenStreamId: payload.screenStreamId ?? null,
        joinedAt: Date.now(),
      });
      call.peakCount = Math.max(call.peakCount, call.participants.size);

      emitParticipants(io, call);

      // Ring the DM peer when starting a fresh 1:1 call
      if (isNewCall && room.type === 'dm' && room.dmKey) {
        const peerId = room.dmKey.split('::').find((id) => id !== uid);
        if (peerId) {
          io.to(`user:${peerId}`).emit('call:incoming', {
            roomId: room.id,
            fromUserId: uid,
            fromName: String(socket.data.userName || 'Member'),
            fromColor: String(socket.data.userColor || '#6366f1'),
            withVideo: Boolean(payload.videoEnabled),
          });
        }
      }

      ack?.({ ok: true, participants: existingPeers });
    }
  );

  socket.on('call:leave', (payload: { roomId: string }) => {
    const uid = getUserId();
    if (!uid || !payload?.roomId) return;
    removeParticipant(io, payload.roomId, uid, socket.id);
  });

  socket.on(
    'call:invite',
    (
      payload: { roomId: string; targetUserId: string },
      ack?: (res: { ok: boolean; error?: string }) => void
    ) => {
      const uid = getUserId();
      if (!uid || !payload?.roomId || !payload?.targetUserId) {
        ack?.({ ok: false, error: 'Invalid invite request.' });
        return;
      }
      const call = activeCalls.get(payload.roomId);
      const sender = call?.participants.get(uid);
      if (!call || !sender || sender.socketId !== socket.id) {
        ack?.({ ok: false, error: 'You must be in this call to invite others.' });
        return;
      }
      const room = getRoomById(call.roomId);
      if (!room) {
        ack?.({ ok: false, error: 'Call room not found.' });
        return;
      }
      const targetId = payload.targetUserId;
      if (targetId === 'system' || getBotByUserId(targetId)) {
        ack?.({ ok: false, error: 'Cannot invite an AI member to a call.' });
        return;
      }
      if (call.participants.has(targetId)) {
        ack?.({ ok: false, error: 'That person is already in the call.' });
        return;
      }
      const targetUser = getAllUsers(new Set()).find((user) => user.id === targetId);
      if (!targetUser) {
        ack?.({ ok: false, error: 'Member not found.' });
        return;
      }

      // Grant call-only access (never grants access to private DM chat history)
      if (call.roomType === 'dm' && !call.dmKey?.split('::').includes(targetId)) {
        call.invitedUserIds.add(targetId);
      }
      emitParticipants(io, call);

      const roomLabel = formatGroupCallLabel(room, call.participants.values());
      io.to(`user:${targetId}`).emit('call:incoming', {
        roomId: call.roomId,
        fromUserId: uid,
        fromName: sender.name,
        fromColor: sender.color,
        withVideo: sender.videoEnabled,
        roomLabel,
        isGroupInvite: call.roomType === 'channel' || call.participants.size >= 2 || call.invitedUserIds.size > 0,
      });

      ack?.({ ok: true });
    }
  );

  socket.on(
    'call:media',
    (payload: {
      roomId: string;
      audioMuted?: boolean;
      videoEnabled?: boolean;
      screenSharing?: boolean;
      screenStreamId?: string | null;
    }) => {
      const uid = getUserId();
      if (!uid || !payload?.roomId) return;
      const call = activeCalls.get(payload.roomId);
      const participant = call?.participants.get(uid);
      if (!call || !participant || participant.socketId !== socket.id) return;

      if (typeof payload.audioMuted === 'boolean') participant.audioMuted = payload.audioMuted;
      if (typeof payload.videoEnabled === 'boolean') participant.videoEnabled = payload.videoEnabled;
      if (typeof payload.screenSharing === 'boolean') {
        participant.screenSharing = payload.screenSharing;
      }
      if (payload.screenStreamId !== undefined) {
        participant.screenStreamId = payload.screenStreamId;
      }
      emitParticipants(io, call);
    }
  );

  const relaySignal = (
    event: 'call:offer' | 'call:answer' | 'call:ice',
    payload: { roomId: string; targetUserId: string; sdp?: unknown; candidate?: unknown }
  ) => {
    const uid = getUserId();
    if (!uid || !payload?.roomId || !payload?.targetUserId) return;
    const call = activeCalls.get(payload.roomId);
    if (!call) return;
    const sender = call.participants.get(uid);
    const target = call.participants.get(payload.targetUserId);
    if (!sender || sender.socketId !== socket.id || !target) return;

    if (event === 'call:ice') {
      io.to(target.socketId).emit('call:ice', {
        roomId: payload.roomId,
        fromUserId: uid,
        candidate: payload.candidate,
      });
    } else {
      io.to(target.socketId).emit(event, {
        roomId: payload.roomId,
        fromUserId: uid,
        sdp: payload.sdp,
      });
    }
  };

  socket.on(
    'call:offer',
    (payload: { roomId: string; targetUserId: string; sdp: unknown }) =>
      relaySignal('call:offer', payload)
  );
  socket.on(
    'call:answer',
    (payload: { roomId: string; targetUserId: string; sdp: unknown }) =>
      relaySignal('call:answer', payload)
  );
  socket.on(
    'call:ice',
    (payload: { roomId: string; targetUserId: string; candidate: unknown }) =>
      relaySignal('call:ice', payload)
  );

  socket.on('disconnect', () => {
    const uid = getUserId();
    if (!uid) return;
    for (const roomId of [...activeCalls.keys()]) {
      removeParticipant(io, roomId, uid, socket.id);
    }
  });
}

export function cleanupCall(io: Server, roomId: string): void {
  const call = activeCalls.get(roomId);
  if (!call) return;
  activeCalls.delete(roomId);
  const payload = { roomId, participants: [] as CallParticipant[] };
  if (call.roomType === 'channel') {
    io.emit('call:participants', payload);
  } else {
    const recipients = new Set<string>(call.dmKey ? call.dmKey.split('::') : []);
    for (const uid of call.invitedUserIds) recipients.add(uid);
    for (const uid of recipients) {
      io.to(`user:${uid}`).emit('call:participants', payload);
      io.to(`user:${uid}`).emit('call:incoming:cancelled', { roomId });
    }
  }
}

export { canAccessCall as _canAccessCall, canAccessRoom as _canAccessRoom, formatDuration as _formatDuration };
