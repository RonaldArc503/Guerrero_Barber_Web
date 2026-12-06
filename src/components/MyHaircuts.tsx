import { useEffect, useRef, useState } from 'react';
import { Camera, Images, Trash2 } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { accountHref, useAccount } from '../lib/account';
import { collection, db, doc, getDocs, limit, onSnapshot, orderBy, query, startAfter } from '../lib/firestore';
import { deleteHaircut, parseHaircut, saveHaircut, setHaircutPublished } from '../lib/haircuts';
import type { PendingHaircut } from '../lib/haircuts';
import { groupHaircuts, HAIRCUTS_PER_WEEK, haircutDate, haircutWeek, haircutWeekLabel } from '../lib/haircut-weeks';
import type { Haircut } from '../lib/haircut-weeks';
import { cloudImage } from '../lib/cloud-image';
import HaircutCamera from './HaircutCamera';
import PhotoViewer from './PhotoViewer';
import Skeleton from './Skeleton';

const pageSize = 30;
type Cursor = QueryDocumentSnapshot<DocumentData>;
type Page = { photos: Haircut[]; cursor: Cursor | undefined };
type Draft = PendingHaircut & { preview: string };

function readPage(documents: Cursor[]): Page {
  return {
    photos: documents.flatMap(row => parseHaircut(row.id, row.data()) ?? []),
    cursor: documents.length === pageSize ? documents.at(-1) : undefined,
  };
}

const errorText = (error: unknown, fallback: string) => error instanceof Error && error.message ? error.message : fallback;

export default function MyHaircuts() {
  const { user, profile, loading, error } = useAccount();
  if (loading) return <Skeleton variant="account" delay={180} />;
  if (error) return <p className="notice" role="alert">{error}</p>;
  if (!user) return <div className="panel state">
    <p>Inicia sesión para ver tus cortes.</p>
    <a className="btn btn-primary" href={accountHref('/mis-cortes/')}>Iniciar sesión</a>
  </div>;
  if (!profile?.active || profile.role !== 'client') return <div className="panel state">
    <p>Mis cortes está disponible para cuentas activas de clientes.</p>
    <a className="text-link" href="/cuenta/">Volver a Mi perfil</a>
  </div>;
  return <HaircutHistory key={user.uid} user={user} name={profile.name} />;
}

function HaircutHistory({ user, name }: { user: User; name: string }) {
  const [head, setHead] = useState<Page>();
  const [older, setOlder] = useState<Page>();
  const [pageLoading, setPageLoading] = useState(false);
  const [readError, setReadError] = useState<'history' | 'pagination'>();
  const [retry, setRetry] = useState(0);
  const [currentWeek, setCurrentWeek] = useState(() => haircutWeek(Date.now()));
  const [camera, setCamera] = useState(false);
  const [draft, setDraft] = useState<Draft>();
  const [saving, setSaving] = useState('');
  const [saveError, setSaveError] = useState('');
  const [message, setMessage] = useState('');
  const [selection, setSelection] = useState('');
  const [published, setPublished] = useState<boolean>();
  const [action, setAction] = useState(false);
  const [actionError, setActionError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const headKey = useRef('');
  const cursor = older ? older.cursor : head?.cursor;
  const preview = draft?.preview;
  const photos = [...new Map([...(older?.photos ?? []), ...(head?.photos ?? [])].map(photo => [photo.id, photo])).values()]
    .sort((a, b) => b.createdAt - a.createdAt);
  const weeks = groupHaircuts(photos, currentWeek);
  const count = weeks.find(([week]) => week === currentWeek)?.[1].length ?? 0;
  const full = count >= HAIRCUTS_PER_WEEK;
  const selectedWeek = weeks.find(([, items]) => items.some(photo => photo.id === selection));
  const viewing = selectedWeek?.[1].find(photo => photo.id === selection);

  useEffect(() => {
    if (!db) { setReadError('history'); return; }
    const feed = query(collection(db, 'users', user.uid, 'haircuts'), orderBy('createdAt', 'desc'), limit(pageSize));
    return onSnapshot(feed, snapshot => {
      const next = readPage(snapshot.docs);
      const nextKey = snapshot.docs.at(-1)?.id ?? '';
      if (headKey.current !== nextKey) setOlder(undefined);
      headKey.current = nextKey;
      setHead(next);
      setReadError(undefined);
    }, () => setReadError('history'));
  }, [user.uid, retry]);

  useEffect(() => {
    const timer = setInterval(() => setCurrentWeek(haircutWeek(Date.now())), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  useEffect(() => {
    if (draft && !saving && head?.photos.some(photo => photo.id === draft.id)) {
      setDraft(undefined);
      setSaveError('');
      setMessage('Foto guardada en Mis cortes.');
    }
  }, [draft, head, saving]);

  useEffect(() => {
    setPublished(undefined);
    if (!db || !selection) return;
    return onSnapshot(doc(db, 'wall_posts', user.uid + '_' + selection), { includeMetadataChanges: true }, snapshot => {
      if (!snapshot.metadata.hasPendingWrites && !snapshot.metadata.fromCache) setPublished(snapshot.exists());
    }, () => setActionError('No pudimos comprobar si la foto está en El Muro.'));
  }, [user.uid, selection]);

  async function more() {
    if (!db || !cursor || pageLoading) return;
    const key = headKey.current;
    setPageLoading(true);
    setReadError(undefined);
    try {
      const next = readPage((await getDocs(query(collection(db, 'users', user.uid, 'haircuts'),
        orderBy('createdAt', 'desc'), startAfter(cursor), limit(pageSize)))).docs);
      if (headKey.current === key) setOlder({ ...next, photos: [...(older?.photos ?? []), ...next.photos] });
    } catch {
      setReadError('pagination');
    } finally {
      setPageLoading(false);
    }
  }

  function capture(image: Blob) {
    setCamera(false);
    setSaveError('');
    setDraft({ id: crypto.randomUUID(), image, preview: URL.createObjectURL(image) });
  }

  async function save() {
    if (!draft || saving || full) return;
    setSaving('Preparando la subida…');
    setSaveError('');
    setMessage('');
    try {
      const photo = await saveHaircut(user, draft, setSaving);
      setHead(previous => previous && !previous.photos.some(item => item.id === photo.id)
        ? { ...previous, photos: [photo, ...previous.photos] } : previous);
      setDraft(undefined);
      setMessage('Foto guardada en Mis cortes.');
    } catch (error) {
      setSaveError(errorText(error, 'No pudimos guardar la foto.'));
    } finally {
      setSaving('');
    }
  }

  function select(id: string) {
    if (action) return;
    setSelection(id);
    setConfirm(false);
    setActionError('');
  }

  function step(direction: number) {
    const items = selectedWeek?.[1] ?? [];
    const index = items.findIndex(photo => photo.id === selection);
    const next = items[index + direction];
    if (next) select(next.id);
  }

  async function changePhoto(remove: boolean) {
    if (!viewing || action || (!remove && published === undefined)) return;
    setAction(true);
    setActionError('');
    if (remove) setConfirm(false);
    try {
      if (remove) {
        await deleteHaircut(user, viewing.id);
        setSelection('');
        setOlder(previous => previous && { ...previous, photos: previous.photos.filter(photo => photo.id !== viewing.id) });
        setHead(previous => previous && { ...previous, photos: previous.photos.filter(photo => photo.id !== viewing.id) });
        setMessage('Foto eliminada.');
      } else {
        await setHaircutPublished(user, viewing, name, !published);
        setPublished(!published);
        setMessage(published ? 'Foto retirada de El Muro.' : 'Foto publicada en El Muro.');
      }
    } catch {
      setActionError(remove ? 'No pudimos eliminar la foto. Inténtalo de nuevo.' : 'No pudimos actualizar El Muro. Inténtalo de nuevo.');
    } finally {
      setAction(false);
    }
  }

  return <>
    <div className="cut-summary panel">
      <div><h2>Esta semana</h2>{head && <p role="status">{count} de {HAIRCUTS_PER_WEEK} fotos guardadas</p>}</div>
      <button className="btn btn-primary" type="button" disabled={!head || full || camera || Boolean(draft)}
        onClick={() => { setCamera(true); setMessage(''); }}><Camera size={19} aria-hidden="true" /> Abrir cámara</button>
      {full && <p className="cut-limit">Alcanzaste el límite de esta semana. Se renueva el lunes.</p>}
    </div>
    {camera && <HaircutCamera onCapture={capture} onCancel={() => setCamera(false)} />}
    {draft && <div className="cut-capture panel">
      <img src={draft.preview} alt="Vista previa de tu corte" />
      {saving && <p role="status">{saving}</p>}
      {saveError && <p className="notice" role="alert">{saveError}</p>}
      <div className="cut-actions">
        <button className="btn btn-primary" type="button" disabled={Boolean(saving) || full} onClick={() => void save()}>
          {saveError ? 'Reintentar guardado' : 'Guardar foto'}
        </button>
        <button className="btn btn-outline" type="button" disabled={Boolean(saving)}
          onClick={() => { setDraft(undefined); setSaveError(''); if (!full) setCamera(true); }}>Volver a tomar</button>
        <button className="text-link" type="button" disabled={Boolean(saving)} onClick={() => { setDraft(undefined); setSaveError(''); }}>Cancelar</button>
      </div>
    </div>}
    {message && <p className="notice" role="status">{message}</p>}
    {readError && <div className="notice" role="alert">
      <span>{readError === 'pagination' ? 'No pudimos cargar más fotos.' : 'No pudimos cargar tus cortes.'}</span>
      <button className="text-link" type="button" onClick={() => {
        if (readError === 'pagination') void more();
        else { setReadError(undefined); setRetry(retry + 1); }
      }}>Reintentar</button>
    </div>}
    {!head && !readError && <Skeleton variant="gallery" delay={180} />}
    {head && !photos.length && <div className="panel state"><Images size={26} aria-hidden="true" /><p>Tus fotos aparecerán aquí cuando guardes tu primer corte.</p></div>}
    {weeks.map(([start, items]) => <section className="cut-week" key={start} aria-labelledby={'cut-week-' + start}>
      <div className="cut-week-heading">
        <h2 id={'cut-week-' + start}>{haircutWeekLabel(start)}</h2>
        <p>{items.length === 1 ? '1 foto' : `${items.length} fotos`}</p>
      </div>
      <div className="cut-week-grid">
        {items.map((photo, index) => <button type="button" className="cut-thumbnail" key={photo.id} onClick={() => select(photo.id)}
          aria-label={`Abrir foto ${index + 1} de la semana ${haircutWeekLabel(start)}`}>
          <img src={cloudImage(photo.imageUrl, 600)} alt="" loading="lazy" decoding="async"
            onError={event => { if (event.currentTarget.src !== photo.imageUrl) event.currentTarget.src = photo.imageUrl; }} />
          {photo.createdAt > 0 && <span>{haircutDate.format(photo.createdAt)}</span>}
        </button>)}
      </div>
    </section>)}
    {cursor && <button className="btn btn-outline" type="button" disabled={pageLoading} onClick={() => void more()}>{pageLoading ? 'Cargando…' : 'Ver semanas anteriores'}</button>}
    {viewing && selectedWeek && <PhotoViewer photo={{ ...viewing, category: 'mis_cortes', title: 'Foto de mi corte' }}
      subtitle={haircutWeekLabel(selectedWeek[0])} busy={action} error={actionError} onClose={() => select('')}
      onStep={selectedWeek[1].length > 1 ? step : undefined}
      actions={confirm ? <>
        <p>¿Eliminar esta foto de tu historial y de El Muro si la publicaste?</p>
        <button className="btn btn-outline cut-delete" type="button" disabled={action} onClick={() => void changePhoto(true)}>Eliminar foto</button>
        <button className="text-link" type="button" onClick={() => setConfirm(false)}>Cancelar</button>
      </> : <>
        <button className="btn btn-outline" type="button" disabled={action || published === undefined} onClick={() => void changePhoto(false)}>
          {published ? 'Retirar de El Muro' : 'Publicar en El Muro'}
        </button>
        <button className="btn btn-outline cut-delete" type="button" disabled={action} onClick={() => setConfirm(true)}><Trash2 size={17} aria-hidden="true" /> Eliminar</button>
      </>} />}
  </>;
}
