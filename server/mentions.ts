export interface MentionTarget {
  userId: string;
  name: string;
}

export function isNameMentioned(content: string, name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return false;
  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`(^|[^\\p{L}\\p{N}_])@${escaped}(?![\\p{L}\\p{N}_])`, 'iu');
  return pattern.test(content);
}

export function selectBotForReply<T extends MentionTarget>(
  room: { type: string; dmKey?: string | null },
  content: string,
  bots: T[]
): T | null {
  if (room.type === 'dm' && room.dmKey) {
    const dmUserIds = room.dmKey.split('::');
    const dmBot = bots.find((b) => dmUserIds.includes(b.userId));
    if (dmBot) return dmBot;
  }

  return bots.find((b) => isNameMentioned(content, b.name)) ?? null;
}
