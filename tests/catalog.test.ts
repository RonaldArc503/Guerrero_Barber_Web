import assert from 'node:assert/strict';
import test from 'node:test';
import { assertCompleteCatalog, legacyPhotos, mergePhotos, photoKey, publishedPage, serviceFromDocument, serviceSection } from '../src/lib/catalog.ts';

const id = 'a'.repeat(32);

test('hosting rejects missing or incomplete gallery data', () => {
  assert.throws(() => assertCompleteCatalog({ photos: [{}], incomplete: true }), /catálogo de galería está incompleto/);
  assert.throws(() => assertCompleteCatalog({ photos: [] }), /catálogo de galería está incompleto/);
  assert.throws(() => assertCompleteCatalog({ incomplete: false }), /catálogo de galería está incompleto/);
  assert.doesNotThrow(() => assertCompleteCatalog({ photos: [], incomplete: false }));
});

test('catalog keys match Android and keep the two sources independent', () => {
  const legacy = legacyPhotos({ hombre: {
    old: { imageUrl: 'https://res.cloudinary.com/drz8epbgr/image/upload/test.jpg' },
    hidden: { active: false, imageUrl: 'https://res.cloudinary.com/drz8epbgr/image/upload/hidden.jpg' },
    invalid: { imageUrl: 'https://unknown.example/test.jpg' },
  }, el_muro: { privatePost: { imageUrl: 'https://res.cloudinary.com/drz8epbgr/image/upload/wall.jpg' } } });
  const published = publishedPage({ rows: [
    { id, category: 'hombre', imageUrl: 'https://res.cloudinary.com/x5mkmw7u/image/upload/new.jpg', createdAt: 11 },
    { id, category: 'hombre', imageUrl: 'https://res.cloudinary.com/drz8epbgr/image/upload/wrong.jpg' },
  ], next: null });
  assert.deepEqual(mergePhotos(legacy, published.photos, legacy).map(photoKey), ['hombre:gb_' + id, 'hombre:old']);
  assert.throws(() => publishedPage({ rows: [], next: 'bad cursor' }));
});

test('services render real USD prices, including zero, and match Android sections', () => {
  assert.equal(serviceFromDocument('1', { active: true, name: ' Corte clásico ', price: 0 })?.price, 0);
  assert.equal(serviceFromDocument('1', { active: true, name: 'Corte', price: '8.00' }), undefined);
  assert.equal(serviceFromDocument('1', { active: false, name: 'Corte', price: 8 }), undefined);
  assert.equal(serviceSection('Corte y diseño'), 'Cortes');
  assert.equal(serviceSection('Afeitado de barba'), 'Barba y rostro');
  assert.equal(serviceSection('Decoloración'), 'Tratamientos');
});
