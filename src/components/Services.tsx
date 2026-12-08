import { useEffect, useState } from 'react';
import { Clock3, Scissors } from 'lucide-react';
import Skeleton from './Skeleton';
import { PUBLISHED_SERVICES, publishedServices, serviceSection, serviceSections, type Service } from '../lib/catalog';

const usd = new Intl.NumberFormat('es-SV', { style: 'currency', currency: 'USD' });
const refreshInterval = 60_000;

export default function Services() {
  const [services, setServices] = useState<Service[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let fetching = false;
    async function refresh() {
      if (fetching || document.hidden) return;
      fetching = true;
      try {
        const response = await fetch(PUBLISHED_SERVICES, {
          cache: 'no-store',
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(45_000)]),
        });
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const rows = publishedServices(await response.json());
        if (controller.signal.aborted) return;
        setServices(rows);
        setFailed(false);
      } catch {
        if (controller.signal.aborted) return;
        setServices(null);
        setFailed(true);
      } finally {
        fetching = false;
      }
    }

    void refresh();
    const timer = window.setInterval(refresh, refreshInterval);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('online', refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('online', refresh);
    };
  }, [attempt]);

  if (failed) return <div className="panel state">
    <p role="status">No pudimos cargar los servicios.</p>
    <button type="button" className="btn btn-outline" onClick={() => {
      setFailed(false);
      setAttempt(value => value + 1);
    }}>Reintentar</button>
  </div>;
  if (!services) return <Skeleton variant="services" />;
  if (!services.length) return <p className="panel state">Aún no hay servicios disponibles.</p>;

  return <div>
    {serviceSections.map(section => {
      const rows = services.filter(service => serviceSection(service.name, service.category) === section)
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
    })}
  </div>;
}
