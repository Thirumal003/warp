import React, { useState } from 'react';
import { Hash, Trash2, X } from 'lucide-react';
import type { Room } from '../types.ts';

interface EditRoomModalProps {
  room: Room;
  canDelete: boolean;
  onRename: (roomId: string, name: string, topic: string) => Promise<string | null>;
  onDelete: (roomId: string) => Promise<string | null>;
  onClose: () => void;
}

export const EditRoomModal: React.FC<EditRoomModalProps> = ({
  room,
  canDelete,
  onRename,
  onDelete,
  onClose,
}) => {
  const [name, setName] = useState(room.name);
  const [topic, setTopic] = useState(room.topic);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const previewSlug = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_ ]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!previewSlug || busy) return;
    setBusy(true);
    setError(null);
    const err = await onRename(room.id, name, topic);
    setBusy(false);
    if (err) setError(err);
    else onClose();
  };

  const handleDelete = async () => {
    if (!canDelete || busy) return;
    setBusy(true);
    setError(null);
    const err = await onDelete(room.id);
    setBusy(false);
    if (err) setError(err);
    else onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-[#18191d] p-6 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-500/15 text-indigo-400">
              <Hash className="h-5 w-5" />
            </div>
            <h2 className="text-base font-semibold text-zinc-100">Manage Channel</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label htmlFor="edit-room-name" className="mb-1.5 block text-xs font-medium text-zinc-300">
              Channel Name
            </label>
            <div className="relative">
              <Hash className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
              <input
                id="edit-room-name"
                type="text"
                autoFocus
                maxLength={32}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full rounded-xl border border-zinc-700/80 bg-[#111215] py-2.5 pl-9 pr-3.5 text-sm text-zinc-100 outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div>
            <label htmlFor="edit-room-topic" className="mb-1.5 block text-xs font-medium text-zinc-300">
              Topic
            </label>
            <input
              id="edit-room-topic"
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

          <div className="flex items-center justify-between pt-2">
            {canDelete ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDelete()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20 disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Channel
              </button>
            ) : (
              <span className="text-[11px] text-zinc-500">At least 1 channel required</span>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl px-3.5 py-2 text-sm font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!previewSlug || busy}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-45"
              >
                Save
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
