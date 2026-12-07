import { useEffect, useRef, useState } from 'react';
import { Camera, Images, SwitchCamera } from 'lucide-react';
import { haircutJpeg } from '../lib/haircut-image';

export default function HaircutCamera({ onCapture, onChoose }: { onCapture: (photo: Blob) => void; onChoose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [attempt, setAttempt] = useState(0);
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
      setStatus('La cámara se pausó. Puedes reabrirla para continuar.');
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
  }, [facingMode, attempt]);

  async function capture() {
    const target = video.current;
    if (!ready || capturing || !target?.videoWidth || !target.videoHeight) return;
    setCapturing(true);
    setStatus('');
    try {
      const photo = await haircutJpeg(target, target.videoWidth, target.videoHeight);
      if (target.isConnected) onCapture(photo);
    } catch {
      if (target.isConnected) setStatus('No pudimos capturar la foto. Inténtalo de nuevo.');
    } finally {
      if (target.isConnected) setCapturing(false);
    }
  }

  return <>
    <div className="cut-camera-stage">
      <video ref={video} muted autoPlay playsInline aria-label="Vista de la cámara" onPlaying={() => setReady(true)} />
      {(status || !ready) && <div className="cut-camera-status">
        {status ? <p role="alert">{status}</p> : <p role="status">Abriendo cámara…</p>}
        {status && !ready && <button className="btn btn-outline" type="button" onClick={() => setAttempt(value => value + 1)}>Reabrir cámara</button>}
      </div>}
    </div>
    <div className="cut-camera-controls">
      <button className="cut-camera-tool" type="button" onClick={onChoose} disabled={capturing}>
        <Images size={23} aria-hidden="true" /><span>Galería</span>
      </button>
      <button className="cut-shutter" type="button" onClick={() => void capture()} disabled={!ready || capturing} aria-label="Tomar foto">
        <Camera size={29} aria-hidden="true" />
      </button>
      <button className="cut-camera-tool" type="button" disabled={!ready || capturing}
        onClick={() => setFacingMode(mode => mode === 'user' ? 'environment' : 'user')}>
        <SwitchCamera size={23} aria-hidden="true" /><span>Cambiar cámara</span>
      </button>
    </div>
  </>;
}
