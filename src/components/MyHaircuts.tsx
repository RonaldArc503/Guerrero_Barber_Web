import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Camera, Images, Trash2 } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { accountHref, useAccount } from '../lib/account';
import { collection, db, doc, getDocs, limit, onSnapshot, orderBy, query, startAfter } from '../lib/firestore';
import { deleteHaircut, parseHaircut, saveHaircut, setHaircutPublished } from '../lib/haircuts';
import type { PendingHaircut } from '../lib/haircuts';
import { importHaircutPhoto } from '../lib/haircut-image';
import { groupHaircuts, HAIRCUTS_PER_WEEK, haircutDate, haircutWeek, haircutWeekLabel } from '../lib/haircut-weeks';
import type { Haircut } from '../lib/haircut-weeks';
import { cloudImage } from '../lib/cloud-image';
import HaircutCamera from './HaircutCamera';
import PhotoViewer from './PhotoViewer';
import Skeleton from './Skeleton';

const pageSize = 30;
type Cursor = QueryDocumentSnapshot<DocumentData>;
type Page = { photos: Haircut[]; cursor: Cursor | undefined };
type CaptureMode = 'camera' | 'gallery';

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
  const [mode, setMode] = useState<CaptureMode>();
  const [draft, setDraft] = useState<PendingHaircut>();
  const [preview, setPreview] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [saving, setSaving] = useState('');
  const [saveError, setSaveError] = useState('');
  const [message, setMessage] = useState('');
  const [selection, setSelection] = useState('');
  const [published, setPublished] = useState<boolean>();
  const [action, setAction] = useState(false);
  const [actionError, setActionError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const headKey = useRef('');
  const captureDialog = useRef<HTMLDialogElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const cursor = older ? older.cursor : head?.cursor;
  const captureOpen = mode !== undefined;
  const hasDraft = draft !== undefined;
  const busy = preparing || Boolean(saving);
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

  useEffect(() => {
    const dialog = captureDialog.current;
    if (!captureOpen || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [captureOpen]);

  useEffect(() => {
    if (mode) captureDialog.current?.querySelector('h2')?.focus();
  }, [mode, hasDraft]);

  useEffect(() => {
    if (!draft) { setPreview(''); return; }
    const url = URL.createObjectURL(draft.image);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [draft]);

  useEffect(() => {
    if (draft && !saving && head?.photos.some(photo => photo.id === draft.id)) {
      setDraft(undefined);
      setMode(undefined);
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

  function openCamera() {
    setDraft(undefined);
    setSaveError('');
    setMessage('');
    setMode('camera');
  }

  function closeCapture() {
    if (busy) return;
    setMode(undefined);
    setDraft(undefined);
    setSaveError('');
  }

  function prepareDraft(image: Blob) {
    setDraft({ id: crypto.randomUUID(), image });
  }

  async function choosePhoto(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file || busy || full || !head) return;
    setMode('gallery');
    setDraft(undefined);
    setMessage('');
    setSaveError('');
    setPreparing(true);
    try {
      prepareDraft(await importHaircutPhoto(file));
    } catch {
      setSaveError('No pudimos abrir esa imagen. Prueba con una foto JPG o PNG.');
    } finally {
      setPreparing(false);
    }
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
      setMode(undefined);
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
    <input ref={galleryInput} type="file" accept="image/*" hidden onChange={event => void choosePhoto(event.currentTarget)} />
    <section className="cut-summary panel" aria-labelledby="cut-current-week">
      <div className="cut-summary-top">
        <div><h2 id="cut-current-week">Esta semana</h2><p>{haircutWeekLabel(currentWeek)}</p></div>
        {head && <div className="cut-quota">
          <div className="cut-slots" aria-hidden="true">
            {Array.from({ length: HAIRCUTS_PER_WEEK }, (_, index) => <span key={index} data-filled={index < count} />)}
          </div>
          <p role="status">{count} de {HAIRCUTS_PER_WEEK} fotos guardadas</p>
        </div>}
      </div>
      <div className="cut-summary-actions">
        <button className="btn btn-primary" type="button" disabled={!head || full}
          onClick={openCamera}><Camera size={19} aria-hidden="true" /> Tomar foto</button>
        <button className="btn btn-outline" type="button" disabled={!head || full}
          onClick={() => galleryInput.current?.click()}><Images size={19} aria-hidden="true" /> Elegir de galería</button>
      </div>
      {full && <p className="cut-limit">Semana completa. Elimina una foto para liberar espacio.</p>}
    </section>
    <dialog ref={captureDialog} className="cut-capture" aria-labelledby="cut-capture-title" onCancel={event => {
      event.preventDefault();
      closeCapture();
    }}>
      {captureOpen && <>
        <header className="cut-capture-header">
          <button className="icon-btn" type="button" aria-label="Volver a Mis cortes" disabled={busy} onClick={closeCapture}>
            <ArrowLeft size={22} aria-hidden="true" />
          </button>
          <h2 id="cut-capture-title" tabIndex={-1}>{draft ? 'Revisar foto' : mode === 'camera' ? 'Tomar foto' : 'Elegir de galería'}</h2>
          <span>{count} de {HAIRCUTS_PER_WEEK}</span>
        </header>
        {mode === 'camera' && !draft
          ? <HaircutCamera onCapture={prepareDraft} onChoose={() => galleryInput.current?.click()} />
          : <>
            <div className="cut-camera-stage">
              {draft && preview && <img src={preview} alt="Vista previa de tu corte" />}
              {preparing && <p className="cut-camera-status" role="status">Preparando la foto…</p>}
            </div>
            <div className="cut-review">
              {saving && <p role="status">{saving}</p>}
              {saveError && <p className="notice" role="alert">{saveError}</p>}
              {full && <p role="status">Semana completa. Vuelve al historial para liberar espacio.</p>}
              <div className="cut-review-actions">
                {draft && <button className="btn btn-primary" type="button" disabled={busy || full} onClick={() => void save()}>
                  {saveError ? 'Reintentar guardado' : 'Guardar foto'}
                </button>}
                <button className="btn btn-outline" type="button" disabled={busy || full}
                  onClick={mode === 'camera' ? openCamera : () => galleryInput.current?.click()}>
                  {mode === 'camera' ? 'Volver a tomar' : draft ? 'Elegir otra foto' : 'Elegir foto'}
                </button>
              </div>
            </div>
          </>}
      </>}
    </dialog>
    {message && <p className="notice" role="status">{message}</p>}
    {readError && <div className="notice" role="alert">
      <span>{readError === 'pagination' ? 'No pudimos cargar más fotos.' : 'No pudimos cargar tus cortes.'}</span>
      <button className="text-link" type="button" onClick={() => {
        if (readError === 'pagination') void more();
        else { setReadError(undefined); setRetry(retry + 1); }
      }}>Reintentar</button>
    </div>}
    {!head && !readError && <Skeleton variant="gallery" delay={180} />}
    <h2 className="cut-history-heading">Historial por semana</h2>
    {head && !photos.length && <div className="panel state"><Images size={26} aria-hidden="true" /><p>Aún no has registrado cortes.</p></div>}
    {weeks.map(([start, items]) => <section className="cut-week" key={start} aria-labelledby={'cut-week-' + start}>
      <div className="cut-week-heading">
        <h3 id={'cut-week-' + start}>{haircutWeekLabel(start)}</h3>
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
