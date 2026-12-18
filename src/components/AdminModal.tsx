import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  ExternalLink,
  File as FileIcon,
  FolderOpen,
  Hash,
  KeyRound,
  MessageSquare,
  Pencil,
  RefreshCw,
  Shield,
  Trash2,
  Unlock,
  Users,
  UserX,
  X,
} from 'lucide-react';
import type { AdminOverview, AiBotConfig, Room, UserProfile } from '../types.ts';
import { AVATAR_COLORS, formatBytes, getInitials } from '../utils/format.ts';

interface AdminModalProps {
  sessionToken: string;
  currentUserId: string;
  users: UserProfile[];
  onSetPasscode: (
    passcode: string | null
  ) => Promise<{ ok: boolean; passcode: string | null; error?: string }>;
  onKickUser: (userId: string, userName: string) => void;
  onTransferHost: (userId: string) => Promise<string | null>;
  onEditRoom: (room: Room) => void;
  onPurgeChannel: (roomId: string) => Promise<string | null>;
  onClose: () => void;
}

export const AdminModal: React.FC<AdminModalProps> = ({
  sessionToken,
  currentUserId,
  users,
  onSetPasscode,
  onKickUser,
  onTransferHost,
  onEditRoom,
  onPurgeChannel,
  onClose,
}) => {
  const [tab, setTab] = useState<'security' | 'members' | 'channels' | 'uploads' | 'ai'>('security');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [passcodeInput, setPasscodeInput] = useState('');
  const [passcodeMsg, setPasscodeMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [bots, setBots] = useState<AiBotConfig[]>([]);
  const [botMsg, setBotMsg] = useState<string | null>(null);
  const [botName, setBotName] = useState('');
  const [botProvider, setBotProvider] = useState<'ollama' | 'openai'>('ollama');
  const [botBaseUrl, setBotBaseUrl] = useState('');
  const [botModel, setBotModel] = useState('');
  const [botColor, setBotColor] = useState(AVATAR_COLORS[1]);
  const [botApiKey, setBotApiKey] = useState('');
  const [editingBotId, setEditingBotId] = useState<string | null>(null);
  const [editProvider, setEditProvider] = useState<'ollama' | 'openai'>('ollama');
  const [editBaseUrl, setEditBaseUrl] = useState('');
  const [editModel, setEditModel] = useState('');
  const [editColor, setEditColor] = useState(AVATAR_COLORS[1]);
  const [editApiKey, setEditApiKey] = useState('');
  const [clearApiKey, setClearApiKey] = useState(false);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/overview', {
        headers: { 'x-session-token': sessionToken },
      });
      const data = (await res.json()) as AdminOverview & { error?: string };
      if (!res.ok) {
        setError(data.error || 'Could not load admin dashboard.');
      } else {
        setOverview(data);
        setPasscodeInput(data.passcode ?? '');
      }
    } catch {
      setError('Failed to connect to server.');
    } finally {
      setLoading(false);
    }
  }, [sessionToken]);

  useEffect(() => {
    void fetchOverview();
  }, [fetchOverview]);

  const fetchBots = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/bots', {
        headers: { 'x-session-token': sessionToken },
      });
      const data = (await res.json()) as { bots?: AiBotConfig[] };
      setBots(data.bots ?? []);
    } catch {
      setBots([]);
    }
  }, [sessionToken]);

  useEffect(() => {
    void fetchBots();
  }, [fetchBots]);

  const handleAddBot = async (e: React.FormEvent) => {
    e.preventDefault();
    setBotMsg(null);
    try {
      const res = await fetch('/api/admin/bots', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-session-token': sessionToken },
        body: JSON.stringify({
          name: botName.trim(),
          provider: botProvider,
          baseUrl: botBaseUrl.trim(),
          model: botModel.trim(),
          color: botColor,
          apiKey: botApiKey.trim(),
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setBotMsg(data.error || 'Could not add bot.');
        return;
      }
      setBotMsg(`Bot "${botName.trim()}" added. Ping it with @${botName.trim()}.`);
      setBotName('');
      setBotBaseUrl('');
      setBotModel('');
      setBotApiKey('');
      void fetchBots();
    } catch {
      setBotMsg('Failed to connect to server.');
    }
  };

  const handleRemoveBot = async (userId: string, name: string) => {
    if (!window.confirm(`Remove AI member "${name}"?`)) return;
    await fetch(`/api/admin/bots/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
      headers: { 'x-session-token': sessionToken },
    });
    if (editingBotId === userId) setEditingBotId(null);
    void fetchBots();
  };

  const startEditBot = (bot: AiBotConfig) => {
    setEditingBotId(bot.userId);
    setEditProvider(bot.provider);
    setEditBaseUrl(bot.baseUrl);
    setEditModel(bot.model);
    setEditColor(bot.color);
    setEditApiKey('');
    setClearApiKey(false);
    setBotMsg(null);
  };

  const handleSaveBot = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBotId) return;
    setBotMsg(null);
    const payload: Record<string, string> = {
      provider: editProvider,
      baseUrl: editBaseUrl.trim(),
      model: editModel.trim(),
      color: editColor,
    };
    if (clearApiKey) payload.apiKey = '';
    else if (editApiKey.trim()) payload.apiKey = editApiKey.trim();
    try {
      const res = await fetch(`/api/admin/bots/${encodeURIComponent(editingBotId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'x-session-token': sessionToken },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setBotMsg(data.error || 'Could not update bot.');
        return;
      }
      setBotMsg('AI member updated.');
      setEditingBotId(null);
      void fetchBots();
    } catch {
      setBotMsg('Failed to connect to server.');
    }
  };

  const renderColorChoices = (value: string, onChange: (color: string) => void) => (
    <div className="flex flex-wrap gap-1.5">
      {AVATAR_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          aria-label={`Select color ${c}`}
          onClick={() => onChange(c)}
          className={`h-6 w-6 rounded-full ring-2 ring-offset-2 ring-offset-[#111215] ${
            value.toLowerCase() === c.toLowerCase() ? 'ring-zinc-100' : 'ring-transparent'
          }`}
          style={{ backgroundColor: c }}
        />
      ))}
    </div>
  );

  const handleSavePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasscodeMsg(null);
    const res = await onSetPasscode(passcodeInput.trim() || null);
    if (res.ok) {
      setPasscodeMsg(res.passcode ? 'Passcode updated.' : 'Passcode removed.');
      void fetchOverview();
    } else {
      setPasscodeMsg(res.error || 'Could not update passcode.');
    }
  };

  const handleDeleteUpload = async (filename: string) => {
    if (!window.confirm(`Delete uploaded file "${filename}" permanently?`)) return;
    const res = await fetch(`/api/admin/uploads/${encodeURIComponent(filename)}`, {
      method: 'DELETE',
      headers: { 'x-session-token': sessionToken },
    });
    if (res.ok) {
      void fetchOverview();
    }
  };

  const handleCopyKey = async () => {
    if (!overview?.hostRecoveryKey) return;
    try {
      await navigator.clipboard.writeText(overview.hostRecoveryKey);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const realUsers = users.filter((u) => u.id !== 'system');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#18191d] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-500/30 bg-amber-500/15 text-amber-400">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-zinc-100">Host Admin Portal</h2>
              <p className="text-xs text-zinc-400">
                Manage passcode, members, channels, and local uploads
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void fetchOverview()}
              title="Refresh data"
              className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Stat Strip */}
        {overview && (
          <div className="grid grid-cols-2 gap-3 border-b border-zinc-800 bg-[#141519] px-6 py-3.5 sm:grid-cols-4">
            <div className="rounded-xl border border-zinc-800/90 bg-[#18191d] px-3 py-2">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <Users className="h-3.5 w-3.5 text-emerald-400" />
                Members
              </div>
              <div className="mt-1 text-base font-semibold text-zinc-100">
                {overview.stats.onlineUsers}{' '}
                <span className="text-xs font-normal text-zinc-500">
                  / {overview.stats.totalUsers} total
                </span>
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800/90 bg-[#18191d] px-3 py-2">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <Hash className="h-3.5 w-3.5 text-indigo-400" />
                Channels
              </div>
              <div className="mt-1 text-base font-semibold text-zinc-100">
                {overview.stats.channels}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800/90 bg-[#18191d] px-3 py-2">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <MessageSquare className="h-3.5 w-3.5 text-sky-400" />
                Messages
              </div>
              <div className="mt-1 text-base font-semibold text-zinc-100">
                {overview.stats.totalMessages}
              </div>
            </div>
            <div className="rounded-xl border border-zinc-800/90 bg-[#18191d] px-3 py-2">
              <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
                <FolderOpen className="h-3.5 w-3.5 text-amber-400" />
                Uploads
              </div>
              <div className="mt-1 text-base font-semibold text-zinc-100">
                {overview.stats.uploadCount}{' '}
                <span className="text-xs font-normal text-zinc-500">
                  ({formatBytes(overview.stats.uploadBytes)})
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex gap-1 border-b border-zinc-800 px-6 pt-2.5">
          {(
            [
              { id: 'security', label: 'Security & Access' },
              { id: 'members', label: 'Members' },
              { id: 'channels', label: 'Channels' },
              { id: 'ai', label: 'AI Members' },
              {
                id: 'uploads',
                label: `Uploads (${overview?.stats.uploadCount ?? 0})`,
              },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-t-lg px-3.5 py-2 text-xs font-medium transition ${
                tab === t.id
                  ? 'border-b-2 border-amber-400 bg-zinc-800/60 text-zinc-100'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {error && (
            <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
              {error}
            </div>
          )}

          {!overview ? (
            <div className="py-12 text-center text-sm text-zinc-500">
              {loading ? 'Loading admin overview...' : 'No data available.'}
            </div>
          ) : tab === 'security' ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-zinc-800 bg-[#111215] p-4">
                <div className="mb-1.5 flex items-center gap-2 text-sm font-medium text-zinc-100">
                  <KeyRound className="h-4 w-4 text-amber-400" />
                  Server Join Passcode
                </div>
                <p className="mb-3 text-xs text-zinc-400">
                  Require a PIN or passcode before new users on your Wi-Fi/LAN can enter chat.
                </p>
                <form onSubmit={handleSavePasscode} className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    maxLength={32}
                    value={passcodeInput}
                    onChange={(e) => setPasscodeInput(e.target.value)}
                    placeholder="Enter passcode (leave blank to disable)..."
                    className="min-w-[200px] flex-1 rounded-xl border border-zinc-700/80 bg-[#18191d] px-3.5 py-2 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-indigo-500"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-500"
                  >
                    Save Passcode
                  </button>
                  {overview.passcode && (
                    <button
                      type="button"
                      onClick={() => {
                        setPasscodeInput('');
                        void onSetPasscode(null).then(() => {
                          setPasscodeMsg('Passcode removed.');
                          void fetchOverview();
                        });
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs text-zinc-200 hover:bg-zinc-700"
                    >
                      <Unlock className="h-3.5 w-3.5" />
                      Turn Off
                    </button>
                  )}
                </form>
                {passcodeMsg && <p className="mt-2 text-xs text-emerald-400">{passcodeMsg}</p>}
              </div>

              <div className="rounded-xl border border-zinc-800 bg-[#111215] p-4">
                <div className="mb-1.5 flex items-center gap-2 text-sm font-medium text-zinc-100">
                  <Crown className="h-4 w-4 text-amber-400" />
                  Host Recovery Key
                </div>
                <p className="mb-3 text-xs text-zinc-400">
                  If you switch browsers or clear site data, open Profile Settings on any device and enter this key to reclaim Host privileges.
                </p>
                <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-[#18191d] px-3.5 py-2.5">
                  <code className="font-mono text-sm text-amber-300">{overview.hostRecoveryKey}</code>
                  <button
                    type="button"
                    onClick={() => void handleCopyKey()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-800 px-3 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
                  >
                    {copiedKey ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy Key
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          ) : tab === 'members' ? (
            <div className="space-y-5">
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Active Members ({realUsers.length})
                </h3>
                <div className="divide-y divide-zinc-800/80 rounded-xl border border-zinc-800 bg-[#111215]">
                  {realUsers.map((u) => {
                    const isSelf = u.id === currentUserId;
                    return (
                      <div key={u.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                        <div className="flex min-w-0 items-center gap-3">
                          <div
                            className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                            style={{ backgroundColor: u.color }}
                          >
                            {getInitials(u.name)}
                            <span
                              className={`absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full ring-2 ring-[#111215] ${
                                u.online ? 'bg-emerald-400' : 'bg-zinc-600'
                              }`}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 truncate text-sm font-medium text-zinc-100">
                              <span className="truncate">{u.name}</span>
                              {u.isHost && <Crown className="h-3.5 w-3.5 text-amber-400" />}
                              {u.isBot && (
                                <span className="rounded bg-violet-500/20 px-1 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-violet-300">
                                  AI
                                </span>
                              )}
                              {isSelf && <span className="text-xs text-zinc-500">(you)</span>}
                            </div>
                            <div className="text-[11px] text-zinc-500">
                              {u.isBot ? 'AI member' : u.online ? 'Online' : 'Offline'}
                            </div>
                          </div>
                        </div>

                        {!isSelf && !u.isBot && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                if (window.confirm(`Transfer Host privileges to ${u.name}?`)) {
                                  void onTransferHost(u.id).then((err) => {
                                    if (!err) onClose();
                                  });
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
                            >
                              <Crown className="h-3 w-3 text-amber-400" />
                              Make Host
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                onKickUser(u.id, u.name);
                                setTimeout(() => void fetchOverview(), 300);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-500/20"
                            >
                              <UserX className="h-3 w-3" />
                              Kick
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

            </div>
          ) : tab === 'ai' ? (
            <div className="space-y-4">
              <div className="rounded-xl border border-zinc-800 bg-[#111215] p-4">
                <div className="mb-1.5 text-sm font-medium text-zinc-100">AI Members</div>
                <p className="text-xs text-zinc-500">
                  Connect a local Ollama or OpenAI-compatible server (llama.cpp, LM Studio, vLLM).
                  Members appear in chat like people — ping them with <span className="text-zinc-300">@Name</span> in
                  any channel, or message them directly.
                </p>
                {botMsg && (
                  <div className="mt-3 rounded-lg border border-zinc-700 bg-zinc-800/60 px-3 py-2 text-xs text-zinc-300">
                    {botMsg}
                  </div>
                )}
                {bots.length > 0 && (
                  <div className="mt-3 divide-y divide-zinc-800/80 rounded-xl border border-zinc-800">
                    {bots.map((bot) => (
                      <div key={bot.userId} className="px-4 py-2.5">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <div
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
                                style={{ backgroundColor: bot.color }}
                              >
                                {bot.name.slice(0, 2).toUpperCase()}
                              </div>
                              <span className="text-sm font-medium text-zinc-100">{bot.name}</span>
                              <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-400">
                                {bot.provider} · {bot.model}
                              </span>
                              {bot.hasApiKey && (
                                <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-400">
                                  API key
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 truncate pl-9 text-xs text-zinc-500">{bot.baseUrl}</p>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                editingBotId === bot.userId ? setEditingBotId(null) : startEditBot(bot)
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleRemoveBot(bot.userId, bot.name)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-500/20"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              Remove
                            </button>
                          </div>
                        </div>
                        {editingBotId === bot.userId && (
                          <form onSubmit={handleSaveBot} className="mt-3 space-y-3 border-t border-zinc-800 pt-3">
                            <div className="grid grid-cols-2 gap-3">
                              <label className="block">
                                <span className="mb-1 block text-xs font-medium text-zinc-400">Provider</span>
                                <select
                                  value={editProvider}
                                  onChange={(e) => setEditProvider(e.target.value as 'ollama' | 'openai')}
                                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-amber-400/60"
                                >
                                  <option value="ollama">Ollama (/api/chat)</option>
                                  <option value="openai">OpenAI-compatible (/v1/chat/completions)</option>
                                </select>
                              </label>
                              <label className="block">
                                <span className="mb-1 block text-xs font-medium text-zinc-400">Model</span>
                                <input
                                  value={editModel}
                                  onChange={(e) => setEditModel(e.target.value)}
                                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-amber-400/60"
                                />
                              </label>
                              <label className="col-span-2 block">
                                <span className="mb-1 block text-xs font-medium text-zinc-400">Base URL</span>
                                <input
                                  value={editBaseUrl}
                                  onChange={(e) => setEditBaseUrl(e.target.value)}
                                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-amber-400/60"
                                />
                              </label>
                              <label className="col-span-2 block">
                                <span className="mb-1 block text-xs font-medium text-zinc-400">
                                  API key {bot.hasApiKey ? '(saved)' : '(optional)'}
                                </span>
                                <input
                                  type="password"
                                  value={editApiKey}
                                  onChange={(e) => setEditApiKey(e.target.value)}
                                  placeholder={bot.hasApiKey ? 'Leave blank to keep the current key' : 'Bearer token, if the server requires one'}
                                  autoComplete="off"
                                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-amber-400/60"
                                />
                              </label>
                            </div>
                            {bot.hasApiKey && (
                              <label className="flex items-center gap-2 text-xs text-zinc-400">
                                <input
                                  type="checkbox"
                                  checked={clearApiKey}
                                  onChange={(e) => setClearApiKey(e.target.checked)}
                                />
                                Remove saved API key
                              </label>
                            )}
                            <div>
                              <span className="mb-1.5 block text-xs font-medium text-zinc-400">Color</span>
                              {renderColorChoices(editColor, setEditColor)}
                            </div>
                            <button
                              type="submit"
                              disabled={!editBaseUrl.trim() || !editModel.trim()}
                              className="rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-zinc-900 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
                            >
                              Save changes
                            </button>
                          </form>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <form onSubmit={handleAddBot} className="rounded-xl border border-zinc-800 bg-[#111215] p-4">
                <div className="mb-3 text-sm font-medium text-zinc-100">Add AI member</div>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-zinc-400">Name</span>
                    <input
                      value={botName}
                      onChange={(e) => setBotName(e.target.value)}
                      placeholder="LlamaBot"
                      maxLength={32}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-amber-400/60"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-zinc-400">Provider</span>
                    <select
                      value={botProvider}
                      onChange={(e) => setBotProvider(e.target.value as 'ollama' | 'openai')}
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-amber-400/60"
                    >
                      <option value="ollama">Ollama (/api/chat)</option>
                      <option value="openai">OpenAI-compatible (/v1/chat/completions)</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-zinc-400">Base URL</span>
                    <input
                      value={botBaseUrl}
                      onChange={(e) => setBotBaseUrl(e.target.value)}
                      placeholder="http://192.168.1.50:11434"
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-amber-400/60"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-zinc-400">Model</span>
                    <input
                      value={botModel}
                      onChange={(e) => setBotModel(e.target.value)}
                      placeholder="llama3.2"
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-amber-400/60"
                    />
                  </label>
                  <label className="col-span-2 block">
                    <span className="mb-1 block text-xs font-medium text-zinc-400">API key (optional)</span>
                    <input
                      type="password"
                      value={botApiKey}
                      onChange={(e) => setBotApiKey(e.target.value)}
                      placeholder="Only if the server requires a bearer token"
                      autoComplete="off"
                      className="w-full rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-amber-400/60"
                    />
                  </label>
                </div>
                <div className="mt-3">
                  <span className="mb-1.5 block text-xs font-medium text-zinc-400">Color</span>
                  {renderColorChoices(botColor, setBotColor)}
                </div>
                <button
                  type="submit"
                  disabled={!botName.trim() || !botBaseUrl.trim() || !botModel.trim()}
                  className="mt-3 rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-zinc-900 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Add bot
                </button>
              </form>
            </div>
          ) : tab === 'channels' ? (
            <div className="divide-y divide-zinc-800/80 rounded-xl border border-zinc-800 bg-[#111215]">
              {overview.channels.map((ch) => (
                <div key={ch.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <Hash className="h-4 w-4 shrink-0 text-indigo-400" />
                      <span className="font-medium text-zinc-100">{ch.name}</span>
                      <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-400">
                        {ch.messageCount} msgs
                      </span>
                    </div>
                    {ch.topic && <p className="mt-0.5 truncate pl-6 text-xs text-zinc-500">{ch.topic}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onEditRoom(ch);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
                    >
                      <Pencil className="h-3 w-3" />
                      Edit
                    </button>
                    <button
                      type="button"
                      disabled={ch.messageCount === 0}
                      onClick={() => {
                        if (
                          window.confirm(
                            `Clear all ${ch.messageCount} messages in #${ch.name}? This cannot be undone.`
                          )
                        ) {
                          void onPurgeChannel(ch.id).then(() => {
                            void fetchOverview();
                          });
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-500/20 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <Trash2 className="h-3 w-3" />
                      Clear
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : overview.uploads.length === 0 ? (
            <div className="rounded-xl border border-zinc-800 bg-[#111215] px-4 py-10 text-center text-xs text-zinc-500">
              No uploaded files in <code className="text-zinc-400">data/uploads/</code>.
            </div>
          ) : (
            <div className="divide-y divide-zinc-800/80 rounded-xl border border-zinc-800 bg-[#111215]">
              {overview.uploads.map((f) => (
                <div key={f.filename} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-800 text-zinc-400">
                      <FileIcon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-sm text-zinc-200">{f.filename}</div>
                      <div className="text-[11px] text-zinc-500">
                        {formatBytes(f.size)} · {new Date(f.createdAt).toLocaleString()}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <a
                      href={f.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1 text-xs text-zinc-200 hover:bg-zinc-700"
                    >
                      <ExternalLink className="h-3 w-3" />
                      Open
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleDeleteUpload(f.filename)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-xs text-rose-300 hover:bg-rose-500/20"
                    >
                      <Trash2 className="h-3 w-3" />
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
