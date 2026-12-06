import { fetchPublishedPhotos, mergePhotos } from './catalog.ts';
import type { Photo } from './catalog.ts';

interface Catalog { photos: Photo[]; incomplete: boolean }

let cached: { data: Catalog; expires: number } | undefined;
let pending: Promise<Catalog> | undefined;

export async function readPublicCatalog(): Promise<Catalog> {
  const [snapshot, published] = await Promise.allSettled([fetch('/catalogo.json').then(async response => {
    if (!response.ok) throw new Error('Catálogo no disponible');
    return response.json() as Promise<Catalog>;
  }), fetchPublishedPhotos(15_000)]);
  if (published.status === 'rejected') {
    if (snapshot.status === 'rejected') throw snapshot.reason;
    return { ...snapshot.value, incomplete: true };
  }
  const saved = snapshot.status === 'fulfilled' ? snapshot.value : undefined;
  return {
    photos: mergePhotos(saved?.photos.filter(photo => !photo.id.startsWith('gb_')) ?? [], published.value),
    incomplete: saved?.incomplete ?? true,
  };
}

export function getPublicCatalog() {
  if (cached && Date.now() < cached.expires) return Promise.resolve(cached.data);
  pending ??= readPublicCatalog().then(data => {
    if (!data.incomplete) cached = { data, expires: Date.now() + 20_000 };
    return data;
  }).finally(() => { pending = undefined; });
  return pending;
}
