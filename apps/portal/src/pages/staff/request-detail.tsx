import { PageSkeleton } from '../../components/loading';
import { useRef, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  FileDown,
  FileText,
  Hourglass,
  Lock,
  Pencil,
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
  institutionLabels,
  type Institution,
  type StaffAssignment,
  type StaffDocument,
  type StaffRequestDetail,
} from '@arkiva/shared';
import { Alert, Button, Field, Input } from '../../components/form';
import { Chips, Textarea } from '../../components/choice';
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

type Mode = 'confirm' | 'forward' | 'reject-slip' | 'return' | 'reject' | 'reject-pages-slip' | 'reject-appeal';
type MessageMode = Exclude<Mode, 'confirm' | 'forward'>;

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
    hint: 'Qytetari e merr me email, shton dokumentet dhe e ridërgon pa paguar sërish. Kërkesa kthehet te ju.',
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
    title: 'Refuzo ankimin',
    label: 'Arsyeja për qytetarin',
    hint: 'Përgjigjja mbetet ajo që u dërgua. Qytetari njoftohet me email.',
    button: 'Refuzo ankimin',
    placeholder:
      'P.sh. Përgjigjja përfshin të gjitha dokumentet që u gjetën në fondin përkatës për periudhën e kërkuar.',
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
        Mandati përputhet me faturën dhe dokumentacioni është i plotë? Kërkesa pranohet dhe qytetari njoftohet me email.
        Pastaj e printoni, e dërgoni në protokoll dhe ua kaloni specialistëve.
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

/** Përgjegjësi i sektorit zgjedh institucionet (AQSH, ASHV Tiranë/Fier/Lezhë/Elbasan, FA, MB) që zgjidhin kërkesën ose rishqyrtojnë ankimin */
function ForwardForm({
  detail,
  appeal,
  onDone,
  onCancel,
}: {
  detail: StaffRequestDetail;
  appeal?: boolean;
  onDone: (d: StaffRequestDetail) => void;
  onCancel: () => void;
}) {
  const [list, setList] = useState<Institution[]>(() => detail.assignments.map((a) => a.institution));
  const [error, setError] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: () => (appeal ? staffApi.forwardAppeal(detail.id, list) : staffApi.forward(detail.id, list)),
    onSuccess: onDone,
    onError: (e) => setError(errorText(e)),
  });
  return (
    <div className="action-form enter forward-form">
      <h3 className="action-form__title">
        {appeal ? 'Shpërndaje ankimin te specialistët' : 'Shpërndaje te specialistët'}
      </h3>
      <p className="muted" style={{ fontSize: 13.5 }}>
        {appeal
          ? 'Specialistët e institucioneve të zgjedhura rishqyrtojnë përgjigjen. Përgjigjja e rishikuar nënshkruhet dhe i dërgohet qytetarit pa pagesë të re.'
          : 'Zgjidhni një ose më shumë institucione. Secili specialist ngarkon përgjigjen e vet dhe numrin e fletëve; specialisti i fundit i dërgon qytetarit faturën e përbashkët.'}
      </p>
      <Chips
        legend="Institucionet"
        options={institutionLabels}
        value={list}
        onChange={(v) => {
          setList(v);
          setError(null);
        }}
      />
      {error && (
        <p className="field__error" role="alert">
          <AlertCircle size={14} aria-hidden />
          {error}
        </p>
      )}
      <div className="action-form__buttons">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Anulo
        </Button>
        <Button
          type="button"
          size="sm"
          loading={m.isPending}
          onClick={() => (list.length ? m.mutate() : setError('Zgjidhni të paktën një institucion'))}
        >
          <Forward size={16} aria-hidden /> Shpërndaje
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

function Actions({ detail, me }: { detail: StaffRequestDetail; me: StaffMe }) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const s = detail.status;
  const inv = detail.invoice;
  const admin = me.roles.includes('ADMIN');
  const info = can(me.roles, 'payment');
  const signer = can(me.roles, 'signer');
  const distributor = can(me.roles, 'distributor');
  const specialist = me.roles.includes('SPECIALIST');
  const names = detail.assignments.map((a) => institutionLabel(a.institution)).join(', ');

  const allowed = {
    confirm: info && (s === 'NE_VERIFIKIM' || s === 'PRET_PAGESEN') && !!inv && inv.status !== 'E_KONFIRMUAR',
    rejectSlip: info && s === 'NE_VERIFIKIM' && inv?.status === 'MANDAT_I_NGARKUAR',
    forward: distributor && s === 'PRANUAR',
    return: (info || distributor) && s === 'PRANUAR',
    reject: (admin && OPEN_STATUSES.includes(s)) || (info && ['PRET_PAGESEN', 'NE_VERIFIKIM', 'PRANUAR'].includes(s)),
  };
  const text =
    s === 'PRANUAR' && distributor
      ? 'Pagesa u konfirmua. Zgjidhni institucionet përkatëse dhe shpërndajeni kërkesën te specialistët.'
      : s === 'PRANUAR' && info
        ? 'Printoni kërkesën dhe dërgojeni në protokoll (numri i protokollit shkruhet në kërkesën e printuar). Përgjegjësi i sektorit ua shpërndan specialistëve.'
        : s === 'PRANUAR'
          ? 'Pagesa u konfirmua. Përgjegjësi i sektorit ua shpërndan kërkesën specialistëve.'
          : s === 'PER_PLOTESIM'
            ? 'Në pritje të dokumenteve shtesë nga qytetari.'
            : s === 'NE_SHQYRTIM' && !specialist
              ? `Kërkesa është te specialistët (${names}). ${
                  detail.appealForwarded
                    ? 'Përgjigjet e rishikuara shkojnë te Nënshkruesi, pa pagesë të re.'
                    : 'Kur specialisti i fundit të dërgojë përgjigjen, qytetarit i shkon fatura e përbashkët e fletëve.'
                }`
              : s === 'PRET_FOTOKOPJET' && signer && !info
                ? 'Qytetari paguan fletët e përgjigjes dhe Informacioni verifikon pagesën. Përgjigjen e nënshkruar mund ta ngarkoni që tani; dërgimi aktivizohet pas konfirmimit të pagesës.'
                : s === 'PRET_FOTOKOPJET' && !info
                  ? 'Qytetari paguan fletët e përgjigjes. Informacioni verifikon pagesën.'
                  : s === 'PER_DERGIM' && !signer
                    ? 'Nënshkruesi nënshkruan përgjigjen dhe ia dërgon qytetarit.'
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
            onDone={finish(
              'Pagesa u konfirmua. Printoni kërkesën për protokoll; Përgjegjësi i sektorit ua shpërndan specialistëve.',
            )}
            onCancel={() => setMode(null)}
          />
        ) : mode === 'forward' ? (
          <ForwardForm
            detail={detail}
            onDone={finish('Kërkesa iu shpërnda specialistëve.')}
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
            {allowed.forward && (
              <Button size="sm" onClick={() => setMode('forward')}>
                <Forward size={16} aria-hidden /> Shpërndaje te specialistët
              </Button>
            )}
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

/** Pjesa e një institucioni: specialisti ngarkon përgjigjen, vendos fletët dhe e dërgon */
function AssignmentPart({ detail, me, a }: { detail: StaffRequestDetail; me: StaffMe; a: StaffAssignment }) {
  const appeal = detail.appealForwarded;
  const mine =
    detail.status === 'NE_SHQYRTIM' &&
    (me.roles.includes('ADMIN') || (me.roles.includes('SPECIALIST') && me.institution === a.institution));
  const others = detail.assignments.filter((x) => x.id !== a.id);
  const waiting = others.filter((x) => !x.submittedAt).map((x) => institutionLabel(x.institution));
  const last = waiting.length === 0;
  const price = pagePrice(detail.serviceType);
  const othersPages = others.reduce((n, x) => n + (x.pages ?? 0), 0);
  const [pages, setPages] = useState(a.pages != null ? String(a.pages) : '');
  const [pagesError, setPagesError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const n = Number(pages);
  const valid = pages.trim() !== '' && Number.isInteger(n) && n >= 0 && n <= MAX_RESPONSE_PAGES;
  const editing = mine && !a.submittedAt;

  const { m: upload, progress } = useUploadPdfs(
    (f) => staffApi.uploadAssignmentFile(detail.id, f, a.institution),
    setError,
  );
  const remove = useMutation({
    mutationFn: (docId: string) => staffApi.removeAssignmentFile(detail.id, docId, a.institution),
    onSuccess: updateDetail,
    onError: (e) => setError(errorText(e)),
  });
  const submit = useMutation({
    mutationFn: () => staffApi.submitAssignment(detail.id, appeal ? 0 : n, a.institution),
    onSuccess: (d) => {
      updateDetail(d);
      setConfirming(false);
    },
    onError: (e) => {
      setConfirming(false);
      if (e instanceof ApiError && e.fieldErrors.pages) setPagesError(e.fieldErrors.pages);
      else setError(errorText(e));
    },
  });
  const reopen = useMutation({
    mutationFn: () => staffApi.reopenAssignment(detail.id, a.institution),
    onSuccess: updateDetail,
    onError: (e) => setError(errorText(e)),
  });
  const busy = upload.isPending || remove.isPending;
  const total = othersPages + (valid ? n : 0);
  const submitLabel = !last
    ? 'Dërgo përgjigjen'
    : appeal || total === 0
      ? 'Dërgo për nënshkrim'
      : 'Dërgo përgjigjen dhe faturën qytetarit';

  return (
    <div className="response__part assignment" data-done={a.submittedAt ? true : undefined}>
      <div className="response__label">
        {a.submittedAt ? (
          <CheckCircle2 size={16} aria-hidden className="text-ok" />
        ) : (
          <Hourglass size={16} aria-hidden />
        )}
        <div>
          <strong>{institutionLabels[a.institution]}</strong>
          <small>
            {a.submittedAt
              ? `Dërguar${a.submittedBy ? ` nga ${a.submittedBy}` : ''} më ${formatDateTime(a.submittedAt)}${
                  !appeal && a.pages != null ? ` · ${a.pages} fletë` : ''
                }`
              : editing
                ? `Ngarkoni përgjigjen e institucionit (PDF, deri në ${RESPONSE_FILE_MAX_BYTES / 1024 / 1024} MB)${
                    appeal ? '.' : ' dhe shkruani numrin e fletëve të saj.'
                  }`
                : 'Në punë te specialisti'}
          </small>
        </div>
      </div>

      {error && (
        <div style={{ marginBottom: 12 }}>
          <Alert tone="error" icon={<AlertCircle size={18} />} title={error} />
        </div>
      )}

      {a.files.length > 0 ? (
        <ul className="rfiles">
          {a.files.map((f) => (
            <ResponseFileRow
              key={f.id}
              file={f}
              busy={busy}
              onRemove={editing ? () => remove.mutate(f.id) : undefined}
            />
          ))}
        </ul>
      ) : editing ? (
        <p className="response__empty">Nuk është ngarkuar ende.</p>
      ) : null}

      {editing && (
        <>
          <div className="response__upload">
            <UploadButton
              label={a.files.length ? 'Shto skedar tjetër' : 'Ngarko përgjigjen (PDF)'}
              accept="application/pdf"
              multiple
              busy={upload.isPending}
              onFiles={(list) => {
                setError(null);
                upload.mutate(list);
              }}
            />
            {progress && (
              <span className="muted" style={{ fontSize: 13 }}>
                {progress}
              </span>
            )}
          </div>
          <form
            className="pages-form"
            onSubmit={(e) => {
              e.preventDefault();
              setError(null);
              if (!a.files.length) return setError('Ngarkoni përgjigjen para se ta dërgoni');
              if (!appeal) {
                if (!pages.trim()) return setPagesError('Numri i fletëve nuk mund të jetë bosh');
                if (!valid) return setPagesError(`Shkruani numrin e fletëve (0 deri në ${MAX_RESPONSE_PAGES})`);
              }
              if (last) setConfirming(true);
              else submit.mutate();
            }}
            noValidate
          >
            {!appeal && (
              <>
                <label className="pages-form__field">
                  <span>Numri i fletëve të përgjigjes suaj</span>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={MAX_RESPONSE_PAGES}
                    step={1}
                    value={pages}
                    invalid={!!pagesError}
                    aria-describedby={pagesError ? `pages-error-${a.id}` : undefined}
                    onChange={(e) => {
                      setPages(e.target.value);
                      setConfirming(false);
                      setPagesError(undefined);
                    }}
                  />
                  {pagesError && (
                    <p className="field__error" id={`pages-error-${a.id}`} role="alert">
                      <AlertCircle size={14} aria-hidden />
                      {pagesError}
                    </p>
                  )}
                </label>
                <div className="pages-form__total" aria-live="polite">
                  {valid ? (
                    <>
                      {n} × {formatLek(price)} = <strong>{formatLek(n * price)}</strong>
                    </>
                  ) : (
                    <span className="muted">Totali llogaritet vetë</span>
                  )}
                </div>
              </>
            )}
            <p className="assignment__hint">
              {last
                ? appeal
                  ? 'Jeni specialisti i fundit. Përgjigjet e rishikuara shkojnë te Nënshkruesi, pa pagesë të re.'
                  : others.length
                    ? 'Jeni specialisti i fundit. Me dërgimin, qytetarit i shkon fatura e përbashkët për fletët e të gjitha institucioneve.'
                    : 'Me dërgimin, qytetarit i shkon fatura për fletët e përgjigjes.'
                : `Pritet edhe përgjigjja e ${waiting.join(', ')}. Faturën e përbashkët ia dërgon qytetarit specialisti i fundit.`}
            </p>
            {confirming ? (
              <div className="action-form enter">
                <h3 className="action-form__title">{submitLabel}</h3>
                <p className="muted" style={{ fontSize: 13.5 }}>
                  {appeal
                    ? 'Përgjigjet e rishikuara i kalojnë Nënshkruesit.'
                    : total === 0
                      ? 'Nuk ka fletë për t’u paguar. Përgjigjet i kalojnë direkt Nënshkruesit.'
                      : `Fatura: ${others
                          .map((x) => `${institutionLabel(x.institution)} ${x.pages ?? 0}`)
                          .concat(`${institutionLabel(a.institution)} ${n}`)
                          .join(
                            ' + ',
                          )} = ${total} fletë × ${formatLek(price)} = ${formatLek(total * price)}. Qytetari e merr me email. Pas dërgimit numri i fletëve nuk ndryshohet.`}
                </p>
                <div className="action-form__buttons">
                  <Button type="button" variant="ghost" size="sm" onClick={() => setConfirming(false)}>
                    Anulo
                  </Button>
                  <Button type="button" size="sm" loading={submit.isPending} onClick={() => submit.mutate()} autoFocus>
                    Po, dërgo
                  </Button>
                </div>
              </div>
            ) : (
              <div className="action-list" style={{ marginTop: 0 }}>
                <Button type="submit" size="sm" loading={submit.isPending} disabled={busy}>
                  <Send size={16} aria-hidden /> {submitLabel}
                </Button>
              </div>
            )}
          </form>
        </>
      )}

      {mine && a.submittedAt && (
        <button
          type="button"
          className="link-btn"
          style={{ marginTop: 10, justifySelf: 'start', marginLeft: 0 }}
          disabled={reopen.isPending}
          onClick={() => reopen.mutate()}
        >
          <Pencil size={13} aria-hidden /> Rihape për ta ndryshuar
        </button>
      )}
    </div>
  );
}

/** Përgjigjet e institucioneve të raundit aktual */
function AssignmentsPanel({ detail, me }: { detail: StaffRequestDetail; me: StaffMe }) {
  const list = detail.assignments;
  if (!list.length) return null;
  const ready = list.filter((a) => a.submittedAt).length;
  const total = list.reduce((n, a) => n + (a.pages ?? 0), 0);
  return (
    <section className="panel response">
      <div className="panel__body">
        <div className="response__head">
          <h2 className="panel__title" style={{ fontSize: 17 }}>
            Përgjigjet e specialistëve
          </h2>
          <span className="muted" style={{ fontSize: 13 }}>
            {detail.round > 1 && 'Rishqyrtim pas ankimit · '}
            {ready} nga {list.length} gati
            {ready === list.length && !detail.appealForwarded && ` · ${total} fletë gjithsej`}
          </span>
        </div>
        {can(me.roles, 'signer') && ['PRET_FOTOKOPJET', 'PER_DERGIM'].includes(detail.status) && (
          <p className="muted" style={{ fontSize: 13.5, marginTop: 4 }}>
            Shqyrtoni përgjigjet e specialistëve dhe ngarkoni te „Përgjigjja për qytetarin” shkresën tuaj të nënshkruar
            elektronikisht, me përmbledhjen e përgjigjes. Qytetari merr shkresën bashkë me dokumentet e specialistëve.
          </p>
        )}
        {list.map((a) => (
          <AssignmentPart key={`${a.id}-${a.submittedAt ?? ''}`} detail={detail} me={me} a={a} />
        ))}
      </div>
    </section>
  );
}

/** Fatura e përbashkët e fletëve: Informacioni verifikon mandatin e qytetarit */
function PagesStep({ detail, me }: { detail: StaffRequestDetail; me: StaffMe }) {
  const s = detail.status;
  const inv = detail.pagesInvoice;
  const canVerify = can(me.roles, 'payment') && s === 'PRET_FOTOKOPJET';
  const price = pagePrice(detail.serviceType);
  const [mode, setMode] = useState<'confirm' | 'reject' | null>(null);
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
  if (!inv) return null;
  const breakdown =
    detail.round === 1 && detail.assignments.length > 1
      ? detail.assignments.map((a) => `${institutionLabel(a.institution)} ${a.pages ?? 0}`).join(' + ') + ' = '
      : '';

  return (
    <div className="response__part pages-step">
      <div className="response__label">
        <ReceiptText size={16} aria-hidden />
        <div>
          <strong>1. Fatura e fletëve të përgjigjes</strong>
          <small>
            {detail.serviceType === 'PRONESORE' ? 'Të dhëna pronësore' : 'Të dhëna biografike'}: {formatLek(price)} për
            fletë. Fatura i shkon qytetarit me email dhe në llogari.
          </small>
        </div>
      </div>

      {error && (
        <div style={{ marginBottom: 12 }}>
          <Alert tone="error" icon={<AlertCircle size={18} />} title={error} />
        </div>
      )}

      <div className="pages-invoice" data-status={inv.status}>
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
              {breakdown}
              {inv.pages} × {formatLek(price)} = <strong>{formatLek(inv.amountLek)}</strong>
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
                Mandati përputhet me faturën ({formatLek(inv.amountLek)})? Pas konfirmimit, Nënshkruesi nënshkruan
                përgjigjen dhe ia dërgon qytetarit.
              </p>
              <div className="action-form__buttons">
                <Button type="button" variant="ghost" size="sm" onClick={() => setMode(null)}>
                  Anulo
                </Button>
                <Button type="button" size="sm" loading={confirm.isPending} onClick={() => confirm.mutate()} autoFocus>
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
        {s === 'PRET_FOTOKOPJET' && inv.status !== 'MANDAT_I_NGARKUAR' && (
          <p className="response__waiting" style={{ marginTop: 12 }}>
            <Hourglass size={16} aria-hidden /> Në pritje të mandatit të pagesës nga qytetari.
          </p>
        )}
      </div>
    </div>
  );
}

/** Nënshkruesi ngarkon përgjigjen e nënshkruar elektronikisht dhe ia dërgon qytetarit */
function ResponsePanel({ detail, me }: { detail: StaffRequestDetail; me: StaffMe }) {
  const r = detail.response;
  const s = detail.status;
  const signer = can(me.roles, 'signer');
  const editable = signer && (s === 'PER_DERGIM' || s === 'PRET_FOTOKOPJET');
  const canSend = signer && s === 'PER_DERGIM';
  const pagesVisible = !!detail.pagesInvoice;
  // Pas ankimit, përgjigjja e dërguar mbetet te qytetari derisa të dërgohet e rishikuara
  const sent = r?.publishedAt ? r : null;
  const draft = r && !r.publishedAt ? r : null;
  const files = draft ? [...(draft.coverLetter ? [draft.coverLetter] : []), ...draft.materials] : [];
  const [error, setError] = useState<string | null>(null);

  const { m: upload, progress } = useUploadPdfs(
    (f) => staffApi.uploadResponseFile(detail.id, 'SHKRESE_PERCJELLESE', f),
    setError,
  );
  const remove = useMutation({
    mutationFn: (docId: string) => staffApi.removeResponseFile(detail.id, docId),
    onSuccess: updateDetail,
    onError: (e) => setError(errorText(e)),
  });
  const send = useMutation({
    mutationFn: () => staffApi.sendResponse(detail.id),
    onSuccess: updateDetail,
    onError: (e) => setError(errorText(e)),
  });

  if (!r && !editable && !pagesVisible && s !== 'PER_DERGIM') return null;
  const busy = upload.isPending || remove.isPending;
  const sentFiles = sent ? [...(sent.coverLetter ? [sent.coverLetter] : []), ...sent.materials] : [];
  const step = (k: number) => (pagesVisible ? `${k}. ` : '');

  return (
    <section className="panel response">
      <div className="panel__body">
        <div className="response__head">
          <h2 className="panel__title" style={{ fontSize: 17 }}>
            Përgjigjja për qytetarin
          </h2>
          {sent?.publishedAt && (
            <span className="text-ok" style={{ fontSize: 13 }}>
              <Lock size={13} aria-hidden /> Dërguar{sent.approvedBy && ` nga ${sent.approvedBy}`} më{' '}
              {formatDateTime(sent.publishedAt)}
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
                <small>Shkresa e nënshkruar dhe dokumentet e specialistëve. Qytetari i gjen në llogari.</small>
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
                  <strong>
                    {step(2)}
                    {sent ? 'Shkresa e nënshkruar pas ankimit' : 'Shkresa e nënshkruar'}
                  </strong>
                  <small>
                    Një shkresë PDF, e nënshkruar elektronikisht, me përmbledhjen e përgjigjes (deri në{' '}
                    {RESPONSE_FILE_MAX_BYTES / 1024 / 1024} MB). Me dërgimin, qytetari merr shkresën dhe dokumentet që
                    ngarkuan specialistët.
                  </small>
                </div>
              </div>
              {files.length ? (
                <ul className="rfiles">
                  {files.map((f) => (
                    <ResponseFileRow
                      key={f.id}
                      file={f}
                      busy={busy}
                      onRemove={editable ? () => remove.mutate(f.id) : undefined}
                    />
                  ))}
                </ul>
              ) : (
                <p className="response__empty">Nuk është ngarkuar ende.</p>
              )}
              {editable && (
                <div className="response__upload">
                  <UploadButton
                    label={files.length ? 'Zëvendëso shkresën' : 'Ngarko shkresën e nënshkruar (PDF)'}
                    accept="application/pdf"
                    busy={upload.isPending}
                    onFiles={(list) => {
                      setError(null);
                      upload.mutate(list);
                    }}
                  />
                  {progress && (
                    <span className="muted" style={{ fontSize: 13 }}>
                      {progress}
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
                    <strong>{step(3)}Dërgo te qytetari</strong>
                    <small>
                      Qytetari njoftohet me email dhe e gjen përgjigjen në llogari. Mund të bëjë ankim brenda{' '}
                      {APPEAL_DAYS} ditëve kalendarike.
                    </small>
                  </div>
                </div>
                <div className="response__send">
                  {!canSend ? (
                    <span className="muted">
                      Dërgimi aktivizohet pasi Informacioni të konfirmojë pagesën për fletët.
                    </span>
                  ) : (
                    !files.length && <span className="muted">Ngarkoni shkresën që të aktivizohet dërgimi.</span>
                  )}
                  <Button
                    loading={send.isPending}
                    disabled={!files.length || busy || !canSend}
                    onClick={() => send.mutate()}
                  >
                    <Send size={16} aria-hidden /> Dërgo te qytetari
                  </Button>
                </div>
              </div>
            )}
          </>
        )}

        {!editable && !sent && !draft && s === 'PER_DERGIM' && (
          <div className="response__waiting">
            <Hourglass size={16} aria-hidden /> Nënshkruesi nënshkruan përgjigjen dhe ia dërgon qytetarit.
          </div>
        )}
      </div>
    </section>
  );
}

/** Ankimi i qytetarit: Informacioni e refuzon ose e pranon; Përgjegjësi i sektorit ua shpërndan specialistëve */
function AppealPanel({ detail, me }: { detail: StaffRequestDetail; me: StaffMe }) {
  const a = detail.appeal;
  const [mode, setMode] = useState<'reject' | 'forward' | 'escalate' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const done = (d: StaffRequestDetail) => {
    updateDetail(d);
    setMode(null);
  };
  const escalate = useMutation({
    mutationFn: () => staffApi.escalateAppeal(detail.id),
    onSuccess: done,
    onError: (e) => setError(errorText(e)),
  });
  if (!a) return null;
  const open = a.status === 'HAPUR';
  const pending = open && detail.status === 'RISHIKIM';
  const deciding = pending && !a.forwardedAt && can(me.roles, 'payment');
  const distributing = pending && !!a.forwardedAt && can(me.roles, 'distributor');

  return (
    <section className="panel appeal" data-open={open || undefined}>
      <div className="panel__body">
        <div className="response__head">
          <h2 className="panel__title" style={{ fontSize: 17 }}>
            <Scale size={18} aria-hidden /> Ankimi i qytetarit
          </h2>
          <span
            className={a.status === 'REFUZUAR' ? 'text-err' : a.status === 'PRANUAR' ? 'text-ok' : 'text-warn'}
            style={{ fontSize: 13 }}
          >
            {appealStatusLabels[a.status]}
          </span>
        </div>
        <p className="muted" style={{ fontSize: 13, marginTop: 4 }}>
          Bërë më {formatDateTime(a.createdAt)}
          {a.forwardedAt && ` · Pranuar për rishqyrtim më ${formatDateTime(a.forwardedAt)}`}
        </p>
        <blockquote className="appeal__reason">{a.reason}</blockquote>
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
        {open && (detail.status !== 'RISHIKIM' || (a.forwardedAt && !distributing)) && (
          <p className="muted" style={{ fontSize: 13.5 }}>
            {detail.status === 'RISHIKIM'
              ? 'Ankimi u pranua për rishqyrtim. Përgjegjësi i sektorit zgjedh specialistët që e rishqyrtojnë.'
              : detail.status === 'NE_SHQYRTIM'
                ? 'Te specialistët për rishqyrtim. Përgjigjja e rishikuar nënshkruhet dhe dërgohet pa pagesë të re.'
                : detail.status === 'PER_DERGIM'
                  ? 'Përgjigjja e rishikuar është te Nënshkruesi. Nuk ka pagesë të re.'
                  : null}
          </p>
        )}
        {distributing &&
          (mode === 'forward' ? (
            <ForwardForm detail={detail} appeal onDone={done} onCancel={() => setMode(null)} />
          ) : (
            <>
              <p className="muted" style={{ fontSize: 13.5 }}>
                Informacioni e pranoi ankimin. Zgjidhni specialistët që e rishqyrtojnë përgjigjen.
              </p>
              <div className="action-list action-list--row">
                <Button size="sm" onClick={() => setMode('forward')}>
                  <Forward size={16} aria-hidden /> Shpërndaje te specialistët
                </Button>
              </div>
            </>
          ))}

        {deciding &&
          (mode === 'reject' ? (
            <MessageForm mode="reject-appeal" detail={detail} onDone={done} onCancel={() => setMode(null)} />
          ) : mode === 'escalate' ? (
            <div className="action-form enter">
              <h3 className="action-form__title">Pranoje ankimin për rishqyrtim?</h3>
              <p className="muted" style={{ fontSize: 13.5 }}>
                Ankimi i kalon Përgjegjësit të sektorit, që zgjedh specialistët për rishqyrtim. Qytetari njoftohet me
                email. Përgjigjja e rishikuar dërgohet pa pagesë të re.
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
                <Button
                  type="button"
                  size="sm"
                  loading={escalate.isPending}
                  onClick={() => escalate.mutate()}
                  autoFocus
                >
                  Po, pranoje
                </Button>
              </div>
            </div>
          ) : (
            <div className="action-list action-list--row">
              <Button size="sm" onClick={() => setMode('escalate')}>
                <Forward size={16} aria-hidden /> Pranoje për rishqyrtim
              </Button>
              <Button size="sm" variant="ghost" className="btn--danger-text" onClick={() => setMode('reject')}>
                Refuzo ankimin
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
  const signer = !!me && can(me.roles, 'signer');
  // Paneli që kërkon veprim nga roli shfaqet në krye
  const appealOpen = d.appeal?.status === 'HAPUR';
  const responseFirst =
    (info && s === 'PRET_FOTOKOPJET') || (signer && (s === 'PRET_FOTOKOPJET' || s === 'PER_DERGIM'));
  const assignmentsFirst = (s === 'NE_SHQYRTIM' && !!me?.roles.includes('SPECIALIST')) || (signer && responseFirst);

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
          <a href={staffApi.dossierUrl(d.id)} target="_blank" rel="noreferrer" className="btn btn--secondary">
            <FileDown size={16} aria-hidden /> Printo kërkesën (PDF)
          </a>
        )}
      </div>

      <div className="staff-grid">
        <div className="staff-grid__main">
          {me && appealOpen && <AppealPanel detail={d} me={me} />}
          {me && responseFirst && <ResponsePanel detail={d} me={me} />}
          {me && assignmentsFirst && <AssignmentsPanel detail={d} me={me} />}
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

          {me && !assignmentsFirst && <AssignmentsPanel detail={d} me={me} />}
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
