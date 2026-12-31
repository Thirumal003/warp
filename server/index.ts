import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { Server } from 'socket.io';
import {
  authenticateOrCreateUser,
  claimHostWithKey,
  createBot,
  createChannel,
  deleteBot,
  deleteChannel,
  deleteMessage,
  editMessage,
  getAdminDbSummary,
  getAllUsers,
  getHostRecoveryKey,
  getMessageById,
  getMessages,
  getOrCreateDmRoom,
  getPasscode,
  getRecentGifUrls,
  getRoomById,
  getRoomsForUser,
  getUserByToken,
  insertMessage,
  kickUser,
  listBots,
  purgeChannelMessages,
  renameChannel,
  setHostRecoveryKey,
  setPasscode,
  toggleReaction,
  touchUser,
  transferHost,
} from './db.ts';
import type { AdminOverview, Attachment, CodeSnippet, Room, ServerInfo, UploadedFileInfo } from './types.ts';
import {
  createPlatformerGame,
  getOrCreatePlatformerGame,
  destroyPlatformerGame,
  getPlatformerGame,
} from './platformer.js';
import type { Game } from './types.js';

// Map of roomId to active games
const roomGames = new Map<string, Map<string, Game>>();

const PORT = Number(process.env.PORT) || 3000;
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024;
const uploadsDir = path.resolve(process.cwd(), 'data', 'uploads');
fs.mkdirSync(uploadsDir, { recursive: true });

function initStartupPasscode(): void {
  const args = process.argv.slice(2);
  let passcodeSet = false;
  let hostSecretSet = false;

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (!passcodeSet && arg.startsWith('--passcode=')) {
      setPasscode(arg.slice('--passcode='.length));
      passcodeSet = true;
    } else if (!passcodeSet && arg === '--passcode' && i + 1 < args.length) {
      setPasscode(args[i + 1]);
      passcodeSet = true;
    } else if (!hostSecretSet && arg.startsWith('--host-secret=')) {
      setHostRecoveryKey(arg.slice('--host-secret='.length));
      hostSecretSet = true;
    } else if (!hostSecretSet && arg === '--host-secret' && i + 1 < args.length) {
      setHostRecoveryKey(args[i + 1]);
      hostSecretSet = true;
    }
  }
  if (!passcodeSet && typeof process.env.PASSCODE === 'string') {
    setPasscode(process.env.PASSCODE);
  }
  if (!hostSecretSet && typeof process.env.HOST_SECRET === 'string' && process.env.HOST_SECRET.trim()) {
    setHostRecoveryKey(process.env.HOST_SECRET);
  }
}

initStartupPasscode();

const INLINE_SAFE_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.gif',
  '.webp',
  '.mp4',
  '.webm',
  '.mp3',
  '.wav',
  '.ogg',
]);

const app = express();
app.use(express.json());

app.use(
  '/uploads',
  express.static(uploadsDir, {
    setHeaders: (res, filePath) => {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      const ext = path.extname(filePath).toLowerCase();
      if (!INLINE_SAFE_EXTENSIONS.has(ext)) {
        res.setHeader('Content-Disposition', 'attachment');
      }
    },
  })
);

function getLanUrls(port: number): string[] {
  const nets = os.networkInterfaces();
  const urls: string[] = [];

  for (const name of Object.keys(nets)) {
    const interfaces = nets[name];
    if (!interfaces) continue;
    for (const iface of interfaces) {
      if (iface.family === 'IPv4' && !iface.internal) {
        urls.push(`http://${iface.address}:${port}`);
      }
    }
  }
  return urls;
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/info', (req, res) => {
  const displayPort = Number(req.headers['x-forwarded-port']) || PORT;
  const token = String(req.headers['x-session-token'] || '');
  const user = getUserByToken(token);
  const currentPasscode = getPasscode();

  const info: ServerInfo = {
    port: displayPort,
    localUrl: `http://localhost:${displayPort}`,
    lanUrls: getLanUrls(displayPort),
    passcodeRequired: Boolean(currentPasscode),
    ...(user && !user.kicked && user.isHost && currentPasscode ? { passcode: currentPasscode } : {}),
  };
  res.json(info);
});

app.get('/api/gifs', (req, res) => {
  const token = String(req.headers['x-session-token'] || '');
  const user = getUserByToken(token);
  if (!user || user.kicked) {
    res.status(401).json({ ok: false, error: 'Authentication required.' });
    return;
  }
  res.json({ urls: getRecentGifUrls(24) });
});

app.post(
  '/api/upload',
  express.raw({ type: '*/*', limit: MAX_UPLOAD_BYTES }),
  (req, res) => {
    const token = String(req.headers['x-session-token'] || '');
    const user = getUserByToken(token);
    if (!user || user.kicked) {
      res.status(401).json({ ok: false, error: 'Authentication required to upload files.' });
      return;
    }

    const body = req.body;
    if (!Buffer.isBuffer(body) || body.length === 0) {
      res.status(400).json({ ok: false, error: 'Empty file upload.' });
      return;
    }

    const rawHeaderName = String(req.headers['x-file-name'] || 'upload.bin');
    let decodedName = 'upload.bin';
    try {
      decodedName = decodeURIComponent(rawHeaderName);
    } catch {
      decodedName = rawHeaderName;
    }

    const baseName = path.basename(decodedName).slice(0, 120) || 'upload.bin';
    const safeFileName = baseName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const id = crypto.randomUUID().slice(0, 12);
    const storedName = `${id}-${safeFileName}`;
    const targetPath = path.join(uploadsDir, storedName);

    fs.writeFileSync(targetPath, body);

    const mimeType = String(req.headers['content-type'] || 'application/octet-stream')
      .split(';')[0]
      .trim()
      .toLowerCase();

    const attachment: Attachment = {
      id,
      name: baseName,
      url: `/uploads/${storedName}`,
      mimeType,
      size: body.length,
    };

    res.json({ ok: true, attachment });
  }
);

function listUploads(): UploadedFileInfo[] {
  if (!fs.existsSync(uploadsDir)) return [];
  const entries = fs.readdirSync(uploadsDir, { withFileTypes: true });
  const files: UploadedFileInfo[] = [];

  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const fullPath = path.join(uploadsDir, entry.name);
    const stat = fs.statSync(fullPath);
    files.push({
      filename: entry.name,
      url: `/uploads/${entry.name}`,
      size: stat.size,
      createdAt: stat.mtimeMs,
    });
  }
  files.sort((a, b) => b.createdAt - a.createdAt);
  return files;
}

app.get('/api/admin/overview', (req, res) => {
  const token = String(req.headers['x-session-token'] || '');
  const user = getUserByToken(token);
  if (!user || user.kicked || !user.isHost) {
    res.status(403).json({ ok: false, error: 'Host privileges required.' });
    return;
  }

  const dbSummary = getAdminDbSummary();
  const uploads = listUploads();
  const uploadBytes = uploads.reduce((acc, f) => acc + f.size, 0);

  const overview: AdminOverview = {
    stats: {
      totalUsers: dbSummary.totalUsers,
      onlineUsers: getOnlineUserIds().size,
      channels: dbSummary.channels.length,
      totalMessages: dbSummary.totalMessages,
      uploadCount: uploads.length,
      uploadBytes,
    },
    passcode: getPasscode(),
    hostRecoveryKey: getHostRecoveryKey(),
    channels: dbSummary.channels,
    uploads,
  };

  res.json(overview);
});

app.delete('/api/admin/uploads/:filename', (req, res) => {
  const token = String(req.headers['x-session-token'] || '');
  const user = getUserByToken(token);
  if (!user || user.kicked || !user.isHost) {
    res.status(403).json({ ok: false, error: 'Host privileges required.' });
    return;
  }

  const requested = path.basename(req.params.filename || '');
  if (!requested || requested !== req.params.filename) {
    res.status(400).json({ ok: false, error: 'Invalid filename.' });
    return;
  }

  const targetPath = path.join(uploadsDir, requested);
  if (!fs.existsSync(targetPath)) {
    res.status(404).json({ ok: false, error: 'File not found.' });
    return;
  }

  fs.unlinkSync(targetPath);
  res.json({ ok: true });
});

function requireHost(req: express.Request, res: express.Response): req is express.Request & { headers: { 'x-session-token': string } } {
  const token = String(req.headers['x-session-token'] || '');
  const user = getUserByToken(token);
  if (!user || user.kicked || !user.isHost) {
    res.status(403).json({ ok: false, error: 'Host privileges required.' });
    return false;
  }
  return true;
}

app.get('/api/admin/bots', (req, res) => {
  if (!requireHost(req, res)) return;
  res.json({ ok: true, bots: listBots() });
});

app.post('/api/admin/bots', (req, res) => {
  if (!requireHost(req, res)) return;
  try {
    const { name, color, provider, baseUrl, model } = req.body ?? {};
    if (provider !== 'ollama' && provider !== 'openai') {
      res.status(400).json({ ok: false, error: 'Provider must be "ollama" or "openai".' });
      return;
    }
    const bot = createBot({
      name: String(name || ''),
      color: /^#[0-9a-f]{6}$/i.test(String(color)) ? String(color) : '#8b5cf6',
      provider,
      baseUrl: String(baseUrl || ''),
      model: String(model || ''),
    });
    res.json({ ok: true, bot });
  } catch (err) {
    res.status(400).json({ ok: false, error: err instanceof Error ? err.message : 'Invalid bot config.' });
  }
});

app.delete('/api/admin/bots/:userId', (req, res) => {
  if (!requireHost(req, res)) return;
  const ok = deleteBot(String(req.params.userId || ''));
  if (!ok) {
    res.status(404).json({ ok: false, error: 'Bot not found.' });
    return;
  }
  res.json({ ok: true });
});

async function generateAiReply(
  io: Server,
  room: Room,
  bot: import('./db.ts').AiBot,
  history: ReturnType<typeof getMessages>
): Promise<void> {
  const botIds = new Set(listBots().map((b) => b.userId));
  const context = history
    .filter((m) => !m.deleted && m.content.trim())
    .slice(-20)
    .map((m) => ({
      role: botIds.has(m.authorId) ? ('assistant' as const) : ('user' as const),
      content: `${m.authorName}: ${m.content}`,
    }));

  const messages = [
    {
      role: 'system' as const,
      content: `You are ${bot.name}, a helpful member of a small group chat called Warp. Keep replies concise and conversational. The "Name:" prefixes identify different people in the chat.`,
    },
    ...context.map((m) => ({ role: m.role, content: m.content })),
  ];

  const url =
    bot.provider === 'ollama'
      ? `${bot.baseUrl}/api/chat`
      : `${bot.baseUrl}/v1/chat/completions`;
  const body =
    bot.provider === 'ollama'
      ? { model: bot.model, messages, stream: false }
      : { model: bot.model, messages, stream: false };

  let replyText: string | null = null;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok) {
      console.error(`AI request to ${url} failed: HTTP ${response.status}`);
      return;
    }
    const data = (await response.json()) as {
      message?: { content?: string };
      choices?: Array<{ message?: { content?: string } }>;
    };
    replyText =
      (bot.provider === 'ollama' ? data.message?.content : data.choices?.[0]?.message?.content) ??
      null;
  } catch (err) {
    console.error(`AI request to ${url} failed:`, err instanceof Error ? err.message : err);
    return;
  }

  if (!replyText || !replyText.trim()) return;

  const reply = insertMessage({
    roomId: room.id,
    authorId: bot.userId,
    authorName: bot.name,
    authorColor: bot.color,
    content: replyText,
  });
  io.to(`room:${room.id}`).emit('message:new', reply);
}

function pickBotForReply(room: Room, content: string): import('./db.ts').AiBot | null {
  const bots = listBots();

  if (room.type === 'dm' && room.dmKey) {
    const dmUserIds = room.dmKey.split('::');
    const dmBot = bots.find((b) => dmUserIds.includes(b.userId));
    if (dmBot) return dmBot;
  }

  const lower = content.toLowerCase();
  const mentioned = bots.find((b) => lower.includes(`@${b.name.toLowerCase()}`));
  return mentioned ?? null;
}

app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (
      typeof err === 'object' &&
      err !== null &&
      'type' in err &&
      (err as { type?: string }).type === 'entity.too.large'
    ) {
      res.status(413).json({ ok: false, error: 'File exceeds the 25 MB limit.' });
      return;
    }
    next(err);
  }
);

const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (
      req.path.startsWith('/api') ||
      req.path.startsWith('/socket.io') ||
      req.path.startsWith('/uploads')
    ) {
      return next();
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST'],
  },
});

// userId -> Set of socketIds (supports multiple tabs per user)
const onlineSockets = new Map<string, Set<string>>();

function getOnlineUserIds(): Set<string> {
  return new Set(onlineSockets.keys());
}

function broadcastUsers(): void {
  io.emit('users:update', getAllUsers(getOnlineUserIds()));
}

function canAccessRoom(room: Room | null, userId: string): room is Room {
  if (!room) return false;
  if (room.type === 'channel') return true;
  if (!room.dmKey) return false;
  const parts = room.dmKey.split('::');
  return parts.includes(userId);
}

io.on('connection', (socket) => {
  socket.on(
    'user:join',
    (
      payload: { sessionToken?: string | null; name?: string; color?: string; passcode?: string },
      ack?: (res: {
        ok: boolean;
        error?: string;
        passcodeRequired?: boolean;
        kicked?: boolean;
        sessionToken?: string;
        user?: { id: string; name: string; color: string; isHost: boolean };
        rooms?: Room[];
        users?: ReturnType<typeof getAllUsers>;
      }) => void
    ) => {
      const name = (payload.name || '').trim().slice(0, 28);
      const color = /^#[0-9a-fA-F]{6}$/.test(payload.color || '') ? payload.color! : '#6366f1';

      if (!name) {
        ack?.({ ok: false, error: 'Display name is required.' });
        return;
      }

      const auth = authenticateOrCreateUser({
        sessionToken: payload.sessionToken,
        name,
        color,
        passcodeAttempt: payload.passcode,
      });

      if (!auth.ok) {
        ack?.({
          ok: false,
          error: auth.error,
          passcodeRequired: auth.passcodeRequired,
          kicked: auth.kicked,
        });
        return;
      }

      const { user, sessionToken } = auth;

      // Leave previous user room if re-identifying on same socket
      const prevUserId = socket.data.userId as string | undefined;
      if (prevUserId && prevUserId !== user.id) {
        const prevSet = onlineSockets.get(prevUserId);
        if (prevSet) {
          prevSet.delete(socket.id);
          if (prevSet.size === 0) onlineSockets.delete(prevUserId);
        }
        socket.leave(`user:${prevUserId}`);
      }

      socket.data.userId = user.id;
      socket.data.userName = user.name;
      socket.data.userColor = user.color;
      socket.data.isHost = user.isHost;

      let set = onlineSockets.get(user.id);
      if (!set) {
        set = new Set();
        onlineSockets.set(user.id, set);
      }
      set.add(socket.id);

      socket.join(`user:${user.id}`);

      const rooms = getRoomsForUser(user.id);
      for (const room of rooms) {
        socket.join(`room:${room.id}`);
      }

      const users = getAllUsers(getOnlineUserIds());
      ack?.({
        ok: true,
        sessionToken,
        user: { id: user.id, name: user.name, color: user.color, isHost: user.isHost },
        rooms,
        users,
      });

      broadcastUsers();
    }
  );

  socket.on(
    'room:history',
    (
      payload: { roomId: string },
      ack?: (res: { ok: boolean; messages?: ReturnType<typeof getMessages>; error?: string }) => void
    ) => {
      const userId = socket.data.userId as string | undefined;
      if (!userId) {
        ack?.({ ok: false, error: 'Not joined.' });
        return;
      }

      const room = getRoomById(payload.roomId);
      if (!canAccessRoom(room, userId)) {
        ack?.({ ok: false, error: 'Room not found or access denied.' });
        return;
      }

      socket.join(`room:${room.id}`);
      ack?.({ ok: true, messages: getMessages(room.id) });
    }
  );

  socket.on(
    'room:create',
    (
      payload: { name: string; topic?: string },
      ack?: (res: { ok: boolean; room?: Room; error?: string }) => void
    ) => {
      const userId = socket.data.userId as string | undefined;
      if (!userId) {
        ack?.({ ok: false, error: 'Not joined.' });
        return;
      }

      try {
        const room = createChannel(payload.name || '', payload.topic || '', userId);
        // Join all active sockets to the new public channel
        io.socketsJoin(`room:${room.id}`);
        io.emit('room:created', room);
        ack?.({ ok: true, room });
      } catch (err) {
        ack?.({ ok: false, error: err instanceof Error ? err.message : 'Could not create channel.' });
      }
    }
  );

  socket.on(
    'room:rename',
    (
      payload: { roomId: string; name: string; topic?: string },
      ack?: (res: { ok: boolean; room?: Room; error?: string }) => void
    ) => {
      if (!socket.data.userId || !socket.data.isHost) {
        ack?.({ ok: false, error: 'Only the host can edit channels.' });
        return;
      }

      try {
        const room = renameChannel(payload.roomId, payload.name || '', payload.topic || '');
        io.emit('room:updated', room);
        ack?.({ ok: true, room });
      } catch (err) {
        ack?.({ ok: false, error: err instanceof Error ? err.message : 'Could not update channel.' });
      }
    }
  );

  socket.on(
    'room:delete',
    (
      payload: { roomId: string },
      ack?: (res: { ok: boolean; error?: string }) => void
    ) => {
      if (!socket.data.userId || !socket.data.isHost) {
        ack?.({ ok: false, error: 'Only the host can delete channels.' });
        return;
      }

      try {
        deleteChannel(payload.roomId);
        // Cleanup games for this room
        destroyPlatformerGame(payload.roomId);
        io.emit('room:deleted', { roomId: payload.roomId });
        ack?.({ ok: true });
      } catch (err) {
        ack?.({ ok: false, error: err instanceof Error ? err.message : 'Could not delete channel.' });
      }
    }
  );

  socket.on(
    'user:kick',
    async (
      payload: { targetUserId: string },
      ack?: (res: { ok: boolean; error?: string }) => void
    ) => {
      const actorId = socket.data.userId as string | undefined;
      if (!actorId || !socket.data.isHost) {
        ack?.({ ok: false, error: 'Only the host can kick members.' });
        return;
      }
      if (!payload.targetUserId || payload.targetUserId === actorId) {
        ack?.({ ok: false, error: 'Cannot kick yourself.' });
        return;
      }

      const { ok, deletedDmRoomIds } = kickUser(payload.targetUserId);
      if (!ok) {
        ack?.({ ok: false, error: 'User not found.' });
        return;
      }

      io.to(`user:${payload.targetUserId}`).emit('user:kicked', {
        reason: 'You were removed from this chat by the host.',
      });

      const targetSockets = await io.in(`user:${payload.targetUserId}`).fetchSockets();
      for (const s of targetSockets) {
        s.disconnect(true);
      }
      onlineSockets.delete(payload.targetUserId);

      for (const roomId of deletedDmRoomIds) {
        io.emit('room:deleted', { roomId });
      }
      io.emit('user:purged', { userId: payload.targetUserId });
      broadcastUsers();
      ack?.({ ok: true });
    }
  );

  socket.on(
    'server:setPasscode',
    (
      payload: { passcode: string | null },
      ack?: (res: { ok: boolean; passcode: string | null; error?: string }) => void
    ) => {
      if (!socket.data.userId || !socket.data.isHost) {
        ack?.({ ok: false, passcode: null, error: 'Only the host can manage the join passcode.' });
        return;
      }

      const saved = setPasscode(payload.passcode);
      io.emit('server:passcodeUpdated', { passcodeRequired: Boolean(saved) });
      ack?.({ ok: true, passcode: saved });
    }
  );

  socket.on(
    'user:claimHost',
    async (
      payload: { hostKey: string },
      ack?: (res: { ok: boolean; error?: string }) => void
    ) => {
      const userId = socket.data.userId as string | undefined;
      if (!userId) {
        ack?.({ ok: false, error: 'Not joined.' });
        return;
      }

      const ok = claimHostWithKey(userId, payload.hostKey || '');
      if (!ok) {
        ack?.({ ok: false, error: 'Invalid host recovery key.' });
        return;
      }

      const allSockets = await io.fetchSockets();
      for (const s of allSockets) {
        s.data.isHost = s.data.userId === userId;
      }
      broadcastUsers();
      ack?.({ ok: true });
    }
  );

  socket.on(
    'admin:transferHost',
    async (
      payload: { targetUserId: string },
      ack?: (res: { ok: boolean; error?: string }) => void
    ) => {
      const actorId = socket.data.userId as string | undefined;
      if (!actorId || !socket.data.isHost) {
        ack?.({ ok: false, error: 'Host privileges required.' });
        return;
      }

      const ok = transferHost(actorId, payload.targetUserId);
      if (!ok) {
        ack?.({ ok: false, error: 'Could not transfer host role.' });
        return;
      }

      const allSockets = await io.fetchSockets();
      for (const s of allSockets) {
        s.data.isHost = s.data.userId === payload.targetUserId;
      }
      broadcastUsers();
      ack?.({ ok: true });
    }
  );

  socket.on(
    'admin:purgeChannel',
    (
      payload: { roomId: string },
      ack?: (res: { ok: boolean; error?: string }) => void
    ) => {
      if (!socket.data.userId || !socket.data.isHost) {
        ack?.({ ok: false, error: 'Host privileges required.' });
        return;
      }

      const ok = purgeChannelMessages(payload.roomId);
      if (!ok) {
        ack?.({ ok: false, error: 'Channel not found.' });
        return;
      }
      io.emit('room:purged', { roomId: payload.roomId });
      ack?.({ ok: true });
    }
  );

  socket.on(
    'dm:open',
    (
      payload: { targetUserId: string },
      ack?: (res: { ok: boolean; room?: Room; error?: string }) => void
    ) => {
      const userId = socket.data.userId as string | undefined;
      if (!userId) {
        ack?.({ ok: false, error: 'Not joined.' });
        return;
      }
      if (!payload.targetUserId || payload.targetUserId === userId) {
        ack?.({ ok: false, error: 'Invalid DM target.' });
        return;
      }

      const room = getOrCreateDmRoom(userId, payload.targetUserId);
      io.in(`user:${userId}`).socketsJoin(`room:${room.id}`);
      io.in(`user:${payload.targetUserId}`).socketsJoin(`room:${room.id}`);

      io.to(`user:${userId}`).emit('room:created', room);
      io.to(`user:${payload.targetUserId}`).emit('room:created', room);

      ack?.({ ok: true, room });
    }
  );

  socket.on(
    'message:send',
    (
      payload: {
        roomId: string;
        content: string;
        attachments?: Attachment[];
        snippet?: CodeSnippet | null;
        replyToId?: string | null;
      },
      ack?: (res: { ok: boolean; error?: string }) => void
    ) => {
      const userId = socket.data.userId as string | undefined;
      const userName = socket.data.userName as string | undefined;
      const userColor = socket.data.userColor as string | undefined;
      if (!userId || !userName || !userColor) {
        ack?.({ ok: false, error: 'Not joined.' });
        return;
      }

      const room = getRoomById(payload.roomId);
      if (!canAccessRoom(room, userId)) {
        ack?.({ ok: false, error: 'Room not found.' });
        return;
      }

      const validAttachments = Array.isArray(payload.attachments)
        ? payload.attachments.filter(
            (a): a is Attachment =>
              Boolean(a) &&
              typeof a.id === 'string' &&
              typeof a.name === 'string' &&
              typeof a.url === 'string' &&
              a.url.startsWith('/uploads/') &&
              typeof a.mimeType === 'string' &&
              typeof a.size === 'number'
          )
        : [];

      const validSnippet: CodeSnippet | null =
        payload.snippet &&
        typeof payload.snippet.code === 'string' &&
        payload.snippet.code.trim().length > 0
          ? {
              title: String(payload.snippet.title || '').trim().slice(0, 80),
              language: String(payload.snippet.language || 'auto').trim().slice(0, 32) || 'auto',
              code: payload.snippet.code.slice(0, 100_000),
            }
          : null;

      try {
        const message = insertMessage({
          roomId: room.id,
          authorId: userId,
          authorName: userName,
          authorColor: userColor,
          content: payload.content || '',
          attachments: validAttachments,
          snippet: validSnippet,
          replyToId: payload.replyToId ?? null,
        });
        touchUser(userId);
        io.to(`room:${room.id}`).emit('message:new', message);
        io.to(`room:${room.id}`).emit('typing:update', {
          roomId: room.id,
          userId,
          userName,
          isTyping: false,
        });
        ack?.({ ok: true });

        const bot = pickBotForReply(room, message.content);
        if (bot && bot.userId !== userId) {
          io.to(`room:${room.id}`).emit('typing:update', {
            roomId: room.id,
            userId: bot.userId,
            userName: bot.name,
            isTyping: true,
          });
          const history = getMessages(room.id, 40);
          generateAiReply(io, room, bot, history)
            .catch((err) => console.error('AI reply failed:', err))
            .finally(() => {
              io.to(`room:${room.id}`).emit('typing:update', {
                roomId: room.id,
                userId: bot.userId,
                userName: bot.name,
                isTyping: false,
              });
            });
        }
      } catch (err) {
        ack?.({ ok: false, error: err instanceof Error ? err.message : 'Failed to send.' });
      }
    }
  );

  socket.on(
    'message:edit',
    (
      payload: { messageId: string; content: string },
      ack?: (res: { ok: boolean; error?: string }) => void
    ) => {
      const userId = socket.data.userId as string | undefined;
      if (!userId) return;

      const updated = editMessage(payload.messageId, userId, payload.content || '');
      if (!updated) {
        ack?.({ ok: false, error: 'Cannot edit message.' });
        return;
      }
      io.to(`room:${updated.roomId}`).emit('message:updated', updated);
      ack?.({ ok: true });
    }
  );

  socket.on(
    'message:delete',
    (payload: { messageId: string }, ack?: (res: { ok: boolean; error?: string }) => void) => {
      const userId = socket.data.userId as string | undefined;
      if (!userId) return;

      const deleted = deleteMessage(payload.messageId, userId, Boolean(socket.data.isHost));
      if (!deleted) {
        ack?.({ ok: false, error: 'Cannot delete message.' });
        return;
      }
      io.to(`room:${deleted.roomId}`).emit('message:deleted', {
        roomId: deleted.roomId,
        messageId: deleted.id,
      });
      ack?.({ ok: true });
    }
  );

  socket.on(
    'message:react',
    (
      payload: { messageId: string; emoji: string },
      ack?: (res: { ok: boolean; error?: string }) => void
    ) => {
      const userId = socket.data.userId as string | undefined;
      const userName = socket.data.userName as string | undefined;
      if (!userId || !userName) return;

      const existing = getMessageById(payload.messageId);
      if (!existing) return;
      const room = getRoomById(existing.roomId);
      if (!canAccessRoom(room, userId)) return;

      const updated = toggleReaction(payload.messageId, userId, userName, payload.emoji);
      if (!updated) {
        ack?.({ ok: false, error: 'Cannot react.' });
        return;
      }
      io.to(`room:${updated.roomId}`).emit('message:updated', updated);
      ack?.({ ok: true });
    }
  );

  socket.on('typing:start', (payload: { roomId: string }) => {
    const userId = socket.data.userId as string | undefined;
    const userName = socket.data.userName as string | undefined;
    if (!userId || !userName) return;
    socket.to(`room:${payload.roomId}`).emit('typing:update', {
      roomId: payload.roomId,
      userId,
      userName,
      isTyping: true,
    });
  });

  socket.on('typing:stop', (payload: { roomId: string }) => {
    const userId = socket.data.userId as string | undefined;
    const userName = socket.data.userName as string | undefined;
    if (!userId || !userName) return;
    socket.to(`room:${payload.roomId}`).emit('typing:update', {
      roomId: payload.roomId,
      userId,
      userName,
      isTyping: false,
    });
  });

  // Platformer Game handlers
  socket.on('joinPlatformer', (payload: { roomId: string; userId?: string; name?: string; color?: string }, ack?: (res: { ok: boolean; error?: string }) => void) => {
    const userId = socket.data.userId as string | undefined;
    const userName = socket.data.userName as string | undefined;
    const userColor = socket.data.userColor as string | undefined;
    
    if (!userId) {
      ack?.({ ok: false, error: 'Not authenticated.' });
      return;
    }

    const roomId = payload.roomId || roomId;
    const room = getRoomById(roomId);
    if (!room) {
      ack?.({ ok: false, error: 'Room not found.' });
      return;
    }

    const name = payload.name || userName || userId;
    const color = payload.color || userColor || '#8b5cf6';
    
    const game = getOrCreatePlatformerGame(roomId);
    game.addPlayer(payload.userId || userId, name, color);
    
    // Join room if not already in it
    socket.join(`room:${roomId}`);
    
    ack?.({ ok: true });
  });

  socket.on('leavePlatformer', (payload: { roomId: string; userId?: string }, ack?: (res: { ok: boolean; error?: string }) => void) => {
    const userId = socket.data.userId as string | undefined;
    
    if (!userId) {
      ack?.({ ok: false, error: 'Not authenticated.' });
      return;
    }

    const roomId = payload.roomId;
    const game = getPlatformerGame(roomId);
    if (game) {
      game.removePlayer(payload.userId || userId);
    }
    
    ack?.({ ok: true });
  });

  socket.on('startPlatformer', (payload: { roomId: string; levelId?: string; gameMode?: string }, ack?: (res: { ok: boolean; error?: string }) => void) => {
    const userId = socket.data.userId as string | undefined;
    
    if (!userId) {
      ack?.({ ok: false, error: 'Not authenticated.' });
      return;
    }

    const roomId = payload.roomId;
    const room = getRoomById(roomId);
    if (!room) {
      ack?.({ ok: false, error: 'Room not found.' });
      return;
    }

    const mode = (payload.gameMode as any) || 'standard'
    const game = getOrCreatePlatformerGame(roomId, payload.levelId, mode)
    game.start()
    
    ack?.({ ok: true });
  });

  socket.on('platformerInput', (payload: { roomId: string; userId?: string; input: { left?: boolean; right?: boolean; jump?: boolean } }, ack?: (res: { ok: boolean; error?: string }) => void) => {
    const userId = socket.data.userId as string | undefined;
    
    if (!userId) {
      ack?.({ ok: false, error: 'Not authenticated.' });
      return;
    }

    const roomId = payload.roomId;
    const game = getPlatformerGame(roomId);
    if (game) {
      game.setInput(payload.userId || userId, payload.input);
    }
    
    ack?.({ ok: true });
  });

  socket.on('platformerSelectLevel', (payload: { roomId: string; levelId: string }, ack?: (res: { ok: boolean; error?: string }) => void) => {
    const userId = socket.data.userId as string | undefined;
    
    if (!userId) {
      ack?.({ ok: false, error: 'Not authenticated.' });
      return;
    }

    const roomId = payload.roomId;
    const game = getPlatformerGame(roomId);
    if (game) {
      const success = game.selectLevel(payload.levelId)
      ack?.({ ok: success });
      return;
    }
    
    ack?.({ ok: false, error: 'Game not found.' });
  });

  socket.on('platformerSetMode', (payload: { roomId: string; gameMode: string }, ack?: (res: { ok: boolean; error?: string }) => void) => {
    const userId = socket.data.userId as string | undefined;
    
    if (!userId) {
      ack?.({ ok: false, error: 'Not authenticated.' });
      return;
    }

    const roomId = payload.roomId;
    const game = getPlatformerGame(roomId);
    if (game) {
      const validModes = ['standard', 'timeTrial', 'survival', 'deathmatch', 'coinRush']
      if (validModes.includes(payload.gameMode)) {
        game.setGameMode(payload.gameMode as any)
        ack?.({ ok: true });
        return;
      }
    }
    
    ack?.({ ok: false, error: 'Invalid game mode.' });
  });

  socket.on('disconnect', () => {
    const userId = socket.data.userId as string | undefined;
    if (!userId) return;

    // Cleanup platformer games
    for (const [roomId, games] of roomGames) {
      const platformer = games.get('platformer')
      if (platformer) {
        // Remove player from game
        const game = getPlatformerGame(roomId)
        if (game) {
          game.removePlayer(userId)
        }
      }
    }

    const set = onlineSockets.get(userId);
    if (set) {
      set.delete(socket.id);
      if (set.size === 0) {
        onlineSockets.delete(userId);
        touchUser(userId);
        broadcastUsers();
      }
    }
  });
});

httpServer.listen(PORT, '0.0.0.0', () => {
  const lanUrls = getLanUrls(PORT);
  const activePasscode = getPasscode();
  const hostKey = getHostRecoveryKey();
  console.log('');
  console.log('  Warp server is running!');
  console.log(`  Local:    http://localhost:${PORT}`);
  if (lanUrls.length > 0) {
    for (const url of lanUrls) {
      console.log(`  Network:  ${url}  (share with anyone on your Wi-Fi/LAN)`);
    }
  }
  console.log(
    `  Passcode: ${activePasscode ? 'Enabled (required to join)' : 'Off (open on local network)'}`
  );
  console.log(`  Host Key: ${hostKey}  (use in Profile Settings to reclaim Host if needed)`);
  console.log('');
});
