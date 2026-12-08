import assert from 'node:assert/strict';
import test from 'node:test';
import { PUBLISHED_CATALOG, galleryCategoryChoices } from '../src/lib/catalog.ts';
import { readPublicCatalog } from '../src/lib/public-catalog.ts';

const next = 'a'.repeat(32);
const newest = 'b'.repeat(32);
const oldPublished = 'c'.repeat(32);
const legacy = { id: 'legacy', category: 'hombre', title: 'Anterior', createdAt: 1,
  imageUrl: 'https://res.cloudinary.com/drz8epbgr/image/upload/legacy.jpg' };
const saved = { photos: [legacy, { ...legacy, id: 'gb_' + oldPublished }], incomplete: false };
const publishedRow = (id: string, createdAt: number) => ({ id, createdAt, category: 'hombre', title: 'Corte publicado',
  imageUrl: 'https://res.cloudinary.com/x5mkmw7u/image/upload/' + id + '.webp' });

test('loads new published photos and replaces retired copies from the static snapshot', async t => {
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === '/catalogo.json') return Response.json(saved);
    if (url === PUBLISHED_CATALOG) return Response.json({ rows: [publishedRow(newest, 6)], next });
    assert.equal(url, PUBLISHED_CATALOG + '?after=' + next);
    return Response.json({ rows: [publishedRow(next, 5)], next: null });
  });
  const catalog = await readPublicCatalog();
  assert.equal(catalog.incomplete, false);
  assert.deepEqual(catalog.photos.map(photo => photo.id), ['gb_' + newest, 'gb_' + next, legacy.id]);
});

test('keeps the static catalog when the published source is unavailable', async t => {
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === '/catalogo.json') return Response.json(saved);
    return new Response(null, { status: 503 });
  });
  assert.deepEqual(await readPublicCatalog(), { ...saved, incomplete: true });
});

test('shows a category after its first photo, and hides both sources while it is disabled', async t => {
  let active = true;
  let hasPhoto = false;
  let hasLegacyPhoto = false;
  const directory = () => [
    { id: 'hombre', name: 'Hombre', active: true },
    { id: 'rizados', name: 'Rizados', active },
  ];
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (url === '/catalogo.json') return Response.json(hasLegacyPhoto
      ? { ...saved, photos: [...saved.photos, { ...legacy, id: 'legacy-rizado', category: 'rizados' }] }
      : saved);
    assert.equal(url, PUBLISHED_CATALOG);
    return Response.json({ rows: hasPhoto ? [{ ...publishedRow(newest, 6), category: 'rizados' }] : [],
      categories: directory(), next: null });
  });
  const empty = await readPublicCatalog();
  assert.deepEqual(galleryCategoryChoices(empty.photos, empty.categories).map(row => row.id), ['hombre']);
  hasPhoto = true;
  const published = await readPublicCatalog();
  assert.deepEqual(galleryCategoryChoices(published.photos, published.categories).map(row => row.id), ['hombre', 'rizados']);
  hasLegacyPhoto = true;
  active = false;
  const hidden = await readPublicCatalog();
  assert.deepEqual(hidden.photos, [legacy]);
  active = true;
  assert.equal((await readPublicCatalog()).photos[0].id, 'gb_' + newest);
});
