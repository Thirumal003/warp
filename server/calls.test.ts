import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'warp-calls-test-'));

const { _canAccessCall, _canAccessRoom, _formatDuration } = await import('./calls.ts');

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
