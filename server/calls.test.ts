import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'warp-calls-test-'));

const { _canAccessCall, _canAccessRoom, _formatDuration } = await import('./calls.ts');
const { loadOrCreateTlsConfig, parseTlsCliOptions } = await import('./tls.ts');

test('parseTlsCliOptions parses flags and env vars', () => {
  assert.deepEqual(parseTlsCliOptions([], {}), {
    httpsEnabled: false,
    certPath: null,
    keyPath: null,
  });

  assert.deepEqual(parseTlsCliOptions(['--https'], {}), {
    httpsEnabled: true,
    certPath: null,
    keyPath: null,
  });

  assert.deepEqual(parseTlsCliOptions(['--tls-cert=a.pem', '--tls-key', 'b.pem'], {}), {
    httpsEnabled: true,
    certPath: 'a.pem',
    keyPath: 'b.pem',
  });

  assert.deepEqual(parseTlsCliOptions([], { HTTPS: 'true' }), {
    httpsEnabled: true,
    certPath: null,
    keyPath: null,
  });
});

test('loadOrCreateTlsConfig generates and caches a self-signed cert', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'warp-tls-test-'));
  const first = await loadOrCreateTlsConfig({ dataDir: dir, certPath: null, keyPath: null });
  assert.equal(first.source, 'self-signed');
  assert.match(first.cert, /BEGIN CERTIFICATE/);
  assert.match(first.key, /BEGIN (EC )?PRIVATE KEY/);

  const second = await loadOrCreateTlsConfig({ dataDir: dir, certPath: null, keyPath: null });
  assert.equal(second.cert, first.cert);
  assert.equal(second.key, first.key);

  await assert.rejects(() =>
    loadOrCreateTlsConfig({ dataDir: dir, certPath: first.certPath, keyPath: null })
  );
});

test('call room access control and duration formatting', () => {
  const channel = {
    id: 'general',
    name: 'general',
    topic: '',
    type: 'channel' as const,
    dmKey: null,
    createdBy: 'system',
    createdAt: 0,
  };
  const dm = {
    id: 'dm-1',
    name: 'Direct Message',
    topic: '',
    type: 'dm' as const,
    dmKey: 'alice::bob',
    createdBy: 'alice',
    createdAt: 0,
  };

  assert.equal(_canAccessRoom(channel, 'anyone'), true);
  assert.equal(_canAccessRoom(dm, 'alice'), true);
  assert.equal(_canAccessRoom(dm, 'bob'), true);
  assert.equal(_canAccessRoom(dm, 'eve'), false);
  assert.equal(_canAccessRoom(null, 'alice'), false);

  // An invited user can join a DM call without gaining access to the DM room's chat history
  const invitedCall = {
    roomId: dm.id,
    roomType: 'dm' as const,
    dmKey: dm.dmKey,
    startedAt: 0,
    peakCount: 1,
    participants: new Map(),
    invitedUserIds: new Set(['carol']),
  };
  assert.equal(_canAccessRoom(dm, 'carol'), false);
  assert.equal(_canAccessCall(invitedCall, dm, 'carol'), true);
  assert.equal(_canAccessCall(invitedCall, dm, 'eve'), false);

  assert.equal(_formatDuration(500), '1s');
  assert.equal(_formatDuration(45_000), '45s');
  assert.equal(_formatDuration(125_000), '2m 5s');
  assert.equal(_formatDuration(3_720_000), '1h 2m');
});
