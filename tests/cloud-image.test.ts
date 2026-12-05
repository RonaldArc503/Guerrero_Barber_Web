import assert from 'node:assert/strict';
import test from 'node:test';
import { cloudImage, coverSources } from '../src/lib/cloud-image.ts';

const original = 'https://res.cloudinary.com/drz8epbgr/image/upload/v123/barber/photos/mis_cortes/corte.jpg';

test('photo delivery keeps the original Cloudinary account and asset', () => {
  const thumbnail = cloudImage(original, 600);
  assert.equal(thumbnail, original.replace('/image/upload/', '/image/upload/f_auto,q_auto,w_600,c_limit/'));
  assert.equal(cloudImage(thumbnail, 600), thumbnail);
  assert.equal(cloudImage('/media/logo-guerrero-android.png', 600), '/media/logo-guerrero-android.png');
  assert.equal(coverSources(original).split(', ').length, 3);
});
