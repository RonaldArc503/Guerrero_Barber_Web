import { useEffect, useState } from 'react';
import { ArrowLeft, ChevronRight, Images, Search, Trash2 } from 'lucide-react';
import type { User } from 'firebase/auth';
import { accountHref, retryAccountProfile, useAccount } from '../lib/account';
import { readRecordDirectory, readRecordPhotos, type RecordClient, type RecordDirectory } from '../lib/client-records';
import { deleteHaircut } from '../lib/haircuts';
import { groupHaircuts, haircutWeek, haircutWeekLabel } from '../lib/haircut-weeks';
import { loyaltyStaffRole } from '../lib/loyalty-access';
import HaircutWeekGrid from './HaircutWeekGrid';
import PhotoViewer from './PhotoViewer';
import Skeleton from './Skeleton';

export default function ClientRecords() {
  const { user, profile, loading, error } = useAccount();
  const role = loyaltyStaffRole(profile?.role);

  if (loading) return <Skeleton variant="account" delay={180} />;
  if (error) return <div className="notice" role="alert">
    <span>{error}</span>
    <button className="text-link" type="button" onClick={retryAccountProfile}>Reintentar</button>
  </div>;
  if (!user) return <div className="panel state">
    <p>Inicia sesión para consultar expedientes.</p>
    <a className="btn btn-primary" href={accountHref('/expedientes/')}>Iniciar sesión</a>
  </div>;
  if (!profile?.active || !role) return <div className="panel state">
    <p>Expedientes está disponible para administradores y barberos con una cuenta activa.</p>
    <a className="text-link" href="/cuenta/">Volver a Mi perfil</a>
  </div>;

  return <Directory key={user.uid + ':' + role} user={user} admin={role === 'admin'} />;
}

const searchable = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es');

function Directory({ user, admin }: { user: User; admin: boolean }) {
  const [directory, setDirectory] = useState<RecordDirectory>();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<RecordClient>();

  useEffect(() => {
    const controller = new AbortController();
    void readRecordDirectory(user, controller.signal).then(data => {
      if (!controller.signal.aborted) setDirectory(data);
    }, () => {
      if (!controller.signal.aborted) setError(true);
    });
    return () => controller.abort();
  }, [user, attempt]);

  if (selected) return <RecordHistory key={selected.id} user={user} client={selected}
    canDelete={admin && directory?.canDelete === true} onBack={() => setSelected(undefined)} />;
  if (error) return <div className="notice" role="alert">
    <span>No pudimos cargar los expedientes.</span>
    <button type="button" className="text-link" onClick={() => {
      setError(false);
      setAttempt(value => value + 1);
    }}>Reintentar</button>
  </div>;
  if (!directory) return <Skeleton variant="account" delay={180} />;
  if (!directory.clients.length) return <div className="panel state"><p>Aún no hay clientes registrados.</p></div>;

  const terms = searchable(search.trim()).split(/\s+/);
  const matches = directory.clients.filter(({ name }) => terms.every(term => searchable(name).includes(term)));

  return <section className="record-directory" aria-labelledby="record-directory-title">
    <h2 id="record-directory-title">Clientes</h2>
    <label className="record-search">
      <span>Buscar por nombre</span>
      <span><Search size={18} aria-hidden="true" /><input type="search" value={search}
        onChange={event => setSearch(event.target.value)} /></span>
    </label>
    {matches.length ? <ul className="panel record-clients">
      {matches.map(client => <li key={client.id}>
        <button type="button" onClick={() => setSelected(client)}>
          <span>{client.name}</span><ChevronRight size={19} aria-hidden="true" />
        </button>
      </li>)}
    </ul> : <div className="panel state"><p role="status">No encontramos clientes que coincidan.</p></div>}
  </section>;
}

type HistoryPage = Awaited<ReturnType<typeof readRecordPhotos>>;

function RecordHistory({ user, client, canDelete, onBack }: {
  user: User; client: RecordClient; canDelete: boolean; onBack: () => void;
}) {
  const [page, setPage] = useState<HistoryPage>();
  const [error, setError] = useState<'history' | 'more'>();
  const [attempt, setAttempt] = useState(0);
  const [paging, setPaging] = useState(false);
  const [selected, setSelected] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    let current = true;
    void readRecordPhotos(user, client.id).then(data => {
      if (current) setPage(data);
    }, () => {
      if (current) setError('history');
    });
    return () => { current = false; };
  }, [user, client.id, attempt]);

  const weeks = groupHaircuts(page?.photos ?? [], haircutWeek(Date.now()));
  const week = weeks.find(([, items]) => items.some(photo => photo.id === selected));
  const viewing = week?.[1].find(photo => photo.id === selected);

  async function more() {
    if (!page?.cursor || paging) return;
    setPaging(true);
    setError(undefined);
    try {
      const next = await readRecordPhotos(user, client.id, page.cursor);
      setPage(previous => ({ ...next, photos: [...(previous?.photos ?? []), ...next.photos] }));
    } catch {
      setError('more');
    } finally {
      setPaging(false);
    }
  }

  function select(id: string) {
    if (deleting) return;
    setSelected(id);
    setConfirm(false);
    setDeleteError('');
  }

  function step(direction: number) {
    if (!week || deleting) return;
    const index = week[1].findIndex(photo => photo.id === selected);
    const next = week[1][index + direction];
    if (next) select(next.id);
  }

  async function remove() {
    if (!canDelete || !viewing || deleting) return;
    setDeleting(true);
    setDeleteError('');
    setMessage('');
    try {
      await deleteHaircut(user, viewing.id, client.id);
      setSelected('');
      setConfirm(false);
      setPage(previous => previous && { ...previous, photos: previous.photos.filter(photo => photo.id !== viewing.id) });
      setMessage('Foto eliminada del expediente.');
    } catch {
      setDeleteError('No pudimos confirmar la eliminación. Inténtalo de nuevo.');
    } finally {
      setDeleting(false);
    }
  }

  return <section aria-labelledby="record-client-title">
    <button className="text-link" type="button" onClick={onBack}><ArrowLeft size={16} aria-hidden="true" /> Volver a clientes</button>
    <h2 className="record-client-title" id="record-client-title">{client.name}</h2>
    {message && <p className="notice" role="status">{message}</p>}
    {error && <div className="notice" role="alert">
      <span>{error === 'history' ? 'No pudimos cargar el historial.' : 'No pudimos cargar más fotos.'}</span>
      <button className="text-link" type="button" onClick={() => {
        if (error === 'more') void more();
        else { setError(undefined); setAttempt(value => value + 1); }
      }}>Reintentar</button>
    </div>}
    {!page && !error && <Skeleton variant="gallery" delay={180} />}
    {page && <>
      <h2 className="cut-history-heading">Historial por semana</h2>
      {!page.photos.length && !page.cursor && <div className="panel state"><Images size={26} aria-hidden="true" />
        <p>Este cliente aún no tiene fotos de cortes.</p>
      </div>}
      <HaircutWeekGrid weeks={weeks} onSelect={select} />
      {page.cursor && <button className="btn btn-outline" type="button" disabled={paging} onClick={() => void more()}>
        {paging ? 'Cargando…' : 'Ver semanas anteriores'}
      </button>}
    </>}
    {viewing && week && <PhotoViewer photo={{ ...viewing, category: 'mis_cortes', title: 'Foto del expediente' }}
      subtitle={haircutWeekLabel(week[0])} onClose={() => select('')} onStep={week[1].length > 1 ? step : undefined}
      busy={deleting} error={deleteError} actions={!canDelete ? false : confirm ? <>
        <p>¿Eliminar esta foto del expediente y de El Muro si está publicada?</p>
        <button className="btn btn-outline cut-delete" type="button" disabled={deleting} onClick={() => void remove()}>
          {deleting ? 'Eliminando…' : 'Eliminar foto'}
        </button>
        <button className="text-link" type="button" disabled={deleting} onClick={() => {
          setConfirm(false);
          setDeleteError('');
        }}>Cancelar</button>
      </> : <button className="btn btn-outline cut-delete" type="button" onClick={() => setConfirm(true)}>
        <Trash2 size={17} aria-hidden="true" /> Eliminar
      </button>} />}
  </section>;
}
