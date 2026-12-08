import { useEffect, useState } from 'react';
import type { QueryDocumentSnapshot } from 'firebase/firestore';
import { readVerifiedScans } from '../lib/loyalty-staff';
import { loyaltyTimeZone } from '../lib/loyalty-qr';

type ScanPage = Awaited<ReturnType<typeof readVerifiedScans>>;

const dateFormat = new Intl.DateTimeFormat('es-SV', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: loyaltyTimeZone,
});

export default function LoyaltyScanHistory({ uid }: { uid: string }) {
  const [request, setRequest] = useState<{ after?: QueryDocumentSnapshot }>({});
  const [page, setPage] = useState<ScanPage>({ entries: [], next: undefined });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    void readVerifiedScans(uid, request.after).then(result => {
      if (!active) return;
      setPage(previous => request.after
        ? { ...result, entries: [...previous.entries, ...result.entries] }
        : result);
    }).catch(() => {
      if (active) setError(true);
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [uid, request]);

  function load(after?: QueryDocumentSnapshot) {
    setLoading(true);
    setError(false);
    setRequest({ after });
  }

  return <section className="panel loyalty-staff loyalty-scan-history" aria-labelledby="scan-history-title">
    <h2 id="scan-history-title">Historial de escaneos</h2>
    {page.entries.length > 0 && <ul>
      {page.entries.map(scan => <li key={scan.id}>
        <strong>{scan.clientName}</strong>
        {scan.redeemed && <span className="scan-redemption">Canje de premio</span>}
        {scan.serviceName && <span>{scan.serviceName}</span>}
        {!scan.redeemed && !scan.serviceName && <span>Servicio sin nombre</span>}
        {scan.date && <time dateTime={scan.date.toISOString()}>{dateFormat.format(scan.date)}</time>}
      </li>)}
    </ul>}
    {loading ? <p role="status">Cargando escaneos…</p>
      : error ? <p role="alert">No pudimos cargar el historial. <button className="text-link" type="button"
        onClick={() => load(request.after)}>Reintentar</button></p>
      : page.entries.length === 0 && <p>Aún no has registrado visitas ni canjes por QR.</p>}
    {!loading && !error && <div className="loyalty-scan-history-actions">
      {page.next && <button className="btn btn-outline" type="button" onClick={() => load(page.next)}>Cargar más</button>}
      <button className="btn btn-outline" type="button" onClick={() => load()}>Actualizar</button>
    </div>}
  </section>;
}
