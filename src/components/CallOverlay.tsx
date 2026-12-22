import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  PhoneOff,
  ScreenShareOff,
  UserPlus,
  Video,
  VideoOff,
  X,
} from 'lucide-react';
import type { CallParticipant, UserProfile } from '../types.ts';
import { getInitials } from '../utils/format.ts';
import type { RemotePeerMedia } from '../utils/webrtc.ts';

interface StreamVideoProps {
  stream: MediaStream | null;
  muted?: boolean;
  mirror?: boolean;
  className?: string;
}

const StreamVideo: React.FC<StreamVideoProps> = ({
  stream,
  muted = false,
  mirror = false,
  className = '',
}) => {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    if (stream) {
      void el.play().catch(() => {});
    }
  }, [stream]);

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={`${mirror ? 'scale-x-[-1]' : ''} ${className}`}
    />
  );
};

const RemoteAudio: React.FC<{ stream: MediaStream | null }> = ({ stream }) => {
  const ref = useRef<HTMLAudioElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream;
    if (stream) {
      void el.play().catch(() => {});
    }
  }, [stream]);
  return <audio ref={ref} autoPlay />;
};

interface CallOverlayProps {
  roomLabel: string;
  currentUserId: string;
  users: UserProfile[];
  participants: CallParticipant[];
  localCameraStream: MediaStream | null;
  localScreenStream: MediaStream | null;
  remoteMedia: Record<string, RemotePeerMedia>;
  audioMuted: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  error: string | null;
  onToggleMute: () => void;
  onToggleVideo: () => void;
  onToggleScreenShare: () => void;
  onInviteUser: (targetUserId: string) => Promise<string | null>;
  onLeave: () => void;
  onClearError: () => void;
}

export const CallOverlay: React.FC<CallOverlayProps> = ({
  roomLabel,
  currentUserId,
  users,
  participants,
  localCameraStream,
  localScreenStream,
  remoteMedia,
  audioMuted,
  videoEnabled,
  screenSharing,
  error,
  onToggleMute,
  onToggleVideo,
  onToggleScreenShare,
  onInviteUser,
  onLeave,
  onClearError,
}) => {
  const [minimized, setMinimized] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [invitedIds, setInvitedIds] = useState<Set<string>>(() => new Set());
  const [inviteError, setInviteError] = useState<string | null>(null);

  const participantIds = new Set(participants.map((p) => p.userId));
  const invitableUsers = users
    .filter((u) => u.id !== 'system' && u.id !== currentUserId && !participantIds.has(u.id))
    .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));

  const handleInvite = async (targetUserId: string) => {
    setInviteError(null);
    const err = await onInviteUser(targetUserId);
    if (err) {
      setInviteError(err);
      return;
    }
    setInvitedIds((prev) => {
      const next = new Set(prev);
      next.add(targetUserId);
      return next;
    });
  };

  // Pick a spotlight screen share if anyone is sharing
  const remoteScreen = participants.find(
    (p) => p.userId !== currentUserId && remoteMedia[p.userId]?.screenStream
  );
  const spotlightStream = remoteScreen
    ? remoteMedia[remoteScreen.userId].screenStream
    : localScreenStream;
  const spotlightLabel = remoteScreen
    ? `${remoteScreen.name}'s screen`
    : localScreenStream
      ? 'Your screen'
      : null;

  const gridCols =
    participants.length <= 1
      ? 'grid-cols-1 max-w-xl'
      : participants.length === 2
        ? 'grid-cols-1 sm:grid-cols-2 max-w-4xl'
        : participants.length <= 4
          ? 'grid-cols-2 max-w-4xl'
          : 'grid-cols-2 sm:grid-cols-3 max-w-6xl';

  return (
    <>
      {/* Always keep remote audio playing even when the call overlay is minimized */}
      {participants
        .filter((p) => p.userId !== currentUserId)
        .map((p) => (
          <RemoteAudio key={p.userId} stream={remoteMedia[p.userId]?.audioStream ?? null} />
        ))}

      {minimized ? (
        <div className="fixed bottom-20 right-4 z-40 flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-[#15161b]/95 px-3.5 py-2 shadow-2xl backdrop-blur-md">
          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
          <div className="mr-1 min-w-0">
            <div className="max-w-[140px] truncate text-xs font-semibold text-zinc-100">
              {roomLabel}
            </div>
            <div className="text-[10px] text-zinc-400">
              {participants.length} in call
            </div>
          </div>
          <button
            type="button"
            onClick={onToggleMute}
            title={audioMuted ? 'Unmute' : 'Mute'}
            className={`rounded-lg p-1.5 transition ${
              audioMuted
                ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
                : 'bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
            }`}
          >
            {audioMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onToggleVideo}
            title={videoEnabled ? 'Turn off camera' : 'Turn on camera'}
            className={`rounded-lg p-1.5 transition ${
              videoEnabled
                ? 'bg-indigo-500/25 text-indigo-200 hover:bg-indigo-500/35'
                : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
            }`}
          >
            {videoEnabled ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={onToggleScreenShare}
            title={screenSharing ? 'Stop sharing screen' : 'Share screen'}
            className={`rounded-lg p-1.5 transition ${
              screenSharing
                ? 'bg-sky-500/25 text-sky-200 hover:bg-sky-500/35'
                : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
            }`}
          >
            {screenSharing ? (
              <ScreenShareOff className="h-4 w-4" />
            ) : (
              <MonitorUp className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setMinimized(false)}
            title="Expand call view"
            className="rounded-lg bg-zinc-800 p-1.5 text-zinc-200 hover:bg-zinc-700"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onLeave}
            title="Leave call"
            className="rounded-lg bg-rose-600 p-1.5 text-white hover:bg-rose-500"
          >
            <PhoneOff className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <div className="fixed inset-0 z-40 flex flex-col bg-[#0e0f13]/95 backdrop-blur-md">
          {/* Top Bar */}
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-800/80 px-4">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              <span className="truncate text-sm font-semibold text-zinc-100">{roomLabel}</span>
              <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-400">
                {participants.length} connected
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setInviteError(null);
                  setShowInvite(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/35 bg-indigo-500/15 px-3 py-1.5 text-xs font-medium text-indigo-200 hover:bg-indigo-500/25"
              >
                <UserPlus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Add people</span>
              </button>
              <button
                type="button"
                onClick={() => setMinimized(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
              >
                <Minimize2 className="h-3.5 w-3.5" />
                Back to chat
              </button>
            </div>
          </div>

          {error && (
            <div className="mx-auto mt-3 flex max-w-xl items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
              <span>{error}</span>
              <button
                type="button"
                onClick={onClearError}
                className="rounded p-0.5 hover:bg-amber-500/20"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Stage */}
          <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-4 overflow-y-auto p-4">
            {spotlightStream && spotlightLabel && (
              <div className="relative flex w-full max-w-5xl flex-1 items-center justify-center overflow-hidden rounded-2xl border border-zinc-800 bg-black min-h-[260px]">
                <StreamVideo
                  stream={spotlightStream}
                  muted={spotlightLabel === 'Your screen'}
                  className="max-h-full max-w-full object-contain"
                />
                <span className="absolute bottom-3 left-3 rounded-lg bg-black/70 px-2.5 py-1 text-xs font-medium text-zinc-100">
                  {spotlightLabel}
                </span>
              </div>
            )}

            <div
              className={`grid w-full gap-3 ${
                spotlightStream ? 'grid-cols-2 sm:grid-cols-4 max-w-5xl shrink-0' : gridCols
              }`}
            >
              {participants.map((p) => {
                const isSelf = p.userId === currentUserId;
                const camStream = isSelf
                  ? localCameraStream
                  : remoteMedia[p.userId]?.cameraStream ?? null;
                const showVideo = Boolean(camStream && (isSelf ? videoEnabled : p.videoEnabled));
                return (
                  <div
                    key={p.userId}
                    className={`relative flex items-center justify-center overflow-hidden rounded-2xl border border-zinc-800 bg-[#16171d] ${
                      spotlightStream ? 'aspect-video' : 'aspect-video min-h-[160px]'
                    }`}
                  >
                    {showVideo ? (
                      <StreamVideo
                        stream={camStream}
                        muted={isSelf}
                        mirror={isSelf}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div
                        className="flex h-16 w-16 items-center justify-center rounded-full text-xl font-bold text-white shadow-lg"
                        style={{ backgroundColor: p.color }}
                      >
                        {getInitials(p.name)}
                      </div>
                    )}
                    <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between gap-2">
                      <span className="truncate rounded-md bg-black/65 px-2 py-0.5 text-xs font-medium text-zinc-100">
                        {p.name}
                        {isSelf ? ' (you)' : ''}
                      </span>
                      <div className="flex items-center gap-1">
                        {p.screenSharing && (
                          <span className="rounded bg-sky-500/80 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            LIVE
                          </span>
                        )}
                        {p.audioMuted && (
                          <span className="rounded-md bg-rose-600/85 p-1 text-white">
                            <MicOff className="h-3 w-3" />
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Controls */}
          <div className="flex shrink-0 items-center justify-center gap-3 border-t border-zinc-800/80 bg-[#121318] px-4 py-4">
            <button
              type="button"
              onClick={onToggleMute}
              title={audioMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={`flex h-12 items-center gap-2 rounded-2xl px-4 text-sm font-medium transition ${
                audioMuted
                  ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40 hover:bg-rose-500/30'
                  : 'bg-zinc-800 text-zinc-100 hover:bg-zinc-700'
              }`}
            >
              {audioMuted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              <span className="hidden sm:inline">{audioMuted ? 'Unmute' : 'Mute'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleVideo}
              title={videoEnabled ? 'Turn off camera' : 'Turn on camera'}
              className={`flex h-12 items-center gap-2 rounded-2xl px-4 text-sm font-medium transition ${
                videoEnabled
                  ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                  : 'bg-zinc-800 text-zinc-100 hover:bg-zinc-700'
              }`}
            >
              {videoEnabled ? <Video className="h-4 w-4" /> : <VideoOff className="h-4 w-4" />}
              <span className="hidden sm:inline">{videoEnabled ? 'Stop Video' : 'Video'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleScreenShare}
              title={screenSharing ? 'Stop sharing screen' : 'Share screen'}
              className={`flex h-12 items-center gap-2 rounded-2xl px-4 text-sm font-medium transition ${
                screenSharing
                  ? 'bg-sky-600 text-white hover:bg-sky-500'
                  : 'bg-zinc-800 text-zinc-100 hover:bg-zinc-700'
              }`}
            >
              {screenSharing ? (
                <ScreenShareOff className="h-4 w-4" />
              ) : (
                <MonitorUp className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">
                {screenSharing ? 'Stop Share' : 'Share Screen'}
              </span>
            </button>

            <button
              type="button"
              onClick={onLeave}
              title="Leave call"
              className="flex h-12 items-center gap-2 rounded-2xl bg-rose-600 px-5 text-sm font-semibold text-white transition hover:bg-rose-500"
            >
              <PhoneOff className="h-4 w-4" />
              <span>Leave</span>
            </button>
          </div>

          {showInvite && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
              onClick={() => setShowInvite(false)}
            >
              <div
                className="w-full max-w-sm rounded-2xl border border-zinc-700/80 bg-[#18191f] p-4 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                    <UserPlus className="h-4 w-4 text-indigo-400" />
                    Add people to call
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowInvite(false)}
                    className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {inviteError && (
                  <div className="mb-2.5 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                    {inviteError}
                  </div>
                )}

                {invitableUsers.length === 0 ? (
                  <p className="py-6 text-center text-xs text-zinc-500">
                    Everyone available is already in this call.
                  </p>
                ) : (
                  <div className="max-h-72 space-y-1 overflow-y-auto">
                    {invitableUsers.map((u) => {
                      const alreadyInvited = invitedIds.has(u.id);
                      return (
                        <div
                          key={u.id}
                          className="flex items-center justify-between gap-3 rounded-xl px-2.5 py-2 hover:bg-zinc-800/60"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <div
                              className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                              style={{ backgroundColor: u.color }}
                            >
                              {getInitials(u.name)}
                              <span
                                className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[#18191f] ${
                                  u.online ? 'bg-emerald-400' : 'bg-zinc-600'
                                }`}
                              />
                            </div>
                            <div className="min-w-0">
                              <div className="truncate text-sm font-medium text-zinc-100">
                                {u.name}
                              </div>
                              <div className="text-[11px] text-zinc-500">
                                {u.online ? 'Online' : 'Offline'}
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleInvite(u.id)}
                            className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                              alreadyInvited
                                ? 'bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30'
                                : 'bg-indigo-600 text-white hover:bg-indigo-500'
                            }`}
                          >
                            {alreadyInvited ? (
                              <>
                                <Check className="h-3.5 w-3.5" />
                                Ring again
                              </>
                            ) : (
                              'Invite'
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
};
