import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Code2,
  CornerUpLeft,
  Download,
  File as FileIcon,
  Hash,
  Loader2,
  Menu,
  MessageSquareText,
  Paperclip,
  Search,
  SendHorizontal,
  Smile,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import type {
  Attachment,
  ChatMessage,
  CodeSnippet,
  LocalIdentity,
  Room,
  UserProfile,
} from '../types.ts';
import {
  formatBytes,
  formatDateDivider,
  getInitials,
  isInlineImage,
  isSameDay,
} from '../utils/format.ts';
import { CodeSnippetModal } from './CodeSnippetModal.tsx';
import { EmojiGifPicker } from './EmojiGifPicker.tsx';
import { MessageItem } from './MessageItem.tsx';

interface ChatAreaProps {
  room: Room | null;
  dmPeer?: UserProfile;
  messages: ChatMessage[];
  users: UserProfile[];
  loadingHistory: boolean;
  currentUser: LocalIdentity;
  typingUsers: string[];
  onlineCount: number;
  onOpenLeftSidebar: () => void;
  onOpenRightSidebar: () => void;
  onSendMessage: (
    content: string,
    attachments?: Attachment[],
    replyToId?: string | null,
    snippet?: CodeSnippet | null
  ) => Promise<void>;
  onEditMessage: (messageId: string, content: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onReactMessage: (messageId: string, emoji: string) => void;
  onTypingChange: (isTyping: boolean) => void;
}

export const ChatArea: React.FC<ChatAreaProps> = ({
  room,
  dmPeer,
  messages,
  users,
  loadingHistory,
  currentUser,
  typingUsers,
  onlineCount,
  onOpenLeftSidebar,
  onOpenRightSidebar,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onReactMessage,
  onTypingChange,
}) => {
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [pendingAttachments, setPendingAttachments] = useState<Attachment[]>([]);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [snippetModalOpen, setSnippetModalOpen] = useState(false);
  const [lightbox, setLightbox] = useState<{ url: string; title?: string } | null>(null);
  const [mention, setMention] = useState<{ start: number; query: string; index: number } | null>(
    null
  );

  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const gifInputRef = useRef<HTMLInputElement | null>(null);
  const dragCounterRef = useRef(0);
  const typingTimerRef = useRef<number | null>(null);
  const isTypingRef = useRef(false);
  const isComposingRef = useRef(false);

  // Reset room-transient UI when switching rooms
  useEffect(() => {
    setReplyTo(null);
    setSearchQuery('');
    setSearchOpen(false);
    setPickerOpen(false);
    setUploadError(null);
    setMention(null);
    inputRef.current?.focus();
  }, [room?.id]);

  // Cleanup typing timer on unmount
  useEffect(() => {
    return () => {
      if (typingTimerRef.current) {
        window.clearTimeout(typingTimerRef.current);
      }
    };
  }, []);

  // Global shortcuts: Ctrl+K search, Esc lightbox/picker
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        if (lightbox) setLightbox(null);
        else if (pickerOpen) setPickerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightbox, pickerOpen]);

  const filteredMessages = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        !m.deleted &&
        (m.content.toLowerCase().includes(q) ||
          m.authorName.toLowerCase().includes(q) ||
          m.attachments?.some((a) => a.name.toLowerCase().includes(q)) ||
          m.snippet?.title.toLowerCase().includes(q) ||
          m.snippet?.code.toLowerCase().includes(q))
    );
  }, [messages, searchQuery]);

  useEffect(() => {
    if (searchQuery.trim()) return;
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [filteredMessages.length, room?.id, searchQuery]);

  const stopTypingNow = () => {
    if (typingTimerRef.current) {
      window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    if (isTypingRef.current) {
      isTypingRef.current = false;
      onTypingChange(false);
    }
  };

  const handleTextChange = (value: string) => {
    setText(value);
    if (!value.trim()) {
      stopTypingNow();
      return;
    }
    if (!isTypingRef.current) {
      isTypingRef.current = true;
      onTypingChange(true);
    }
    if (typingTimerRef.current) {
      window.clearTimeout(typingTimerRef.current);
    }
    typingTimerRef.current = window.setTimeout(() => {
      isTypingRef.current = false;
      onTypingChange(false);
    }, 2200);
  };

  const mentionableUsers = useMemo(
    () => users.filter((u) => u.id !== 'system' && u.id !== currentUser.id),
    [users, currentUser.id]
  );

  const mentionMatches = useMemo(() => {
    if (!mention) return [];
    const q = mention.query.trim().toLowerCase();
    const tokens = q.split(/\s+/).filter(Boolean);
    const scoreOf = (name: string) => {
      const n = name.toLowerCase();
      if (tokens.every((t) => n.includes(t))) {
        if (n.startsWith(q)) return 0;
        if (new RegExp(`(^|\\s)${tokens[0]}`).test(n)) return 1;
        return 2;
      }
      // Fuzzy fallback: the query's letters appear in order anywhere in the name
      let at = 0;
      for (const ch of q.replace(/\s+/g, '')) {
        at = n.indexOf(ch, at);
        if (at === -1) return -1;
        at += 1;
      }
      return 3;
    };
    return mentionableUsers
      .map((u) => ({ u, score: scoreOf(u.name) }))
      .filter((m) => m.score >= 0)
      .sort((a, b) => a.score - b.score || a.u.name.localeCompare(b.u.name))
      .slice(0, 6)
      .map((m) => m.u);
  }, [mention, mentionableUsers]);

  // Close the mention popup when its matches vanish (e.g. the room's members changed)
  useEffect(() => {
    if (mention && mentionMatches.length === 0) setMention(null);
  }, [mention, mentionMatches]);

  const detectMention = (value: string, caret: number) => {
    const before = value.slice(0, caret);
    const match = /(^|\s)@([\p{L}\p{N}_ ][\p{L}\p{N}_ ]*)?$/iu.exec(before);
    if (!match) {
      setMention(null);
      return;
    }
    const query = match[2];
    // Typing the full name (spaces included) completes the mention and closes the popup
    const exact = mentionableUsers.some(
      (u) => u.name.toLowerCase() === query.trim().toLowerCase()
    );
    if (exact) {
      setMention(null);
      return;
    }
    const start = caret - query.length - 1;
    setMention((prev) =>
      prev && prev.start === start
        ? { ...prev, query, index: 0 }
        : { start, query, index: 0 }
    );
  };

  const renderMentionName = (name: string) => {
    if (!mention) return name;
    const tokens = mention.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return name;
    const lower = name.toLowerCase();
    const marks = new Array<boolean>(name.length).fill(false);
    let from = 0;
    for (const t of tokens) {
      const idx = lower.indexOf(t, from);
      if (idx >= 0) {
        for (let i = idx; i < idx + t.length; i++) marks[i] = true;
        from = idx + t.length;
      }
    }
    if (!marks.some(Boolean)) {
      // Fuzzy match: mark the query's letters in order through the name
      let at = 0;
      for (const ch of mention.query.trim().toLowerCase().replace(/\s+/g, '')) {
        at = lower.indexOf(ch, at);
        if (at === -1) break;
        marks[at] = true;
        at += 1;
      }
    }
    const parts: React.ReactNode[] = [];
    let chunk = '';
    for (let i = 0; i < name.length; i++) {
      if (marks[i] === marks[i - 1] && i > 0) {
        chunk += name[i];
      } else {
        if (chunk) {
          parts.push(
            marks[i - 1] ? (
              <span key={parts.length} className="font-semibold text-indigo-300">
                {chunk}
              </span>
            ) : (
              <span key={parts.length}>{chunk}</span>
            )
          );
        }
        chunk = name[i];
      }
    }
    if (chunk) {
      parts.push(
        marks[name.length - 1] ? (
          <span key={parts.length} className="font-semibold text-indigo-300">
            {chunk}
          </span>
        ) : (
          <span key={parts.length}>{chunk}</span>
        )
      );
    }
    return parts;
  };

  const applyMention = (name: string) => {
    if (!mention) return;
    const el = inputRef.current;
    const caret = el ? el.selectionStart ?? text.length : text.length;
    const inserted = `@${name} `;
    const next = text.slice(0, mention.start) + inserted + text.slice(caret);
    const nextCaret = mention.start + inserted.length;
    handleTextChange(next);
    setMention(null);
    requestAnimationFrame(() => {
      if (el) {
        el.focus();
        el.setSelectionRange(nextCaret, nextCaret);
      }
    });
  };

  const uploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList).slice(0, 8);
    if (files.length === 0) return;

    setUploadError(null);
    setUploadingCount((c) => c + files.length);

    for (const file of files) {
      try {
        const res = await fetch('/api/upload', {
          method: 'POST',
          headers: {
            'Content-Type': file.type || 'application/octet-stream',
            'X-File-Name': encodeURIComponent(file.name || 'pasted-file'),
            'X-Session-Token': currentUser.sessionToken,
          },
          body: file,
        });
        const data = (await res.json()) as {
          ok: boolean;
          attachment?: Attachment;
          error?: string;
        };
        if (!res.ok || !data.ok || !data.attachment) {
          setUploadError(data.error || `Failed to upload ${file.name}`);
        } else {
          setPendingAttachments((prev) => [...prev, data.attachment!].slice(0, 8));
        }
      } catch {
        setUploadError(`Could not upload ${file.name}.`);
      } finally {
        setUploadingCount((c) => Math.max(0, c - 1));
      }
    }
    inputRef.current?.focus();
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const files: File[] = [];

    for (const item of items) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) {
          // Give pasted screenshots/GIFs a clean filename with extension if missing
          let fileToUpload = f;
          if (!f.name || f.name === 'image.png' || !f.name.includes('.')) {
            const ext = f.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
            fileToUpload = new File([f], `pasted-${Date.now()}.${ext}`, { type: f.type });
          }
          files.push(fileToUpload);
        }
      }
    }

    if (files.length > 0) {
      e.preventDefault();
      void uploadFiles(files);
    }
  };

  const handleSend = async () => {
    const trimmed = text.trim();
    if ((!trimmed && pendingAttachments.length === 0) || !room || uploadingCount > 0) return;

    const toSendAttachments = [...pendingAttachments];
    const targetReply = replyTo?.id ?? null;

    setText('');
    setPendingAttachments([]);
    setReplyTo(null);
    setPickerOpen(false);
    setUploadError(null);
    setMention(null);
    stopTypingNow();
    if (inputRef.current) {
      inputRef.current.style.height = 'auto';
    }
    await onSendMessage(trimmed, toSendAttachments, targetReply);
  };

  const handleSendGifUrl = async (url: string) => {
    if (!room) return;
    setPickerOpen(false);
    await onSendMessage(url, [], replyTo?.id ?? null);
    setReplyTo(null);
  };

  const roomTitle =
    room?.type === 'dm' ? dmPeer?.name ?? 'Direct Message' : room?.name ?? 'general';

  const typingText =
    typingUsers.length === 1
      ? `${typingUsers[0]} is typing...`
      : typingUsers.length === 2
        ? `${typingUsers[0]} and ${typingUsers[1]} are typing...`
        : typingUsers.length > 2
          ? `${typingUsers.length} people are typing...`
          : '';

  return (
    <main
      className="relative flex min-w-0 flex-1 flex-col bg-[#1b1c20]"
      onDragEnter={(e) => {
        if (!e.dataTransfer?.types.includes('Files')) return;
        e.preventDefault();
        dragCounterRef.current += 1;
        setIsDragging(true);
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer?.types.includes('Files')) return;
        e.preventDefault();
      }}
      onDragLeave={(e) => {
        if (!e.dataTransfer?.types.includes('Files')) return;
        e.preventDefault();
        dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
        if (dragCounterRef.current === 0) {
          setIsDragging(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        dragCounterRef.current = 0;
        setIsDragging(false);
        if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
          void uploadFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Drag-and-drop overlay */}
      {isDragging && (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-indigo-950/60 p-6 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-indigo-400 bg-[#15161b]/95 px-10 py-8 text-center shadow-2xl">
            <UploadCloud className="h-10 w-10 text-indigo-400" />
            <div className="text-base font-semibold text-zinc-100">
              Drop files, images, or GIFs to upload
            </div>
            <div className="text-xs text-zinc-400">Up to 25 MB per file</div>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-800/90 bg-[#18191d] px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenLeftSidebar}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 md:hidden"
            title="Open channels"
          >
            <Menu className="h-5 w-5" />
          </button>

          {room?.type === 'dm' ? (
            <div
              className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
              style={{ backgroundColor: dmPeer?.color ?? '#6366f1' }}
            >
              {getInitials(roomTitle)}
              <span
                className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[#18191d] ${
                  dmPeer?.online ? 'bg-emerald-400' : 'bg-zinc-600'
                }`}
              />
            </div>
          ) : (
            <Hash className="h-5 w-5 shrink-0 text-zinc-400" />
          )}

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-sm font-semibold text-zinc-100">{roomTitle}</h2>
              {room?.topic && room.type === 'channel' && (
                <span className="hidden truncate border-l border-zinc-700 pl-2 text-xs text-zinc-400 sm:inline">
                  {room.topic}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {searchOpen ? (
            <div className="flex items-center gap-1 rounded-lg border border-zinc-700 bg-[#111215] px-2.5 py-1">
              <Search className="h-3.5 w-3.5 text-zinc-400" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search messages..."
                className="w-32 bg-transparent text-xs text-zinc-100 placeholder-zinc-500 outline-none sm:w-44"
              />
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchOpen(false);
                }}
                className="text-zinc-400 hover:text-zinc-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              title="Search messages (Ctrl+K)"
              className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
            >
              <Search className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenRightSidebar}
            title="Members"
            className="flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 lg:hidden"
          >
            <Users className="h-4 w-4" />
            <span>{onlineCount}</span>
          </button>
        </div>
      </header>

      {/* Messages */}
      <div ref={listRef} className="flex-1 overflow-y-auto py-4">
        {loadingHistory ? (
          <div className="flex h-full items-center justify-center text-sm text-zinc-500">
            Loading conversation...
          </div>
        ) : filteredMessages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center px-6 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-zinc-800/80 text-zinc-400">
              <MessageSquareText className="h-6 w-6" />
            </div>
            <p className="text-sm font-medium text-zinc-200">
              {searchQuery
                ? 'No messages match your search'
                : room?.type === 'dm'
                  ? `Start your conversation with ${roomTitle}`
                  : `Welcome to #${roomTitle}!`}
            </p>
            <p className="mt-1 max-w-sm text-xs text-zinc-500">
              {searchQuery
                ? 'Try a different keyword or clear the search filter.'
                : 'Send a message, drop an image or file, or press Win + . for emoji & GIFs.'}
            </p>
          </div>
        ) : (
          <div className="pb-2">
            {filteredMessages.map((msg, idx) => {
              const prev = idx > 0 ? filteredMessages[idx - 1] : null;
              const showDateDivider = !prev || !isSameDay(prev.createdAt, msg.createdAt);
              const compact =
                !showDateDivider &&
                !!prev &&
                prev.authorId === msg.authorId &&
                !msg.replyTo &&
                msg.createdAt - prev.createdAt < 5 * 60 * 1000;

              return (
                <React.Fragment key={msg.id}>
                  {showDateDivider && (
                    <div className="my-4 flex items-center gap-3 px-4">
                      <div className="h-px flex-1 bg-zinc-800" />
                      <span className="rounded-full border border-zinc-800 bg-[#18191d] px-3 py-0.5 text-[11px] font-medium text-zinc-400">
                        {formatDateDivider(msg.createdAt)}
                      </span>
                      <div className="h-px flex-1 bg-zinc-800" />
                    </div>
                  )}
                  <MessageItem
                    message={msg}
                    compact={compact}
                    isOwn={msg.authorId === currentUser.id}
                    canModerate={currentUser.isHost}
                    currentUserId={currentUser.id}
                    onReply={(m) => {
                      setReplyTo(m);
                      inputRef.current?.focus();
                    }}
                    onReact={onReactMessage}
                    onEdit={onEditMessage}
                    onDelete={onDeleteMessage}
                    onPreviewImage={(url, title) => setLightbox({ url, title })}
                  />
                </React.Fragment>
              );
            })}
          </div>
        )}
      </div>

      {/* Typing Indicator + Composer */}
      <div className="shrink-0 px-3 pb-3 sm:px-4 sm:pb-4">
        <div className="flex h-5 items-center justify-between px-1 text-xs">
          <span className="text-zinc-400">
            {typingText && <span className="animate-pulse">{typingText}</span>}
          </span>
          {uploadError && <span className="text-rose-400">{uploadError}</span>}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files) void uploadFiles(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={gifInputRef}
          type="file"
          accept=".gif,image/gif"
          className="hidden"
          onChange={(e) => {
            if (e.target.files) {
              void uploadFiles(e.target.files);
              setPickerOpen(false);
            }
            e.target.value = '';
          }}
        />

        <div className="rounded-2xl border border-zinc-700/80 bg-[#141519] shadow-lg focus-within:border-indigo-500/70">
          {replyTo && (
            <div className="flex items-center justify-between gap-2 border-b border-zinc-800 px-3.5 py-2 text-xs text-zinc-400">
              <div className="flex min-w-0 items-center gap-2">
                <CornerUpLeft className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
                <span className="shrink-0">
                  Replying to <strong className="text-zinc-200">{replyTo.authorName}</strong>
                </span>
                <span className="truncate text-zinc-500">
                  {replyTo.content || '[attachment]'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="rounded p-0.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Pending attachments strip */}
          {(pendingAttachments.length > 0 || uploadingCount > 0) && (
            <div className="flex flex-wrap items-center gap-2 border-b border-zinc-800 px-3.5 py-2.5">
              {pendingAttachments.map((att) => {
                const isImg = isInlineImage(att.mimeType, att.name);
                return (
                  <div
                    key={att.id}
                    className="group/pending relative flex items-center gap-2 rounded-xl border border-zinc-700/80 bg-[#1b1c22] p-1.5 pr-7"
                  >
                    {isImg ? (
                      <img
                        src={att.url}
                        alt={att.name}
                        className="h-12 w-12 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400">
                        <FileIcon className="h-4 w-4" />
                      </div>
                    )}
                    <div className="max-w-[140px]">
                      <div className="truncate text-xs font-medium text-zinc-200">{att.name}</div>
                      <div className="text-[10px] text-zinc-500">{formatBytes(att.size)}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingAttachments((prev) => prev.filter((p) => p.id !== att.id))
                      }
                      title="Remove attachment"
                      className="absolute right-1.5 top-1.5 rounded-md p-0.5 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
              {uploadingCount > 0 && (
                <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-[#1b1c22] px-3 py-2 text-xs text-zinc-400">
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
                  Uploading...
                </div>
              )}
            </div>
          )}

          <div className="relative flex items-end gap-1.5 p-2.5">
            {mention && mentionMatches.length > 0 && (
              <div className="absolute bottom-full left-2.5 z-30 mb-2 w-64 overflow-hidden rounded-xl border border-zinc-700/80 bg-[#1b1c22] shadow-xl">
                {mentionMatches.map((u, i) => (
                  <button
                    key={u.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyMention(u.name);
                    }}
                    onMouseEnter={() => setMention((prev) => (prev ? { ...prev, index: i } : prev))}
                    className={`flex w-full items-center gap-2 px-3 py-2 text-left text-sm ${
                      i === mention.index ? 'bg-indigo-600/25 text-zinc-100' : 'text-zinc-300'
                    }`}
                  >
                    <span
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                      style={{ backgroundColor: u.color }}
                    >
                      {getInitials(u.name)}
                    </span>
                    <span className="truncate">{renderMentionName(u.name)}</span>
                    {u.isBot && (
                      <span className="ml-auto shrink-0 rounded-md bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-medium text-violet-300">
                        AI
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Attach image, GIF, or file"
              className="rounded-xl p-2 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-200"
            >
              <Paperclip className="h-5 w-5" />
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setPickerOpen((v) => !v)}
                title="Emoji & GIF picker (or press Win + .)"
                className={`rounded-xl p-2 transition ${
                  pickerOpen
                    ? 'bg-indigo-600/20 text-indigo-300'
                    : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
                }`}
              >
                <Smile className="h-5 w-5" />
              </button>
              {pickerOpen && (
                <div className="absolute bottom-full left-0 z-30 mb-2">
                  <EmojiGifPicker
                    sessionToken={currentUser.sessionToken}
                    onSelectEmoji={(emoji) => {
                      handleTextChange(text + emoji);
                      inputRef.current?.focus();
                    }}
                    onSendGifUrl={(url) => void handleSendGifUrl(url)}
                    onUploadGifClick={() => gifInputRef.current?.click()}
                  />
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                setPickerOpen(false);
                setSnippetModalOpen(true);
              }}
              title="Share code snippet (Teams-style)"
              className="rounded-xl p-2 text-zinc-400 transition hover:bg-zinc-800 hover:text-indigo-300"
            >
              <Code2 className="h-5 w-5" />
            </button>

            <textarea
              ref={inputRef}
              rows={1}
              value={text}
              onCompositionStart={() => {
                isComposingRef.current = true;
              }}
              onCompositionEnd={() => {
                isComposingRef.current = false;
              }}
              onPaste={handlePaste}
              onChange={(e) => {
                handleTextChange(e.target.value);
                detectMention(e.target.value, e.target.selectionStart ?? e.target.value.length);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(e.target.scrollHeight, 150)}px`;
              }}
              onKeyDown={(e) => {
                if (mention && mentionMatches.length > 0) {
                  if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    setMention({
                      ...mention,
                      index: (mention.index + 1) % mentionMatches.length,
                    });
                    return;
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault();
                    setMention({
                      ...mention,
                      index:
                        (mention.index - 1 + mentionMatches.length) % mentionMatches.length,
                    });
                    return;
                  }
                  if (e.key === 'Enter' || e.key === 'Tab') {
                    e.preventDefault();
                    applyMention(mentionMatches[mention.index].name);
                    return;
                  }
                  if (e.key === 'Escape') {
                    e.preventDefault();
                    setMention(null);
                    return;
                  }
                }
                if (e.key === 'Enter' && !e.shiftKey && !isComposingRef.current) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={
                room?.type === 'dm' ? `Message ${roomTitle}` : `Message #${roomTitle}`
              }
              className="max-h-36 flex-1 resize-none bg-transparent py-1.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none"
            />

            <button
              type="button"
              onClick={() => void handleSend()}
              disabled={(!text.trim() && pendingAttachments.length === 0) || uploadingCount > 0}
              title="Send message (Enter)"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-600"
            >
              <SendHorizontal className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="mt-1 hidden justify-between px-1 text-[11px] text-zinc-600 sm:flex">
          <span>
            Drop files, <kbd className="font-mono text-zinc-500">Ctrl+V</kbd> paste images,{' '}
            <kbd className="font-mono text-zinc-500">Win + .</kbd> emoji/GIFs, or{' '}
            <kbd className="font-mono text-zinc-500">&lt;/&gt;</kbd> code snippets
          </span>
          <span>Enter to send · Shift+Enter for new line</span>
        </div>
      </div>

      {snippetModalOpen && (
        <CodeSnippetModal
          onSend={async (snippet, caption) => {
            const targetReply = replyTo?.id ?? null;
            setReplyTo(null);
            await onSendMessage(caption, [], targetReply, snippet);
          }}
          onClose={() => setSnippetModalOpen(false)}
        />
      )}

      {/* Image / GIF Lightbox */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
          onClick={() => setLightbox(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-[90vw]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between gap-4 text-xs text-zinc-300">
              <span className="truncate font-medium">{lightbox.title || 'Preview'}</span>
              <div className="flex items-center gap-2">
                <a
                  href={lightbox.url}
                  download={lightbox.title || 'media'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-zinc-800 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  className="rounded-lg bg-zinc-800 p-1.5 text-zinc-300 hover:bg-zinc-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
            <img
              src={lightbox.url}
              alt={lightbox.title || 'Media preview'}
              className="max-h-[82vh] max-w-[88vw] rounded-xl border border-zinc-800 object-contain shadow-2xl"
            />
          </div>
        </div>
      )}
    </main>
  );
};
