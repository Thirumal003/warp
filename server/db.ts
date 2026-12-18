import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import type { AdminChannelInfo, Attachment, ChatMessage, CodeSnippet, MessageReaction, ReplyPreview, Room, UserProfile } from './types.ts';

const dataDir = path.resolve(process.env.DATA_DIR ?? path.join(process.cwd(), 'data'));
fs.mkdirSync(dataDir, { recursive: true });

const dbPath = path.join(dataDir, 'chat.sqlite');
const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    color TEXT NOT NULL,
    is_host INTEGER NOT NULL DEFAULT 0,
    kicked INTEGER NOT NULL DEFAULT 0,
    last_seen INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS rooms (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    topic TEXT NOT NULL DEFAULT '',
    type TEXT NOT NULL CHECK(type IN ('channel', 'dm')),
    dm_key TEXT UNIQUE,
    created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    author_name TEXT NOT NULL,
    author_color TEXT NOT NULL,
    content TEXT NOT NULL,
    attachments_json TEXT NOT NULL DEFAULT '[]',
    snippet_json TEXT,
    reply_to_id TEXT,
    created_at INTEGER NOT NULL,
    edited_at INTEGER,
    deleted INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_messages_room_created
    ON messages(room_id, created_at);

  CREATE TABLE IF NOT EXISTS reactions (
    message_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    user_name TEXT NOT NULL,
    emoji TEXT NOT NULL,
    PRIMARY KEY (message_id, user_id, emoji),
    FOREIGN KEY (message_id) REFERENCES messages(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS ai_bots (
    user_id TEXT PRIMARY KEY,
    provider TEXT NOT NULL CHECK(provider IN ('ollama', 'openai')),
    base_url TEXT NOT NULL,
    model TEXT NOT NULL,
    api_key TEXT,
    created_at INTEGER NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

const messageColumns = db.prepare('PRAGMA table_info(messages)').all() as Array<{ name: string }>;
if (!messageColumns.some((c) => c.name === 'attachments_json')) {
  db.exec("ALTER TABLE messages ADD COLUMN attachments_json TEXT NOT NULL DEFAULT '[]'");
}
if (!messageColumns.some((c) => c.name === 'snippet_json')) {
  db.exec('ALTER TABLE messages ADD COLUMN snippet_json TEXT');
}

const userColumns = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
if (!userColumns.some((c) => c.name === 'is_host')) {
  db.exec('ALTER TABLE users ADD COLUMN is_host INTEGER NOT NULL DEFAULT 0');
}
if (!userColumns.some((c) => c.name === 'kicked')) {
  db.exec('ALTER TABLE users ADD COLUMN kicked INTEGER NOT NULL DEFAULT 0');
}

const botColumns = db.prepare('PRAGMA table_info(ai_bots)').all() as Array<{ name: string }>;
if (!botColumns.some((c) => c.name === 'api_key')) {
  db.exec('ALTER TABLE ai_bots ADD COLUMN api_key TEXT');
}

function getOrCreateAuthSecret(): string {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'auth_secret'").get() as
    | { value: string }
    | undefined;
  if (row?.value) return row.value;
  const secret = crypto.randomBytes(32).toString('hex');
  db.prepare("INSERT INTO settings (key, value) VALUES ('auth_secret', ?)").run(secret);
  return secret;
}

const AUTH_SECRET = getOrCreateAuthSecret();

export function signSessionToken(userId: string): string {
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(userId).digest('hex');
  return `${userId}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): string | null {
  if (!token || typeof token !== 'string') return null;
  const dotIdx = token.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const userId = token.slice(0, dotIdx);
  const sigHex = token.slice(dotIdx + 1);
  if (!userId || !/^[0-9a-f]{64}$/i.test(sigHex)) return null;

  const expectedHex = crypto.createHmac('sha256', AUTH_SECRET).update(userId).digest('hex');
  const a = Buffer.from(sigHex, 'hex');
  const b = Buffer.from(expectedHex, 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return userId;
}

export function getPasscode(): string | null {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'passcode'").get() as
    | { value: string }
    | undefined;
  return row?.value ? row.value : null;
}

export function getHostRecoveryKey(): string {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'host_recovery_key'").get() as
    | { value: string }
    | undefined;
  if (row?.value) return row.value;
  const generated = crypto.randomBytes(6).toString('hex');
  db.prepare("INSERT INTO settings (key, value) VALUES ('host_recovery_key', ?)").run(generated);
  return generated;
}

export function setHostRecoveryKey(secret: string): void {
  const clean = secret.trim();
  if (!clean) return;
  db.prepare(
    `INSERT INTO settings (key, value) VALUES ('host_recovery_key', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(clean);
}

export function claimHostWithKey(userId: string, candidateKey: string): boolean {
  const expected = getHostRecoveryKey();
  const a = Buffer.from(candidateKey.trim());
  const b = Buffer.from(expected);
  if (a.length === 0 || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return false;
  }
  const target = db.prepare('SELECT kicked FROM users WHERE id = ?').get(userId) as
    | { kicked: number }
    | undefined;
  if (!target || target.kicked) return false;

  db.prepare('UPDATE users SET is_host = 0 WHERE is_host = 1').run();
  db.prepare('UPDATE users SET is_host = 1 WHERE id = ?').run(userId);
  return true;
}

export function setPasscode(code: string | null): string | null {
  const clean = (code ?? '').trim().slice(0, 32);
  if (!clean) {
    db.prepare("DELETE FROM settings WHERE key = 'passcode'").run();
    return null;
  }
  db.prepare(
    `INSERT INTO settings (key, value) VALUES ('passcode', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`
  ).run(clean);
  return clean;
}

function seedDefaults(): void {
  const row = db.prepare('SELECT COUNT(*) AS count FROM rooms WHERE type = ?').get('channel') as { count: number };
  if (row.count > 0) return;

  const now = Date.now();
  const defaultRooms = [
    {
      id: 'general',
      name: 'general',
      topic: 'Main hangout for everyone on the local network',
    },
    {
      id: 'random',
      name: 'random',
      topic: 'Off-topic banter, links, and memes',
    },
    {
      id: 'dev-talk',
      name: 'dev-talk',
      topic: 'Code snippets, debugging, and project ideas',
    },
  ];

  const insertRoom = db.prepare(
    'INSERT INTO rooms (id, name, topic, type, dm_key, created_by, created_at) VALUES (?, ?, ?, ?, NULL, ?, ?)'
  );

  for (let i = 0; i < defaultRooms.length; i++) {
    const r = defaultRooms[i];
    insertRoom.run(r.id, r.name, r.topic, 'channel', 'system', now + i);
  }

  db.prepare(
    `INSERT INTO messages (id, room_id, author_id, author_name, author_color, content, reply_to_id, created_at, edited_at, deleted)
     VALUES (?, ?, ?, ?, ?, ?, NULL, ?, NULL, 0)`
  ).run(
    crypto.randomUUID(),
    'general',
    'system',
    'WarpBot',
    '#6366f1',
    'Welcome to **Warp**! Anyone on your local network can open the **Share LAN Link** URL in the top bar to join this room in real time.',
    now
  );
}

seedDefaults();

export interface AuthenticatedUser {
  id: string;
  name: string;
  color: string;
  isHost: boolean;
  kicked: boolean;
}

export function getUserByToken(token: string | undefined | null): AuthenticatedUser | null {
  const userId = verifySessionToken(token);
  if (!userId) return null;
  const row = db
    .prepare('SELECT id, name, color, is_host, kicked FROM users WHERE id = ?')
    .get(userId) as
    | { id: string; name: string; color: string; is_host: number; kicked: number }
    | undefined;
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    isHost: Boolean(row.is_host),
    kicked: Boolean(row.kicked),
  };
}

function hasActiveHost(): boolean {
  const row = db
    .prepare('SELECT COUNT(*) AS count FROM users WHERE is_host = 1 AND kicked = 0')
    .get() as { count: number };
  return row.count > 0;
}

export function authenticateOrCreateUser(params: {
  sessionToken?: string | null;
  name: string;
  color: string;
  passcodeAttempt?: string | null;
}):
  | { ok: true; user: AuthenticatedUser; sessionToken: string }
  | { ok: false; error: string; passcodeRequired?: boolean; kicked?: boolean } {
  const existing = getUserByToken(params.sessionToken);
  if (existing) {
    if (existing.kicked) {
      return {
        ok: false,
        error: 'You have been removed from this chat by the host.',
        kicked: true,
      };
    }

    const shouldBecomeHost = !existing.isHost && !hasActiveHost();
    const isHost = existing.isHost || shouldBecomeHost;
    db.prepare('UPDATE users SET name = ?, color = ?, is_host = ?, last_seen = ? WHERE id = ?').run(
      params.name,
      params.color,
      isHost ? 1 : 0,
      Date.now(),
      existing.id
    );

    return {
      ok: true,
      user: {
        id: existing.id,
        name: params.name,
        color: params.color,
        isHost,
        kicked: false,
      },
      sessionToken: params.sessionToken!,
    };
  }

  // New user joining: enforce passcode gate if configured
  const requiredCode = getPasscode();
  if (requiredCode) {
    const attempt = (params.passcodeAttempt ?? '').trim();
    if (attempt !== requiredCode) {
      return {
        ok: false,
        error: attempt ? 'Incorrect join passcode.' : 'Join passcode required.',
        passcodeRequired: true,
      };
    }
  }

  const userId = crypto.randomUUID();
  const isHost = !hasActiveHost();
  db.prepare(
    'INSERT INTO users (id, name, color, is_host, kicked, last_seen) VALUES (?, ?, ?, ?, 0, ?)'
  ).run(userId, params.name, params.color, isHost ? 1 : 0, Date.now());

  return {
    ok: true,
    user: {
      id: userId,
      name: params.name,
      color: params.color,
      isHost,
      kicked: false,
    },
    sessionToken: signSessionToken(userId),
  };
}

export function kickUser(targetUserId: string): { ok: boolean; deletedDmRoomIds: string[] } {
  if (!targetUserId || targetUserId === 'system') {
    return { ok: false, deletedDmRoomIds: [] };
  }
  const bot = db.prepare('SELECT user_id FROM ai_bots WHERE user_id = ?').get(targetUserId);
  if (bot) return { ok: false, deletedDmRoomIds: [] };

  const dmRows = db
    .prepare("SELECT id FROM rooms WHERE type = 'dm' AND (dm_key LIKE ? OR dm_key LIKE ?)")
    .all(`${targetUserId}::%`, `%::${targetUserId}`) as Array<{ id: string }>;
  const deletedDmRoomIds = dmRows.map((r) => r.id);

  db.prepare("DELETE FROM rooms WHERE type = 'dm' AND (dm_key LIKE ? OR dm_key LIKE ?)").run(
    `${targetUserId}::%`,
    `%::${targetUserId}`
  );
  db.prepare('DELETE FROM messages WHERE author_id = ?').run(targetUserId);
  const info = db.prepare('DELETE FROM users WHERE id = ?').run(targetUserId);

  return { ok: info.changes > 0, deletedDmRoomIds };
}

export function transferHost(fromUserId: string, toUserId: string): boolean {
  if (!toUserId || toUserId === 'system' || fromUserId === toUserId) return false;
  const bot = db.prepare('SELECT user_id FROM ai_bots WHERE user_id = ?').get(toUserId);
  if (bot) return false;
  const target = db
    .prepare('SELECT id, kicked FROM users WHERE id = ?')
    .get(toUserId) as { id: string; kicked: number } | undefined;
  if (!target || target.kicked) return false;

  db.prepare('UPDATE users SET is_host = 0 WHERE id = ?').run(fromUserId);
  db.prepare('UPDATE users SET is_host = 1 WHERE id = ?').run(toUserId);
  return true;
}

export interface AiBot {
  userId: string;
  name: string;
  color: string;
  provider: 'ollama' | 'openai';
  baseUrl: string;
  model: string;
  apiKey: string | null;
}

function normalizeApiKey(apiKey: string | null | undefined): string | null {
  const trimmed = apiKey?.trim() ?? '';
  if (!trimmed) return null;
  if (trimmed.length > 512) throw new Error('API key is too long.');
  return trimmed;
}

function normalizeBotConnection(params: {
  provider: 'ollama' | 'openai';
  baseUrl: string;
  model: string;
}): { provider: 'ollama' | 'openai'; baseUrl: string; model: string } {
  let baseUrl = params.baseUrl.trim();
  while (baseUrl.endsWith('/')) baseUrl = baseUrl.slice(0, -1);
  // Validate with the URL parser instead of a regex (CodeQL js/polynomial-redos)
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(baseUrl);
  } catch {
    throw new Error('Base URL must be an http(s) URL.');
  }
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error('Base URL must be an http(s) URL.');
  }
  const model = params.model.trim();
  if (!model) throw new Error('Model name is required.');
  return { provider: params.provider, baseUrl, model };
}

export function listBots(): AiBot[] {
  const rows = db
    .prepare(
      `SELECT b.user_id, u.name, u.color, b.provider, b.base_url, b.model, b.api_key
       FROM ai_bots b JOIN users u ON u.id = b.user_id
       WHERE u.kicked = 0
       ORDER BY b.created_at ASC`
    )
    .all() as Array<{
    user_id: string;
    name: string;
    color: string;
    provider: 'ollama' | 'openai';
    base_url: string;
    model: string;
    api_key: string | null;
  }>;

  return rows.map((r) => ({
    userId: r.user_id,
    name: r.name,
    color: r.color,
    provider: r.provider,
    baseUrl: r.base_url,
    model: r.model,
    apiKey: r.api_key,
  }));
}

export function getBotByUserId(userId: string): AiBot | null {
  return listBots().find((b) => b.userId === userId) ?? null;
}

export function createBot(params: {
  name: string;
  color: string;
  provider: 'ollama' | 'openai';
  baseUrl: string;
  model: string;
  apiKey?: string | null;
}): AiBot {
  const name = params.name.trim();
  if (!name) throw new Error('Bot name is required.');
  if (name.length > 32) throw new Error('Bot name is too long (max 32 characters).');

  const nameTaken = db
    .prepare('SELECT id FROM users WHERE LOWER(name) = LOWER(?)')
    .get(name);
  if (nameTaken) throw new Error(`The name "${name}" is already in use.`);

  const connection = normalizeBotConnection(params);
  const apiKey = normalizeApiKey(params.apiKey);

  const userId = crypto.randomUUID();
  db.prepare(
    'INSERT INTO users (id, name, color, is_host, kicked, last_seen) VALUES (?, ?, ?, 0, 0, ?)'
  ).run(userId, name, params.color, Date.now());
  db.prepare(
    'INSERT INTO ai_bots (user_id, provider, base_url, model, api_key, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(userId, connection.provider, connection.baseUrl, connection.model, apiKey, Date.now());

  return {
    userId,
    name,
    color: params.color,
    provider: connection.provider,
    baseUrl: connection.baseUrl,
    model: connection.model,
    apiKey,
  };
}

export function updateBot(params: {
  userId: string;
  color: string;
  provider: 'ollama' | 'openai';
  baseUrl: string;
  model: string;
  apiKey?: string | null;
}): AiBot {
  const existing = getBotByUserId(params.userId);
  if (!existing) throw new Error('Bot not found.');

  const connection = normalizeBotConnection(params);
  const apiKey = params.apiKey === undefined ? existing.apiKey : normalizeApiKey(params.apiKey);
  const color = /^#[0-9a-f]{6}$/i.test(params.color) ? params.color : existing.color;

  db.prepare('UPDATE users SET color = ? WHERE id = ?').run(color, params.userId);
  db.prepare(
    'UPDATE ai_bots SET provider = ?, base_url = ?, model = ?, api_key = ? WHERE user_id = ?'
  ).run(connection.provider, connection.baseUrl, connection.model, apiKey, params.userId);

  return {
    ...existing,
    color,
    provider: connection.provider,
    baseUrl: connection.baseUrl,
    model: connection.model,
    apiKey,
  };
}

export function deleteBot(userId: string): boolean {
  const info = db.prepare('DELETE FROM users WHERE id = ?').run(userId);
  return info.changes > 0;
}

export function purgeChannelMessages(roomId: string): boolean {  const room = getRoomById(roomId);
  if (!room || room.type !== 'channel') return false;
  db.prepare('DELETE FROM messages WHERE room_id = ?').run(roomId);
  return true;
}

export function getAdminDbSummary(): {
  totalUsers: number;
  channels: AdminChannelInfo[];
  totalMessages: number;
} {
  const totalUsersRow = db
    .prepare("SELECT COUNT(*) AS count FROM users WHERE kicked = 0 AND id != 'system'")
    .get() as { count: number };

  const totalMessagesRow = db
    .prepare('SELECT COUNT(*) AS count FROM messages WHERE deleted = 0')
    .get() as { count: number };

  const channelRows = db
    .prepare(
      `SELECT r.id, r.name, r.topic, r.type, r.dm_key, r.created_by, r.created_at,
              COUNT(CASE WHEN m.deleted = 0 THEN 1 END) AS message_count
       FROM rooms r
       LEFT JOIN messages m ON m.room_id = r.id
       WHERE r.type = 'channel'
       GROUP BY r.id
       ORDER BY r.created_at ASC`
    )
    .all() as Array<{
    id: string;
    name: string;
    topic: string;
    type: 'channel';
    dm_key: string | null;
    created_by: string;
    created_at: number;
    message_count: number;
  }>;

  return {
    totalUsers: totalUsersRow.count,
    channels: channelRows.map((c) => ({
      id: c.id,
      name: c.name,
      topic: c.topic,
      type: c.type,
      dmKey: c.dm_key,
      createdBy: c.created_by,
      createdAt: c.created_at,
      messageCount: c.message_count,
    })),
    totalMessages: totalMessagesRow.count,
  };
}

export function touchUser(id: string): void {
  db.prepare('UPDATE users SET last_seen = ? WHERE id = ?').run(Date.now(), id);
}

export function getAllUsers(onlineIds: Set<string>): UserProfile[] {
  const rows = db
    .prepare(
      `SELECT u.id, u.name, u.color, u.is_host, u.last_seen,
              CASE WHEN b.user_id IS NOT NULL THEN 1 ELSE 0 END AS is_bot
       FROM users u
       LEFT JOIN ai_bots b ON b.user_id = u.id
       WHERE u.kicked = 0
       ORDER BY u.is_host DESC, u.name COLLATE NOCASE ASC`
    )
    .all() as Array<{
    id: string;
    name: string;
    color: string;
    is_host: number;
    last_seen: number;
    is_bot: number;
  }>;

  return rows.map((r) => {
    const isBot = Boolean(r.is_bot);
    return {
      id: r.id,
      name: r.name,
      color: r.color,
      isHost: Boolean(r.is_host),
      isBot,
      online: isBot || onlineIds.has(r.id),
      lastSeen: r.last_seen,
    };
  });
}

export function getRoomsForUser(userId: string): Room[] {
  const rows = db
    .prepare(
      `SELECT id, name, topic, type, dm_key, created_by, created_at
       FROM rooms
       WHERE type = 'channel'
          OR (type = 'dm' AND (dm_key LIKE ? OR dm_key LIKE ?))
       ORDER BY type ASC, created_at ASC`
    )
    .all(`${userId}::%`, `%::${userId}`) as Array<{
    id: string;
    name: string;
    topic: string;
    type: 'channel' | 'dm';
    dm_key: string | null;
    created_by: string;
    created_at: number;
  }>;

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    topic: r.topic,
    type: r.type,
    dmKey: r.dm_key,
    createdBy: r.created_by,
    createdAt: r.created_at,
  }));
}

export function getRoomById(roomId: string): Room | null {
  const r = db
    .prepare('SELECT id, name, topic, type, dm_key, created_by, created_at FROM rooms WHERE id = ?')
    .get(roomId) as
    | {
        id: string;
        name: string;
        topic: string;
        type: 'channel' | 'dm';
        dm_key: string | null;
        created_by: string;
        created_at: number;
      }
    | undefined;

  if (!r) return null;
  return {
    id: r.id,
    name: r.name,
    topic: r.topic,
    type: r.type,
    dmKey: r.dm_key,
    createdBy: r.created_by,
    createdAt: r.created_at,
  };
}

function slugifyChannelName(rawName: string): string {
  return rawName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_ ]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
}

export function createChannel(rawName: string, topic: string, createdBy: string): Room {
  const slug = slugifyChannelName(rawName);
  if (!slug) {
    throw new Error('Channel name must contain letters or numbers.');
  }

  const existing = db
    .prepare("SELECT id FROM rooms WHERE type = 'channel' AND (id = ? OR LOWER(name) = ?)")
    .get(slug, slug);
  if (existing) {
    throw new Error(`Channel #${slug} already exists.`);
  }

  const now = Date.now();
  const cleanTopic = topic.trim().slice(0, 140);
  db.prepare(
    'INSERT INTO rooms (id, name, topic, type, dm_key, created_by, created_at) VALUES (?, ?, ?, ?, NULL, ?, ?)'
  ).run(slug, slug, cleanTopic, 'channel', createdBy, now);

  return {
    id: slug,
    name: slug,
    topic: cleanTopic,
    type: 'channel',
    dmKey: null,
    createdBy,
    createdAt: now,
  };
}

export function renameChannel(roomId: string, rawName: string, topic: string): Room {
  const room = getRoomById(roomId);
  if (!room || room.type !== 'channel') {
    throw new Error('Channel not found.');
  }

  const slug = slugifyChannelName(rawName);
  if (!slug) {
    throw new Error('Channel name must contain letters or numbers.');
  }

  const duplicate = db
    .prepare("SELECT id FROM rooms WHERE type = 'channel' AND id != ? AND LOWER(name) = ?")
    .get(roomId, slug);
  if (duplicate) {
    throw new Error(`Channel #${slug} already exists.`);
  }

  const cleanTopic = topic.trim().slice(0, 140);
  db.prepare('UPDATE rooms SET name = ?, topic = ? WHERE id = ?').run(slug, cleanTopic, roomId);

  return {
    ...room,
    name: slug,
    topic: cleanTopic,
  };
}

export function deleteChannel(roomId: string): boolean {
  const room = getRoomById(roomId);
  if (!room || room.type !== 'channel') {
    throw new Error('Channel not found.');
  }

  const row = db
    .prepare("SELECT COUNT(*) AS count FROM rooms WHERE type = 'channel'")
    .get() as { count: number };
  if (row.count <= 1) {
    throw new Error('Cannot delete the last remaining channel.');
  }

  const info = db.prepare('DELETE FROM rooms WHERE id = ?').run(roomId);
  return info.changes > 0;
}

export function getOrCreateDmRoom(userAId: string, userBId: string): Room {
  const dmKey = [userAId, userBId].sort().join('::');
  const existing = db
    .prepare('SELECT id, name, topic, type, dm_key, created_by, created_at FROM rooms WHERE dm_key = ?')
    .get(dmKey) as
    | {
        id: string;
        name: string;
        topic: string;
        type: 'channel' | 'dm';
        dm_key: string | null;
        created_by: string;
        created_at: number;
      }
    | undefined;

  if (existing) {
    return {
      id: existing.id,
      name: existing.name,
      topic: existing.topic,
      type: existing.type,
      dmKey: existing.dm_key,
      createdBy: existing.created_by,
      createdAt: existing.created_at,
    };
  }

  const id = `dm-${crypto.randomUUID().slice(0, 8)}`;
  const now = Date.now();
  db.prepare(
    'INSERT INTO rooms (id, name, topic, type, dm_key, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, 'Direct Message', 'Private conversation', 'dm', dmKey, userAId, now);

  return {
    id,
    name: 'Direct Message',
    topic: 'Private conversation',
    type: 'dm',
    dmKey,
    createdBy: userAId,
    createdAt: now,
  };
}

function getReactionsMap(messageIds: string[]): Map<string, MessageReaction[]> {
  const map = new Map<string, MessageReaction[]>();
  if (messageIds.length === 0) return map;

  const placeholders = messageIds.map(() => '?').join(', ');
  const rows = db
    .prepare(
      `SELECT message_id, user_id, user_name, emoji
       FROM reactions
       WHERE message_id IN (${placeholders})`
    )
    .all(...messageIds) as Array<{
    message_id: string;
    user_id: string;
    user_name: string;
    emoji: string;
  }>;

  for (const row of rows) {
    let list = map.get(row.message_id);
    if (!list) {
      list = [];
      map.set(row.message_id, list);
    }
    let entry = list.find((r) => r.emoji === row.emoji);
    if (!entry) {
      entry = { emoji: row.emoji, userIds: [], userNames: [] };
      list.push(entry);
    }
    entry.userIds.push(row.user_id);
    entry.userNames.push(row.user_name);
  }

  return map;
}

function hydrateMessages(
  rows: Array<{
    id: string;
    room_id: string;
    author_id: string;
    author_name: string;
    author_color: string;
    content: string;
    attachments_json: string;
    snippet_json: string | null;
    reply_to_id: string | null;
    reply_author_name: string | null;
    reply_content: string | null;
    reply_snippet_json: string | null;
    reply_deleted: number | null;
    created_at: number;
    edited_at: number | null;
    deleted: number;
  }>
): ChatMessage[] {
  const reactionsMap = getReactionsMap(rows.map((r) => r.id));

  return rows.map((r) => {
    let replyTo: ReplyPreview | null = null;
    if (r.reply_to_id) {
      let replyFallback = '[attachment]';
      if (!r.reply_content && r.reply_snippet_json) {
        try {
          const parsedSnippet = JSON.parse(r.reply_snippet_json) as CodeSnippet;
          replyFallback = `[snippet: ${parsedSnippet.title || parsedSnippet.language || 'code'}]`;
        } catch {
          replyFallback = '[code snippet]';
        }
      }
      replyTo = {
        id: r.reply_to_id,
        authorName: r.reply_author_name ?? 'Unknown',
        content: r.reply_deleted ? '[message deleted]' : (r.reply_content || replyFallback),
      };
    }

    let attachments: Attachment[] = [];
    if (!r.deleted && r.attachments_json) {
      try {
        attachments = JSON.parse(r.attachments_json) as Attachment[];
      } catch {
        attachments = [];
      }
    }

    let snippet: CodeSnippet | null = null;
    if (!r.deleted && r.snippet_json) {
      try {
        snippet = JSON.parse(r.snippet_json) as CodeSnippet;
      } catch {
        snippet = null;
      }
    }

    return {
      id: r.id,
      roomId: r.room_id,
      authorId: r.author_id,
      authorName: r.author_name,
      authorColor: r.author_color,
      content: r.deleted ? '[message deleted]' : r.content,
      attachments,
      snippet,
      replyTo,
      reactions: reactionsMap.get(r.id) ?? [],
      createdAt: r.created_at,
      editedAt: r.edited_at,
      deleted: Boolean(r.deleted),
    };
  });
}

export function getMessages(roomId: string, limit = 120): ChatMessage[] {
  const rows = db
    .prepare(
      `SELECT * FROM (
         SELECT m.id, m.room_id, m.author_id, m.author_name, m.author_color,
                m.content, m.attachments_json, m.snippet_json, m.reply_to_id, m.created_at, m.edited_at, m.deleted,
                p.author_name AS reply_author_name,
                p.content AS reply_content,
                p.snippet_json AS reply_snippet_json,
                p.deleted AS reply_deleted
         FROM messages m
         LEFT JOIN messages p ON p.id = m.reply_to_id
         WHERE m.room_id = ? AND m.deleted = 0
         ORDER BY m.created_at DESC
         LIMIT ?
       ) sub
       ORDER BY created_at ASC`
    )
    .all(roomId, limit) as Array<{
    id: string;
    room_id: string;
    author_id: string;
    author_name: string;
    author_color: string;
    content: string;
    attachments_json: string;
    snippet_json: string | null;
    reply_to_id: string | null;
    reply_author_name: string | null;
    reply_content: string | null;
    reply_snippet_json: string | null;
    reply_deleted: number | null;
    created_at: number;
    edited_at: number | null;
    deleted: number;
  }>;

  return hydrateMessages(rows);
}

export function getMessageById(messageId: string): ChatMessage | null {
  const rows = db
    .prepare(
      `SELECT m.id, m.room_id, m.author_id, m.author_name, m.author_color,
              m.content, m.attachments_json, m.snippet_json, m.reply_to_id, m.created_at, m.edited_at, m.deleted,
              p.author_name AS reply_author_name,
              p.content AS reply_content,
              p.snippet_json AS reply_snippet_json,
              p.deleted AS reply_deleted
       FROM messages m
       LEFT JOIN messages p ON p.id = m.reply_to_id
       WHERE m.id = ?`
    )
    .all(messageId) as Array<{
    id: string;
    room_id: string;
    author_id: string;
    author_name: string;
    author_color: string;
    content: string;
    attachments_json: string;
    snippet_json: string | null;
    reply_to_id: string | null;
    reply_author_name: string | null;
    reply_content: string | null;
    reply_snippet_json: string | null;
    reply_deleted: number | null;
    created_at: number;
    edited_at: number | null;
    deleted: number;
  }>;

  if (rows.length === 0) return null;
  return hydrateMessages(rows)[0];
}

export function insertMessage(params: {
  roomId: string;
  authorId: string;
  authorName: string;
  authorColor: string;
  content: string;
  attachments?: Attachment[];
  snippet?: CodeSnippet | null;
  replyToId?: string | null;
}): ChatMessage {
  const id = crypto.randomUUID();
  const now = Date.now();
  const cleanContent = params.content.trim();
  const cleanAttachments = (params.attachments ?? []).slice(0, 8);
  const cleanSnippet =
    params.snippet && params.snippet.code.trim().length > 0 ? params.snippet : null;

  if (!cleanContent && cleanAttachments.length === 0 && !cleanSnippet) {
    throw new Error('Message cannot be empty.');
  }

  db.prepare(
    `INSERT INTO messages (id, room_id, author_id, author_name, author_color, content, attachments_json, snippet_json, reply_to_id, created_at, edited_at, deleted)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0)`
  ).run(
    id,
    params.roomId,
    params.authorId,
    params.authorName,
    params.authorColor,
    cleanContent,
    JSON.stringify(cleanAttachments),
    cleanSnippet ? JSON.stringify(cleanSnippet) : null,
    params.replyToId ?? null,
    now
  );

  return getMessageById(id)!;
}

export function editMessage(messageId: string, userId: string, content: string): ChatMessage | null {
  const existing = db
    .prepare('SELECT author_id, deleted FROM messages WHERE id = ?')
    .get(messageId) as { author_id: string; deleted: number } | undefined;

  if (!existing || existing.deleted || existing.author_id !== userId) {
    return null;
  }

  const cleanContent = content.trim();
  if (!cleanContent) return null;

  db.prepare('UPDATE messages SET content = ?, edited_at = ? WHERE id = ?').run(
    cleanContent,
    Date.now(),
    messageId
  );

  return getMessageById(messageId);
}

export function deleteMessage(
  messageId: string,
  userId: string,
  isHost = false
): { id: string; roomId: string } | null {
  const existing = db
    .prepare('SELECT room_id, author_id, deleted FROM messages WHERE id = ?')
    .get(messageId) as { room_id: string; author_id: string; deleted: number } | undefined;

  if (!existing || existing.deleted || (existing.author_id !== userId && !isHost)) {
    return null;
  }

  db.prepare('DELETE FROM messages WHERE id = ?').run(messageId);
  return { id: messageId, roomId: existing.room_id };
}

export function getRecentGifUrls(limit = 24): string[] {
  const rows = db
    .prepare(
      `SELECT attachments_json, content
       FROM messages
       WHERE deleted = 0
         AND (attachments_json LIKE '%image/gif%' OR content LIKE '%.gif%')
       ORDER BY created_at DESC
       LIMIT 80`
    )
    .all() as Array<{ attachments_json: string; content: string }>;

  const seen = new Set<string>();
  const results: string[] = [];

  for (const row of rows) {
    try {
      const atts = JSON.parse(row.attachments_json || '[]') as Attachment[];
      for (const att of atts) {
        if (att.mimeType === 'image/gif' && att.url && !seen.has(att.url)) {
          seen.add(att.url);
          results.push(att.url);
        }
      }
    } catch {
      // ignore invalid json
    }

    const matches = row.content.match(/https?:\/\/[^\s<>"]+\.gif(?:\?[^\s<>"]*)?/gi);
    if (matches) {
      for (const url of matches) {
        if (!seen.has(url)) {
          seen.add(url);
          results.push(url);
        }
      }
    }

    if (results.length >= limit) break;
  }

  return results.slice(0, limit);
}

export function toggleReaction(
  messageId: string,
  userId: string,
  userName: string,
  emoji: string
): ChatMessage | null {
  const msg = getMessageById(messageId);
  if (!msg || msg.deleted) return null;

  const existing = db
    .prepare('SELECT 1 FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?')
    .get(messageId, userId, emoji);

  if (existing) {
    db.prepare('DELETE FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?').run(
      messageId,
      userId,
      emoji
    );
  } else {
    db.prepare(
      'INSERT INTO reactions (message_id, user_id, user_name, emoji) VALUES (?, ?, ?, ?)'
    ).run(messageId, userId, userName, emoji);
  }

  return getMessageById(messageId);
}
