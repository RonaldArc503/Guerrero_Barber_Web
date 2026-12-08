import { useCallback, useEffect, useState } from 'react';
import type { User } from 'firebase/auth';
import { Gift, ScanLine } from 'lucide-react';
import { serviceFromDocument, type Service } from '../lib/catalog';
import { collection, db, getDocsFromServer, limit, query, where } from '../lib/firestore';
import { lookupLoyaltyClient, redeemLoyaltyReward, registerLoyaltyVisit, tooSoon, type LoyaltyClient } from '../lib/loyalty-staff';
import LoyaltyScanner from './LoyaltyScanner';
import LoyaltyScanHistory from './LoyaltyScanHistory';

export default function LoyaltyStaff({ user, name }: { user: User; name: string }) {
  const [scanning, setScanning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [token, setToken] = useState('');
  const [client, setClient] = useState<LoyaltyClient>();
  const [result, setResult] = useState<{ client: LoyaltyClient; redeemed: boolean }>();
  const [historyVersion, setHistoryVersion] = useState(0);
  const [services, setServices] = useState<Service[]>();
  const [serviceId, setServiceId] = useState('');
  const [servicesError, setServicesError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const blocked = client && (client.rewardPending || tooSoon(client.lastVisit));
  const canEarn = Boolean(client && !blocked);

  useEffect(() => {
    if (!db || !canEarn) return;
    let active = true;
    setServicesError(false);
    void getDocsFromServer(query(collection(db, 'services'), where('active', '==', true), limit(100)))
      .then(snapshot => {
        if (!active) return;
        setServices(snapshot.docs.flatMap(row => serviceFromDocument(row.id, row.data()) ?? [])
          .sort((first, second) => first.name.localeCompare(second.name, 'es')));
      }).catch(() => { if (active) setServicesError(true); });
    return () => { active = false; };
  }, [attempt, canEarn, user.uid]);

  const onScan = useCallback(async (value: string) => {
    setScanning(false);
    setLoading(true);
    setToken(value);
    try {
      setClient(await lookupLoyaltyClient(value));
    } catch (reason) {
      const message = reason instanceof Error && reason.name !== 'FirebaseError' ? reason.message : 'No pudimos consultar el QR. Inténtalo de nuevo.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, []);

  function scan() {
    setClient(undefined);
    setResult(undefined);
    setServices(undefined);
    setServicesError(false);
    setServiceId('');
    setToken('');
    setError('');
    setScanning(true);
  }

  async function confirm() {
    if (!client || saving || (client.rewardPending ? !client.rewardId : !serviceId || blocked)) return;
    setSaving(true);
    setError('');
    const redeemed = client.rewardPending;
    try {
      const saved = client.rewardId
        ? await redeemLoyaltyReward(user, name, client.id, token, client.rewardId)
        : await registerLoyaltyVisit(user, name, client.id, token, serviceId);
      setResult({ client: saved, redeemed });
      if (!redeemed) setHistoryVersion(value => value + 1);
      setClient(undefined);
      setToken('');
    } catch (reason) {
      setError(reason instanceof Error && reason.name !== 'FirebaseError'
        ? reason.message : redeemed
          ? 'No pudimos comprobar el canje. Vuelve a escanear el QR.'
          : 'No pudimos registrar la visita. Vuelve a escanear para comprobar si se guardó.');
    } finally {
      setSaving(false);
    }
  }

  return <><section className="panel loyalty-staff">
    <h2>{client?.rewardPending ? 'Canjear recompensa' : 'Registrar visita'}</h2>
    {loading && <p role="status">Consultando la tarjeta del cliente…</p>}
    {scanning && <>
      <LoyaltyScanner onScan={onScan} />
      <button className="btn btn-outline" type="button" onClick={() => setScanning(false)}>Cerrar cámara</button>
    </>}
    {client && <>
      <p className="staff-client"><strong>{client.name}</strong> <span>{client.progress} de {client.required} sellos</span></p>
      {client.rewardPending ? <div className="reward-ticket staff-reward">
        <h3><Gift size={22} aria-hidden="true" /> {client.rewardPercent === 100 ? 'Corte gratis' :
          client.rewardPercent ? `${client.rewardPercent}% de descuento` : 'Recompensa de Lealtad'}</h3>
        <p>Al validar el premio, se registrará el canje y comenzará una tarjeta nueva.</p>
        {client.rewardId ? <button className="btn btn-primary" type="button" onClick={confirm} disabled={saving}>
          {saving ? 'Validando…' : 'Validar premio'}
        </button> : <p role="alert">No pudimos identificar el premio. Vuelve a escanear el QR.</p>}
      </div>
        : blocked ? <p role="status">Ya registró una visita en las últimas 24 horas.</p>
        : <form onSubmit={event => { event.preventDefault(); void confirm(); }}>
          <label htmlFor="loyalty-service">Servicio realizado</label>
          {servicesError ? <p role="alert">No pudimos cargar los servicios. <button type="button" className="text-link"
            onClick={() => setAttempt(value => value + 1)}>Reintentar</button></p>
            : !services ? <p role="status">Cargando servicios…</p>
            : services.length === 0 ? <p>No hay servicios activos.</p>
            : <select id="loyalty-service" value={serviceId} disabled={saving} required onChange={event => setServiceId(event.target.value)}>
              <option value="">Selecciona un servicio</option>
              {services.map(service => <option key={service.id} value={service.id}>{service.name}</option>)}
            </select>}
          <button className="btn btn-primary" type="submit" disabled={!serviceId || saving || servicesError}>
            {saving ? 'Registrando…' : 'Confirmar visita'}
          </button>
        </form>}
    </>}
    {result && <p role="status">{result.redeemed ? 'Premio validado para' : 'Visita registrada para'}{' '}
      <strong>{result.client.name}</strong>. {result.client.progress} de {result.client.required} sellos.
      {result.client.rewardPending && ' Recompensa desbloqueada.'}</p>}
    {error && <p className="notice" role="alert">{error}</p>}
    {!scanning && !loading && <button className={client || result ? 'btn btn-outline' : 'btn btn-primary'} type="button" disabled={saving} onClick={scan}>
      <ScanLine size={20} aria-hidden="true" /> {client || result ? 'Escanear otro QR' : 'Escanear QR'}
    </button>}
  </section>
    <LoyaltyScanHistory key={historyVersion} uid={user.uid} />
  </>;
}
