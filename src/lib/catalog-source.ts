import { legacyPhotos, publishedPage, mergePhotos, LEGACY_CATALOG, PUBLISHED_CATALOG } from './catalog';
import type { Photo } from './catalog';

async function json(url: string, timeout: number) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeout) });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  return response.json() as Promise<unknown>;
}

async function livePublished() {
  const photos: Photo[] = [];
  const visited = new Set<string>();
  let cursor: string | null = null;
  do {
    const url: string = PUBLISHED_CATALOG + (cursor ? '?after=' + encodeURIComponent(cursor) : '');
    const page = publishedPage(await json(url, 25_000));
    photos.push(...page.photos);
    cursor = page.next;
    if (cursor) {
      if (visited.has(cursor)) throw new Error('Galería devolvió una página repetida');
      visited.add(cursor);
    }
  } while (cursor);
  return photos;
}

async function fetchPublicCatalog() {
  const [legacy, published] = await Promise.allSettled([
    json(LEGACY_CATALOG, 12_000).then(legacyPhotos),
    livePublished(),
  ]);
  return {
    photos: mergePhotos(legacy.status === 'fulfilled' ? legacy.value : [], published.status === 'fulfilled' ? published.value : []),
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
