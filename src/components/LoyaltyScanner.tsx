import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { loyaltyQrToken } from '../lib/loyalty-qr';

export default function LoyaltyScanner({ onScan }: { onScan: (token: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const target = video.current;
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!target || !context || !navigator.mediaDevices?.getUserMedia) {
      setError('Este navegador no puede abrir la cámara. Abre la web por HTTPS en un navegador compatible.');
      return;
    }
    let stopped = false;
    let stream: MediaStream | undefined;
    let timer: number | undefined;

    function stop() {
      stopped = true;
      window.clearInterval(timer);
      stream?.getTracks().forEach(track => track.stop());
      if (target) target.srcObject = null;
    }

    function pause() {
      if (!document.hidden) return;
      stop();
      setError('La cámara se pausó al salir de la pestaña.');
    }

    setError('');
    setInvalid(false);
    document.addEventListener('visibilitychange', pause);
    void navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' } } })
      .then(camera => {
        if (stopped) {
          camera.getTracks().forEach(track => track.stop());
          return;
        }
        stream = camera;
        target.srcObject = camera;
        timer = window.setInterval(() => {
          if (target.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !target.videoWidth) return;
          const size = Math.min(target.videoWidth, target.videoHeight);
          const resolution = Math.min(640, size);
          canvas.width = canvas.height = resolution;
          context.drawImage(target, (target.videoWidth - size) / 2, (target.videoHeight - size) / 2,
            size, size, 0, 0, resolution, resolution);
          const pixels = context.getImageData(0, 0, resolution, resolution);
          const code = jsQR(pixels.data, resolution, resolution);
          if (!code) return;
          const token = loyaltyQrToken(code.data);
          if (!token) {
            setInvalid(true);
            return;
          }
          stop();
          onScan(token);
        }, 180);
      }).catch(reason => {
        if (stopped) return;
        setError(reason?.name === 'NotAllowedError'
          ? 'Permite el acceso a la cámara para escanear.'
          : 'No pudimos abrir la cámara.');
        stop();
      });
    return () => {
      document.removeEventListener('visibilitychange', pause);
      stop();
    };
  }, [attempt, onScan]);

  return <div className="staff-scan">
    <video ref={video} autoPlay muted playsInline aria-label="Vista de la cámara para escanear" />
    <p>Centra el QR de Lealtad del cliente en el recuadro.</p>
    {invalid && !error && <p role="status">Ese QR no pertenece al Club de Lealtad.</p>}
    {error && <p role="status">{error}</p>}
    {error && <button className="text-link" type="button" onClick={() => setAttempt(value => value + 1)}>Reabrir cámara</button>}
  </div>;
}
