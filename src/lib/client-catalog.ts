import { useEffect, useState } from 'react';
import { getPublicCatalog } from './public-catalog';
import type { Photo } from './catalog';

export function usePublicPhotos(enabled = true) {
  const [catalog, setCatalog] = useState<{ photos: Photo[]; incomplete: boolean }>({ photos: [], incomplete: false });
  const [loading, setLoading] = useState(enabled);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) { setLoading(false); return; }
    let active = true;
    setLoading(true);
    getPublicCatalog().then(next => {
      if (active) setCatalog(next);
    }).catch(() => {
      if (active) setCatalog(previous => ({ ...previous, incomplete: true }));
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [attempt, enabled]);

  return { ...catalog, loading, retry: () => setAttempt(attempt + 1) };
}
