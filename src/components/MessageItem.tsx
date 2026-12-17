import React, { useState } from 'react';
import {
  Check,
  CornerUpLeft,
  Download,
  File as FileIcon,
  FileArchive,
  FileText,
  Pencil,
  SmilePlus,
  Trash2,
  X,
} from 'lucide-react';
import type { Attachment, ChatMessage } from '../types.ts';
import {
  formatBytes,
  formatTime,
  getInitials,
  isInlineAudio,
  isInlineImage,
  isInlineVideo,
  QUICK_REACTIONS,
} from '../utils/format.ts';
import { CodeSnippetCard } from './CodeSnippetCard.tsx';
import { RichText } from './RichText.tsx';

interface MessageItemProps {
  message: ChatMessage;
  compact: boolean;
  isOwn: boolean;
  isBot?: boolean;
  canModerate: boolean;
  currentUserId: string;
  onReply: (message: ChatMessage) => void;
  onReact: (messageId: string, emoji: string) => void;
  onEdit: (messageId: string, content: string) => Promise<void>;
  onDelete: (messageId: string) => Promise<void>;
  onPreviewImage: (url: string, title?: string) => void;
}

const AttachmentView: React.FC<{
  att: Attachment;
  onPreviewImage: (url: string, title?: string) => void;
}> = ({ att, onPreviewImage }) => {
  if (isInlineImage(att.mimeType, att.name)) {
    return (
      <div className="group/att relative inline-block overflow-hidden rounded-xl border border-zinc-800 bg-[#111215]">
        <button
          type="button"
          onClick={() => onPreviewImage(att.url, att.name)}
          className="block text-left focus:outline-none"
        >
          <img
            src={att.url}
            alt={att.name}
            loading="lazy"
            className="max-h-72 max-w-xs sm:max-w-sm object-contain transition group-hover/att:brightness-95"
          />
        </button>
        <a
          href={att.url}
          download={att.name}
          title={`Download ${att.name}`}
          className="absolute right-2 top-2 hidden rounded-lg bg-black/70 p-1.5 text-zinc-200 backdrop-blur-sm hover:bg-black/90 group-hover/att:inline-flex"
        >
          <Download className="h-3.5 w-3.5" />
        </a>
      </div>
    );
  }

  if (isInlineVideo(att.mimeType, att.name)) {
    return (
      <div className="max-w-sm overflow-hidden rounded-xl border border-zinc-800 bg-[#111215]">
        <video src={att.url} controls className="max-h-72 w-full" />
        <div className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs text-zinc-400">
          <span className="truncate">{att.name}</span>
          <span className="shrink-0">{formatBytes(att.size)}</span>
        </div>
      </div>
    );
  }

  if (isInlineAudio(att.mimeType, att.name)) {
    return (
      <div className="max-w-sm rounded-xl border border-zinc-800 bg-[#111215] p-2.5">
        <div className="mb-1.5 flex items-center justify-between gap-2 text-xs text-zinc-300">
          <span className="truncate font-medium">{att.name}</span>
          <span className="shrink-0 text-zinc-500">{formatBytes(att.size)}</span>
        </div>
        <audio src={att.url} controls className="h-9 w-full" />
      </div>
    );
  }

  const isArchive = /\.(zip|rar|7z|tar|gz)$/i.test(att.name);
  const isText = /\.(txt|md|pdf|csv|json|ts|tsx|js|py|doc|docx)$/i.test(att.name);
  const Icon = isArchive ? FileArchive : isText ? FileText : FileIcon;

  return (
    <a
      href={att.url}
      download={att.name}
      className="flex max-w-sm items-center gap-3 rounded-xl border border-zinc-800 bg-[#14151a] px-3.5 py-2.5 transition hover:border-indigo-500/50 hover:bg-[#181920]"
    >
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400">
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm font-medium text-zinc-200">{att.name}</div>
        <div className="text-[11px] text-zinc-500">{formatBytes(att.size)}</div>
      </div>
      <Download className="h-4 w-4 shrink-0 text-zinc-400" />
    </a>
  );
};

export const MessageItem: React.FC<MessageItemProps> = ({
  message,
  compact,
  isOwn,
  isBot = false,
  canModerate,
  currentUserId,
  onReply,
  onReact,
  onEdit,
  onDelete,
  onPreviewImage,
}) => {
  const [showPicker, setShowPicker] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);

  const handleSaveEdit = async () => {
    const trimmed = draft.trim();
    if (!trimmed || trimmed === message.content) {
      setEditing(false);
      setDraft(message.content);
      return;
    }
    await onEdit(message.id, trimmed);
    setEditing(false);
  };

  return (
    <div
      className={`group relative flex gap-3 px-4 py-1 transition hover:bg-zinc-800/35 ${
        compact ? 'mt-0.5' : 'mt-3 pt-1.5'
      }`}
      onMouseLeave={() => setShowPicker(false)}
    >
      {compact ? (
        <div className="w-10 shrink-0 select-none pt-0.5 text-right text-[10px] text-zinc-600 opacity-0 group-hover:opacity-100">
          {formatTime(message.createdAt)}
        </div>
      ) : (
        <div
          className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white shadow-sm"
          style={{ backgroundColor: message.authorColor }}
        >
          {getInitials(message.authorName)}
        </div>
      )}

      <div className="min-w-0 flex-1">
        {message.replyTo && (
          <div className="mb-1 flex items-center gap-2 rounded-md border-l-2 border-indigo-500/70 bg-zinc-800/40 px-2.5 py-1 text-xs text-zinc-400">
            <CornerUpLeft className="h-3 w-3 shrink-0 text-indigo-400" />
            <span className="font-semibold text-zinc-300">{message.replyTo.authorName}</span>
            <span className="truncate text-zinc-400">{message.replyTo.content}</span>
          </div>
        )}

        {!compact && (
          <div className="mb-0.5 flex items-baseline gap-2">
            <span className="text-sm font-semibold text-zinc-100">{message.authorName}</span>
            {message.authorId === 'system' && (
              <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-indigo-300">
                Bot
              </span>
            )}
            {isBot && message.authorId !== 'system' && (
              <span className="rounded bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-violet-300">
                AI
              </span>
            )}
            <span className="text-[11px] text-zinc-500">{formatTime(message.createdAt)}</span>
          </div>
        )}

        {message.deleted ? (
          <p className="text-sm italic text-zinc-500">Message deleted</p>
        ) : editing ? (
          <div className="mt-1 space-y-1.5">
            <textarea
              rows={2}
              autoFocus
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSaveEdit();
                } else if (e.key === 'Escape') {
                  setEditing(false);
                  setDraft(message.content);
                }
              }}
              className="w-full resize-none rounded-lg border border-indigo-500/70 bg-[#111215] px-3 py-2 text-sm text-zinc-100 outline-none"
            />
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => void handleSaveEdit()}
                className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2.5 py-1 font-medium text-white hover:bg-indigo-500"
              >
                <Check className="h-3 w-3" /> Save
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setDraft(message.content);
                }}
                className="inline-flex items-center gap-1 rounded-md bg-zinc-800 px-2.5 py-1 text-zinc-300 hover:bg-zinc-700"
              >
                <X className="h-3 w-3" /> Cancel
              </button>
              <span className="text-zinc-500">Enter to save · Esc to cancel</span>
            </div>
          </div>
        ) : (
          <div className="relative space-y-2">
            {message.content && (
              <div>
                <RichText text={message.content} onPreviewImage={onPreviewImage} />
                {message.editedAt && (
                  <span className="mt-0.5 inline-block text-[10px] text-zinc-500">(edited)</span>
                )}
              </div>
            )}

            {message.snippet && (
              <CodeSnippetCard
                title={message.snippet.title}
                language={message.snippet.language}
                code={message.snippet.code}
              />
            )}

            {message.attachments && message.attachments.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {message.attachments.map((att) => (
                  <AttachmentView
                    key={att.id}
                    att={att}
                    onPreviewImage={onPreviewImage}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {!message.deleted && message.reactions.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {message.reactions.map((r) => {
              const reacted = r.userIds.includes(currentUserId);
              return (
                <button
                  key={r.emoji}
                  type="button"
                  onClick={() => onReact(message.id, r.emoji)}
                  title={r.userNames.join(', ')}
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs transition ${
                    reacted
                      ? 'border-indigo-500/60 bg-indigo-500/20 text-indigo-200'
                      : 'border-zinc-700/80 bg-zinc-800/70 text-zinc-300 hover:border-zinc-600 hover:bg-zinc-800'
                  }`}
                >
                  <span>{r.emoji}</span>
                  <span className="font-medium">{r.userIds.length}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {!message.deleted && !editing && (
        <div className="absolute -top-3 right-4 hidden items-center gap-0.5 rounded-lg border border-zinc-700/80 bg-[#1a1b20] p-0.5 shadow-lg group-hover:flex">
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowPicker((v) => !v)}
              title="Add reaction"
              className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <SmilePlus className="h-3.5 w-3.5" />
            </button>
            {showPicker && (
              <div className="absolute right-0 top-full z-20 mt-1 flex gap-1 rounded-xl border border-zinc-700 bg-[#1e1f25] p-1.5 shadow-xl">
                {QUICK_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      onReact(message.id, emoji);
                      setShowPicker(false);
                    }}
                    className="rounded-lg p-1 text-base transition hover:scale-110 hover:bg-zinc-800"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => onReply(message)}
            title="Reply"
            className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            <CornerUpLeft className="h-3.5 w-3.5" />
          </button>
          {isOwn && message.content && (
            <button
              type="button"
              onClick={() => {
                setDraft(message.content);
                setEditing(true);
              }}
              title="Edit"
              className="rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          )}
          {(isOwn || canModerate) && (
            <button
              type="button"
              onClick={() => void onDelete(message.id)}
              title={canModerate && !isOwn ? 'Delete (Host)' : 'Delete'}
              className="rounded-md p-1.5 text-zinc-400 hover:bg-rose-500/20 hover:text-rose-400"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}
    </div>
  );
};
