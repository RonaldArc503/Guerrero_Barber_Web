import { useEffect, useState } from 'react';
import { ArrowRight, Plus, Scissors } from 'lucide-react';
import { saveFavorite } from '../lib/account';
import type { Profile } from '../lib/account';
import { parsePhoto, photoKey } from '../lib/catalog';
import type { Photo } from '../lib/catalog';
import { usePublicPhotos } from '../lib/client-catalog';
import PhotoViewer from './PhotoViewer';
import Skeleton from './Skeleton';

export default function AccountFavorites({ uid, profile }: { uid: string; profile: Profile }) {
  const hasSavedCatalogPhotos = profile.favorites.some(key => !key.startsWith('el_muro:'));
  const catalog = usePublicPhotos(hasSavedCatalogPhotos);
  const [wall, setWall] = useState<{ keys: string; photos: Photo[] }>();
  const [selected, setSelected] = useState<Photo | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const wallKeys = JSON.stringify(profile.favorites.filter(key => key.startsWith('el_muro:')));

  useEffect(() => {
    let current = true;
    const ids: string[] = JSON.parse(wallKeys);
    if (!ids.length) return;
    void import('../lib/firestore').then(async ({ db, doc, getDoc }) => {
      if (!db || !current) return;
      const results = await Promise.allSettled(ids.map(async key => {
        const snapshot = await getDoc(doc(db, 'wall_posts', key.slice('el_muro:'.length)));
        const row = snapshot.data();
        return row && parsePhoto(snapshot.id, 'el_muro', { imageUrl: row.imageUrl, title: 'Corte en El Muro' });
      }));
      if (current) setWall({ keys: wallKeys, photos: results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : []) });
    }).catch(() => { if (current) setWall({ keys: wallKeys, photos: [] }); });
    return () => { current = false; };
  }, [wallKeys]);

  const photos = [...catalog.photos, ...(wall?.keys === wallKeys ? wall.photos : [])].filter(photo => profile.favorites.includes(photoKey(photo)));
  const loadingFavorites = (hasSavedCatalogPhotos && catalog.loading) || (wallKeys !== '[]' && wall?.keys !== wallKeys);
  async function remove(photo: Photo) {
    setBusy(true);
    setProblem('');
    try {
      await saveFavorite(uid, photoKey(photo), false);
      setSelected(null);
    } catch {
      setProblem('No pudimos quitar el corte de tus favoritos.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="favorites">
    <div className="section-heading">
      <h2 className="profile-section-label">Estilos guardados</h2>
      {!loadingFavorites && <span className="profile-favorites-count" aria-live="polite">{photos.length} {photos.length === 1 ? 'guardado' : 'guardados'}</span>}
      <a className="text-link profile-gallery-link" href="/galeria/">Ver galería <ArrowRight size={16} aria-hidden="true" /></a>
    </div>
    {problem && !selected && <p className="toast" role="alert">{problem}</p>}
    {loadingFavorites && photos.length === 0 ? <Skeleton variant="favorites" /> : <>
      {photos.length === 0 && <div className={'panel state' + (profile.favorites.length ? '' : ' profile-favorites-empty')}>
        <Scissors size={27} aria-hidden="true" />
        <p>{profile.favorites.length ? 'Tus estilos guardados no están disponibles en el catálogo en este momento.' : 'Guarda fotos desde la galería para encontrarlas aquí.'}</p>
      </div>}
      <div className="photo-grid compact-grid profile-favorites-tiles">
        {photos.map(photo => <article className="photo-card" key={photoKey(photo)}>
          <button type="button" className="photo-open" aria-label={photo.title} onClick={() => setSelected(photo)}><img src={photo.imageUrl} alt="" width="320" height="360" loading="lazy" /><span>{photo.title}</span></button>
          <button className="icon-btn photo-favorite" type="button" aria-label="Quitar de favoritos" aria-pressed="true" disabled={busy} onClick={() => remove(photo)}><Scissors size={19} aria-hidden="true" /></button>
        </article>)}
        <a className="profile-add-style" href="/galeria/"><Plus size={22} aria-hidden="true" />Agregar</a>
      </div>
    </>}
    {selected && <PhotoViewer photo={selected} favorites={profile.favorites} busy={busy} error={problem} onClose={() => setSelected(null)} onFavorite={remove} />}
  </section>;
}
