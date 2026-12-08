import Skeleton from './Skeleton';
import { useEffect, useRef, useState } from 'react';
import { Check, Gift, LockKeyhole, QrCode, Scissors, X } from 'lucide-react';
import type { DocumentSnapshot, QuerySnapshot } from 'firebase/firestore';
import { db, collection, doc, limit, listenWithRetry, onSnapshot, orderBy, query, where } from '../lib/firestore';
import { CLUB_PROGRAM_PAUSED, CLUB_PROGRAM_UNAVAILABLE, joinClub, qrPayload, readClubProgram } from '../lib/loyalty';

interface ClubAccount {
  token: string;
  completed: number;
  required: number | null;
  rewardPercent: number | null;
  lastVisit: Date | null;
  rewardReady: boolean;
}

interface Movement { id: string; label: string; date: Date | null; type: string }
interface Claim { title: string; required: number | null }

const displayDate = new Intl.DateTimeFormat('es-SV', { dateStyle: 'medium', timeZone: 'America/El_Salvador' });
const dayKey = new Intl.DateTimeFormat('en-CA', { dateStyle: 'short', timeZone: 'America/El_Salvador' });
const rewardLabel = (percent: number) => percent === 100 ? 'Un corte gratis' : percent + '% de descuento';

export default function LoyaltyClub({ uid, name }: { uid: string; name: string }) {
  const [account, setAccount] = useState<ClubAccount | null>();
  const [history, setHistory] = useState<Movement[]>();
  const [rewards, setRewards] = useState<number[]>([]);
  const [program, setProgram] = useState<ReturnType<typeof readClubProgram>>();
  const [error, setError] = useState('');
  const [accountIssue, setAccountIssue] = useState('');
  const [programError, setProgramError] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [rewardsError, setRewardsError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [activated, setActivated] = useState(false);
  const [qr, setQr] = useState<'visit' | 'reward' | null>(null);
  const [attempt, setAttempt] = useState(0);
  const cardHeading = useRef<HTMLHeadingElement>(null);
  const retryReads = () => setAttempt(value => value + 1);

  useEffect(() => {
    if (!db) return;
    const accountRef = doc(db, 'loyaltyAccounts', uid);
    return listenWithRetry<DocumentSnapshot>((next, fail) =>
      onSnapshot(accountRef, { includeMetadataChanges: true }, next, fail), snapshot => {
      const row = snapshot.data();
      if (snapshot.metadata.hasPendingWrites) return;
      if (!row && snapshot.metadata.fromCache) {
        setAccountIssue('Esperando conexión para consultar tu tarjeta.');
        return;
      }
      setAccountIssue('');
      if (!row?.availableRewardId) setQr(current => current === 'reward' ? null : current);
      setAccount(row ? {
        token: typeof row.qrToken === 'string' ? row.qrToken : '',
        completed: Math.max(0, Number(row.completedVisits) || 0),
        required: Number.isInteger(row.requiredVisits) && row.requiredVisits > 0 ? row.requiredVisits : null,
        rewardPercent: Number(row.rewardPercent) || null,
        rewardReady: Boolean(row.availableRewardId),
        lastVisit: row.lastVisitAt?.toDate?.() || null,
      } : null);
    }, () => setAccountIssue('No pudimos actualizar tu tarjeta de lealtad.')).stop;
  }, [uid, attempt]);

  useEffect(() => {
    if (!db) return;
    const programRef = doc(db, 'loyaltyPrograms', 'default');
    return listenWithRetry<DocumentSnapshot>((next, fail) =>
      onSnapshot(programRef, { includeMetadataChanges: true }, next, fail), snapshot => {
      if (snapshot.metadata.hasPendingWrites || (!snapshot.exists() && snapshot.metadata.fromCache)) return;
      setProgram(readClubProgram(snapshot.data()));
      setProgramError(false);
    }, () => setProgramError(true)).stop;
  }, [attempt]);

  const registered = Boolean(account);
  useEffect(() => {
    if (activated && registered && !busy) cardHeading.current?.focus({ preventScroll: true });
  }, [activated, registered, busy]);

  useEffect(() => {
    if (!db || !registered) return;
    const accountRef = doc(db, 'loyaltyAccounts', uid);
    const historyQuery = query(collection(accountRef, 'transactions'), orderBy('createdAt', 'desc'), limit(30));
    const rewardsQuery = query(collection(accountRef, 'rewards'), where('status', '==', 'AVAILABLE'), limit(10));
    const historyWatcher = listenWithRetry<QuerySnapshot>((next, fail) =>
      onSnapshot(historyQuery, { includeMetadataChanges: true }, next, fail), page => {
      if (page.metadata.hasPendingWrites || (page.empty && page.metadata.fromCache)) return;
      setHistoryError(false);
      setHistory(page.docs.map(item => {
        const row = item.data();
        const label = row.type === 'EARN' ? row.serviceName || 'Visita registrada' :
          row.type === 'REWARD_REDEEMED' || row.type === 'REDEEM' ? 'Recompensa canjeada' :
          ['REWARD_UNLOCKED', 'REWARD_UNLOCK', 'UNLOCK'].includes(row.type) ? 'Recompensa desbloqueada' :
          row.type === 'ADMIN_ADJUSTMENT' ? 'Corrección administrativa' : 'Movimiento del Club';
        return { id: item.id, label, date: row.createdAt?.toDate?.() || null, type: String(row.type) };
      }));
    }, () => setHistoryError(true));
    const rewardsWatcher = listenWithRetry<QuerySnapshot>((next, fail) =>
      onSnapshot(rewardsQuery, { includeMetadataChanges: true }, next, fail), page => {
      if (page.metadata.hasPendingWrites || (page.empty && page.metadata.fromCache)) return;
      setRewardsError(false);
      setRewards(page.docs.map(item => Number(item.data().discountPercent)).filter(percent => percent > 0 && percent <= 100));
    }, () => setRewardsError(true));
    return () => { historyWatcher.stop(); rewardsWatcher.stop(); };
  }, [uid, registered, attempt]);

  async function join() {
    setBusy(true);
    setError('');
    try { setActivated(await joinClub(uid, name)); }
    catch (failure) {
      const message = failure instanceof Error ? failure.message : '';
      setError(message === CLUB_PROGRAM_PAUSED || message === CLUB_PROGRAM_UNAVAILABLE
        ? message : 'No pudimos activar tu tarjeta. Intenta de nuevo.');
    }
    finally { setBusy(false); }
  }

  if (!account && (account === undefined || accountIssue)) return accountIssue ? <div className="panel state">
    <p role="status">{accountIssue}</p><button className="btn btn-outline" type="button" onClick={retryReads}>Reintentar</button>
  </div> : <Skeleton variant="loyalty" />;

  if (!account || busy) {
    const activating = busy || activated;
    return <div className="loyalty-layout">
      <section className={`club-frame club-unlock${activating ? ' club-unlock-pending' : ''}`} aria-labelledby="club-entrance-title">
        <span className="club-lock" aria-hidden="true"><LockKeyhole size={27} /></span>
        <h2 id="club-entrance-title">Activa tu tarjeta</h2>
        {program && <ClubStamps required={program.requiredVisits} preview />}
        <p role="status">{activating ? 'Estamos preparando tu tarjeta.' : program ?
          `Completa ${program.requiredVisits} sellos y obtén ${rewardLabel(program.rewardPercent).toLowerCase()}.` :
          'Acumula sellos con tus visitas a la barbería.'}</p>
        {error && <p role="alert">{error}</p>}
        {programError && <p role="status">No pudimos consultar el programa de Lealtad. <button className="text-link" type="button" onClick={retryReads}>Reintentar</button></p>}
        <button type="button" className="btn btn-primary" disabled={activating} onClick={join}>
          {activating ? 'Activando…' : 'Activar mi tarjeta'} <Gift size={17} aria-hidden="true" />
        </button>
      </section>
    </div>;
  }

  // Open cycles follow the current program. An earned reward keeps its original milestone.
  const currentTarget = program?.requiredVisits ?? account.required;
  const required = account.rewardReady ? account.required ?? currentTarget : currentTarget;
  const completed = required ? Math.min(required, account.completed) : account.completed;
  const today = account.lastVisit && dayKey.format(account.lastVisit) === dayKey.format(new Date());
  const rewardPercent = rewards[0] ?? account.rewardPercent;
  const prize = rewardPercent === 100 ? 'Corte gratis' : rewardPercent ? rewardLabel(rewardPercent) : 'Recompensa';
  return <div className="loyalty-layout">
    {(accountIssue || programError || historyError || rewardsError) && <div className="notice" role="status" style={{ gridColumn: '1 / -1', marginBottom: 0 }}>
      <span>{accountIssue || 'Parte de los datos de Lealtad no está disponible.'}</span>
      <button className="text-link" type="button" onClick={retryReads}>Reintentar</button>
    </div>}
    <section className={`club-frame loyalty-card${activated ? ' club-card-reveal' : ''}`}>
      <div className="loyalty-card-heading">
        <img src="/media/monograma.webp" alt="" width="52" height="52" />
        <div>
          <h2 ref={cardHeading} tabIndex={-1} aria-describedby={activated ? 'loyalty-activated' : undefined}>Tus sellos</h2>
        </div>
        {activated && <p className="loyalty-activated" id="loyalty-activated"><Check size={15} aria-hidden="true" /> Tarjeta activada</p>}
      </div>
      <div className="loyalty-progress">
        <strong>{completed} <span>{required ? `de ${required}` : 'sellos'}</span></strong>
        {required && <progress value={completed} max={required} aria-label="Sellos de lealtad" />}
      </div>
      {required && <ClubStamps required={required} completed={completed} />}
      {!account.rewardReady && <p>{today ? 'Tu visita de hoy ya está registrada.' : 'Completa tus sellos para desbloquear tu recompensa.'}</p>}
      {account.token && !account.rewardReady && <button type="button" className="btn btn-primary" onClick={() => setQr('visit')}><QrCode size={19} /> Mi QR</button>}
      {!account.token && <p role="status">Tu código QR aún no está disponible.</p>}
    </section>
    <div className={`loyalty-side${activated ? ' club-side-reveal' : ''}`}>
      {account.rewardReady ? <section className="panel reward-ticket" aria-labelledby="reward-ticket-title">
        <h2 id="reward-ticket-title">{prize}</h2>
        <p>Tu premio está listo para canjear en la barbería.</p>
        <button type="button" className="btn btn-primary" disabled={!account.token} onClick={() => setQr('reward')}>
          <Gift size={18} aria-hidden="true" /> {rewardPercent === 100 ? 'Canjear mi corte gratis' : 'Canjear mi recompensa'}
        </button>
      </section> : <section className="panel rewards-panel"><h2><Gift size={22} /> Recompensas</h2>
        {rewards.length > 0 ? <ul>{rewards.map((percent, index) => <li key={index}>{rewardLabel(percent)} disponible</li>)}</ul> :
          program ? <p>Al completar {program.requiredVisits} sellos obtienes {rewardLabel(program.rewardPercent).toLowerCase()}.</p> :
          program === undefined && !programError ? <Skeleton variant="line" /> : <p role="status">La recompensa vigente no está disponible en este momento.</p>}
      </section>}
      <section className="panel history-panel"><h2>Historial</h2>
        {historyError && <p role="status">Parte del historial no está disponible.</p>}
        {history?.length ? <ul>{history.map(move => <li key={move.id}><span>{move.label}</span>
          {move.date && <time dateTime={move.date.toISOString()}>{displayDate.format(move.date)}</time>}
          {move.type === 'EARN' && <strong>+1 sello</strong>}
        </li>)}</ul> : !historyError && (history === undefined ? <Skeleton variant="history" /> : <p>Todavía no tienes visitas registradas.</p>)}
      </section>
    </div>
    {qr && <QrDialog token={account.token} claim={qr === 'reward' ? { title: prize, required } : undefined} close={() => setQr(null)} />}
  </div>;
}

function ClubStamps({ required, completed = 0, preview = false, claim = false }: {
  required: number; completed?: number; preview?: boolean; claim?: boolean;
}) {
  if (required > 16) return null;
  return <div className={`stamps${preview ? ' club-preview-stamps' : ''}`} aria-hidden="true">
    {Array.from({ length: required }, (_, index) =>
      <span className={index < completed ? 'filled' : ''} key={index} style={{ animationDelay: `${240 + index * 55}ms` }}>
        {claim ? <Check size={17} /> : <Scissors size={17} />}
      </span>
    )}
  </div>;
}

function QrDialog({ token, claim, close }: { token: string; claim?: Claim; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [image, setImage] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    let current = true;
    import('qrcode').then(({ default: qr }) =>
      qr.toDataURL(qrPayload(token), { width: 420, margin: 4, errorCorrectionLevel: 'M' }),
    ).then(url => {
      if (current) setImage(url);
    }, () => { if (current) setFailed(true); });
    return () => { current = false; };
  }, [token]);
  return <dialog ref={dialog} className={`qr-dialog panel${claim ? ' claim-dialog' : ''}`} aria-labelledby="qr-title" onCancel={event => { event.preventDefault(); close(); }}>
    <button type="button" className="icon-btn" aria-label="Cerrar QR" onClick={close} autoFocus><X /></button>
    {claim ? <>
      <div className="claim-medallion" aria-hidden="true"><Gift size={27} /></div>
      <h2 id="qr-title">{claim.title}</h2>
      {claim.required && <p>¡Completaste tus {claim.required} sellos!</p>}
      {claim.required && <ClubStamps required={claim.required} completed={claim.required} claim />}
    </> : <><h2 id="qr-title">Mi QR</h2><p>Muéstraselo a tu barbero al pagar.</p></>}
    <div className={claim ? 'claim-code' : undefined}>
      {image ? <img src={image} alt="Código QR de Lealtad" width="420" height="420" /> :
        failed ? <p role="alert">No pudimos generar la imagen del QR.</p> : <Skeleton variant="qr" />}
      {claim && <p>Muéstrale este QR al barbero para validar tu premio.</p>}
    </div>
  </dialog>;
}
