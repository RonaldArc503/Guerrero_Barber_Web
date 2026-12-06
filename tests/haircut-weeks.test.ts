import assert from 'node:assert/strict';
import test from 'node:test';
import { groupHaircuts, haircutWeek } from '../src/lib/haircut-weeks.ts';

test('Mis cortes changes week at midnight on Monday in El Salvador', () => {
  const monday = Date.UTC(2026, 11, 7, 6);
  assert.equal(haircutWeek(monday - 1), Date.UTC(2026, 10, 30, 6));
  assert.equal(haircutWeek(monday), monday);
  const photos = [
    { id: 'new', createdAt: monday, imageUrl: 'https://example.test/new.jpg' },
    { id: 'old', createdAt: monday - 1, imageUrl: 'https://example.test/old.jpg' },
  ];
  assert.deepEqual(groupHaircuts(photos, monday).map(([start, each]) => [start, each.map(photo => photo.id)]), [
    [monday, ['new']], [Date.UTC(2026, 10, 30, 6), ['old']],
  ]);
});
