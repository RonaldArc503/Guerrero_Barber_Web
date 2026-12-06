import assert from 'node:assert/strict';
import test from 'node:test';
import { monthLabel, wheelAngle } from '../src/lib/games.ts';

test('the given raffle month is displayed independently of the device timezone', () => {
  assert.equal(monthLabel('2026-12'), 'diciembre de 2026');
});

test('the selected prize lands under the pointer', () => {
  for (const count of [2, 6, 7, 11, 12]) {
    for (let index = 0; index < count; index++) {
      const remainder = (wheelAngle(index, count) + index * (360 / count)) % 360;
      assert.ok(Math.min(remainder, 360 - remainder) < 1e-8);
    }
  }
});
