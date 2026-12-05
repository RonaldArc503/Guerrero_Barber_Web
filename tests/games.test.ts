import assert from 'node:assert/strict';
import test from 'node:test';
import { monthLabel, wheelSectors, wheelAngle } from '../src/lib/games.ts';

test('the given raffle month is displayed independently of the device timezone', () => {
  assert.equal(monthLabel('2026-12'), 'diciembre de 2026');
});

test('the selected prize lands under the pointer', () => {
  for (let index = 0; index < wheelSectors; index++) {
    assert.equal((wheelAngle(index) + index * 60) % 360, 0);
  }
});
