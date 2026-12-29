import { useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, FileText, Paperclip, Trash2, Upload } from 'lucide-react';
import {
  REQUEST_DOC_MAX_BYTES,
  REQUEST_DOC_TYPES,
  optionalDocs,
  requestDocLabels,
  requiredDocs,
  type RequestDocType,
  type RequestDocument,
} from '@arkiva/shared';
import { ApiError, api } from '../../lib/api';
import { Select } from '../../components/choice';
import type { DocsProps } from './types';

const formatSize = (b: number) =>
  b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`;

function DocSlot({
  requestId,
  title,
  why,
  types,
  docs,
  setDocs,
  error,
  required,
  field,
}: {
  requestId: string;
  title: string;
  why: string;
  types: RequestDocType[];
  docs: RequestDocument[];
  setDocs: DocsProps['setDocs'];
  error?: string;
  required: boolean;
  field: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [type, setType] = useState<RequestDocType>(types[0]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const mine = docs.filter((d) => types.includes(d.type));
  const done = mine.length > 0;

  const upload = async (files: FileList | null) => {
    setProblem(null);
    if (!files?.length) return;
    setBusy(true);
    try {
      for (const file of Array.from(files)) {
        if (!(REQUEST_DOC_TYPES as readonly string[]).includes(file.type)) {
          setProblem(`„${file.name}“: pranohen vetëm PDF, JPG ose PNG.`);
          continue;
        }
        if (file.size > REQUEST_DOC_MAX_BYTES) {
          setProblem(`„${file.name}“ është më i madh se 10 MB.`);
          continue;
        }
        const doc = await api.uploadDocument(requestId, type, file);
        setDocs((d) => [...d, doc]);
      }
    } catch (e) {
      setProblem(e instanceof ApiError ? e.message : 'Ngarkimi dështoi. Provoni përsëri.');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const remove = async (doc: RequestDocument) => {
    setProblem(null);
    try {
      await api.deleteDocument(requestId, doc.id);
      setDocs((d) => d.filter((x) => x.id !== doc.id));
    } catch (e) {
      setProblem(e instanceof ApiError ? e.message : 'Fshirja dështoi. Provoni përsëri.');
    }
  };

  return (
    <div className="doc" data-field={field} data-done={done || undefined} data-invalid={!!error || undefined}>
      <div className="doc__head">
        <span className="doc__icon" aria-hidden>
          {done ? <CheckCircle2 size={20} /> : <FileText size={20} />}
        </span>
        <div className="doc__text">
          <p className="doc__title">
            {title}
            {!required && <span className="field__optional"> · opsionale</span>}
          </p>
          <p className="doc__why">{why}</p>
        </div>
      </div>

      {types.length > 3 && (
        <label className="doc__type">
          <span className="field__label">Lloji i dokumentit</span>
          <Select value={type} onChange={(e) => setType(e.target.value as RequestDocType)}>
            {types.map((t) => (
              <option key={t} value={t}>
                {requestDocLabels[t]}
              </option>
            ))}
          </Select>
        </label>
      )}

      {types.length > 1 && types.length <= 3 && (
        <div className="segmented segmented--sm" role="radiogroup" aria-label="Lloji i dokumentit">
          {types.map((t) => (
            <label key={t} data-checked={type === t || undefined}>
              <input type="radio" name={`type-${field}`} checked={type === t} onChange={() => setType(t)} />
              {requestDocLabels[t]}
            </label>
          ))}
        </div>
      )}

      {mine.length > 0 && (
        <ul className="files">
          {mine.map((d) => (
            <li key={d.id} className="file">
              <Paperclip size={15} aria-hidden />
              <a href={api.documentUrl(requestId, d.id)} target="_blank" rel="noreferrer" className="file__name">
                {d.originalName}
              </a>
              <span className="file__meta">
                {types.length > 1 && `${requestDocLabels[d.type]} · `}
                {formatSize(d.sizeBytes)}
              </span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => remove(d)}
                aria-label={`Hiq ${d.originalName}`}
                title="Hiq"
              >
                <Trash2 size={15} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="doc__actions">
        <input
          ref={input}
          type="file"
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          multiple
          hidden
          onChange={(e) => upload(e.target.files)}
          aria-label={`Ngarko: ${title}`}
          data-slot={field}
        />
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={() => input.current?.click()}
          disabled={busy}
          aria-busy={busy || undefined}
        >
          {busy ? <span className="spinner" aria-hidden /> : <Upload size={15} aria-hidden />}
          {busy ? 'Duke ngarkuar…' : done ? 'Shto faqe tjetër' : 'Ngarko skedarin'}
        </button>
        <span className="doc__formats">PDF, JPG ose PNG, deri në 10 MB</span>
      </div>

      {(problem || error) && (
        <p className="field__error" role="alert">
          <AlertCircle size={14} aria-hidden />
          {problem ?? error}
        </p>
      )}
    </div>
  );
}

export function StepDocuments({ values, err, detail, docs, setDocs }: DocsProps) {
  const required = requiredDocs(values, detail.serviceType);
  const optional = optionalDocs(values, detail.serviceType);
  // Dokumente të ngarkuara më parë që nuk kërkohen më pas ndryshimit të përgjigjeve
  const shown = new Set<RequestDocType>([...required, ...optional].flatMap((d) => d.types));
  const orphans = docs.filter((d) => !shown.has(d.type));
  const removeOrphan = async (d: RequestDocument) => {
    await api.deleteDocument(detail.id, d.id).catch(() => undefined);
    setDocs((all) => all.filter((x) => x.id !== d.id));
  };
  return (
    <>
      <p className="panel__desc" style={{ marginTop: 0, marginBottom: 18 }}>
        Sipas përgjigjeve tuaja duhen dokumentet e mëposhtme. Skanimi ose foto e qartë e të gjitha faqeve mjafton.
      </p>

      <div className="docs">
        {required.map((d) => (
          <DocSlot
            key={d.key}
            field={`doc.${d.key}`}
            requestId={detail.id}
            title={d.label}
            why={d.why}
            types={d.types}
            docs={docs}
            setDocs={setDocs}
            error={err(`doc.${d.key}`)}
            required
          />
        ))}
        {optional.map((d) => (
          <DocSlot
            key={d.key}
            field={`doc.${d.key}`}
            requestId={detail.id}
            title={d.label}
            why={d.why}
            types={d.types}
            docs={docs}
            setDocs={setDocs}
            required={false}
          />
        ))}
      </div>

      {orphans.length > 0 && (
        <div className="orphans">
          <p className="field__label">Nuk kërkohen më për këtë kërkesë</p>
          <ul className="files">
            {orphans.map((d) => (
              <li key={d.id} className="file">
                <Paperclip size={15} aria-hidden />
                <span className="file__name">{d.originalName}</span>
                <span className="file__meta">{requestDocLabels[d.type]}</span>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => removeOrphan(d)}
                  aria-label={`Hiq ${d.originalName}`}
                  title="Hiq"
                >
                  <Trash2 size={15} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
