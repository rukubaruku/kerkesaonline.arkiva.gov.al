import { useEffect, useId, useState, type DragEvent } from 'react';
import { AlertCircle, Camera, RefreshCw, Trash2 } from 'lucide-react';
import { ID_IMAGE_MAX_BYTES, ID_IMAGE_TYPES } from '@arkiva/shared';

const MIN_SIDE = 600;

/** Vizatim i thjeshtë i kartës, që qytetari ta dijë cilën anë të fotografojë */
export function CardArt({ side }: { side: 'front' | 'back' }) {
  return (
    <svg className="drop__art" viewBox="0 0 150 96" fill="none" aria-hidden>
      <rect x="1" y="1" width="148" height="94" rx="8" stroke="currentColor" strokeWidth="1.5" fill="#fff" />
      {side === 'front' ? (
        <>
          <rect x="12" y="22" width="34" height="44" rx="3" fill="currentColor" opacity="0.18" />
          <circle cx="29" cy="38" r="7" fill="currentColor" opacity="0.35" />
          <path d="M18 60c2-7 7-10 11-10s9 3 11 10" fill="currentColor" opacity="0.35" />
          <rect x="12" y="10" width="62" height="4" rx="2" fill="currentColor" opacity="0.35" />
          {[26, 36, 46, 56].map((y, i) => (
            <rect key={y} x="56" y={y} width={i % 2 ? 54 : 72} height="4" rx="2" fill="currentColor" opacity="0.25" />
          ))}
        </>
      ) : (
        <>
          <rect x="12" y="12" width="80" height="4" rx="2" fill="currentColor" opacity="0.25" />
          <rect x="12" y="22" width="56" height="4" rx="2" fill="currentColor" opacity="0.25" />
          <rect x="6" y="56" width="138" height="32" rx="3" fill="#1e3a5f" opacity="0.08" />
          {[62, 71, 80].map((y) => (
            <text key={y} x="12" y={y + 4} fontFamily="IBM Plex Mono, monospace" fontSize="7.2" fill="#1e3a5f" letterSpacing="0.4">
              {'IDALB<<<<<<<<<<<<<<<<<<<<<<<<<'.slice(0, 30)}
            </text>
          ))}
        </>
      )}
    </svg>
  );
}

interface Props {
  side: 'front' | 'back';
  label: string;
  note: string;
  file: File | null;
  onChange: (file: File | null) => void;
  error?: string;
  onError: (message: string | undefined) => void;
}

const fmtSize = (b: number) => (b > 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`);

async function checkFile(file: File): Promise<string | undefined> {
  if (!(ID_IMAGE_TYPES as readonly string[]).includes(file.type)) return 'Zgjidhni një foto JPG, PNG ose WEBP';
  if (file.size > ID_IMAGE_MAX_BYTES) return 'Fotoja është më e madhe se 10 MB';
  try {
    const bmp = await createImageBitmap(file);
    const ok = Math.max(bmp.width, bmp.height) >= MIN_SIDE;
    bmp.close();
    if (!ok) return 'Fotoja ka rezolucion shumë të ulët. Bëni një foto më nga afër.';
  } catch {
    return 'Fotoja nuk u hap dot. Provoni një foto tjetër.';
  }
  return undefined;
}

export function IdUpload({ side, label, note, file, onChange, error, onError }: Props) {
  const id = useId();
  const [drag, setDrag] = useState(false);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return setUrl(null);
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  const accept = async (f: File | undefined) => {
    if (!f) return;
    const problem = await checkFile(f);
    onError(problem);
    if (!problem) onChange(f);
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDrag(false);
    accept(e.dataTransfer.files?.[0]);
  };

  const errId = `${id}-err`;

  return (
    <div className="upload">
      <div className="upload__label">
        <label htmlFor={id}>{label}</label>
        <span>{note}</span>
      </div>

      {file && url ? (
        <div className="preview">
          <div className="preview__img">
            <img src={url} alt={`Fotoja e ngarkuar: ${label.toLowerCase()}`} />
          </div>
          <div className="preview__bar">
            <span className="preview__name">{file.name}</span>
            <span className="preview__size">{fmtSize(file.size)}</span>
            <label className="icon-btn" title="Zëvendëso foton" style={{ position: 'relative' }}>
              <RefreshCw size={16} aria-hidden />
              <span className="sr-only">Zëvendëso foton</span>
              <input
                type="file"
                accept={ID_IMAGE_TYPES.join(',')}
                onChange={(e) => accept(e.target.files?.[0])}
                style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer' }}
              />
            </label>
            <button type="button" className="icon-btn" onClick={() => onChange(null)} title="Hiq foton">
              <Trash2 size={16} aria-hidden />
              <span className="sr-only">Hiq foton</span>
            </button>
          </div>
        </div>
      ) : (
        <div
          className="drop"
          data-drag={drag || undefined}
          data-invalid={!!error || undefined}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={onDrop}
        >
          <input
            id={id}
            type="file"
            accept={ID_IMAGE_TYPES.join(',')}
            aria-describedby={error ? errId : undefined}
            onChange={(e) => accept(e.target.files?.[0])}
          />
          <CardArt side={side} />
          <div>
            <p className="drop__text">
              Tërhiqni foton këtu ose <strong>zgjidhni skedarin</strong>
            </p>
            <p className="drop__hint">JPG, PNG ose WEBP · deri në 10 MB</p>
          </div>
          <label className="btn btn--secondary btn--sm camera-btn">
            <Camera size={16} aria-hidden />
            Bëni foto
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => accept(e.target.files?.[0])}
              style={{ position: 'absolute', inset: 0, opacity: 0 }}
            />
          </label>
        </div>
      )}

      {error && (
        <p className="field__error" id={errId} role="alert">
          <AlertCircle size={14} aria-hidden />
          {error}
        </p>
      )}
    </div>
  );
}
