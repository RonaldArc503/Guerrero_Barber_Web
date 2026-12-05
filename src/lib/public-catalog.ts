import type { Photo } from './catalog';

interface Catalog { photos: Photo[]; incomplete: boolean }

let cached: { data: Catalog; expires: number } | undefined;
let pending: Promise<Catalog> | undefined;

export function getPublicCatalog() {
  if (cached && Date.now() < cached.expires) return Promise.resolve(cached.data);
  pending ??= fetch('/catalogo.json').then(async response => {
    if (!response.ok) throw new Error('Catálogo no disponible');
    const data: Catalog = await response.json();
    if (!data.incomplete) cached = { data, expires: Date.now() + 60_000 };
    return data;
  }).finally(() => { pending = undefined; });
  return pending;
}
