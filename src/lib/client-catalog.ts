import { useEffect, useState } from 'react';
import { getPublicCatalog } from './public-catalog';
import type { Catalog } from './public-catalog';

export function usePublicPhotos(enabled = true, watch = false) {
  const [catalog, setCatalog] = useState<Catalog>({ photos: [], incomplete: false });
  const [loading, setLoading] = useState(enabled);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) { setLoading(false); return; }
    let active = true;
    setLoading(true);
    const refresh = () => getPublicCatalog().then(next => {
      if (active) setCatalog(next);
    }).catch(() => {
      if (active) setCatalog(previous => ({ ...previous, incomplete: true }));
    }).finally(() => {
      if (active) setLoading(false);
    });
    void refresh();
    const timer = watch ? window.setInterval(() => { if (!document.hidden) void refresh(); }, 120_000) : undefined;
    return () => { active = false; window.clearInterval(timer); };
  }, [attempt, enabled, watch]);

  return { ...catalog, loading, retry: () => setAttempt(attempt + 1) };
}
