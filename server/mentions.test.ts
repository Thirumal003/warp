import assert from 'node:assert/strict';
import test from 'node:test';
import { isNameMentioned, selectBotForReply } from './mentions.ts';

const llama = { userId: 'llama', name: 'Llama' };
const llamabot = { userId: 'llamabot', name: 'LlamaBot' };

test('mentions match a whole @Name and ignore longer names', () => {
  assert.equal(isNameMentioned('hey @Llama', 'Llama'), true);
  assert.equal(isNameMentioned('hey @llama!', 'Llama'), true);
  assert.equal(isNameMentioned('@LlamaBot what is this', 'Llama'), false);
  assert.equal(isNameMentioned('mail@Llama', 'Llama'), false);
  assert.equal(isNameMentioned('ping @LlamaBot', 'LlamaBot'), true);
});

test('channel replies use the first whole-name mention', () => {
  const room = { type: 'channel', dmKey: null };
  assert.equal(selectBotForReply(room, 'hello @Llama', [llamabot, llama])?.userId, 'llama');
  assert.equal(selectBotForReply(room, 'hello @LlamaBot', [llama, llamabot])?.userId, 'llamabot');
  assert.equal(selectBotForReply(room, 'no ping here', [llama]), null);
});

test('a direct message always selects the bot in that conversation', () => {
  const room = { type: 'dm', dmKey: 'human::llama' };
  assert.equal(selectBotForReply(room, 'hello', [llamabot, llama])?.userId, 'llama');
  assert.equal(selectBotForReply(room, '@LlamaBot', [llamabot, llama])?.userId, 'llama');
});
