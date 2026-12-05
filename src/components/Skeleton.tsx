import { useEffect, useState } from 'react';

type Variant = 'account' | 'loyalty' | 'gallery' | 'favorites' | 'services' | 'history' | 'qr' | 'line';

export default function Skeleton({ variant, delay = 0 }: { variant: Variant; delay?: number }) {
  const [visible, setVisible] = useState(delay === 0);

  useEffect(() => {
    if (!delay) return;
    const timer = window.setTimeout(() => setVisible(true), delay);
    return () => window.clearTimeout(timer);
  }, [delay]);

  if (!visible) return null;

  if (variant === 'gallery' || variant === 'favorites') {
    return <div className={'photo-grid' + (variant === 'favorites' ? ' compact-grid' : '')} role="status" aria-label={variant === 'favorites' ? 'Cargando estilos guardados' : 'Cargando fotos'}>
      {Array.from({ length: variant === 'favorites' ? 3 : 4 }, (_, index) => <div className="photo-card skeleton-photo" key={index} aria-hidden="true">
        <span className="skeleton-block skeleton-photo-image" /><span className="skeleton-block skeleton-photo-caption" />
      </div>)}
    </div>;
  }

  if (variant === 'line' || variant === 'history' || variant === 'qr') {
    return <div className={'skeleton-' + variant} role="status" aria-label={variant === 'qr' ? 'Preparando código QR' : 'Cargando información'}>
      <span className="skeleton-block" aria-hidden="true" />
      {variant === 'history' && <span className="skeleton-block" aria-hidden="true" />}
    </div>;
  }

  const label = variant === 'services' ? 'Cargando servicios' : variant === 'loyalty' ? 'Cargando tarjeta de lealtad' : 'Cargando tu cuenta';
  return <div className={'panel skeleton-panel skeleton-panel-' + variant} role="status" aria-label={label}>
    <span className="skeleton-block skeleton-title" aria-hidden="true" />
    <span className="skeleton-block" aria-hidden="true" />
    <span className="skeleton-block" aria-hidden="true" />
    <span className="skeleton-block skeleton-action" aria-hidden="true" />
  </div>;
}
