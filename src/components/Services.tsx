import Skeleton from './Skeleton';
import { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { ArrowRight, Clock3, Scissors } from 'lucide-react';
import { accountHref, useAccount } from '../lib/account';
import { serviceFromDocument, serviceSection, serviceSections } from '../lib/catalog';
import type { Service } from '../lib/catalog';
import { db } from '../lib/firestore';

const usd = new Intl.NumberFormat('es-SV', { style: 'currency', currency: 'USD' });
const descriptions = [
  { name: 'Cortes', description: 'Cortes clásicos, degradados y diseños.' },
  { name: 'Barba y rostro', description: 'Perfilado y cuidado facial.' },
  { name: 'Tratamientos', description: 'Cuidado y estilo para tu cabello.' },
];

export default function Services({ initial }: { initial: Service[] }) {
  const { user, profile, loading } = useAccount();
  const [live, setLive] = useState<{ uid: string; services: Service[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const uid = profile?.active ? user?.uid : undefined;

  useEffect(() => {
    setFailed(false);
    if (!uid || !db) return;
    return onSnapshot(query(collection(db, 'services'), where('active', '==', true), limit(100)), snapshot => {
      setLive({ uid, services: snapshot.docs.flatMap(item => {
        const service = serviceFromDocument(item.id, item.data());
        return service ? [service] : [];
      }) });
    }, () => setFailed(true));
  }, [uid]);

  const services = live && uid === live.uid ? live.services : initial;
  const pending = services.length === 0 && (loading || Boolean(uid && live?.uid !== uid && !failed));
  return <div>
    {services.length > 0 ? serviceSections.map(section => {
      const rows = services.filter(service => serviceSection(service.name) === section)
        .sort((a, b) => a.name.localeCompare(b.name, 'es'));
      if (!rows.length) return null;
      return <section className="service-group panel" key={section}>
        <h2><Scissors size={20} /> {section}</h2>
        <ul>{rows.map(service => <li key={service.id}>
          <div>
            <h3>{service.name}</h3>
            {service.description && <p>{service.description}</p>}
            {service.durationMinutes > 0 && <small><Clock3 size={14} /> {service.durationMinutes} min aprox.</small>}
          </div>
          <strong>{usd.format(service.price)}</strong>
        </li>)}</ul>
      </section>;
    }) : pending ? <Skeleton variant="services" /> : live && uid === live.uid ? <p className="panel state">Aún no hay servicios disponibles.</p> :
      <div className="panel empty-services">{descriptions.map(item => <section key={item.name}><h2>{item.name}</h2><p>{item.description}</p></section>)}</div>}
    {failed && <p role="status">No pudimos actualizar el catálogo en este momento.</p>}
    {!loading && !uid && <p className="subtle service-note">Consulta el catálogo actualizado al entrar con tu cuenta. <a className="text-link" href={accountHref('/servicios/')} data-astro-reload>Iniciar sesión <ArrowRight size={16} /></a></p>}
  </div>;
}
