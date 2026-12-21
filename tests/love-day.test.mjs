import test from 'node:test';
import assert from 'node:assert/strict';
import { loveDay } from '../assets/love-day.js';

test('timeline counts calendar days inclusively', () => {
  assert.equal(loveDay('2026-04-28', '2026-04-28'), 1);
  assert.equal(loveDay('2026-04-28', '2026-10-20'), 176);
  assert.equal(loveDay('2024-02-28', '2024-03-01'), 3);
  assert.equal(loveDay('2026-04-28', '2026-04-27'), null);
  assert.equal(loveDay('', '2026-10-20'), null);
  assert.equal(loveDay('2026-01-01', '2026-02-30'), null);
});
