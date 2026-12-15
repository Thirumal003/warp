import React, { useEffect, useMemo, useState } from 'react';
import { Image as ImageIcon, Search, Send, Smile, Upload } from 'lucide-react';

interface EmojiEntry {
  char: string;
  keywords: string;
}

const EMOJI_GROUPS: { title: string; items: EmojiEntry[] }[] = [
  {
    title: 'Reactions & Smileys',
    items: [
      { char: '😀', keywords: 'smile happy grin' },
      { char: '😂', keywords: 'laugh lol tears joy' },
      { char: '🤣', keywords: 'rofl laugh floor' },
      { char: '😊', keywords: 'blush smile warm' },
      { char: '😍', keywords: 'love heart eyes' },
      { char: '🤩', keywords: 'star wow excited' },
      { char: '😎', keywords: 'cool sunglasses' },
      { char: '🤔', keywords: 'think hmm' },
      { char: '😅', keywords: 'sweat relief nervous' },
      { char: '😭', keywords: 'cry sob sad' },
      { char: '🤯', keywords: 'mind blown shocked' },
      { char: '🥳', keywords: 'party celebrate' },
      { char: '😴', keywords: 'sleep tired' },
      { char: '🙃', keywords: 'upside down silly' },
      { char: '😇', keywords: 'angel innocent' },
      { char: '🫡', keywords: 'salute respect' },
      { char: '🫠', keywords: 'melt' },
      { char: '🤝', keywords: 'handshake deal agree' },
      { char: '👍', keywords: 'thumbs up like yes ok' },
      { char: '👎', keywords: 'thumbs down dislike no' },
      { char: '👏', keywords: 'clap applause' },
      { char: '🙌', keywords: 'hands hooray' },
      { char: '🙏', keywords: 'please thanks pray' },
      { char: '👋', keywords: 'wave hello bye' },
    ],
  },
  {
    title: 'Vibes & Symbols',
    items: [
      { char: '🔥', keywords: 'fire lit hot' },
      { char: '❤️', keywords: 'heart love red' },
      { char: '💯', keywords: '100 hundred perfect' },
      { char: '✨', keywords: 'sparkles magic' },
      { char: '🎉', keywords: 'tada confetti party' },
      { char: '🚀', keywords: 'rocket launch ship' },
      { char: '⚡', keywords: 'lightning bolt fast' },
      { char: '👀', keywords: 'eyes look watch' },
      { char: '✅', keywords: 'check done yes' },
      { char: '❌', keywords: 'cross x no error' },
      { char: '⚠️', keywords: 'warning alert' },
      { char: '💡', keywords: 'idea bulb' },
      { char: '🐛', keywords: 'bug' },
      { char: '🛠️', keywords: 'tools build fix' },
      { char: '💻', keywords: 'laptop code computer' },
      { char: '☕', keywords: 'coffee break' },
      { char: '🍕', keywords: 'pizza food' },
      { char: '🎵', keywords: 'music note' },
      { char: '🎮', keywords: 'game controller' },
      { char: '🏆', keywords: 'trophy win' },
    ],
  },
];

interface EmojiGifPickerProps {
  sessionToken: string;
  onSelectEmoji: (emoji: string) => void;
  onSendGifUrl: (url: string) => void;
  onUploadGifClick: () => void;
}

export const EmojiGifPicker: React.FC<EmojiGifPickerProps> = ({
  sessionToken,
  onSelectEmoji,
  onSendGifUrl,
  onUploadGifClick,
}) => {
  const [tab, setTab] = useState<'emoji' | 'gif'>('emoji');
  const [query, setQuery] = useState('');
  const [gifUrlInput, setGifUrlInput] = useState('');
  const [recentGifs, setRecentGifs] = useState<string[]>([]);
  const [loadingGifs, setLoadingGifs] = useState(false);

  useEffect(() => {
    if (tab !== 'gif') return;
    setLoadingGifs(true);
    fetch('/api/gifs', {
      headers: { 'x-session-token': sessionToken },
    })
      .then((res) => res.json())
      .then((data: { urls?: string[] }) => {
        if (Array.isArray(data.urls)) setRecentGifs(data.urls);
      })
      .catch(() => {})
      .finally(() => setLoadingGifs(false));
  }, [tab, sessionToken]);

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return EMOJI_GROUPS;
    return EMOJI_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter((e) => e.keywords.includes(q) || e.char === q),
    })).filter((g) => g.items.length > 0);
  }, [query]);

  const handleGifUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = gifUrlInput.trim();
    if (!trimmed) return;
    onSendGifUrl(trimmed);
    setGifUrlInput('');
  };

  return (
    <div className="w-80 overflow-hidden rounded-2xl border border-zinc-700/90 bg-[#1a1b20] shadow-2xl">
      {/* Tabs */}
      <div className="flex items-center justify-between border-b border-zinc-800 px-2 pt-2">
        <div className="flex gap-1">
          <button
            type="button"
            onClick={() => setTab('emoji')}
            className={`inline-flex items-center gap-1.5 rounded-t-lg px-3 py-1.5 text-xs font-medium transition ${
              tab === 'emoji'
                ? 'border-b-2 border-indigo-500 bg-zinc-800/60 text-zinc-100'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Smile className="h-3.5 w-3.5" />
            Emoji
          </button>
          <button
            type="button"
            onClick={() => setTab('gif')}
            className={`inline-flex items-center gap-1.5 rounded-t-lg px-3 py-1.5 text-xs font-medium transition ${
              tab === 'gif'
                ? 'border-b-2 border-indigo-500 bg-zinc-800/60 text-zinc-100'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <ImageIcon className="h-3.5 w-3.5" />
            GIFs
          </button>
        </div>
        <span className="pb-1.5 pr-1 text-[10px] text-zinc-500">
          or press <kbd className="rounded bg-zinc-800 px-1 py-0.5 font-mono text-zinc-300">Win</kbd>+<kbd className="rounded bg-zinc-800 px-1 py-0.5 font-mono text-zinc-300">.</kbd>
        </span>
      </div>

      {tab === 'emoji' ? (
        <div className="p-2.5">
          <div className="relative mb-2">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search emoji..."
              className="w-full rounded-lg border border-zinc-700/80 bg-[#111215] py-1.5 pl-8 pr-2.5 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-indigo-500"
            />
          </div>

          <div className="max-h-56 space-y-3 overflow-y-auto pr-1">
            {filteredGroups.length === 0 ? (
              <p className="py-6 text-center text-xs text-zinc-500">No matching emojis</p>
            ) : (
              filteredGroups.map((group) => (
                <div key={group.title}>
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    {group.title}
                  </div>
                  <div className="grid grid-cols-8 gap-1">
                    {group.items.map((item) => (
                      <button
                        key={item.char}
                        type="button"
                        onClick={() => onSelectEmoji(item.char)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg text-lg transition hover:scale-110 hover:bg-zinc-800"
                      >
                        {item.char}
                      </button>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3 p-3">
          <form onSubmit={handleGifUrlSubmit} className="flex gap-1.5">
            <input
              type="url"
              value={gifUrlInput}
              onChange={(e) => setGifUrlInput(e.target.value)}
              placeholder="Paste a .gif URL..."
              className="min-w-0 flex-1 rounded-lg border border-zinc-700/80 bg-[#111215] px-2.5 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              disabled={!gifUrlInput.trim()}
              title="Send GIF URL"
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-40"
            >
              <Send className="h-3 w-3" />
            </button>
          </form>

          <button
            type="button"
            onClick={onUploadGifClick}
            className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-zinc-700 bg-[#111215] py-2 text-xs font-medium text-zinc-300 transition hover:border-indigo-500/60 hover:text-indigo-300"
          >
            <Upload className="h-3.5 w-3.5" />
            Upload a .gif file from your device
          </button>

          <div>
            <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Recent GIFs in Chat
            </div>
            {loadingGifs ? (
              <p className="py-4 text-center text-xs text-zinc-500">Loading...</p>
            ) : recentGifs.length === 0 ? (
              <p className="py-4 text-center text-xs text-zinc-500">
                No GIFs shared yet. Use <kbd className="rounded bg-zinc-800 px-1 py-0.5 text-zinc-300">Win</kbd>+<kbd className="rounded bg-zinc-800 px-1 py-0.5 text-zinc-300">.</kbd>, paste a GIF, or drop a .gif file!
              </p>
            ) : (
              <div className="grid max-h-44 grid-cols-3 gap-1.5 overflow-y-auto">
                {recentGifs.map((url) => (
                  <button
                    key={url}
                    type="button"
                    onClick={() => onSendGifUrl(url)}
                    className="overflow-hidden rounded-lg border border-zinc-800 bg-[#111215] transition hover:border-indigo-500"
                  >
                    <img src={url} alt="Recent GIF" className="h-20 w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
