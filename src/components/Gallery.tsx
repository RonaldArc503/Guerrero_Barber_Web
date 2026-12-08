import Skeleton from './Skeleton';
import { useEffect, useState } from 'react';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { Images, LockKeyhole, Scissors } from 'lucide-react';
import { accountHref, saveFavorite, useAccount } from '../lib/account';
import { galleryCategoryChoices, mergePhotos, parsePhoto, photoKey } from '../lib/catalog';
import type { Photo } from '../lib/catalog';
import { usePublicPhotos } from '../lib/client-catalog';
import { cloudImage } from '../lib/cloud-image';
import PhotoViewer from './PhotoViewer';

const DEFAULT_CATEGORY = 'hombre';

export default function Gallery({ initialPhotos, initialCategories }: {
  initialPhotos: Photo[]; initialCategories: { id: string; name: string }[];
}) {
  const catalog = usePublicPhotos(true, true);
  const { user, profile, loading } = useAccount();
  const [requested, setCategory] = useState(DEFAULT_CATEGORY);
  const [selection, setSelection] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [wall, setWall] = useState<{ uid: string; photos: Photo[]; cursor?: QueryDocumentSnapshot<DocumentData>; more: boolean }>();
  const [wallLoading, setWallLoading] = useState(false);
  const [wallError, setWallError] = useState(false);
  const wallForUser = wall && wall.uid === user?.uid && profile?.active ? wall : undefined;
  const galleryChoices = catalog.loading && catalog.photos.length === 0
    ? initialCategories : galleryCategoryChoices(catalog.photos, catalog.categories);
  const choices = [...galleryChoices, { id: 'el_muro', name: 'El Muro' }];
  const category = choices.some(row => row.id === requested) ? requested : galleryChoices[0]?.id ?? DEFAULT_CATEGORY;

  useEffect(() => {
    function restore() {
      const params = new URLSearchParams(window.location.search);
      setCategory(params.get('categoria') || DEFAULT_CATEGORY);
      setSelection(params.get('foto') || '');
    }
    restore();
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);

  useEffect(() => {
    if (category === 'el_muro' && user?.uid && profile?.active && !wallForUser) void loadWall();
  }, [category, user?.uid, profile?.active]);

  async function loadWall() {
    if (!user || !profile?.active) return;
    const uid = user.uid;
    setWallLoading(true);
    setWallError(false);
    try {
      const { db, collection, getDocs, limit, orderBy, query, startAfter } = await import('../lib/firestore');
      if (!db) return;
      const feed = collection(db, 'wall_posts');
      const cursor = wallForUser?.cursor;
      const request = cursor ? query(feed, orderBy('createdAt', 'desc'), startAfter(cursor), limit(24)) :
        query(feed, orderBy('createdAt', 'desc'), limit(24));
      const page = await getDocs(request);
      const photos = page.docs.flatMap(item => {
        const row = item.data();
        const photo = parsePhoto(item.id, 'el_muro', {
          imageUrl: row.imageUrl, title: 'Corte en El Muro', createdAt: row.createdAt?.toMillis?.(),
        });
        return photo ? [photo] : [];
      });
      setWall({ uid, photos: mergePhotos(wallForUser?.photos || [], photos), cursor: page.docs.at(-1), more: page.size === 24 });
    } catch {
      setWallError(true);
    } finally {
      setWallLoading(false);
    }
  }

  function show(nextCategory: string, nextPhoto = '') {
    const url = new URL(window.location.href);
    if (nextCategory === DEFAULT_CATEGORY) url.searchParams.delete('categoria');
    else url.searchParams.set('categoria', nextCategory);
    if (nextPhoto) url.searchParams.set('foto', nextPhoto); else url.searchParams.delete('foto');
    window.history.replaceState(window.history.state, '', url);
    document.documentElement.toggleAttribute('data-gallery-filter', nextCategory !== DEFAULT_CATEGORY);
    setCategory(nextCategory);
    setSelection(nextPhoto);
    setMessage('');
  }

  function open(photo: Photo) { show(category, photoKey(photo)); }

  async function favorite(photo: Photo) {
    if (!user) {
      const params = new URLSearchParams({ categoria: photo.category, foto: photoKey(photo) });
      window.location.assign(accountHref('/galeria/?' + params.toString()));
      return;
    }
    if (!profile?.active) { setMessage('Necesitas un perfil activo para guardar estilos.'); return; }
    setBusy(true);
    setMessage('');
    try {
      await saveFavorite(user.uid, photoKey(photo), !profile.favorites.includes(photoKey(photo)));
    } catch {
      setMessage('No pudimos guardar el cambio. Intenta de nuevo.');
    } finally {
      setBusy(false);
    }
  }

  const useInitialPhotos = catalog.loading && catalog.photos.length === 0 && category === initialPhotos[0]?.category;
  const visible = category === 'el_muro' ? wallForUser?.photos || [] :
    useInitialPhotos ? initialPhotos : catalog.photos.filter(photo => photo.category === category);
  const pending = category === 'el_muro'
    ? loading || wallLoading || Boolean(profile?.active && !wallForUser && !wallError)
    : catalog.loading;
  const selectedIndex = visible.findIndex(photo => photoKey(photo) === selection);
  const photo = selectedIndex >= 0 ? visible[selectedIndex] : null;
  const favorites = profile?.active ? profile.favorites : [];

  return <>
    <nav className="chips" aria-label="Categorías de galería">
      {choices.map(({ id, name }) =>
        <button key={id} type="button" className="chip" aria-pressed={category === id} onClick={() => show(id)}>{name}</button>)}
    </nav>
    {category !== 'el_muro' && catalog.incomplete && <div className="notice" role="status">
      <span>Parte del catálogo podría estar temporalmente fuera de servicio.</span>
      <button className="text-link" type="button" onClick={catalog.retry}>Reintentar</button>
    </div>}
    {category === 'el_muro' && !loading && !profile?.active ?
      <div className="panel state"><LockKeyhole size={28} /><h2>El Muro</h2><p>Entra con tu cuenta para ver los cortes compartidos por la comunidad.</p><a href={accountHref('/galeria/?categoria=el_muro')} className="btn btn-primary" data-astro-reload>Iniciar sesión</a></div> :
      <>
        {pending && visible.length === 0 && <Skeleton variant="gallery" />}
        {useInitialPhotos && <div className="gallery-seed-alternate"><Skeleton variant="gallery" /></div>}
        {!visible.length && !pending && !(category === 'el_muro' && wallError) &&
          <div className="panel state"><Images size={28} /><p>Aún no hay fotos disponibles en esta categoría.</p></div>}
        <div className={'photo-grid' + (useInitialPhotos ? ' gallery-first-row' : '')}>
          {visible.map((photo, index) => <article key={photoKey(photo)} className="photo-card">
            <button className="photo-open" type="button" onClick={() => open(photo)} aria-label={'Ver ' + photo.title}>
              <img src={cloudImage(photo.imageUrl, 600)} alt="" width="320" height="360"
                loading={index < 2 && category === DEFAULT_CATEGORY ? 'eager' : 'lazy'} decoding="async"
                fetchPriority={index === 0 && category === DEFAULT_CATEGORY ? 'high' : undefined}
                onError={event => {
                  if (event.currentTarget.src !== photo.imageUrl) event.currentTarget.src = photo.imageUrl;
                }} /><span>{photo.title}</span>
            </button>
            <button className="icon-btn photo-favorite" type="button" aria-label={favorites.includes(photoKey(photo)) ? 'Quitar de favoritos' : 'Guardar como favorito'}
              aria-pressed={favorites.includes(photoKey(photo))} disabled={busy || loading} onClick={() => favorite(photo)}>
              <Scissors size={19} aria-hidden="true" />
            </button>
          </article>)}
        </div>
        {wallLoading && visible.length > 0 && <Skeleton variant='line' />}
        {category === 'el_muro' && (wallForUser?.more || wallError) && !wallLoading && <div className="state">
          {wallError && <p role="alert">No pudimos cargar El Muro.</p>}
          <button type="button" className="btn btn-outline" onClick={loadWall}>{wallError ? 'Reintentar' : 'Cargar más'}</button>
        </div>}
      </>}
    {message && !photo && <p className="toast" role="alert">{message}</p>}
    {photo && <PhotoViewer photo={photo} favorites={favorites} busy={busy || loading} error={message}
      subtitle={choices.find(row => row.id === category)?.name}
      onFavorite={favorite} onClose={() => show(category)}
      onStep={visible.length > 1 ? direction => open(visible[(selectedIndex + direction + visible.length) % visible.length]) : undefined} />}
  </>;
}
