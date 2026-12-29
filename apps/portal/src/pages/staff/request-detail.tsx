import { PageSkeleton } from '../../components/loading';
import { useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileDown,
  FileText,
  Hourglass,
  Lock,
  Pencil,
  Printer,
  ReceiptText,
  Send,
  Stamp,
  Trash2,
  Undo2,
  Upload,
  Forward,
  Scale,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  can,
  RESPONSE_FILE_MAX_BYTES,
  APPEAL_DAYS,
  appealStatusLabels,
  type StaffMe,
  type StaffResponseFile,
  objectRows,
  relationLabel,
  formatLek,
  MAX_RESPONSE_PAGES,
  pagePrice,
  invoiceStatusLabels,
  requestDocLabels,
  staffStatusLabels,
  institutionLabel,
  revisionOutcomeLabels,
  revisionReasonLabels,
  type RevisionOutcome,
  type StaffDocument,
  type StaffRequestDetail,
} from '@arkiva/shared';
import { Alert, Button, Field, Input } from '../../components/form';
import { Textarea } from '../../components/choice';
import { ApiError, queryClient } from '../../lib/api';
import { errorText, staffApi, useStaffMe } from '../../lib/staff-api';
import { StatusBadge } from '../request/request-page';
import { formatDate, formatDateTime } from '../request/format';

const docLabel = (d: StaffDocument) =>
  d.type === 'MANDAT_PAGESE'
    ? 'Mandati i pagesës'
    : d.type in requestDocLabels
      ? requestDocLabels[d.type as keyof typeof requestDocLabels]
      : d.type;

function DocLink({ doc, children }: { doc: StaffDocument; children?: ReactNode }) {
  return (
    <a href={staffApi.documentUrl(doc.id)} target="_blank" rel="noreferrer" className="doc-link">
      <FileText size={15} aria-hidden />
      <span className="doc-link__name">{children ?? doc.originalName}</span>
      <ExternalLink size={13} aria-hidden className="doc-link__ext" />
    </a>
  );
}

/** Foto nga serveri; kur skedari mungon shfaqet një shënim, jo ikona e thyer */
export function SafeImg({ src, alt }: { src: string; alt: string }) {
  const [broken, setBroken] = useState(false);
  if (broken) return <span className="img-missing">Fotoja nuk u hap</span>;
  return <img src={src} alt={alt} loading="lazy" onError={() => setBroken(true)} />;
}

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="facts facts--tight">
      {rows.map(([k, v]) => (
        <div className="facts__row" key={k}>
          <dt>{k}</dt>
          <dd>{v || <span className="muted">—</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

/* ───────────── Veprimet ───────────── */

type Mode = 'confirm' | 'reject-slip' | 'return' | 'reject' | 'reject-pages-slip' | 'reject-appeal';
type MessageMode = Exclude<Mode, 'confirm'>;

const messageCopy: Record<
  MessageMode,
  { title: string; label: string; hint: string; button: string; placeholder: string; min: number }
> = {
  'reject-slip': {
    title: 'Pagesa nuk është në rregull',
    label: 'Mesazhi për qytetarin',
    hint: 'Qytetari njoftohet me email dhe ngarkon një mandat tjetër.',
    button: 'Refuzo mandatin',
    placeholder: 'P.sh. Mandati nuk lexohet. Ngarkoni një foto më të qartë ku duket numri i transaksionit.',
    min: 10,
  },
  return: {
    title: 'Kërko dokumente shtesë',
    label: 'Mesazhi për qytetarin',
    hint: 'Qytetari e merr me email, shton dokumentet dhe e ridërgon pa paguar sërish. Kërkesa kthehet te Sektori.',
    button: 'Kthe te qytetari',
    placeholder:
      'P.sh. Certifikata familjare nuk tregon lidhjen me gjyshin. Ngarkoni certifikatën e lindjes së prindit.',
    min: 10,
  },
  reject: {
    title: 'Refuzo kërkesën',
    label: 'Mesazhi për qytetarin',
    hint: 'Kërkesa mbyllet pa përgjigje. Përdoreni kur mungon dokumentacioni ose kërkesa nuk mund të trajtohet.',
    button: 'Refuzo kërkesën',
    placeholder: 'Arsyeja e refuzimit, siç do ta lexojë qytetari.',
    min: 10,
  },
  'reject-pages-slip': {
    title: 'Pagesa për kopjet nuk është në rregull',
    label: 'Mesazhi për qytetarin',
    hint: 'Qytetari njoftohet me email dhe ngarkon një mandat tjetër.',
    button: 'Refuzo mandatin',
    placeholder: 'P.sh. Shuma e paguar nuk përputhet me faturën. Ngarkoni mandatin e pagesës së plotë.',
    min: 10,
  },
  'reject-appeal': {
    title: 'Refuzo kartelën e rishikimit',
    label: 'Arsyeja për qytetarin',
    hint: 'Përgjigjja mbetet ajo që u dërgua. Qytetari njoftohet me email.',
    button: 'Refuzo rishikimin',
    placeholder:
      'P.sh. Të dhënat e kërkuara ndryshojnë objektin e kërkesës. Bëni një kërkesë të re me procedurën përkatëse.',
    min: 10,
  },
};

function MessageForm({
  mode,
  detail,
  onDone,
  onCancel,
}: {
  mode: MessageMode;
  detail: StaffRequestDetail;
  onDone: (d: StaffRequestDetail) => void;
  onCancel: () => void;
}) {
  const copy = messageCopy[mode];
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: () => {
      switch (mode) {
        case 'reject-slip':
          return staffApi.rejectSlip(detail.id, text);
        case 'return':
          return staffApi.returnRequest(detail.id, text);
        case 'reject-appeal':
          return staffApi.rejectAppeal(detail.id, text);
        case 'reject-pages-slip':
          return staffApi.rejectPagesSlip(detail.id, text);
        default:
          return staffApi.reject(detail.id, text);
      }
    },
    onSuccess: onDone,
    onError: (e) => setError(e instanceof ApiError ? (e.fieldErrors.message ?? e.message) : errorText(e)),
  });

  return (
    <form
      className="action-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!text.trim()) return setError(`${copy.label} nuk mund të jetë bosh`);
        if (text.trim().length < copy.min)
          return setError(`Shkruani ${copy.label.toLowerCase()} (të paktën ${copy.min} karaktere)`);
        setError(null);
        m.mutate();
      }}
      noValidate
    >
      <h3 className="action-form__title">{copy.title}</h3>
      <Field label={copy.label} hint={copy.hint} error={error ?? undefined}>
        {({ id, describedBy, invalid }) => (
          <Textarea
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            rows={4}
            value={text}
            placeholder={copy.placeholder}
            onChange={(e) => setText(e.target.value)}
            autoFocus
          />
        )}
      </Field>
      <div className="action-form__buttons">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Anulo
        </Button>
        <Button
          type="submit"
          size="sm"
          loading={m.isPending}
          className={mode === 'reject' || mode === 'reject-appeal' ? 'btn--danger' : undefined}
        >
          {copy.button}
        </Button>
      </div>
    </form>
  );
}

function ConfirmPayment({
  detail,
  onDone,
  onCancel,
}: {
  detail: StaffRequestDetail;
  onDone: (d: StaffRequestDetail) => void;
  onCancel: () => void;
}) {
  const m = useMutation({ mutationFn: () => staffApi.confirmPayment(detail.id, {}), onSuccess: onDone });
  return (
    <div className="action-form">
      <h3 className="action-form__title">Konfirmo pagesën</h3>
      <p className="muted" style={{ fontSize: 13.5 }}>
        Mandati përputhet me faturën dhe dokumentacioni është i plotë? Kërkesa pranohet, qytetari njoftohet me email dhe
        kërkesa i kalon automatikisht Sektorit. Pastaj e printoni, merrni numrin e protokollit dhe ia dorëzoni Sektorit.
      </p>
      {m.error && <Alert tone="error" icon={<AlertCircle size={18} />} title={errorText(m.error)} />}
      <div className="action-form__buttons">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Anulo
        </Button>
        <Button type="button" size="sm" loading={m.isPending} onClick={() => m.mutate()} autoFocus>
          Po, konfirmo
        </Button>
      </div>
    </div>
  );
}

const updateDetail = (d: StaffRequestDetail) => {
  queryClient.setQueryData(['staff-request', d.id], d);
  queryClient.invalidateQueries({ queryKey: ['staff-queue'] });
};

const OPEN_STATUSES = [
  'PRET_PAGESEN',
  'NE_VERIFIKIM',
  'PER_PLOTESIM',
  'PRANUAR',
  'NE_SHQYRTIM',
  'PRET_FOTOKOPJET',
  'PER_DERGIM',
];

/** Sektori e shkarkon kërkesën për ta dërguar me email te ata që e zgjidhin; shkarkimi regjistrohet */
function DownloadRequest({ detail, primary }: { detail: StaffRequestDetail; primary?: boolean }) {
  return (
    <a
      href={staffApi.dossierUrl(detail.id, true)}
      download={`Kerkesa-${detail.code}.pdf`}
      className={`btn ${primary ? 'btn--primary' : 'btn--secondary'} btn--sm`}
      onClick={() =>
        // Shënimi i shkarkimit shfaqet pasi serveri ta regjistrojë
        window.setTimeout(() => queryClient.invalidateQueries({ queryKey: ['staff-request', detail.id] }), 1500)
      }
    >
      <Download size={16} aria-hidden /> Shkarko kërkesën
    </a>
  );
}

function Actions({ detail, me }: { detail: StaffRequestDetail; me: StaffMe }) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const s = detail.status;
  const inv = detail.invoice;
  const admin = me.roles.includes('ADMIN');
  const info = can(me.roles, 'payment');
  const sector = can(me.roles, 'sector');
  const atSector = s === 'PRANUAR' || s === 'NE_SHQYRTIM';

  const allowed = {
    confirm: info && (s === 'NE_VERIFIKIM' || s === 'PRET_PAGESEN') && !!inv && inv.status !== 'E_KONFIRMUAR',
    rejectSlip: info && s === 'NE_VERIFIKIM' && inv?.status === 'MANDAT_I_NGARKUAR',
    download: sector && atSector,
    return: (info || sector) && atSector && !detail.appealForwarded,
    reject:
      (admin && OPEN_STATUSES.includes(s)) ||
      (info &&
        (['PRET_PAGESEN', 'NE_VERIFIKIM', 'PER_PLOTESIM', 'PRANUAR'].includes(s) ||
          (s === 'NE_SHQYRTIM' && !detail.appealForwarded))),
  };
  const downloaded = detail.sectorDownloadedAt
    ? `Sektori e shkarkoi më ${formatDateTime(detail.sectorDownloadedAt)}${detail.sectorDownloadedBy ? ` (${detail.sectorDownloadedBy})` : ''}.`
    : '';
  const revision = detail.appealForwarded ? 'Rishikim: ' : '';
  const text =
    atSector && sector && !info
      ? `${revision}Shkarkoni kërkesën dhe dërgojani me email punonjësve që e zgjidhin. Përgjigjja kthehet me protokoll te Informacioni. ${downloaded}`
      : atSector && info
        ? `${revision}Kërkesa është te Sektori. Printojeni, merrni numrin e protokollit dhe ia dorëzoni Sektorit. Kur përgjigjja të vijë me protokoll, vendosni numrin e fletëve te „Përgjigjja për qytetarin”. ${downloaded}`
        : atSector
          ? `${revision}Kërkesa është te Sektori. ${downloaded}`
          : s === 'PER_PLOTESIM'
            ? 'Në pritje të dokumenteve shtesë nga qytetari.'
            : s === 'PRET_FOTOKOPJET' && !info
              ? 'Qytetari paguan fletët e përgjigjes. Informacioni verifikon pagesën dhe ngarkon përgjigjen e nënshkruar.'
              : s === 'PER_DERGIM' && !info
                ? 'Informacioni ngarkon përgjigjen e nënshkruar; qytetari e merr automatikisht.'
                : null;
  if (!Object.values(allowed).some(Boolean) && !text && !done) return null;

  const finish = (label: string) => (d: StaffRequestDetail) => {
    updateDetail(d);
    setMode(null);
    setDone(label);
  };

  return (
    <section className="panel">
      <div className="panel__body">
        <h2 className="panel__title" style={{ fontSize: 16 }}>
          Veprimet
        </h2>
        {done && !mode && (
          <div style={{ marginTop: 12 }}>
            <Alert tone="ok" icon={<CheckCircle2 size={18} />} title={done} />
          </div>
        )}
        {text && !done && (
          <p className="muted" style={{ fontSize: 13.5, marginTop: 8 }}>
            {text}
          </p>
        )}
        {mode === 'confirm' ? (
          <ConfirmPayment
            detail={detail}
            onDone={finish('Pagesa u konfirmua dhe kërkesa i kaloi Sektorit. Printojeni për protokoll.')}
            onCancel={() => setMode(null)}
          />
        ) : mode ? (
          <MessageForm
            mode={mode as MessageMode}
            detail={detail}
            onDone={finish(
              mode === 'reject-slip'
                ? 'Mandati u refuzua. Qytetari u njoftua.'
                : mode === 'return'
                  ? 'Kërkesa iu kthye qytetarit. Kur ta ridërgojë, do të merrni njoftim.'
                  : 'Kërkesa u refuzua.',
            )}
            onCancel={() => setMode(null)}
          />
        ) : (
          <div className="action-list">
            {allowed.confirm && (
              <Button size="sm" onClick={() => setMode('confirm')}>
                <CheckCircle2 size={16} aria-hidden /> Konfirmo pagesën
              </Button>
            )}
            {allowed.rejectSlip && (
              <Button size="sm" variant="secondary" onClick={() => setMode('reject-slip')}>
                <XCircle size={16} aria-hidden /> Pagesa nuk është në rregull
              </Button>
            )}
            {allowed.download && <DownloadRequest detail={detail} primary />}
            {allowed.return && (
              <Button size="sm" variant="secondary" onClick={() => setMode('return')}>
                <Undo2 size={16} aria-hidden /> Kërko dokumente shtesë
              </Button>
            )}
            {allowed.reject && (
              <Button size="sm" variant="ghost" className="btn--danger-text" onClick={() => setMode('reject')}>
                Refuzo kërkesën
              </Button>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

/* ───────────── Përgjigjja ───────────── */

const sizeText = (b: number) =>
  b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`;

function ResponseFileRow({ file, onRemove, busy }: { file: StaffResponseFile; onRemove?: () => void; busy?: boolean }) {
  return (
    <li className="rfile">
      <a href={staffApi.documentUrl(file.id)} target="_blank" rel="noreferrer" className="doc-link">
        <FileText size={15} aria-hidden />
        <span className="doc-link__name">{file.originalName}</span>
        <ExternalLink size={13} aria-hidden className="doc-link__ext" />
      </a>
      <span className="rfile__meta">
        {sizeText(file.sizeBytes)} · {file.uploadedBy ?? '—'}, {formatDateTime(file.createdAt)}
      </span>
      {onRemove && (
        <button
          type="button"
          className="icon-btn"
          onClick={onRemove}
          disabled={busy}
          aria-label={`Hiq ${file.originalName}`}
          title="Hiq skedarin"
        >
          <Trash2 size={15} />
        </button>
      )}
    </li>
  );
}

function UploadButton({
  label,
  accept,
  multiple,
  onFiles,
  busy,
}: {
  label: string;
  accept: string;
  multiple?: boolean;
  onFiles: (f: File[]) => void;
  busy: boolean;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = '';
          if (files.length) onFiles(files);
        }}
      />
      <Button type="button" size="sm" variant="secondary" loading={busy} onClick={() => ref.current?.click()}>
        <Upload size={16} aria-hidden /> {label}
      </Button>
    </>
  );
}

/** Ngarkon PDF-të një nga një, me kontroll madhësie dhe progres */
function useUploadPdfs(upload: (f: File) => Promise<StaffRequestDetail>, onError: (msg: string) => void) {
  const [progress, setProgress] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: async (list: File[]) => {
      for (const [i, f] of list.entries()) {
        if (f.size > RESPONSE_FILE_MAX_BYTES)
          throw new Error(`„${f.name}” është më i madh se ${RESPONSE_FILE_MAX_BYTES / 1024 / 1024} MB`);
        if (list.length > 1) setProgress(`Po ngarkohet ${i + 1} nga ${list.length}…`);
        updateDetail(await upload(f));
      }
    },
    onSettled: () => setProgress(null),
    onError: (e) => onError(e instanceof ApiError ? e.message : e instanceof Error ? e.message : errorText(e)),
  });
  return { m, progress };
}

/** Përgjigjet e specialistëve nga rrjedha e mëparshme: vetëm për historik */
function LegacyAssignments({ detail }: { detail: StaffRequestDetail }) {
  const list = detail.assignments.filter((a) => a.files.length || a.submittedAt);
  if (!list.length || detail.status === 'PERFUNDUAR') return null;
  return (
    <section className="panel response">
      <div className="panel__body">
        <h2 className="panel__title" style={{ fontSize: 17 }}>
          Përgjigjet e specialistëve (para ndryshimit të rrjedhës)
        </h2>
        {list.map((a) => (
          <div className="response__part" key={a.id}>
            <div className="response__label">
              <FileText size={16} aria-hidden />
              <div>
                <strong>{institutionLabel(a.institution)}</strong>
                <small>
                  {a.submittedAt
                    ? `Dërguar${a.submittedBy ? ` nga ${a.submittedBy}` : ''} më ${formatDateTime(a.submittedAt)} · ${a.pages ?? 0} fletë`
                    : 'Pa dërguar'}
                </small>
              </div>
            </div>
            <ul className="rfiles">
              {a.files.map((f) => (
                <ResponseFileRow key={f.id} file={f} />
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Informacioni vendos numrin e fletëve të përgjigjes që erdhi me protokoll */
function PagesForm({
  detail,
  initial,
  onCancel,
}: {
  detail: StaffRequestDetail;
  initial?: number;
  onCancel?: () => void;
}) {
  const [pages, setPages] = useState(initial !== undefined ? String(initial) : '');
  const [error, setError] = useState<string | null>(null);
  const price = pagePrice(detail.serviceType);
  const n = Number(pages);
  const valid = pages !== '' && Number.isInteger(n) && n >= 0 && n <= MAX_RESPONSE_PAGES;
  const m = useMutation({
    mutationFn: () => staffApi.setPages(detail.id, n),
    onSuccess: (d) => {
      updateDetail(d);
      onCancel?.();
    },
    onError: (e) => setError(e instanceof ApiError ? (e.fieldErrors.pages ?? e.message) : errorText(e)),
  });
  return (
    <form
      className="pages-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return setError(`Shkruani numrin e fletëve, nga 0 deri në ${MAX_RESPONSE_PAGES}`);
        setError(null);
        m.mutate();
      }}
      noValidate
    >
      <Field
        label="Numri i fletëve të përgjigjes"
        hint={
          valid && n > 0
            ? `${n} × ${formatLek(price)} = ${formatLek(n * price)}. Qytetarit i shkon fatura me email.`
            : valid
              ? 'Pa fletë për t’u paguar: qytetari merr përgjigjen sapo ta ngarkoni.'
              : `${formatLek(price)} për fletë`
        }
        error={error ?? undefined}
      >
        {(p) => (
          <Input
            id={p.id}
            aria-describedby={p.describedBy}
            invalid={p.invalid}
            inputMode="numeric"
            maxLength={4}
            value={pages}
            onChange={(e) => setPages(e.target.value.replace(/\D/g, ''))}
            style={{ maxWidth: 140 }}
          />
        )}
      </Field>
      <div className="action-form__buttons" style={{ justifyContent: 'flex-start' }}>
        <Button type="submit" size="sm" loading={m.isPending}>
          <ReceiptText size={16} aria-hidden /> {n > 0 || pages === '' ? 'Dërgo faturën' : 'Ruaj'}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
            Anulo
          </Button>
        )}
      </div>
    </form>
  );
}

/** Fatura e fletëve: Informacioni e lëshon dhe verifikon mandatin e qytetarit */
function PagesStep({ detail, me }: { detail: StaffRequestDetail; me: StaffMe }) {
  const s = detail.status;
  const info = can(me.roles, 'payment');
  // Te rishikimi, fatura e mëparshme i përket përgjigjes së parë
  const inv = s === 'NE_SHQYRTIM' ? null : detail.pagesInvoice;
  const canVerify = info && s === 'PRET_FOTOKOPJET';
  const canEdit = canVerify && !!inv && (inv.status === 'E_PAPAGUAR' || inv.status === 'E_REFUZUAR');
  const price = pagePrice(detail.serviceType);
  const [mode, setMode] = useState<'confirm' | 'reject' | 'edit' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const done = (d: StaffRequestDetail) => {
    updateDetail(d);
    setMode(null);
    setError(null);
  };
  const confirm = useMutation({
    mutationFn: () => staffApi.confirmPagesPayment(detail.id, {}),
    onSuccess: done,
    onError: (e) => setError(errorText(e)),
  });
  const setting = info && s === 'NE_SHQYRTIM';
  const noPages = !inv && detail.pagesFound === 0 && ['PER_DERGIM', 'PERFUNDUAR'].includes(s);
  if (!inv && !setting && !noPages) return null;
  const ready = !!detail.response?.submittedAt && !detail.response.publishedAt;

  return (
    <div className="response__part pages-step">
      <div className="response__label">
        <ReceiptText size={16} aria-hidden />
        <div>
          <strong>1. Fletët e përgjigjes</strong>
          <small>
            {detail.serviceType === 'PRONESORE' ? 'Të dhëna pronësore' : 'Të dhëna biografike'}: {formatLek(price)} për
            fletë. Kur përgjigjja vjen me protokoll, vendosni numrin e fletëve; fatura i shkon qytetarit me email.
          </small>
        </div>
      </div>

      {error && (
        <div style={{ marginBottom: 12 }}>
          <Alert tone="error" icon={<AlertCircle size={18} />} title={error} />
        </div>
      )}

      {setting && <PagesForm detail={detail} />}
      {noPages && <p className="muted">Përgjigjja nuk ka fletë për t’u paguar.</p>}

      {inv && (
        <div className="pages-invoice" data-status={inv.status}>
          {mode === 'edit' ? (
            <PagesForm detail={detail} initial={inv.pages ?? 0} onCancel={() => setMode(null)} />
          ) : (
            <dl className="facts facts--tight">
              <div className="facts__row">
                <dt>Fatura</dt>
                <dd>
                  <span className="mono">{inv.referenceCode}</span>
                  <a
                    href={staffApi.pagesInvoiceUrl(detail.id)}
                    target="_blank"
                    rel="noreferrer"
                    className="doc-link pages-invoice__pdf"
                  >
                    <FileText size={14} aria-hidden /> PDF
                  </a>
                </dd>
              </div>
              <div className="facts__row">
                <dt>Fletë</dt>
                <dd>
                  {inv.pages} × {formatLek(price)} = <strong>{formatLek(inv.amountLek)}</strong>
                  {canEdit && (
                    <button
                      type="button"
                      className="link-btn"
                      style={{ marginLeft: 12 }}
                      onClick={() => setMode('edit')}
                    >
                      <Pencil size={13} aria-hidden /> Ndrysho
                    </button>
                  )}
                </dd>
              </div>
              <div className="facts__row">
                <dt>Statusi</dt>
                <dd>
                  <span
                    className={
                      inv.status === 'E_KONFIRMUAR' ? 'text-ok' : inv.status === 'E_REFUZUAR' ? 'text-warn' : undefined
                    }
                  >
                    {inv.status === 'E_PAPAGUAR' ? 'Pret pagesën nga qytetari' : invoiceStatusLabels[inv.status]}
                  </span>
                  {inv.status === 'E_KONFIRMUAR' && inv.confirmedBy && (
                    <small className="block muted">
                      {inv.confirmedBy}
                      {inv.confirmedAt && `, ${formatDateTime(inv.confirmedAt)}`}
                    </small>
                  )}
                </dd>
              </div>
              {inv.slip && (
                <div className="facts__row">
                  <dt>Mandati</dt>
                  <dd>
                    <DocLink doc={inv.slip}>Hap mandatin</DocLink>
                    {inv.slipUploadedAt && (
                      <small className="block muted">Ngarkuar më {formatDateTime(inv.slipUploadedAt)}</small>
                    )}
                  </dd>
                </div>
              )}
            </dl>
          )}
          {inv.status === 'E_REFUZUAR' && inv.rejectionNote && (
            <p className="muted pages-invoice__note">Mandati i refuzuar: {inv.rejectionNote}</p>
          )}

          {canVerify &&
            inv.status === 'MANDAT_I_NGARKUAR' &&
            (mode === 'reject' ? (
              <MessageForm mode="reject-pages-slip" detail={detail} onDone={done} onCancel={() => setMode(null)} />
            ) : mode === 'confirm' ? (
              <div className="action-form">
                <h3 className="action-form__title">Konfirmo pagesën për kopjet</h3>
                <p className="muted" style={{ fontSize: 13.5 }}>
                  Mandati përputhet me faturën ({formatLek(inv.amountLek)})?{' '}
                  {ready
                    ? 'Përgjigjja është gati: qytetari e merr menjëherë pas konfirmimit.'
                    : 'Qytetari e merr përgjigjen sapo ta ngarkoni dhe ta shënoni gati.'}
                </p>
                <div className="action-form__buttons">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setMode(null)}>
                    Anulo
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    loading={confirm.isPending}
                    onClick={() => confirm.mutate()}
                    autoFocus
                  >
                    Po, konfirmo
                  </Button>
                </div>
              </div>
            ) : (
              <div className="action-list">
                <Button size="sm" onClick={() => setMode('confirm')}>
                  <CheckCircle2 size={16} aria-hidden /> Konfirmo pagesën
                </Button>
                <Button size="sm" variant="secondary" onClick={() => setMode('reject')}>
                  <XCircle size={16} aria-hidden /> Pagesa nuk është në rregull
                </Button>
              </div>
            ))}
          {s === 'PRET_FOTOKOPJET' && inv.status !== 'MANDAT_I_NGARKUAR' && mode !== 'edit' && (
            <p className="response__waiting" style={{ marginTop: 12 }}>
              <Hourglass size={16} aria-hidden /> Në pritje të mandatit të pagesës nga qytetari.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Informacioni ngarkon përgjigjen e nënshkruar elektronikisht (jashtë sistemit) dhe e shënon gati.
 * Qytetari e merr automatikisht vetëm kur përgjigjja është gati dhe fletët janë paguar.
 */
function ResponsePanel({ detail, me }: { detail: StaffRequestDetail; me: StaffMe }) {
  const r = detail.response;
  const s = detail.status;
  const info = can(me.roles, 'payment');
  const editable = info && ['NE_SHQYRTIM', 'PRET_FOTOKOPJET', 'PER_DERGIM'].includes(s);
  const revision = detail.appeal?.status === 'HAPUR' && detail.appealForwarded;
  // Pas rishikimit, përgjigjja e dërguar mbetet te qytetari derisa të dërgohet e rishikuara
  const sent = r?.publishedAt ? r : null;
  const draft = r && !r.publishedAt ? r : null;
  const cover = draft?.coverLetter ?? null;
  const materials = draft?.materials ?? [];
  const ready = !!draft?.submittedAt;
  const [outcome, setOutcome] = useState<RevisionOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { m: uploadCover, progress: coverProgress } = useUploadPdfs(
    (f) => staffApi.uploadResponseFile(detail.id, 'SHKRESE_PERCJELLESE', f),
    setError,
  );
  const { m: uploadMaterial, progress: materialProgress } = useUploadPdfs(
    (f) => staffApi.uploadResponseFile(detail.id, 'MATERIAL_PERGJIGJE', f),
    setError,
  );
  const remove = useMutation({
    mutationFn: (docId: string) => staffApi.removeResponseFile(detail.id, docId),
    onSuccess: updateDetail,
    onError: (e) => setError(errorText(e)),
  });
  const markReady = useMutation({
    mutationFn: () => staffApi.responseReady(detail.id, outcome ?? undefined),
    onSuccess: updateDetail,
    onError: (e) => setError(e instanceof ApiError ? (e.fieldErrors.outcome ?? e.message) : errorText(e)),
  });

  const pagesVisible = !!detail.pagesInvoice || (info && s === 'NE_SHQYRTIM') || detail.pagesFound === 0;
  if (!r && !editable && !pagesVisible) return null;
  const busy = uploadCover.isPending || uploadMaterial.isPending || remove.isPending;
  const sentFiles = sent ? [...(sent.coverLetter ? [sent.coverLetter] : []), ...sent.materials] : [];
  const paid = s === 'PER_DERGIM';
  const removable = editable && !markReady.isPending;

  return (
    <section className="panel response">
      <div className="panel__body">
        <div className="response__head">
          <h2 className="panel__title" style={{ fontSize: 17 }}>
            Përgjigjja për qytetarin
          </h2>
          {sent?.publishedAt && !draft && (
            <span className="text-ok" style={{ fontSize: 13 }}>
              <Lock size={13} aria-hidden /> Dërguar më {formatDateTime(sent.publishedAt)}
            </span>
          )}
        </div>

        {error && (
          <div style={{ marginTop: 14 }}>
            <Alert tone="error" icon={<AlertCircle size={18} />} title={error} />
          </div>
        )}

        {pagesVisible && <PagesStep detail={detail} me={me} />}

        {sent && (
          <div className="response__part">
            <div className="response__label">
              <Stamp size={16} aria-hidden />
              <div>
                <strong>{draft || editable ? 'Përgjigjja e dërguar më parë' : 'Përgjigjja e dërguar'}</strong>
                <small>Qytetari i gjen në llogari.</small>
              </div>
            </div>
            <ul className="rfiles">
              {sentFiles.map((f) => (
                <ResponseFileRow key={f.id} file={f} />
              ))}
            </ul>
          </div>
        )}

        {(editable || draft) && (
          <>
            <div className="response__part">
              <div className="response__label">
                <FileText size={16} aria-hidden />
                <div>
                  <strong>2. {revision ? 'Përgjigjja e rishikuar, e nënshkruar' : 'Përgjigjja e nënshkruar'}</strong>
                  <small>
                    Skanoni përgjigjen e protokolluar, dërgojeni me email për nënshkrim elektronik dhe ngarkoni këtu
                    PDF-në e nënshkruar (deri në {RESPONSE_FILE_MAX_BYTES / 1024 / 1024} MB). Dokumentet shoqëruese janë
                    opsionale.
                  </small>
                </div>
              </div>
              {cover || materials.length ? (
                <ul className="rfiles">
                  {[...(cover ? [cover] : []), ...materials].map((f) => (
                    <ResponseFileRow
                      key={f.id}
                      file={f}
                      busy={busy}
                      onRemove={removable ? () => remove.mutate(f.id) : undefined}
                    />
                  ))}
                </ul>
              ) : (
                <p className="response__empty">Nuk është ngarkuar ende.</p>
              )}
              {editable && !ready && (
                <div className="response__upload">
                  <UploadButton
                    label={cover ? 'Zëvendëso përgjigjen' : 'Ngarko përgjigjen e nënshkruar (PDF)'}
                    accept="application/pdf"
                    busy={uploadCover.isPending}
                    onFiles={(list) => {
                      setError(null);
                      uploadCover.mutate(list.slice(0, 1));
                    }}
                  />
                  {cover && (
                    <UploadButton
                      label="Shto dokument shoqërues"
                      accept="application/pdf"
                      multiple
                      busy={uploadMaterial.isPending}
                      onFiles={(list) => {
                        setError(null);
                        uploadMaterial.mutate(list);
                      }}
                    />
                  )}
                  {(coverProgress || materialProgress) && (
                    <span className="muted" style={{ fontSize: 13 }}>
                      {coverProgress ?? materialProgress}
                    </span>
                  )}
                </div>
              )}
            </div>

            {editable && (
              <div className="response__submit">
                <div className="response__label">
                  <Send size={16} aria-hidden />
                  <div>
                    <strong>3. Përgjigjja është gati</strong>
                    <small>
                      Qytetari e merr automatikisht {paid ? 'menjëherë' : 'sapo të konfirmohet pagesa e fletëve'}, me
                      email dhe në llogari. Mund të kërkojë rishikim brenda {APPEAL_DAYS} ditëve kalendarike.
                    </small>
                  </div>
                </div>
                {ready ? (
                  <p className="response__waiting">
                    {paid ? (
                      <>
                        <Hourglass size={16} aria-hidden /> Po i dërgohet qytetarit…
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={16} aria-hidden /> Gati që më {formatDateTime(draft!.submittedAt!)}. I
                        dërgohet qytetarit sapo të konfirmohet pagesa e fletëve. Për ta ndryshuar, hiqni skedarin.
                      </>
                    )}
                  </p>
                ) : (
                  <>
                    {revision && (
                      <div
                        className="segmented"
                        role="radiogroup"
                        aria-label="Rezultati i rishikimit"
                        style={{ marginBottom: 12 }}
                      >
                        <span className="field__label" style={{ marginRight: 10 }}>
                          Kërkesa u rishikua dhe u kthye përgjigje:
                        </span>
                        {(Object.keys(revisionOutcomeLabels) as RevisionOutcome[]).map((o) => (
                          <label key={o} data-checked={outcome === o || undefined}>
                            <input type="radio" name="outcome" checked={outcome === o} onChange={() => setOutcome(o)} />
                            {revisionOutcomeLabels[o]}
                          </label>
                        ))}
                      </div>
                    )}
                    <div className="response__send">
                      {!cover ? (
                        <span className="muted">Ngarkoni përgjigjen e nënshkruar që të aktivizohet.</span>
                      ) : (
                        s === 'NE_SHQYRTIM' && <span className="muted">Vendosni edhe numrin e fletëve te hapi 1.</span>
                      )}
                      <Button
                        loading={markReady.isPending}
                        disabled={!cover || busy || (revision && !outcome)}
                        onClick={() => {
                          setError(null);
                          markReady.mutate();
                        }}
                      >
                        <CheckCircle2 size={16} aria-hidden /> Përgjigjja është gati
                      </Button>
                    </div>
                  </>
                )}
              </div>
            )}
          </>
        )}

        {!editable && !sent && !draft && s === 'PER_DERGIM' && (
          <div className="response__waiting">
            <Hourglass size={16} aria-hidden /> Informacioni ngarkon përgjigjen e nënshkruar.
          </div>
        )}
      </div>
    </section>
  );
}

/** Kartela e rishikimit: Informacioni e printon për protokoll dhe ia kalon Sektorit, ose e refuzon */
function AppealPanel({ detail, me }: { detail: StaffRequestDetail; me: StaffMe }) {
  const a = detail.appeal;
  const [mode, setMode] = useState<'reject' | 'accept' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const done = (d: StaffRequestDetail) => {
    updateDetail(d);
    setMode(null);
  };
  const accept = useMutation({
    mutationFn: () => staffApi.acceptAppeal(detail.id),
    onSuccess: done,
    onError: (e) => setError(errorText(e)),
  });
  if (!a) return null;
  const open = a.status === 'HAPUR';
  const deciding = open && detail.status === 'RISHIKIM' && can(me.roles, 'payment');
  const canPrint = can(me.roles, 'payment') || can(me.roles, 'sector');

  return (
    <section className="panel appeal" data-open={open || undefined}>
      <div className="panel__body">
        <div className="response__head">
          <h2 className="panel__title" style={{ fontSize: 17 }}>
            <Scale size={18} aria-hidden /> Kartela e rishikimit
          </h2>
          <span
            className={a.status === 'REFUZUAR' ? 'text-err' : a.status === 'PRANUAR' ? 'text-ok' : 'text-warn'}
            style={{ fontSize: 13 }}
          >
            {appealStatusLabels[a.status]}
            {a.outcome && ` · ${revisionOutcomeLabels[a.outcome]}`}
          </span>
        </div>
        <p className="muted" style={{ fontSize: 13, marginTop: 4 }}>
          Dërguar më {formatDateTime(a.createdAt)}
          {a.forwardedAt && ` · Pranuar më ${formatDateTime(a.forwardedAt)}`}
        </p>
        {a.reasons.length ? (
          <ul className="revision-reasons">
            {a.reasons.map((x) => (
              <li key={x.type}>
                <strong>{revisionReasonLabels[x.type]}</strong>
                {x.detail && <span>{x.detail}</span>}
              </li>
            ))}
          </ul>
        ) : (
          <blockquote className="appeal__reason">{a.reason}</blockquote>
        )}
        {canPrint && (
          <p style={{ margin: '10px 0 0' }}>
            <a
              href={staffApi.revisionCardUrl(detail.id)}
              target="_blank"
              rel="noreferrer"
              className="btn btn--secondary btn--sm"
            >
              <FileDown size={16} aria-hidden /> Printo kartelën e rishikimit
            </a>
          </p>
        )}
        {a.decisionNote && (
          <p className="appeal__decision">
            <strong>Vendimi:</strong> {a.decisionNote}
            {a.decidedBy && (
              <small className="block muted">
                {a.decidedBy}
                {a.decidedAt && `, ${formatDateTime(a.decidedAt)}`}
              </small>
            )}
          </p>
        )}
        {open && detail.status !== 'RISHIKIM' && (
          <p className="muted" style={{ fontSize: 13.5 }}>
            Rishikimi po trajtohet si kërkesa: Sektori e zgjidh, Informacioni vendos fletët dhe ngarkon përgjigjen e
            rishikuar. Qytetari paguan fletët e reja.
          </p>
        )}

        {deciding &&
          (mode === 'reject' ? (
            <MessageForm mode="reject-appeal" detail={detail} onDone={done} onCancel={() => setMode(null)} />
          ) : mode === 'accept' ? (
            <div className="action-form enter">
              <h3 className="action-form__title">Pranoje kartelën e rishikimit?</h3>
              <p className="muted" style={{ fontSize: 13.5 }}>
                Printoni kartelën, merrni numrin e protokollit dhe ia dorëzoni Sektorit. Kërkesa i kalon Sektorit dhe
                qytetari njoftohet me email. Përgjigjja e rishikuar paguhet sipas fletëve, si përgjigjja e parë.
              </p>
              {error && (
                <p className="field__error" role="alert">
                  <AlertCircle size={14} aria-hidden />
                  {error}
                </p>
              )}
              <div className="action-form__buttons">
                <Button type="button" variant="ghost" size="sm" onClick={() => setMode(null)}>
                  Anulo
                </Button>
                <Button type="button" size="sm" loading={accept.isPending} onClick={() => accept.mutate()} autoFocus>
                  Po, ia kalo Sektorit
                </Button>
              </div>
            </div>
          ) : (
            <div className="action-list action-list--row">
              <Button size="sm" onClick={() => setMode('accept')}>
                <Forward size={16} aria-hidden /> Pranoje dhe kaloja Sektorit
              </Button>
              <Button size="sm" variant="ghost" className="btn--danger-text" onClick={() => setMode('reject')}>
                Refuzo me arsye
              </Button>
            </div>
          ))}
      </div>
    </section>
  );
}

function Notes({ detail }: { detail: StaffRequestDetail }) {
  const [text, setText] = useState('');
  const m = useMutation({
    mutationFn: () => staffApi.addNote(detail.id, text),
    onSuccess: (d) => {
      queryClient.setQueryData(['staff-request', d.id], d);
      setText('');
    },
  });
  return (
    <section className="panel">
      <div className="panel__body">
        <h2 className="panel__title" style={{ fontSize: 16 }}>
          Shënime të brendshme
        </h2>
        <p className="muted" style={{ fontSize: 13 }}>
          Nuk i shfaqen qytetarit.
        </p>
        {detail.notes.length > 0 && (
          <ul className="notes">
            {detail.notes.map((n) => (
              <li key={n.id}>
                <p>{n.text}</p>
                <small>
                  {n.author} · {formatDateTime(n.createdAt)}
                </small>
              </li>
            ))}
          </ul>
        )}
        <form
          className="notes__form"
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim().length >= 2) m.mutate();
          }}
        >
          <Textarea
            rows={2}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Shkruani një shënim"
            aria-label="Shënim i ri"
          />
          {m.error && <p className="field__error">{errorText(m.error)}</p>}
          <Button type="submit" size="sm" variant="secondary" loading={m.isPending} disabled={text.trim().length < 2}>
            Shto shënimin
          </Button>
        </form>
      </div>
    </section>
  );
}

/* ───────────── Faqja ───────────── */

export function StaffRequestPage() {
  const { id = '' } = useParams();
  const { data: me } = useStaffMe();
  const q = useQuery({ queryKey: ['staff-request', id], queryFn: () => staffApi.get(id), staleTime: 0 });

  if (q.isLoading) return <PageSkeleton kind="detail" label="Po hapet kërkesa…" />;
  if (q.error || !q.data)
    return (
      <div className="staff-page">
        <Alert tone="error" icon={<AlertCircle size={18} />} title={errorText(q.error)}>
          <Link to="/staf">Kthehuni te kërkesat</Link>
        </Alert>
      </div>
    );

  const d = q.data;
  const f = d.form;
  const inv = d.invoice;
  const self = f.relation === 'VETE_PERSONI';
  const property = d.serviceType === 'PRONESORE';
  const late =
    d.deadlineAt && new Date(d.deadlineAt) < new Date() && d.status !== 'PERFUNDUAR' && d.status !== 'REFUZUAR';
  const slip = inv?.slip;
  const c = d.citizen;
  // Karta nga regjistrimi: superadmini sheh edhe anën e pasme; Informacioni pjesën e përparme
  const idDocs = (
    c
      ? [
          c.idFrontId && { id: c.idFrontId, label: 'Para' },
          c.idBackId && { id: c.idBackId, label: 'Mbrapa' },
          c.idSelfieId && { id: c.idSelfieId, label: 'Selfie' },
        ]
      : [d.account?.idCardId && { id: d.account.idCardId, label: 'Para' }]
  ).filter(Boolean) as {
    id: string;
    label: string;
  }[];
  const s = d.status;
  const info = !!me && can(me.roles, 'payment');
  const sector = !!me && can(me.roles, 'sector');
  // Paneli që kërkon veprim nga roli shfaqet në krye
  const appealOpen = d.appeal?.status === 'HAPUR';
  const responseFirst = info && ['NE_SHQYRTIM', 'PRET_FOTOKOPJET', 'PER_DERGIM'].includes(s);

  return (
    <div className="staff-page">
      <div className="staff-page__head">
        <div>
          <ol className="crumbs" aria-label="Vendndodhja">
            <li>
              <Link to="/staf">Kërkesat</Link>
            </li>
            <li>{d.serviceType === 'PRONESORE' ? 'Të dhëna pronësore' : 'Të dhëna biografike'}</li>
          </ol>
          <h1 className="page__title page__title--code">
            <span className="mono">{d.code}</span>{' '}
            <StatusBadge status={d.status} staff review={d.pagesInvoice?.status === 'MANDAT_I_NGARKUAR'} />
            {d.priority === 'PERSHPEJTUAR' && (
              <span className="badge badge--fast">
                <Zap size={12} aria-hidden /> I përshpejtuar
              </span>
            )}
          </h1>
          <p className="page__lead">
            <span>Dërguar më {d.submittedAt && formatDateTime(d.submittedAt)}</span>
            {d.deadlineAt && (
              <>
                {' · '}
                <span className={late ? 'text-err' : undefined}>Afati {formatDate(d.deadlineAt)}</span>
              </>
            )}
          </p>
        </div>
        {d.paymentConfirmedAt && (
          <div className="staff-page__tools">
            {sector && <DownloadRequest detail={d} />}
            {(info || !sector) && (
              <a
                href={staffApi.dossierUrl(d.id)}
                target="_blank"
                rel="noreferrer"
                className="btn btn--secondary btn--sm"
              >
                <Printer size={16} aria-hidden /> Printo kërkesën
              </a>
            )}
          </div>
        )}
      </div>

      <div className="staff-grid">
        <div className="staff-grid__main">
          {me && appealOpen && <AppealPanel detail={d} me={me} />}
          {me && responseFirst && <ResponsePanel detail={d} me={me} />}
          {d.rejectionReason && (
            <Alert tone="error" icon={<XCircle size={18} />} title="Kërkesa u refuzua">
              {d.rejectionReason}
            </Alert>
          )}

          <section className="panel">
            <div className="panel__body">
              {(c || d.account) && (
                <>
                  <h2 className="section-label" style={{ marginTop: 0 }}>
                    Llogaria e qytetarit
                  </h2>
                  <div className="citizen">
                    <Facts
                      rows={
                        c
                          ? [
                              ['Emri', c.name],
                              ['Nr. personal', c.nid && <span className="mono">{c.nid}</span>],
                              [
                                'Nr. i kartës',
                                c.idDocumentNumber && <span className="mono">{c.idDocumentNumber}</span>,
                              ],
                              ['Email', c.email],
                              ['Telefoni', c.phone],
                            ]
                          : [
                              [
                                'Nr. i kartës',
                                d.account?.idDocumentNumber && (
                                  <span className="mono">{d.account.idDocumentNumber}</span>
                                ),
                              ],
                            ]
                      }
                    />
                    {idDocs.length > 0 && (
                      <div className="id-thumbs">
                        {idDocs.map((x) => (
                          <a
                            key={x.id}
                            href={staffApi.documentUrl(x.id)}
                            target="_blank"
                            rel="noreferrer"
                            className="id-thumb"
                          >
                            <SafeImg
                              src={staffApi.documentUrl(x.id)}
                              alt={`Karta e identitetit, ${x.label.toLowerCase()}`}
                            />
                            <span>{x.label}</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                  {info && (s === 'NE_VERIFIKIM' || s === 'PRET_PAGESEN') && (
                    <p className="muted" style={{ fontSize: 13, marginTop: 8 }}>
                      Krahasoni të dhënat e kartës me kërkuesin para se të pranoni kërkesën.
                    </p>
                  )}
                </>
              )}

              <h2 className="section-label" style={c || d.account ? undefined : { marginTop: 0 }}>
                {property ? 'Kërkuesi dhe pronari' : 'Kërkuesi dhe personi'}
              </h2>
              <Facts
                rows={[
                  [
                    f.applicantRole === 'I_AUTORIZUAR' ? 'Kërkuesi (me prokurë)' : 'Kërkuesi',
                    `${f.applicantFirstName} ${f.applicantFatherName} ${f.applicantLastName}`,
                  ],
                  ['Telefoni', f.applicantPhone],
                  ['Adresa', f.applicantAddress],
                  ['Lidhja', relationLabel(f.relation)],
                  ...(!self
                    ? ([
                        [
                          property ? 'Pronari' : 'Personi',
                          `${f.subjectFirstName} ${f.subjectFatherName} ${f.subjectLastName}`,
                        ],
                      ] as [string, string][])
                    : []),
                  ...(f.hasNameChange ? ([['Ndryshim emri', 'Po']] as [string, string][]) : []),
                  ['Vendi', [f.cityOrVillage, f.county].filter(Boolean).join(', ')],
                ]}
              />

              <h2 className="section-label">
                {property ? 'Prona dhe dokumentet që kërkohen' : 'Të dhënat që kërkohen'}
              </h2>
              <Facts rows={objectRows(d.serviceType, f, true)} />

              <h2 className="section-label">Dokumentet</h2>
              {d.documents.length ? (
                <ul className="doc-list">
                  {d.documents.map((doc) => (
                    <li key={doc.id}>
                      <span className="doc-list__type">{docLabel(doc)}</span>
                      <DocLink doc={doc} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">Pa dokumente.</p>
              )}
            </div>
          </section>

          <LegacyAssignments detail={d} />
          {me && !responseFirst && <ResponsePanel detail={d} me={me} />}
          {me && !appealOpen && <AppealPanel detail={d} me={me} />}

          <section className="panel">
            <div className="panel__body">
              <h2 className="section-label" style={{ marginTop: 0 }}>
                Historiku i veprimeve
              </h2>
              <ol className="timeline">
                {d.history.map((h) => (
                  <li key={h.id}>
                    <div className="timeline__head">
                      <strong>{staffStatusLabels[h.toStatus]}</strong>
                      <span>
                        {h.actor} · {formatDateTime(h.createdAt)}
                      </span>
                    </div>
                    {h.message && <p>{h.message}</p>}
                    {h.internalNote && <p className="timeline__internal">{h.internalNote}</p>}
                  </li>
                ))}
              </ol>
            </div>
          </section>
        </div>

        <aside className="staff-grid__side">
          {inv && info && (
            <section className="panel">
              <div className="panel__body">
                <h2 className="panel__title" style={{ fontSize: 16 }}>
                  Pagesa
                </h2>
                <dl className="facts">
                  <dt>Tarifa</dt>
                  <dd>{formatLek(inv.amountLek)}</dd>
                  <dt>Kodi</dt>
                  <dd className="mono">{inv.referenceCode}</dd>
                  <dt>Statusi</dt>
                  <dd>{invoiceStatusLabels[inv.status]}</dd>
                  {inv.status === 'E_KONFIRMUAR' && (
                    <>
                      <dt>Konfirmoi</dt>
                      <dd>
                        {inv.confirmedBy}
                        {inv.confirmedAt && <small className="block muted">{formatDateTime(inv.confirmedAt)}</small>}
                      </dd>
                    </>
                  )}
                </dl>
                {inv.rejectionNote && inv.status === 'E_REFUZUAR' && (
                  <p className="muted" style={{ fontSize: 13.5, marginTop: 10 }}>
                    Mandati i refuzuar: {inv.rejectionNote}
                  </p>
                )}
                {slip && (
                  <div className="slip">
                    {slip.mimeType.startsWith('image/') ? (
                      <a
                        href={staffApi.documentUrl(slip.id)}
                        target="_blank"
                        rel="noreferrer"
                        className="slip__preview"
                      >
                        <SafeImg src={staffApi.documentUrl(slip.id)} alt="Mandati i pagesës" />
                      </a>
                    ) : null}
                    <DocLink doc={slip}>Hap mandatin</DocLink>
                    {inv.slipUploadedAt && (
                      <small className="muted">Ngarkuar më {formatDateTime(inv.slipUploadedAt)}</small>
                    )}
                  </div>
                )}
              </div>
            </section>
          )}
          {me && <Actions detail={d} me={me} />}
          <Notes detail={d} />
        </aside>
      </div>
    </div>
  );
}
