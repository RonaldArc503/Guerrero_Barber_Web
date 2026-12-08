import { fetchPublishedPhotos, mergePhotos, visibleGalleryPhotos } from './catalog.ts';
import type { GalleryCategory, Photo } from './catalog.ts';

export interface Catalog { photos: Photo[]; incomplete: boolean; categories?: GalleryCategory[] }

let cached: { data: Catalog; expires: number } | undefined;
let pending: Promise<Catalog> | undefined;

export async function readPublicCatalog(): Promise<Catalog> {
  const [snapshot, published] = await Promise.allSettled([fetch('/catalogo.json').then(async response => {
    if (!response.ok) throw new Error('Catálogo no disponible');
    return response.json() as Promise<Catalog>;
  }), fetchPublishedPhotos(15_000)]);
  if (published.status === 'rejected' && snapshot.status === 'rejected') throw snapshot.reason;
  const saved = snapshot.status === 'fulfilled' ? snapshot.value : undefined;
  const categories = (published.status === 'fulfilled' ? published.value.categories : undefined) ?? cached?.data.categories ?? saved?.categories;
  const photos = published.status === 'fulfilled'
    ? mergePhotos(saved?.photos.filter(photo => !photo.id.startsWith('gb_')) ?? [], published.value.photos)
    : cached?.data.photos ?? saved?.photos ?? [];
  return {
    photos: visibleGalleryPhotos(photos, categories),
    ...(categories && { categories }),
    incomplete: (saved?.incomplete ?? true) || published.status === 'rejected',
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
