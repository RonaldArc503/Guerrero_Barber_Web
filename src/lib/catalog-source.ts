import { fetchPublishedPhotos, legacyPhotos, mergePhotos, LEGACY_CATALOG } from './catalog';

async function json(url: string, timeout: number) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeout) });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json() as Promise<unknown>;
}

async function fetchPublicCatalog() {
  const [legacy, published] = await Promise.allSettled([
    json(LEGACY_CATALOG, 12_000).then(legacyPhotos),
    fetchPublishedPhotos(25_000),
  ]);
  return {
    photos: mergePhotos(legacy.status === 'fulfilled' ? legacy.value : [], published.status === 'fulfilled' ? published.value.photos : []),
    categories: published.status === 'fulfilled' ? published.value.categories : undefined,
    incomplete: legacy.status === 'rejected' || published.status === 'rejected',
  };
}

let snapshot: { data: ReturnType<typeof fetchPublicCatalog>; expires: number } | undefined;

export function loadPublicCatalog() {
  if (!snapshot || snapshot.expires <= Date.now()) {
    snapshot = {
      data: fetchPublicCatalog(),
      expires: import.meta.env.DEV ? Date.now() + 30_000 : Infinity,
    };
  }
  return snapshot.data;
}
