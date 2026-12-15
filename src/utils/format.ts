export function formatTime(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateDivider(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const diffDays = Math.round((today.getTime() - target.getTime()) / 86_400_000);

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return date.toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

export function isSameDay(a: number, b: number): boolean {
  const da = new Date(a);
  const db = new Date(b);
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return name.trim().slice(0, 2).toUpperCase() || '?';
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function isInlineImage(mimeType: string, name: string): boolean {
  if (['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(mimeType)) {
    return true;
  }
  return /\.(png|jpe?g|gif|webp)$/i.test(name);
}

export function isInlineVideo(mimeType: string, name: string): boolean {
  if (['video/mp4', 'video/webm'].includes(mimeType)) return true;
  return /\.(mp4|webm)$/i.test(name);
}

export function isInlineAudio(mimeType: string, name: string): boolean {
  if (mimeType.startsWith('audio/')) return true;
  return /\.(mp3|wav|ogg)$/i.test(name);
}

export function extractEmbedImageUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>"]+/g);
  if (!matches) return [];
  const urls: string[] = [];
  const seen = new Set<string>();

  for (const raw of matches) {
    const clean = raw.replace(/[.,:;"')\]>]+$/, '');
    if (seen.has(clean)) continue;
    const isDirectMedia =
      /\.(gif|webp|png|jpe?g)(?:\?.*)?$/i.test(clean) ||
      /^https?:\/\/media\d*\.(tenor\.com|giphy\.com)\//i.test(clean);
    if (isDirectMedia) {
      seen.add(clean);
      urls.push(clean);
    }
  }
  return urls.slice(0, 4);
}

export const AVATAR_COLORS = [
  '#6366f1', // indigo
  '#8b5cf6', // violet
  '#ec4899', // pink
  '#f43f5e', // rose
  '#f97316', // orange
  '#eab308', // amber
  '#10b981', // emerald
  '#06b6d4', // cyan
  '#3b82f6', // blue
];

export const QUICK_REACTIONS = ['👍', '❤️', '😂', '🔥', '👀', '🎉'];
