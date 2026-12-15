import React, { useState } from 'react';
import { Hash, X } from 'lucide-react';

interface CreateRoomModalProps {
  onCreate: (name: string, topic: string) => Promise<string | null>;
  onClose: () => void;
}

export const CreateRoomModal: React.FC<CreateRoomModalProps> = ({ onCreate, onClose }) => {
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const previewSlug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_ ]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!previewSlug || submitting) return;
    setSubmitting(true);
    setError(null);
    const err = await onCreate(name, topic);
    setSubmitting(false);
    if (err) {
      setError(err);
    } else {
      onClose();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-[#18191d] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400">
              <Hash className="h-5 w-5" />
            </div>
            <h2 className="text-base font-semibold text-zinc-100">Create a Channel</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="room-name" className="mb-1.5 block text-xs font-medium text-zinc-300">
              Channel Name
            </label>
            <div className="relative">
              <Hash className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                id="room-name"
                type="text"
                autoFocus
                maxLength={32}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. gaming, study-group"
                className="w-full rounded-xl border border-zinc-700/80 bg-[#111215] py-2.5 pl-9 pr-3.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-indigo-500"
              />
            </div>
            {previewSlug && (
              <p className="mt-1.5 text-xs text-zinc-400">
                Channel ID: <span className="font-mono text-indigo-300">#{previewSlug}</span>
              </p>
            )}
          </div>

          <div>
            <label htmlFor="room-topic" className="mb-1.5 block text-xs font-medium text-zinc-300">
              Topic <span className="text-zinc-500">(optional)</span>
            </label>
            <input
              id="room-topic"
              type="text"
              maxLength={140}
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="What's this channel for?"
              className="w-full rounded-xl border border-zinc-700/80 bg-[#111215] px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-indigo-500"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!previewSlug || submitting}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {submitting ? 'Creating...' : 'Create Channel'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
