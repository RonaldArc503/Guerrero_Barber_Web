import { useEffect, useRef, useState } from 'react';
import { Camera, SwitchCamera } from 'lucide-react';

export default function HaircutCamera({ onCapture, onCancel }: { onCapture: (photo: Blob) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [status, setStatus] = useState('');
  const [ready, setReady] = useState(false);
  const [capturing, setCapturing] = useState(false);

  useEffect(() => {
    const target = video.current;
    let stopped = false;
    let stream: MediaStream | undefined;
    if (!target || !navigator.mediaDevices?.getUserMedia) {
      setStatus('La cámara no está disponible. Abre la web con HTTPS en un navegador compatible.');
      return;
    }
    const stop = () => {
      stopped = true;
      stream?.getTracks().forEach(track => track.stop());
      target.srcObject = null;
    };
    function pauseWhenHidden() {
      if (!document.hidden) return;
      stop();
      setReady(false);
      setStatus('La cámara se cerró al cambiar de pestaña. Vuelve a abrirla para continuar.');
    }
    setReady(false);
    setStatus('');
    document.addEventListener('visibilitychange', pauseWhenHidden);
    navigator.mediaDevices.getUserMedia({
      audio: false, video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 1280 } },
    }).then(camera => {
      if (stopped) {
        camera.getTracks().forEach(track => track.stop());
        return;
      }
      stream = camera;
      target.srcObject = camera;
    }).catch(error => {
      if (stopped) return;
      setStatus(error.name === 'NotAllowedError' ? 'Permite el acceso a la cámara para tomar la foto.' : 'No pudimos abrir la cámara.');
    });
    return () => { document.removeEventListener('visibilitychange', pauseWhenHidden); stop(); };
  }, [facingMode]);

  function capture() {
    const target = video.current;
    if (!ready || capturing || !target?.videoWidth || !target.videoHeight) return;
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1600 / Math.max(target.videoWidth, target.videoHeight));
    canvas.width = Math.round(target.videoWidth * scale);
    canvas.height = Math.round(target.videoHeight * scale);
    const context = canvas.getContext('2d');
    if (!context) { setStatus('No pudimos preparar la foto.'); return; }
    setCapturing(true);
    context.drawImage(target, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(blob => {
      if (!target.isConnected) return;
      setCapturing(false);
      if (blob?.size) onCapture(blob);
      else setStatus('No pudimos capturar la foto. Inténtalo de nuevo.');
    }, 'image/jpeg', 0.9);
  }

  return <div className="cut-capture panel">
    <video ref={video} muted autoPlay playsInline aria-label="Vista de la cámara" onLoadedData={() => setReady(true)} />
    {status ? <p role="alert">{status}</p> : !ready && <p role="status">Abriendo cámara…</p>}
    <div className="cut-actions">
      <button className="btn btn-primary" type="button" onClick={capture} disabled={!ready || capturing}><Camera size={18} aria-hidden="true" /> Tomar foto</button>
      <button className="btn btn-outline" type="button" disabled={!ready || capturing}
        onClick={() => setFacingMode(facingMode === 'user' ? 'environment' : 'user')}><SwitchCamera size={18} aria-hidden="true" /> Cambiar cámara</button>
      <button className="text-link" type="button" onClick={onCancel}>Cerrar cámara</button>
    </div>
  </div>;
}
