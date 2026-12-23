import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type { CallParticipant } from '../types.ts';

const ICE_CONFIG: RTCConfiguration = {
  // Pure LAN mode: browsers gather direct host ICE candidates without external STUN/TURN.
  iceServers: [],
};

interface PeerEntry {
  pc: RTCPeerConnection;
  makingOffer: boolean;
  ignoreOffer: boolean;
  polite: boolean;
  audioSender: RTCRtpSender | null;
  videoSender: RTCRtpSender | null;
  screenSender: RTCRtpSender | null;
  screenAudioSender: RTCRtpSender | null;
  streams: Map<string, MediaStream>;
}

export interface RemotePeerMedia {
  userId: string;
  cameraStream: MediaStream | null;
  screenStream: MediaStream | null;
  audioStream: MediaStream | null;
}

export interface UseWebRtcCallResult {
  activeRoomId: string | null;
  joining: boolean;
  error: string | null;
  audioMuted: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  localCameraStream: MediaStream | null;
  localScreenStream: MediaStream | null;
  remoteMedia: Record<string, RemotePeerMedia>;
  joinCall: (roomId: string, opts?: { withVideo?: boolean }) => Promise<void>;
  leaveCall: () => void;
  toggleMute: () => Promise<void>;
  toggleVideo: () => Promise<void>;
  toggleScreenShare: () => Promise<void>;
  clearError: () => void;
}

function secureContextHint(): string {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return 'Mic, camera, and screen share require HTTPS on LAN URLs. Restart Warp with --https (or use localhost).';
  }
  return 'Media devices are not available in this browser.';
}

function buildRemoteMedia(
  peerId: string,
  entry: PeerEntry,
  participant?: CallParticipant
): RemotePeerMedia {
  const streams = [...entry.streams.values()];
  const screenId = participant?.screenStreamId ?? null;
  let screenStream: MediaStream | null = null;
  let cameraStream: MediaStream | null = null;
  let audioStream: MediaStream | null = null;

  for (const s of streams) {
    const hasLiveVideo = s.getVideoTracks().some((t) => t.readyState === 'live');
    const hasLiveAudio = s.getAudioTracks().some((t) => t.readyState === 'live');
    if (screenId && s.id === screenId && hasLiveVideo) {
      screenStream = s;
    } else if (hasLiveVideo && !cameraStream) {
      if (!screenId && participant?.screenSharing && !participant.videoEnabled) {
        screenStream = s;
      } else {
        cameraStream = s;
      }
    }
    if (hasLiveAudio && !audioStream && s !== screenStream) {
      audioStream = s;
    }
  }
  if (!audioStream) {
    audioStream = streams.find((s) => s.getAudioTracks().some((t) => t.readyState === 'live')) ?? null;
  }

  return { userId: peerId, cameraStream, screenStream, audioStream };
}

export function useWebRtcCall(params: {
  socket: Socket | null;
  currentUserId: string | null;
  activeCallsByRoom: Record<string, CallParticipant[]>;
}): UseWebRtcCallResult {
  const { socket, currentUserId, activeCallsByRoom } = params;

  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [audioMuted, setAudioMuted] = useState(false);
  const [videoEnabled, setVideoEnabled] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [localCameraStream, setLocalCameraStream] = useState<MediaStream | null>(null);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [remoteMedia, setRemoteMedia] = useState<Record<string, RemotePeerMedia>>({});

  const activeRoomRef = useRef<string | null>(null);
  const socketRef = useRef<Socket | null>(socket);
  const userIdRef = useRef<string | null>(currentUserId);
  const callsByRoomRef = useRef(activeCallsByRoom);
  const peersRef = useRef<Map<string, PeerEntry>>(new Map());
  const localAudioTrackRef = useRef<MediaStreamTrack | null>(null);
  const localVideoTrackRef = useRef<MediaStreamTrack | null>(null);
  const localScreenStreamRef = useRef<MediaStream | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const audioMutedRef = useRef(false);
  const videoEnabledRef = useRef(false);
  const screenSharingRef = useRef(false);

  useEffect(() => {
    socketRef.current = socket;
  }, [socket]);
  useEffect(() => {
    userIdRef.current = currentUserId;
  }, [currentUserId]);
  useEffect(() => {
    callsByRoomRef.current = activeCallsByRoom;
  }, [activeCallsByRoom]);

  const refreshRemoteMedia = useCallback((roomId?: string | null) => {
    const targetRoom = roomId ?? activeRoomRef.current;
    const roomParticipants = targetRoom ? callsByRoomRef.current[targetRoom] ?? [] : [];
    const byId = new Map(roomParticipants.map((p) => [p.userId, p]));
    const next: Record<string, RemotePeerMedia> = {};
    for (const [peerId, entry] of peersRef.current) {
      next[peerId] = buildRemoteMedia(peerId, entry, byId.get(peerId));
    }
    setRemoteMedia(next);
  }, []);

  // Re-classify camera vs screen whenever participant metadata updates
  useEffect(() => {
    if (activeRoomId) {
      refreshRemoteMedia(activeRoomId);
    }
  }, [activeCallsByRoom, activeRoomId, refreshRemoteMedia]);

  const syncLocalCameraPreview = useCallback(() => {
    const tracks: MediaStreamTrack[] = [];
    if (localVideoTrackRef.current && localVideoTrackRef.current.readyState === 'live') {
      tracks.push(localVideoTrackRef.current);
    }
    if (tracks.length === 0) {
      cameraStreamRef.current = null;
      setLocalCameraStream(null);
      return;
    }
    const stream = new MediaStream(tracks);
    cameraStreamRef.current = stream;
    setLocalCameraStream(stream);
  }, []);

  const emitMediaState = useCallback((overrides?: {
    audioMuted?: boolean;
    videoEnabled?: boolean;
    screenSharing?: boolean;
    screenStreamId?: string | null;
  }) => {
    const roomId = activeRoomRef.current;
    const s = socketRef.current;
    if (!roomId || !s) return;
    s.emit('call:media', {
      roomId,
      audioMuted: overrides?.audioMuted ?? audioMutedRef.current,
      videoEnabled: overrides?.videoEnabled ?? videoEnabledRef.current,
      screenSharing: overrides?.screenSharing ?? screenSharingRef.current,
      ...(overrides && 'screenStreamId' in overrides
        ? { screenStreamId: overrides.screenStreamId }
        : {}),
    });
  }, []);

  const closePeer = useCallback((peerId: string) => {
    const entry = peersRef.current.get(peerId);
    if (!entry) return;
    entry.pc.onicecandidate = null;
    entry.pc.ontrack = null;
    entry.pc.onnegotiationneeded = null;
    entry.pc.onconnectionstatechange = null;
    entry.pc.close();
    peersRef.current.delete(peerId);
  }, []);

  const ensurePeer = useCallback(
    (roomId: string, peerId: string): PeerEntry => {
      const existing = peersRef.current.get(peerId);
      if (existing) return existing;

      const myId = userIdRef.current ?? '';
      const polite = myId < peerId;
      const pc = new RTCPeerConnection(ICE_CONFIG);

      const entry: PeerEntry = {
        pc,
        makingOffer: false,
        ignoreOffer: false,
        polite,
        audioSender: null,
        videoSender: null,
        screenSender: null,
        screenAudioSender: null,
        streams: new Map(),
      };
      peersRef.current.set(peerId, entry);

      // Attach any already-active local tracks
      const baseStream = new MediaStream();
      if (localAudioTrackRef.current && localAudioTrackRef.current.readyState === 'live') {
        entry.audioSender = pc.addTrack(localAudioTrackRef.current, baseStream);
      }
      if (localVideoTrackRef.current && localVideoTrackRef.current.readyState === 'live') {
        entry.videoSender = pc.addTrack(localVideoTrackRef.current, baseStream);
      }
      if (localScreenStreamRef.current) {
        for (const track of localScreenStreamRef.current.getTracks()) {
          if (track.readyState !== 'live') continue;
          const sender = pc.addTrack(track, localScreenStreamRef.current);
          if (track.kind === 'video') entry.screenSender = sender;
          else if (track.kind === 'audio') entry.screenAudioSender = sender;
        }
      }

      pc.onicecandidate = (ev) => {
        if (ev.candidate && activeRoomRef.current === roomId) {
          socketRef.current?.emit('call:ice', {
            roomId,
            targetUserId: peerId,
            candidate: ev.candidate.toJSON(),
          });
        }
      };

      pc.ontrack = (ev) => {
        const stream = ev.streams[0] ?? new MediaStream([ev.track]);
        entry.streams.set(stream.id, stream);
        const onEndedOrMute = () => refreshRemoteMedia(roomId);
        ev.track.addEventListener('ended', onEndedOrMute);
        ev.track.addEventListener('mute', onEndedOrMute);
        ev.track.addEventListener('unmute', onEndedOrMute);
        refreshRemoteMedia(roomId);
      };

      pc.onnegotiationneeded = async () => {
        try {
          entry.makingOffer = true;
          await pc.setLocalDescription();
          if (pc.localDescription && activeRoomRef.current === roomId) {
            socketRef.current?.emit('call:offer', {
              roomId,
              targetUserId: peerId,
              sdp: pc.localDescription.toJSON(),
            });
          }
        } catch {
          // Ignore transient negotiation errors during teardown
        } finally {
          entry.makingOffer = false;
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          refreshRemoteMedia(roomId);
        }
      };

      return entry;
    },
    [refreshRemoteMedia]
  );

  const teardownLocalMedia = useCallback(() => {
    if (localAudioTrackRef.current) {
      localAudioTrackRef.current.stop();
      localAudioTrackRef.current = null;
    }
    if (localVideoTrackRef.current) {
      localVideoTrackRef.current.stop();
      localVideoTrackRef.current = null;
    }
    if (localScreenStreamRef.current) {
      for (const t of localScreenStreamRef.current.getTracks()) t.stop();
      localScreenStreamRef.current = null;
    }
    cameraStreamRef.current = null;
    setLocalCameraStream(null);
    setLocalScreenStream(null);
    audioMutedRef.current = false;
    videoEnabledRef.current = false;
    screenSharingRef.current = false;
    setAudioMuted(false);
    setVideoEnabled(false);
    setScreenSharing(false);
  }, []);

  const cleanupCallState = useCallback(() => {
    for (const peerId of [...peersRef.current.keys()]) {
      closePeer(peerId);
    }
    teardownLocalMedia();
    activeRoomRef.current = null;
    setActiveRoomId(null);
    setRemoteMedia({});
  }, [closePeer, teardownLocalMedia]);

  const leaveCall = useCallback(() => {
    const roomId = activeRoomRef.current;
    if (roomId) {
      socketRef.current?.emit('call:leave', { roomId });
    }
    cleanupCallState();
    setError(null);
  }, [cleanupCallState]);

  const stopScreenShareInternal = useCallback(() => {
    const stream = localScreenStreamRef.current;
    if (stream) {
      for (const t of stream.getTracks()) {
        t.onended = null;
        t.stop();
      }
      localScreenStreamRef.current = null;
    }
    for (const entry of peersRef.current.values()) {
      if (entry.screenSender) {
        try {
          entry.pc.removeTrack(entry.screenSender);
        } catch {
          // ignore
        }
        entry.screenSender = null;
      }
      if (entry.screenAudioSender) {
        try {
          entry.pc.removeTrack(entry.screenAudioSender);
        } catch {
          // ignore
        }
        entry.screenAudioSender = null;
      }
    }
    screenSharingRef.current = false;
    setScreenSharing(false);
    setLocalScreenStream(null);
    emitMediaState({ screenSharing: false, screenStreamId: null });
  }, [emitMediaState]);

  const joinCall = useCallback(
    async (roomId: string, opts?: { withVideo?: boolean }) => {
      const s = socketRef.current;
      if (!s || !userIdRef.current) return;

      if (activeRoomRef.current === roomId) return;
      if (activeRoomRef.current) {
        leaveCall();
      }

      setJoining(true);
      setError(null);

      let audioTrack: MediaStreamTrack | null = null;
      let videoTrack: MediaStreamTrack | null = null;
      let initialMuted = false;
      let initialVideo = false;
      let warning: string | null = null;

      if (!navigator.mediaDevices?.getUserMedia) {
        warning = secureContextHint();
        initialMuted = true;
      } else {
        const wantVideo = Boolean(opts?.withVideo);
        try {
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
            video: wantVideo ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false,
          });
          audioTrack = stream.getAudioTracks()[0] ?? null;
          videoTrack = stream.getVideoTracks()[0] ?? null;
          initialMuted = !audioTrack;
          initialVideo = Boolean(videoTrack);
        } catch {
          // Retry audio-only if camera failed or was denied
          if (wantVideo) {
            try {
              const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
              audioTrack = audioOnly.getAudioTracks()[0] ?? null;
              initialMuted = !audioTrack;
              warning = 'Camera unavailable — joined with audio only.';
            } catch {
              initialMuted = true;
              warning = 'Microphone/camera unavailable — joined in listen-only mode.';
            }
          } else {
            initialMuted = true;
            warning = 'Microphone unavailable — joined in listen-only mode.';
          }
        }
      }

      localAudioTrackRef.current = audioTrack;
      localVideoTrackRef.current = videoTrack;
      audioMutedRef.current = initialMuted;
      videoEnabledRef.current = initialVideo;
      screenSharingRef.current = false;
      setAudioMuted(initialMuted);
      setVideoEnabled(initialVideo);
      setScreenSharing(false);
      syncLocalCameraPreview();

      activeRoomRef.current = roomId;

      s.emit(
        'call:join',
        {
          roomId,
          audioMuted: initialMuted,
          videoEnabled: initialVideo,
          screenSharing: false,
          screenStreamId: null,
        },
        (res: { ok: boolean; error?: string; participants?: CallParticipant[] }) => {
          setJoining(false);
          if (!res?.ok) {
            cleanupCallState();
            setError(res?.error || 'Could not join call.');
            return;
          }
          setActiveRoomId(roomId);
          if (warning) setError(warning);

          // Initiate peer connections toward everyone already in the call
          const existing = res.participants ?? [];
          for (const p of existing) {
            ensurePeer(roomId, p.userId);
          }
          refreshRemoteMedia(roomId);
        }
      );
    },
    [cleanupCallState, ensurePeer, leaveCall, refreshRemoteMedia, syncLocalCameraPreview]
  );

  const toggleMute = useCallback(async () => {
    if (!activeRoomRef.current) return;
    if (!localAudioTrackRef.current || localAudioTrackRef.current.readyState !== 'live') {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError(secureContextHint());
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const track = stream.getAudioTracks()[0];
        if (!track) return;
        localAudioTrackRef.current = track;
        for (const entry of peersRef.current.values()) {
          if (entry.audioSender) {
            await entry.audioSender.replaceTrack(track);
          } else {
            entry.audioSender = entry.pc.addTrack(track, new MediaStream([track]));
          }
        }
        audioMutedRef.current = false;
        setAudioMuted(false);
        setError(null);
        emitMediaState({ audioMuted: false });
      } catch {
        setError('Could not access microphone.');
      }
      return;
    }

    const nextMuted = !audioMutedRef.current;
    localAudioTrackRef.current.enabled = !nextMuted;
    audioMutedRef.current = nextMuted;
    setAudioMuted(nextMuted);
    emitMediaState({ audioMuted: nextMuted });
  }, [emitMediaState]);

  const toggleVideo = useCallback(async () => {
    if (!activeRoomRef.current) return;

    if (videoEnabledRef.current) {
      if (localVideoTrackRef.current) {
        localVideoTrackRef.current.stop();
        localVideoTrackRef.current = null;
      }
      for (const entry of peersRef.current.values()) {
        if (entry.videoSender) {
          try {
            entry.pc.removeTrack(entry.videoSender);
          } catch {
            // ignore
          }
          entry.videoSender = null;
        }
      }
      videoEnabledRef.current = false;
      setVideoEnabled(false);
      syncLocalCameraPreview();
      emitMediaState({ videoEnabled: false });
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setError(secureContextHint());
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      const track = stream.getVideoTracks()[0];
      if (!track) return;
      localVideoTrackRef.current = track;
      const attachStream = new MediaStream([track]);
      for (const entry of peersRef.current.values()) {
        entry.videoSender = entry.pc.addTrack(track, attachStream);
      }
      videoEnabledRef.current = true;
      setVideoEnabled(true);
      setError(null);
      syncLocalCameraPreview();
      emitMediaState({ videoEnabled: true });
    } catch {
      setError('Could not access camera.');
    }
  }, [emitMediaState, syncLocalCameraPreview]);

  const toggleScreenShare = useCallback(async () => {
    if (!activeRoomRef.current) return;

    if (screenSharingRef.current) {
      stopScreenShareInternal();
      return;
    }

    if (!navigator.mediaDevices?.getDisplayMedia) {
      setError(secureContextHint());
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 30 } },
        audio: true,
      });
      const videoTrack = stream.getVideoTracks()[0];
      if (!videoTrack) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }
      localScreenStreamRef.current = stream;
      videoTrack.onended = () => {
        stopScreenShareInternal();
      };

      for (const entry of peersRef.current.values()) {
        entry.screenSender = entry.pc.addTrack(videoTrack, stream);
        const audioTrack = stream.getAudioTracks()[0];
        if (audioTrack) {
          entry.screenAudioSender = entry.pc.addTrack(audioTrack, stream);
        }
      }

      screenSharingRef.current = true;
      setScreenSharing(true);
      setLocalScreenStream(stream);
      setError(null);
      emitMediaState({ screenSharing: true, screenStreamId: stream.id });
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name !== 'NotAllowedError' && name !== 'AbortError') {
        setError('Could not start screen share.');
      }
    }
  }, [emitMediaState, stopScreenShareInternal]);

  // Socket signaling listeners
  useEffect(() => {
    if (!socket) return;

    const onOffer = async (payload: {
      roomId: string;
      fromUserId: string;
      sdp: RTCSessionDescriptionInit;
    }) => {
      if (activeRoomRef.current !== payload.roomId) return;
      const entry = ensurePeer(payload.roomId, payload.fromUserId);
      const pc = entry.pc;
      const offerCollision = entry.makingOffer || pc.signalingState !== 'stable';
      entry.ignoreOffer = !entry.polite && offerCollision;
      if (entry.ignoreOffer) return;

      try {
        await pc.setRemoteDescription(payload.sdp);
        await pc.setLocalDescription();
        if (pc.localDescription) {
          socket.emit('call:answer', {
            roomId: payload.roomId,
            targetUserId: payload.fromUserId,
            sdp: pc.localDescription.toJSON(),
          });
        }
      } catch {
        // Ignore transient signaling errors
      }
    };

    const onAnswer = async (payload: {
      roomId: string;
      fromUserId: string;
      sdp: RTCSessionDescriptionInit;
    }) => {
      if (activeRoomRef.current !== payload.roomId) return;
      const entry = peersRef.current.get(payload.fromUserId);
      if (!entry) return;
      try {
        await entry.pc.setRemoteDescription(payload.sdp);
      } catch {
        // ignore
      }
    };

    const onIce = async (payload: {
      roomId: string;
      fromUserId: string;
      candidate: RTCIceCandidateInit;
    }) => {
      if (activeRoomRef.current !== payload.roomId) return;
      const entry = peersRef.current.get(payload.fromUserId);
      if (!entry) return;
      try {
        await entry.pc.addIceCandidate(payload.candidate);
      } catch {
        if (!entry.ignoreOffer) {
          // ignore transient ICE error
        }
      }
    };

    const onParticipants = (payload: { roomId: string; participants: CallParticipant[] }) => {
      if (activeRoomRef.current !== payload.roomId) return;
      const presentIds = new Set(payload.participants.map((p) => p.userId));
      for (const peerId of [...peersRef.current.keys()]) {
        if (!presentIds.has(peerId)) {
          closePeer(peerId);
        }
      }
      refreshRemoteMedia(payload.roomId);
    };

    const onReplaced = (payload: { roomId: string }) => {
      if (activeRoomRef.current === payload.roomId) {
        cleanupCallState();
        setError('You joined this call from another tab.');
      }
    };

    socket.on('call:offer', onOffer);
    socket.on('call:answer', onAnswer);
    socket.on('call:ice', onIce);
    socket.on('call:participants', onParticipants);
    socket.on('call:replaced', onReplaced);

    return () => {
      socket.off('call:offer', onOffer);
      socket.off('call:answer', onAnswer);
      socket.off('call:ice', onIce);
      socket.off('call:participants', onParticipants);
      socket.off('call:replaced', onReplaced);
    };
  }, [cleanupCallState, closePeer, ensurePeer, refreshRemoteMedia, socket]);

  // Leave cleanly on tab close / unmount
  useEffect(() => {
    const onBeforeUnload = () => {
      if (activeRoomRef.current) {
        socketRef.current?.emit('call:leave', { roomId: activeRoomRef.current });
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      if (activeRoomRef.current) {
        socketRef.current?.emit('call:leave', { roomId: activeRoomRef.current });
      }
      cleanupCallState();
    };
  }, [cleanupCallState]);

  return {
    activeRoomId,
    joining,
    error,
    audioMuted,
    videoEnabled,
    screenSharing,
    localCameraStream,
    localScreenStream,
    remoteMedia,
    joinCall,
    leaveCall,
    toggleMute,
    toggleVideo,
    toggleScreenShare,
    clearError: () => setError(null),
  };
}
