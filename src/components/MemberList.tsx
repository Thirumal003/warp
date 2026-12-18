import React from 'react';
import { Crown, MessageCircle, UserX, X } from 'lucide-react';
import type { UserProfile } from '../types.ts';
import { getInitials } from '../utils/format.ts';

interface MemberListProps {
  users: UserProfile[];
  currentUserId: string;
  currentUserIsHost: boolean;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onStartDm: (userId: string) => void;
  onKickUser: (userId: string, userName: string) => void;
}

export const MemberList: React.FC<MemberListProps> = ({
  users,
  currentUserId,
  currentUserIsHost,
  isOpenMobile,
  onCloseMobile,
  onStartDm,
  onKickUser,
}) => {
  const realUsers = users.filter((u) => u.id !== 'system');
  const online = realUsers.filter((u) => u.online);
  const offline = realUsers.filter((u) => !u.online);

  const renderUser = (user: UserProfile) => {
    const isSelf = user.id === currentUserId;
    return (
      <div
        key={user.id}
        className={`group flex w-full items-center justify-between rounded-lg px-2 py-1.5 transition ${
          isSelf ? '' : 'hover:bg-zinc-800/70'
        } ${!user.online ? 'opacity-50 hover:opacity-80' : ''}`}
      >
        <button
          type="button"
          disabled={isSelf}
          onClick={() => {
            if (!isSelf) {
              onStartDm(user.id);
              onCloseMobile();
            }
          }}
          title={isSelf ? 'You' : `Message ${user.name}`}
          className={`flex min-w-0 flex-1 items-center gap-2.5 text-left ${
            isSelf ? 'cursor-default' : 'cursor-pointer'
          }`}
        >
          <div
            className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
            style={{ backgroundColor: user.color }}
          >
            {getInitials(user.name)}
            <span
              className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[#15161a] ${
                user.online ? 'bg-emerald-400' : 'bg-zinc-600'
              }`}
            />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1 truncate text-sm font-medium text-zinc-200">
              <span className="truncate">{user.name}</span>
              {user.isHost && (
                <span title="Host" className="inline-flex shrink-0">
                  <Crown className="h-3.5 w-3.5 text-amber-400" />
                </span>
              )}
              {user.isBot && (
                <span className="rounded bg-violet-500/20 px-1 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-violet-300">
                  AI
                </span>
              )}
              {isSelf && <span className="text-[11px] font-normal text-zinc-500">(you)</span>}
            </div>
          </div>
        </button>

        {!isSelf && (
          <div className="flex items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
            <button
              type="button"
              onClick={() => {
                onStartDm(user.id);
                onCloseMobile();
              }}
              title={`Message ${user.name}`}
              className="rounded p-1 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-100"
            >
              <MessageCircle className="h-3.5 w-3.5" />
            </button>
            {currentUserIsHost && !user.isBot && (
              <button
                type="button"
                onClick={() => onKickUser(user.id, user.name)}
                title={`Kick ${user.name}`}
                className="rounded p-1 text-zinc-400 hover:bg-rose-500/20 hover:text-rose-400"
              >
                <UserX className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  const body = (
    <aside className="flex h-full w-60 shrink-0 flex-col border-l border-zinc-800/90 bg-[#15161a]">
      <div className="flex h-14 items-center justify-between border-b border-zinc-800/90 px-4">
        <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
          Members ({realUsers.length})
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 lg:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto px-2.5 py-3">
        <div>
          <div className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
            Online — {online.length}
          </div>
          <div className="space-y-0.5">{online.map(renderUser)}</div>
        </div>

        {offline.length > 0 && (
          <div>
            <div className="mb-1.5 px-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
              Offline — {offline.length}
            </div>
            <div className="space-y-0.5">{offline.map(renderUser)}</div>
          </div>
        )}
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden h-full lg:block">{body}</div>
      {isOpenMobile && (
        <div className="fixed inset-0 z-40 flex justify-end lg:hidden">
          <div className="fixed inset-0 bg-black/60 backdrop-blur-sm" onClick={onCloseMobile} />
          <div className="relative z-10 h-full">{body}</div>
        </div>
      )}
    </>
  );
};
