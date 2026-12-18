import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Scissors, Share2, X } from 'lucide-react';
import { categoryName, photoKey } from '../lib/catalog';
import type { Photo } from '../lib/catalog';

interface Props {
  photo: Photo;
  favorites?: string[];
  busy: boolean;
  error?: string;
  onFavorite?: (photo: Photo) => void;
  onClose: () => void;
  onStep?: (direction: number) => void;
  subtitle?: string;
  actions?: ReactNode;
}

export default function PhotoViewer({ photo, favorites, busy, error, onFavorite, onClose, onStep, subtitle, actions }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const [shared, setShared] = useState('');
  const [zoom, setZoom] = useState(false);
  const [imageStatus, setImageStatus] = useState<{ url: string; ready: boolean }>();
  const imagePending = imageStatus?.url !== photo.imageUrl;
  const imageReady = !imagePending && imageStatus?.ready === true;
  const imageFailed = !imagePending && !imageReady;
  const favorite = favorites?.includes(photoKey(photo)) ?? false;

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);

  async function share() {
    const url = new URL('/galeria/', window.location.origin);
    url.searchParams.set('categoria', photo.category);
    url.searchParams.set('foto', photoKey(photo));
    try {
      if (navigator.share) await navigator.share({ title: photo.title, url: url.href });
      else {
        await navigator.clipboard.writeText(url.href);
        setShared('Enlace copiado.');
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) setShared('No pudimos compartir el enlace.');
    }
  }

  function step(direction: number) {
    setZoom(false);
    setShared('');
    onStep?.(direction);
  }

  return <dialog ref={ref} className="photo-dialog" aria-label={photo.title}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === event.currentTarget) onClose(); }}
    onKeyDown={event => {
      if (event.key === 'ArrowLeft') step(-1);
      if (event.key === 'ArrowRight') step(1);
    }}>
    <article>
      <header><div><h2>{photo.title}</h2><p>{subtitle || categoryName(photo.category)}</p></div><button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar foto" autoFocus><X size={22} /></button></header>
      <div className={'viewer-stage' + (zoom ? ' zoomed' : '')} aria-busy={imagePending}
        onTouchStart={event => {
          const first = event.touches[0];
          touch.current = actions != null && onStep && !zoom && first && event.touches.length === 1
            ? { x: first.clientX, y: first.clientY } : null;
        }}
        onTouchCancel={() => { touch.current = null; }}
        onTouchEnd={event => {
          const first = touch.current;
          touch.current = null;
          const last = event.changedTouches[0];
          if (!first || !last) return;
          const x = last.clientX - first.x;
          if (Math.abs(x) >= 50 && Math.abs(x) > Math.abs(last.clientY - first.y)) step(x < 0 ? 1 : -1);
        }}>
        <button className="image-zoom" type="button" disabled={!imageReady} onClick={() => setZoom(!zoom)} aria-label={zoom ? 'Reducir imagen' : 'Ampliar imagen'} aria-pressed={zoom}>
          <img key={photo.imageUrl} src={photo.imageUrl} alt={photo.title}
            onLoad={() => setImageStatus({ url: photo.imageUrl, ready: true })}
            onError={() => setImageStatus({ url: photo.imageUrl, ready: false })} />
        </button>
        {imagePending && <div className="viewer-loading skeleton-block" role="status" aria-label="Cargando imagen" />}
        {imageFailed && <p className="viewer-loading viewer-error" role="alert">No pudimos cargar la foto.</p>}
        {onStep && !zoom && <>
          <button className="icon-btn viewer-prev" type="button" aria-label="Foto anterior" onClick={() => step(-1)}><ChevronLeft /></button>
          <button className="icon-btn viewer-next" type="button" aria-label="Siguiente foto" onClick={() => step(1)}><ChevronRight /></button>
        </>}
      </div>
      {(actions !== false || error) && <footer>
        {actions ?? <>
          <button type="button" className="btn btn-outline" aria-pressed={favorite} onClick={() => onFavorite?.(photo)} disabled={busy}><Scissors size={18} aria-hidden="true" /> {favorite ? 'Guardado' : 'Guardar'}</button>
          <button type="button" className="btn btn-outline" onClick={share}><Share2 size={17} /> Compartir</button>
        </>}
        {shared && <p role="status">{shared}</p>}
        {error && <p role="alert">{error}</p>}
      </footer>}
    </article>
  </dialog>;
}
