import { useEffect, useRef, useState } from 'react';
import { AlertCircle, Camera, RefreshCw, X } from 'lucide-react';

/** Selfie bëhet vetëm me kamerën e pajisjes; nuk ka mundësi ngarkimi nga skedarët */
const MIN_SIDE = 480;

interface Props {
  file: File | null;
  onChange: (file: File | null) => void;
  error?: string;
  onError: (message: string | undefined) => void;
}

type CameraState = 'idle' | 'starting' | 'live';

const cameraProblem = (e: unknown): string => {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return 'Shfletuesi nuk e lejoi kamerën. Lejoni përdorimin e kamerës për këtë faqe dhe provoni përsëri.';
  if (name === 'NotFoundError' || name === 'OverconstrainedError')
    return 'Nuk u gjet asnjë kamerë. Përdorni një telefon ose kompjuter me kamerë.';
  if (name === 'NotReadableError')
    return 'Kamera po përdoret nga një program tjetër. Mbylleni atë dhe provoni përsëri.';
  return 'Kamera nuk u hap dot. Provoni përsëri.';
};

/** Vizatim i fytyrës brenda ovalit, për gjendjen bosh */
function FaceArt() {
  return (
    <svg className="selfie__art" viewBox="0 0 96 96" fill="none" aria-hidden>
      <ellipse cx="48" cy="44" rx="24" ry="30" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 4" />
      <circle cx="48" cy="38" r="10" fill="currentColor" opacity="0.3" />
      <path d="M30 70c3-10 10-15 18-15s15 5 18 15" fill="currentColor" opacity="0.3" />
      <path
        d="M10 22V14a4 4 0 0 1 4-4h8M74 10h8a4 4 0 0 1 4 4v8M86 74v8a4 4 0 0 1-4 4h-8M22 86h-8a4 4 0 0 1-4-4v-8"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SelfieCapture({ file, onChange, error, onError }: Props) {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [state, setState] = useState<CameraState>('idle');
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return setUrl(null);
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const stop = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    setState('idle');
  };

  // Kamera mbyllet kur qytetari largohet nga hapi
  useEffect(() => () => stream.current?.getTracks().forEach((t) => t.stop()), []);

  const start = async () => {
    onError(undefined);
    if (!navigator.mediaDevices?.getUserMedia) {
      onError(
        'Ky shfletues nuk e lejon kamerën. Hapeni faqen në një shfletues të përditësuar (Chrome, Safari, Firefox, Edge).',
      );
      return;
    }
    setState('starting');
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: 'user',
          width: { ideal: 1280 },
          height: { ideal: 960 },
        },
        audio: false,
      });
      stream.current = s;
      setState('live');
      // Elementi video shfaqet pas render-it
      requestAnimationFrame(() => {
        if (video.current) {
          video.current.srcObject = s;
          video.current.play().catch(() => undefined);
        }
      });
    } catch (e) {
      setState('idle');
      onError(cameraProblem(e));
    }
  };

  const capture = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    if (Math.max(v.videoWidth, v.videoHeight) < MIN_SIDE) {
      onError('Kamera ka rezolucion shumë të ulët për selfie. Provoni me një pajisje tjetër.');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext('2d')!.drawImage(v, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return onError('Fotoja nuk u ruajt dot. Provoni përsëri.');
        onChange(new File([blob], 'selfie.jpg', { type: 'image/jpeg' }));
        onError(undefined);
        stop();
      },
      'image/jpeg',
      0.92,
    );
  };

  return (
    <div className="selfie" data-invalid={!!error || undefined}>
      {state === 'live' || state === 'starting' ? (
        <div className="selfie__live">
          <div className="selfie__frame">
            <video ref={video} playsInline muted autoPlay aria-label="Pamja e kamerës" />
            <span className="selfie__oval" aria-hidden />
            {state === 'starting' && (
              <span className="selfie__wait">
                <span className="spinner" /> Po hapet kamera…
              </span>
            )}
          </div>
          <div className="selfie__actions">
            <button type="button" className="btn btn--secondary" onClick={stop}>
              <X size={16} aria-hidden /> Anulo
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={capture}
              disabled={state !== 'live'}
              data-slot="selfie-shot"
            >
              <Camera size={16} aria-hidden /> Bëj foton
            </button>
          </div>
        </div>
      ) : file && url ? (
        <div className="selfie__done">
          <div className="selfie__frame selfie__frame--photo">
            <img src={url} alt="Selfie juaj" />
          </div>
          <div className="selfie__actions">
            <button type="button" className="btn btn--secondary" onClick={start}>
              <RefreshCw size={16} aria-hidden /> Bëje përsëri
            </button>
          </div>
        </div>
      ) : (
        <div className="selfie__empty">
          <FaceArt />
          <div>
            <p className="selfie__title">Bëni një selfie</p>
            <p className="selfie__hint">
              Fotoja bëhet me kamerën e pajisjes, në këtë moment. Nuk mund të ngarkohet nga skedarët.
            </p>
          </div>
          <button type="button" className="btn btn--primary" onClick={start} data-slot="selfie-open">
            <Camera size={16} aria-hidden /> Hap kamerën
          </button>
        </div>
      )}

      {error && (
        <p className="field__error" role="alert">
          <AlertCircle size={14} aria-hidden />
          {error}
        </p>
      )}
    </div>
  );
}
