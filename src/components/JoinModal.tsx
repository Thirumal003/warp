import React, { useEffect, useState } from 'react';
import { Crown, KeyRound, MessageSquare, Sparkles } from 'lucide-react';
import type { ServerInfo } from '../types.ts';
import { AVATAR_COLORS, getInitials } from '../utils/format.ts';

interface JoinModalProps {
  initialName?: string;
  initialColor?: string;
  initialPasscode?: string;
  forcePasscodeField?: boolean;
  errorMessage?: string | null;
  submitting?: boolean;
  isCurrentHost?: boolean;
  onSubmit: (name: string, color: string, passcode: string) => void;
  onClaimHost?: (hostKey: string) => Promise<string | null>;
  onCancel?: () => void;
  isEditing?: boolean;
}

export const JoinModal: React.FC<JoinModalProps> = ({
  initialName = '',
  initialColor = AVATAR_COLORS[0],
  initialPasscode = '',
  forcePasscodeField = false,
  errorMessage = null,
  submitting = false,
  isCurrentHost = false,
  onSubmit,
  onClaimHost,
  onCancel,
  isEditing = false,
}) => {
  const [name, setName] = useState(initialName);
  const [color, setColor] = useState(initialColor);
  const [passcode, setPasscode] = useState(initialPasscode);
  const [serverRequiresCode, setServerRequiresCode] = useState(forcePasscodeField);
  const [hostKey, setHostKey] = useState('');
  const [claimMsg, setClaimMsg] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);

  useEffect(() => {
    if (isEditing) return;
    fetch('/api/info')
      .then((r) => r.json())
      .then((info: ServerInfo) => {
        if (info.passcodeRequired) {
          setServerRequiresCode(true);
        }
      })
      .catch(() => {});
  }, [isEditing]);

  useEffect(() => {
    if (forcePasscodeField) setServerRequiresCode(true);
  }, [forcePasscodeField]);

  const showPasscodeField = !isEditing && (serverRequiresCode || Boolean(initialPasscode));

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || submitting) return;
    onSubmit(trimmed, color, passcode.trim());
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-[#18191d] p-6 shadow-2xl">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-indigo-500/30 bg-indigo-500/15 text-indigo-400">
            <MessageSquare className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-zinc-100">
              {isEditing ? 'Edit your profile' : 'Join PulseChat'}
            </h1>
            <p className="text-xs text-zinc-400">
              {isEditing
                ? 'Update your display name or avatar color'
                : 'Pick a name so others on your local network know who you are'}
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center gap-4 rounded-xl border border-zinc-800/80 bg-[#111215] p-3.5">
            <div
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white shadow-inner transition-colors"
              style={{ backgroundColor: color }}
            >
              {getInitials(name || 'You')}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium text-zinc-100">
                {name.trim() || 'Your Name'}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-emerald-400">
                <span className="h-2 w-2 rounded-full bg-emerald-400" />
                Online on local chat
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="display-name" className="mb-1.5 block text-xs font-medium text-zinc-300">
              Display Name
            </label>
            <input
              id="display-name"
              type="text"
              maxLength={28}
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Alex, Sam, Maya..."
              className="w-full rounded-xl border border-zinc-700/80 bg-[#111215] px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          {showPasscodeField && (
            <div>
              <label htmlFor="join-passcode" className="mb-1.5 block text-xs font-medium text-zinc-300">
                Server Passcode
              </label>
              <div className="relative">
                <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  id="join-passcode"
                  type="password"
                  maxLength={32}
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  placeholder="Enter passcode from the host"
                  className="w-full rounded-xl border border-zinc-700/80 bg-[#111215] py-2.5 pl-9 pr-3.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                />
              </div>
            </div>
          )}

          <div>
            <label className="mb-2 block text-xs font-medium text-zinc-300">Avatar Color</label>
            <div className="flex flex-wrap gap-2.5">
              {AVATAR_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  aria-label={`Select color ${c}`}
                  className={`h-8 w-8 rounded-full transition-transform ${
                    color === c
                      ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[#18191d]'
                      : 'opacity-80 hover:scale-105 hover:opacity-100'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          {errorMessage && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300">
              {errorMessage}
            </div>
          )}

          {isEditing && !isCurrentHost && onClaimHost && (
            <div className="rounded-xl border border-zinc-800 bg-[#111215] p-3">
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                <Crown className="h-3.5 w-3.5 text-amber-400" />
                Reclaim Host Role
              </div>
              <div className="flex gap-2">
                <input
                  type="password"
                  value={hostKey}
                  onChange={(e) => setHostKey(e.target.value)}
                  placeholder="Enter Host Key from server terminal..."
                  className="min-w-0 flex-1 rounded-lg border border-zinc-700/80 bg-[#18191d] px-2.5 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-amber-500"
                />
                <button
                  type="button"
                  disabled={!hostKey.trim() || claiming}
                  onClick={() => {
                    setClaiming(true);
                    setClaimMsg(null);
                    void onClaimHost(hostKey.trim()).then((err) => {
                      setClaiming(false);
                      if (err) setClaimMsg(err);
                      else {
                        setHostKey('');
                        onCancel?.();
                      }
                    });
                  }}
                  className="rounded-lg bg-amber-500/20 px-3 py-1.5 text-xs font-medium text-amber-300 hover:bg-amber-500/30 disabled:opacity-40"
                >
                  Claim
                </button>
              </div>
              {claimMsg && <p className="mt-1.5 text-xs text-rose-400">{claimMsg}</p>}
            </div>
          )}

          <div className="flex items-center justify-end gap-2.5 pt-1">
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="rounded-xl px-4 py-2 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
              >
                Cancel
              </button>
            )}
            <button
              type="submit"
              disabled={!name.trim() || submitting || (serverRequiresCode && !passcode.trim())}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white shadow-lg shadow-indigo-600/20 transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-45"
            >
              <Sparkles className="h-4 w-4" />
              {submitting ? 'Joining...' : isEditing ? 'Save Profile' : 'Enter Chat'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
