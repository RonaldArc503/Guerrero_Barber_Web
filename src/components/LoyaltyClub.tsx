import Skeleton from './Skeleton';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Gift, QrCode, Scissors, X } from 'lucide-react';
import { db, collection, doc, limit, onSnapshot, orderBy, query, where } from '../lib/firestore';
import { joinClub, qrPayload } from '../lib/loyalty';

interface ClubAccount {
  token: string;
  completed: number;
  required: number;
  rewardPercent: number | null;
  lastVisit: Date | null;
  rewardReady: boolean;
}

interface ClubProgram { requiredVisits: number; rewardPercent: number }

interface Movement { id: string; label: string; date: Date | null; type: string }

const displayDate = new Intl.DateTimeFormat('es-SV', { dateStyle: 'medium', timeZone: 'America/El_Salvador' });
const dayKey = new Intl.DateTimeFormat('en-CA', { dateStyle: 'short', timeZone: 'America/El_Salvador' });

export default function LoyaltyClub({ uid, name }: { uid: string; name: string }) {
  const [account, setAccount] = useState<ClubAccount | null>();
  const [history, setHistory] = useState<Movement[]>();
  const [rewards, setRewards] = useState<number[]>([]);
  const [program, setProgram] = useState<ClubProgram | null>();
  const [error, setError] = useState('');
  const [feedError, setFeedError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!db) return;
    setError('');
    const accountRef = doc(db, 'loyaltyAccounts', uid);
    return onSnapshot(accountRef, snapshot => {
      const row = snapshot.data();
      setAccount(row ? {
        token: typeof row.qrToken === 'string' ? row.qrToken : '',
        completed: Math.max(0, Number(row.completedVisits) || 0),
        required: Math.max(1, Number(row.requiredVisits) || 7),
        rewardPercent: Number(row.rewardPercent) || null,
        rewardReady: Boolean(row.availableRewardId),
        lastVisit: row.lastVisitAt?.toDate?.() || null,
      } : null);
    }, () => { setError('No pudimos consultar tu tarjeta de lealtad.'); setAccount(undefined); });
  }, [uid, attempt]);

  const registered = Boolean(account);
  useEffect(() => {
    if (!db || !registered) return;
    setFeedError(false);
    const accountRef = doc(db, 'loyaltyAccounts', uid);
    const stopHistory = onSnapshot(query(collection(accountRef, 'transactions'), orderBy('createdAt', 'desc'), limit(30)), page => {
      setHistory(page.docs.map(item => {
        const row = item.data();
        const label = row.type === 'EARN' ? row.serviceName || 'Visita registrada' :
          row.type === 'REWARD_REDEEMED' || row.type === 'REDEEM' ? 'Recompensa canjeada' :
          ['REWARD_UNLOCKED', 'REWARD_UNLOCK', 'UNLOCK'].includes(row.type) ? 'Recompensa desbloqueada' :
          row.type === 'ADMIN_ADJUSTMENT' ? 'Corrección administrativa' : 'Movimiento del Club';
        return { id: item.id, label, date: row.createdAt?.toDate?.() || null, type: String(row.type) };
      }));
    }, () => setFeedError(true));
    const stopRewards = onSnapshot(query(collection(accountRef, 'rewards'), where('status', '==', 'AVAILABLE'), limit(10)), page => {
      setRewards(page.docs.map(item => Number(item.data().discountPercent)).filter(percent => percent > 0 && percent <= 100));
    }, () => setFeedError(true));
    const stopProgram = onSnapshot(doc(db, 'loyaltyPrograms', 'default'), snapshot => {
      const { requiredVisits, rewardPercent } = snapshot.data() ?? {};
      if (!Number.isInteger(requiredVisits) || requiredVisits < 1 ||
        !Number.isInteger(rewardPercent) || rewardPercent < 1 || rewardPercent > 100) {
        setProgram(null);
        return;
      }
      setProgram({ requiredVisits, rewardPercent });
    }, () => setProgram(null));
    return () => { stopHistory(); stopRewards(); stopProgram(); };
  }, [uid, registered]);

  async function join() {
    setBusy(true);
    setError('');
    try { await joinClub(uid, name); }
    catch (failure) { setError(failure instanceof Error && failure.message === 'El Club está pausado.' ? failure.message : 'No pudimos activar tu tarjeta. Intenta de nuevo.'); }
    finally { setBusy(false); }
  }

  if (account === undefined) return error ? <div className="panel state">
    <p role="alert">{error}</p><button className="btn btn-outline" type="button" onClick={() => setAttempt(attempt + 1)}>Reintentar</button>
  </div> : <Skeleton variant="loyalty" />;

  if (!account) return <div className="panel state club-entrance">
    <Gift size={29} /><h2>Activa tu tarjeta</h2><p>Registra tu próxima visita mostrando tu QR en la barbería.</p>
    {error && <p role="alert">{error}</p>}
    <button type="button" className="btn btn-primary" disabled={busy} onClick={join}>{busy ? 'Activando…' : 'Activar mi tarjeta'} <ArrowRight size={17} /></button>
  </div>;

  const completed = Math.min(account.required, account.completed);
  const today = account.lastVisit && dayKey.format(account.lastVisit) === dayKey.format(new Date());
  const rewardLabel = (percent: number) => percent === 100 ? 'Un corte gratis' : percent + '% de descuento';
  return <div className="loyalty-layout">
    <section className="panel loyalty-card">
      <div className="loyalty-card-heading"><img src="/media/monograma.webp" alt="" width="52" height="52" /><div><p className="eyebrow">CLUB GUERRERO</p><h2>Tus sellos</h2></div></div>
      <div className="loyalty-progress">
        <strong>{completed} <span>de {account.required}</span></strong>
        <progress value={completed} max={account.required} aria-label="Sellos de lealtad" />
      </div>
      {account.required <= 16 && <div className="stamps" aria-hidden="true">
        {Array.from({ length: account.required }, (_, index) => <span className={index < completed ? 'filled' : ''} key={index}><Scissors size={18} /></span>)}
      </div>}
      <p>{today ? 'Tu visita de hoy ya está registrada.' : 'Completa tus sellos para desbloquear tu recompensa.'}</p>
      {account.token && <button type="button" className="btn btn-primary" onClick={() => setQr(true)}><QrCode size={19} /> Mi QR</button>}
      {!account.token && <p role="status">Tu código QR aún no está disponible.</p>}
    </section>
    <div className="loyalty-side">
      <section className="panel rewards-panel"><h2><Gift size={22} /> Recompensas</h2>
        {rewards.length > 0 ? <ul>{rewards.map((percent, index) => <li key={index}>{rewardLabel(percent)} disponible</li>)}</ul> :
          account.rewardReady ? <p>{account.rewardPercent ? rewardLabel(account.rewardPercent) + ' disponible.' : 'Tienes una recompensa disponible.'}</p> :
          program ? <p>Al completar {program.requiredVisits} sellos obtienes {rewardLabel(program.rewardPercent).toLowerCase()}.</p> :
          program === undefined ? <Skeleton variant="line" /> : <p role="status">La recompensa vigente no está disponible en este momento.</p>}
      </section>
      <section className="panel history-panel"><h2>Historial</h2>
        {feedError && <p role="status">Parte del historial no está disponible.</p>}
        {history?.length ? <ul>{history.map(move => <li key={move.id}><span>{move.label}</span>
          {move.date && <time dateTime={move.date.toISOString()}>{displayDate.format(move.date)}</time>}
          {move.type === 'EARN' && <strong>+1 sello</strong>}
        </li>)}</ul> : !feedError && (history === undefined ? <Skeleton variant="history" /> : <p>Todavía no tienes visitas registradas.</p>)}
      </section>
    </div>
    {qr && <QrDialog token={account.token} close={() => setQr(false)} />}
  </div>;
}

function QrDialog({ token, close }: { token: string; close: () => void }) {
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
  return <dialog ref={dialog} className="qr-dialog panel" aria-labelledby="qr-title" onCancel={event => { event.preventDefault(); close(); }}>
    <button type="button" className="icon-btn" aria-label="Cerrar QR" onClick={close} autoFocus><X /></button>
    <h2 id="qr-title">Mi QR</h2><p>Muéstraselo a tu barbero al pagar.</p>
    {image ? <img src={image} alt="Código QR de Lealtad" width="420" height="420" /> :
      failed ? <p role="alert">No pudimos generar la imagen del QR.</p> : <Skeleton variant="qr" />}
  </dialog>;
}
