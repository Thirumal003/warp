import React, { useEffect, useState } from 'react';
import { Check, Copy, Globe, KeyRound, Laptop, Lock, Unlock, Wifi, X } from 'lucide-react';
import type { ServerInfo } from '../types.ts';

interface ShareModalProps {
  sessionToken: string;
  isHost: boolean;
  onSetPasscode: (passcode: string | null) => Promise<{ ok: boolean; passcode: string | null; error?: string }>;
  onClose: () => void;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  sessionToken,
  isHost,
  onSetPasscode,
  onClose,
}) => {
  const [info, setInfo] = useState<ServerInfo | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [savingPasscode, setSavingPasscode] = useState(false);
  const [passcodeStatus, setPasscodeStatus] = useState<string | null>(null);

  const loadInfo = () => {
    fetch('/api/info', {
      headers: { 'x-session-token': sessionToken },
    })
      .then((res) => res.json())
      .then((data: ServerInfo) => {
        setInfo(data);
        if (data.passcode) setPasscodeInput(data.passcode);
      })
      .catch(() => setInfo(null));
  };

  useEffect(() => {
    loadInfo();
  }, [sessionToken]);

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      setTimeout(() => setCopiedUrl(null), 2000);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const handleSavePasscode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isHost || savingPasscode) return;
    setSavingPasscode(true);
    setPasscodeStatus(null);
    const res = await onSetPasscode(passcodeInput.trim() || null);
    setSavingPasscode(false);
    if (res.ok) {
      setPasscodeInput(res.passcode ?? '');
      setPasscodeStatus(res.passcode ? 'Passcode enabled for new joins.' : 'Passcode removed.');
      loadInfo();
    } else {
      setPasscodeStatus(res.error || 'Could not update passcode.');
    }
  };

  const handleClearPasscode = async () => {
    if (!isHost || savingPasscode) return;
    setSavingPasscode(true);
    setPasscodeStatus(null);
    const res = await onSetPasscode(null);
    setSavingPasscode(false);
    if (res.ok) {
      setPasscodeInput('');
      setPasscodeStatus('Passcode removed (open on local network).');
      loadInfo();
    }
  };

  const buildInviteUrl = (baseUrl: string) => {
    if (info?.passcode) {
      return `${baseUrl}/?code=${encodeURIComponent(info.passcode)}`;
    }
    return baseUrl;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-zinc-800 bg-[#18191d] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-400">
              <Wifi className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-zinc-100">Invite Others on Localhost / LAN</h2>
              <p className="text-xs text-zinc-400">Share a link so friends can join your chat</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4">
          {/* LAN URLs */}
          <div className="rounded-xl border border-zinc-800 bg-[#111215] p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                <Wifi className="h-3.5 w-3.5 text-emerald-400" />
                Same Wi-Fi / Local Network (LAN)
              </div>
              {info?.passcodeRequired && (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-300">
                  <Lock className="h-2.5 w-2.5" />
                  PIN Protected
                </span>
              )}
            </div>

            {info && info.lanUrls.length > 0 ? (
              <div className="space-y-2">
                {info.lanUrls.map((url) => {
                  const activeUrl =
                    window.location.port && window.location.port !== String(info.port)
                      ? url.replace(`:${info.port}`, `:${window.location.port}`)
                      : url;
                  const inviteUrl = buildInviteUrl(activeUrl);
                  return (
                    <div
                      key={url}
                      className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-[#18191d] px-3 py-2"
                    >
                      <code className="truncate font-mono text-sm text-emerald-300">{inviteUrl}</code>
                      <button
                        type="button"
                        onClick={() => copyUrl(inviteUrl)}
                        className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
                      >
                        {copiedUrl === inviteUrl ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" />
                            Copy
                          </>
                        )}
                      </button>
                    </div>
                  );
                })}
                <p className="text-xs text-zinc-400">
                  {info.passcode
                    ? 'This one-click invite link includes the passcode automatically.'
                    : info.passcodeRequired
                      ? 'Passcode required — ask the host for the join passcode.'
                      : 'Anyone on the same Wi-Fi or local network can open this URL in their browser.'}
                </p>
              </div>
            ) : (
              <p className="text-xs text-zinc-400">No external LAN IPv4 address detected.</p>
            )}
          </div>

          {/* Host Passcode Gate Controls */}
          {isHost && (
            <div className="rounded-xl border border-zinc-800 bg-[#111215] p-3.5">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                <KeyRound className="h-3.5 w-3.5 text-amber-400" />
                Join Passcode (Host Control)
              </div>
              <form onSubmit={handleSavePasscode} className="flex gap-2">
                <input
                  type="text"
                  maxLength={32}
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder="Set optional PIN or passcode..."
                  className="min-w-0 flex-1 rounded-lg border border-zinc-700/80 bg-[#18191d] px-3 py-1.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-indigo-500"
                />
                <button
                  type="submit"
                  disabled={savingPasscode}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-45"
                >
                  Save
                </button>
                {info?.passcodeRequired && (
                  <button
                    type="button"
                    disabled={savingPasscode}
                    onClick={() => void handleClearPasscode()}
                    title="Remove passcode"
                    className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 text-xs text-zinc-300 hover:bg-zinc-700"
                  >
                    <Unlock className="h-3.5 w-3.5" />
                    Off
                  </button>
                )}
              </form>
              {passcodeStatus && (
                <p className="mt-2 text-xs text-emerald-400">{passcodeStatus}</p>
              )}
              <p className="mt-1.5 text-[11px] text-zinc-500">
                You can also set this on startup with <code className="text-zinc-400">PASSCODE=1234 npm start</code>.
              </p>
            </div>
          )}

          {/* Localhost URL */}
          <div className="rounded-xl border border-zinc-800 bg-[#111215] p-3.5">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              <Laptop className="h-3.5 w-3.5 text-indigo-400" />
              This Computer Only
            </div>
            <div className="flex items-center justify-between gap-2 rounded-lg border border-zinc-800 bg-[#18191d] px-3 py-2">
              <code className="truncate font-mono text-sm text-indigo-300">
                {buildInviteUrl(window.location.origin)}
              </code>
              <button
                type="button"
                onClick={() => copyUrl(buildInviteUrl(window.location.origin))}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-zinc-800 px-2.5 py-1 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
              >
                {copiedUrl === buildInviteUrl(window.location.origin) ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800/70 bg-indigo-500/5 p-3.5 text-xs text-zinc-400">
            <div className="mb-1 flex items-center gap-1.5 font-medium text-indigo-300">
              <Globe className="h-3.5 w-3.5" />
              Chatting outside your Wi-Fi?
            </div>
            Run a tunnel like <code className="rounded bg-zinc-800 px-1 py-0.5 text-zinc-200">cloudflared tunnel --url {window.location.origin}</code> or{' '}
            <code className="rounded bg-zinc-800 px-1 py-0.5 text-zinc-200">ngrok http {window.location.port || '3000'}</code> (or use Tailscale) to get a shareable HTTPS link.
            <div className="mt-2 border-t border-zinc-800/60 pt-2 text-zinc-400">
              For <strong className="text-zinc-200">local voice/video calls &amp; screen share</strong> on LAN devices, start Warp with <code className="rounded bg-zinc-800 px-1 py-0.5 text-zinc-200">npm run host:https</code> (auto self-signed TLS cert) or pass <code className="rounded bg-zinc-800 px-1 py-0.5 text-zinc-200">--tls-cert</code> / <code className="rounded bg-zinc-800 px-1 py-0.5 text-zinc-200">--tls-key</code>.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
