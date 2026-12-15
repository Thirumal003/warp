import assert from 'node:assert/strict';
import test from 'node:test';
import { formatDateDivider, formatTime, getInitials, isSameDay } from './format.ts';

function atLocal(year: number, month: number, day: number, hour = 12, minute = 34): number {
  return new Date(year, month - 1, day, hour, minute, 0).getTime();
}

test('formatTime renders 2-digit hour and minute', () => {
  const t = atLocal(2025, 6, 15, 9, 5);
  const match = formatTime(t).match(/(\d{1,2})[.:](\d{2})/);
  assert.ok(match, `unexpected format: ${formatTime(t)}`);
  assert.equal(Number(match[1]), 9);
  assert.equal(Number(match[2]), 5);
});

test('formatDateDivider labels today, yesterday, and older dates', () => {
  const now = new Date();
  const today = atLocal(now.getFullYear(), now.getMonth() + 1, now.getDate());
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const lastWeek = new Date(today);
  lastWeek.setDate(lastWeek.getDate() - 7);

  assert.equal(formatDateDivider(today), 'Today');
  assert.equal(formatDateDivider(yesterday.getTime()), 'Yesterday');
  const label = formatDateDivider(lastWeek.getTime());
  assert.match(label, /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun),? /);
});

test('isSameDay compares calendar dates, not raw time', () => {
  const morning = atLocal(2025, 3, 10, 0, 1);
  const night = atLocal(2025, 3, 10, 23, 59);
  const nextDay = atLocal(2025, 3, 11, 0, 1);
  assert.equal(isSameDay(morning, night), true);
  assert.equal(isSameDay(morning, nextDay), false);
});

test('getInitials handles single names, multi names, and empties', () => {
  assert.equal(getInitials('Ada Lovelace'), 'AL');
  assert.equal(getInitials('  Grace   Hopper  '), 'GH');
  assert.equal(getInitials('Cher'), 'CH');
  assert.equal(getInitials(''), '?');
  assert.equal(getInitials('   '), '?');
});
