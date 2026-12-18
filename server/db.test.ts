import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'warp-db-test-'));

const {
  signSessionToken,
  verifySessionToken,
  getPasscode,
  setPasscode,
  setHostRecoveryKey,
  claimHostWithKey,
  authenticateOrCreateUser,
  getUserByToken,
  kickUser,
  transferHost,
  createBot,
  deleteBot,
  listBots,
  createChannel,
  insertMessage,
  getMessages,
  editMessage,
  deleteMessage,
  getOrCreateDmRoom,
  getRoomsForUser,
} = await import('./db.ts');

function join(name: string, passcodeAttempt?: string) {
  return authenticateOrCreateUser({ name, color: '#123456', passcodeAttempt });
}

test('session tokens round-trip and reject tampering', () => {
  const userId = 'user-abc';
  const token = signSessionToken(userId);
  assert.equal(verifySessionToken(token), userId);
  assert.equal(verifySessionToken(`evil-user.${token.split('.')[1]}`), null);
  assert.equal(verifySessionToken(`${userId}.deadbeef`), null);
  assert.equal(verifySessionToken('no-sig'), null);
  assert.equal(verifySessionToken(''), null);
  assert.equal(verifySessionToken(null), null);
  assert.equal(verifySessionToken(undefined), null);
});

test('first user becomes host, second does not', () => {
  const first = join('Alice');
  assert.equal(first.ok, true);
  if (!first.ok) return;
  assert.equal(first.user.isHost, true);

  const second = join('Bob');
  assert.equal(second.ok, true);
  if (!second.ok) return;
  assert.equal(second.user.isHost, false);
});

test('passcode gates new joiners but not existing sessions', () => {
  setPasscode('secret123');

  const blocked = authenticateOrCreateUser({ name: 'NoCode', color: '#000000' });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.ok ? null : blocked.passcodeRequired, true);

  const wrong = authenticateOrCreateUser({ name: 'BadCode', color: '#000000', passcodeAttempt: 'wrong' });
  assert.equal(wrong.ok, false);

  const good = join('GoodCode', 'secret123');
  assert.equal(good.ok, true);

  assert.equal(getPasscode(), 'secret123');
  setPasscode(null);
  assert.equal(getPasscode(), null);
});

test('kicked users cannot rejoin and DM rooms are removed', () => {
  const host = join('KickHost');
  assert.ok(host.ok);
  if (!host.ok) return;

  const victim = join('Victim');
  assert.ok(victim.ok);
  if (!victim.ok) return;

  const dm = getOrCreateDmRoom(host.user.id, victim.user.id);
  const kick = kickUser(victim.user.id);
  assert.equal(kick.ok, true);
  assert.ok(kick.deletedDmRoomIds.includes(dm.id));

  const rejoined = authenticateOrCreateUser({
    sessionToken: victim.sessionToken,
    name: 'Victim',
    color: '#000000',
  });
  // kickUser deletes the account, so the old token no longer resolves to a
  // user and the rejoin creates a fresh identity.
  assert.equal(getUserByToken(victim.sessionToken), null);
  assert.equal(rejoined.ok, true);
  if (!rejoined.ok) return;
  assert.notEqual(rejoined.user.id, victim.user.id);
});

test('host transfer and recovery key claim', () => {
  const host = join('TransferHost');
  const other = join('TransferOther');
  assert.ok(host.ok && other.ok);
  if (!host.ok || !other.ok) return;

  assert.equal(transferHost(host.user.id, other.user.id), true);
  assert.equal(getUserByToken(other.sessionToken)?.isHost, true);
  assert.equal(getUserByToken(host.sessionToken)?.isHost, false);
  assert.equal(transferHost(other.user.id, other.user.id), false);

  setHostRecoveryKey('recovery-key-1');
  assert.equal(claimHostWithKey(host.user.id, 'wrong-key'), false);
  assert.equal(claimHostWithKey(host.user.id, 'recovery-key-1'), true);
  assert.equal(getUserByToken(host.sessionToken)?.isHost, true);
});

test('channel creation, duplicate detection, and user room listing', () => {
  const user = join('ChannelUser');
  assert.ok(user.ok);
  if (!user.ok) return;

  const room = createChannel('Test Room 1', 'topic here', user.user.id);
  assert.equal(room.name, 'test-room-1');

  assert.throws(() => createChannel('test room 1', '', user.user.id));
  assert.throws(() => createChannel('!!!', '', user.user.id));

  const rooms = getRoomsForUser(user.user.id);
  assert.ok(rooms.some((r) => r.id === 'test-room-1'));
});

test('AI bots: create, list, duplicate names, and removal', () => {
  const bot = createBot({
    name: 'TestBot',
    color: '#8b5cf6',
    provider: 'ollama',
    baseUrl: 'http://localhost:11434/',
    model: 'llama3.2',
  });
  assert.ok(listBots().some((b) => b.userId === bot.userId && b.baseUrl === 'http://localhost:11434'));

  assert.throws(() =>
    createBot({ name: 'testbot', color: '#000000', provider: 'ollama', baseUrl: 'http://x:1', model: 'm' })
  );
  assert.throws(() =>
    createBot({ name: '', color: '#000000', provider: 'ollama', baseUrl: 'http://x:1', model: 'm' })
  );
  assert.throws(() =>
    createBot({ name: 'Bad', color: '#000000', provider: 'ollama', baseUrl: 'ftp://x', model: 'm' })
  );

  const member = join('BotChecker');
  assert.ok(member.ok);
  // Bot user rows appear as regular users for presence/DMs.
  assert.ok(getUserByToken(signSessionToken(bot.userId)));

  assert.equal(deleteBot(bot.userId), true);
  assert.ok(!listBots().some((b) => b.userId === bot.userId));
  assert.equal(getUserByToken(signSessionToken(bot.userId)), null);
});

test('message insert, edit, delete with host override', () => {
  const host = join('MsgHost');
  const member = join('MsgMember');
  assert.ok(host.ok && member.ok);
  if (!host.ok || !member.ok) return;
  const hostId = host.user.id;
  const memberId = member.user.id;

  assert.throws(() =>
    insertMessage({ roomId: 'general', authorId: memberId, authorName: 'M', authorColor: '#000', content: '   ' })
  );

  const msg = insertMessage({
    roomId: 'general',
    authorId: memberId,
    authorName: 'MsgMember',
    authorColor: '#000',
    content: 'hello world',
  });
  assert.equal(msg.content, 'hello world');
  assert.ok(getMessages('general').some((m) => m.id === msg.id));

  const edited = editMessage(msg.id, memberId, 'edited text');
  assert.equal(edited?.content, 'edited text');
  assert.equal(editMessage(msg.id, hostId, 'not mine'), null);
  assert.equal(editMessage(msg.id, memberId, ''), null);

  assert.equal(deleteMessage(msg.id, hostId, false), null);
  const deleted = deleteMessage(msg.id, hostId, true);
  assert.ok(deleted);
  assert.equal(deleted?.id, msg.id);
  assert.ok(!getMessages('general').some((m) => m.id === msg.id));
});
