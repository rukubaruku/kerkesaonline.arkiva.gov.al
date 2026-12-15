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
  IdCard,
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
  requestStatusLabels,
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

type Mode = 'confirm' | 'ready' | 'reject-slip' | 'return' | 'reject' | 'reject-pages-slip' | 'reject-appeal';
type MessageMode = Exclude<Mode, 'confirm' | 'ready'>;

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
    hint: 'Kërkesa mbyllet pa përgjigje. Përdoreni vetëm kur kërkesa nuk mund të trajtohet.',
    button: 'Refuzo kërkesën',
    placeholder: 'Arsyeja e refuzimit, siç do ta lexojë qytetari.',
    min: 10,
  },
  'reject-pages-slip': {
    title: 'Pagesa për përgjigjen nuk është në rregull',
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
        Mandati përputhet me faturën? Kërkesa pranohet dhe kalon te përgjegjësi i Sektorit të Shërbimit ndaj Qytetarëve.
        Qytetari njoftohet me email që pagesa u konfirmua.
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

/** Përgjegjësi njofton Informacionin që përgjigjja e skanuar është gati */
function MarkReady({
  detail,
  onDone,
  onCancel,
}: {
  detail: StaffRequestDetail;
  onDone: (d: StaffRequestDetail) => void;
  onCancel: () => void;
}) {
  const m = useMutation({ mutationFn: () => staffApi.markReady(detail.id), onSuccess: onDone });
  return (
    <div className="action-form enter">
      <h3 className="action-form__title">Përgjigjja është gati</h3>
      <p className="muted" style={{ fontSize: 13.5 }}>
        {detail.appealForwarded
          ? 'Përgjigjja e rishikuar pas ankimit është skanuar dhe vulosur? Informacioni e ngarkon dhe ia dërgon qytetarit, pa pagesë të re.'
          : 'Përgjigjja është skanuar dhe vulosur? Informacioni vendos numrin e fletëve dhe i dërgon qytetarit faturën. Pas pagesës, Informacioni ngarkon përgjigjen dhe ia dërgon qytetarit.'}
      </p>
      {m.error && <Alert tone="error" icon={<AlertCircle size={18} />} title={errorText(m.error)} />}
      <div className="action-form__buttons">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          Anulo
        </Button>
        <Button type="button" size="sm" loading={m.isPending} onClick={() => m.mutate()} autoFocus>
          Po, njofto Informacionin
        </Button>
      </div>
    </div>
  );
}

const updateDetail = (d: StaffRequestDetail) => {
  queryClient.setQueryData(['staff-request', d.id], d);
  queryClient.invalidateQueries({ queryKey: ['staff-queue'] });
};

function Actions({ detail, me }: { detail: StaffRequestDetail; me: StaffMe }) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const s = detail.status;
  const inv = detail.invoice;
  const idOk = !me.idCheck || detail.citizenIdVerified;
  const admin = me.roles.includes('ADMIN');
  const head = can(me.roles, 'head');
  const appeal = detail.appealForwarded;

  const allowed = {
    confirm:
      can(me.roles, 'payment') &&
      (s === 'NE_VERIFIKIM' || s === 'PRET_PAGESEN') &&
      !!inv &&
      inv.status !== 'E_KONFIRMUAR' &&
      idOk,
    rejectSlip: can(me.roles, 'payment') && s === 'NE_VERIFIKIM' && inv?.status === 'MANDAT_I_NGARKUAR',
    ready: head && s === 'PRANUAR',
    return: head && s === 'PRANUAR',
    reject:
      (admin &&
        [
          'PRET_PAGESEN',
          'NE_VERIFIKIM',
          'PER_PLOTESIM',
          'PRANUAR',
          'NE_SHQYRTIM',
          'NE_MIRATIM',
          'PERGJIGJE_GATI',
          'PRET_FOTOKOPJET',
          'PER_DERGIM',
        ].includes(s)) ||
      (head && s === 'PRANUAR' && !appeal),
  };
  const info =
    s === 'PRANUAR' && head
      ? appeal
        ? 'Qytetari bëri ankim dhe Informacioni jua kaloi për rishqyrtim. Kur përgjigjja e rishikuar të jetë gati, njoftoni Informacionin.'
        : 'Printoni kërkesën dhe trajtojeni. Kur përgjigjja e skanuar të jetë gati, njoftoni Informacionin.'
      : s === 'PRANUAR'
        ? 'Pagesa u konfirmua. Kërkesa është te përgjegjësi i Sektorit.'
        : s === 'PER_PLOTESIM'
          ? 'Në pritje të dokumenteve shtesë nga qytetari.'
          : s === 'PERGJIGJE_GATI' && !can(me.roles, 'payment')
            ? 'Përgjigjja është gati. Informacioni vendos numrin e fletëve dhe lëshon faturën.'
            : s === 'PER_DERGIM' && !can(me.roles, 'payment')
              ? 'Informacioni ngarkon përgjigjen dhe ia dërgon qytetarit.'
              : null;
  if (!Object.values(allowed).some(Boolean) && !info && !done) return null;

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
        {info && !done && (
          <p className="muted" style={{ fontSize: 13.5, marginTop: 8 }}>
            {info}
          </p>
        )}
        {s === 'NE_VERIFIKIM' && !idOk && can(me.roles, 'payment') && (
          <div style={{ marginTop: 12 }}>
            <Alert tone="warn" icon={<IdCard size={18} />} title="Karta e identitetit nuk është verifikuar">
              Pagesa konfirmohet pasi të verifikohet profili te <Link to="/staf/karta">Verifikimi i profilit</Link>.
            </Alert>
          </div>
        )}
        {mode === 'ready' ? (
          <MarkReady
            detail={detail}
            onDone={finish('Informacioni u njoftua që përgjigjja është gati.')}
            onCancel={() => setMode(null)}
          />
        ) : mode === 'confirm' ? (
          <ConfirmPayment
            detail={detail}
            onDone={finish('Pagesa u konfirmua. Kërkesa kaloi te përgjegjësi i Sektorit.')}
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
            {allowed.ready && (
              <Button size="sm" onClick={() => setMode('ready')}>
                <Send size={16} aria-hidden /> Përgjigjja është gati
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

/** Hapi 1: fletët e përgjigjes. Informacioni lëshon faturën; pasi qytetari paguan, konfirmon pagesën. */
function PagesStep({ detail, me }: { detail: StaffRequestDetail; me: StaffMe }) {
  const s = detail.status;
  const inv = detail.pagesInvoice;
  const canIssue = can(me.roles, 'payment') && (s === 'PERGJIGJE_GATI' || s === 'PRET_FOTOKOPJET');
  const canVerify = can(me.roles, 'payment') && s === 'PRET_FOTOKOPJET';
  const price = pagePrice(detail.serviceType);
  const [editing, setEditing] = useState(false);
  const [pages, setPages] = useState(() => String(inv?.pages ?? ''));
  const [mode, setMode] = useState<'confirm' | 'reject' | 'none' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pagesError, setPagesError] = useState<string | undefined>();
  const n = Number(pages);
  const valid = pages.trim() !== '' && Number.isInteger(n) && n >= 1 && n <= MAX_RESPONSE_PAGES;

  const done = (d: StaffRequestDetail) => {
    updateDetail(d);
    setEditing(false);
    setMode(null);
    setError(null);
  };
  const issue = useMutation({
    mutationFn: (count: number) => staffApi.setPages(detail.id, count),
    onSuccess: done,
    onError: (e) => {
      if (e instanceof ApiError && e.fieldErrors.pages) setPagesError(e.fieldErrors.pages);
      else setError(errorText(e));
    },
  });
  const confirm = useMutation({
    mutationFn: () => staffApi.confirmPagesPayment(detail.id, {}),
    onSuccess: done,
    onError: (e) => setError(errorText(e)),
  });

  // Fatura mund të korrigjohet derisa qytetari nuk ka ngarkuar mandat
  const correctable = canIssue && (!inv || inv.status === 'E_PAPAGUAR' || inv.status === 'E_REFUZUAR');
  const showForm = canIssue && (editing || (!inv && detail.pagesFound === null));

  return (
    <div className="response__part pages-step">
      <div className="response__label">
        <ReceiptText size={16} aria-hidden />
        <div>
          <strong>1. Fletët dhe fatura</strong>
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

      {showForm ? (
        <form
          className="pages-form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!pages.trim()) return setPagesError('Numri i fletëve nuk mund të jetë bosh');
            if (!valid) return setPagesError('Shkruani numrin e fletëve (1 deri në 5000)');
            issue.mutate(n);
          }}
          noValidate
        >
          <label className="pages-form__field">
            <span>Numri i fletëve</span>
            <Input
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_RESPONSE_PAGES}
              step={1}
              value={pages}
              invalid={!!pagesError}
              aria-describedby={pagesError ? 'pages-error' : undefined}
              onChange={(e) => {
                setPages(e.target.value);
                setError(null);
                setPagesError(undefined);
              }}
              autoFocus={editing}
            />
            {pagesError && (
              <p className="field__error" id="pages-error" role="alert">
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
          <div className="action-list" style={{ marginTop: 0 }}>
            <Button type="submit" size="sm" loading={issue.isPending && issue.variables !== 0}>
              <Send size={16} aria-hidden /> {inv ? 'Ridërgo faturën' : 'Gjenero faturën dhe dërgoja qytetarit'}
            </Button>
            {editing && (
              <Button type="button" variant="ghost" size="sm" onClick={() => setEditing(false)}>
                Anulo
              </Button>
            )}
          </div>
          {mode === 'none' ? (
            <div className="pages-form__none">
              <p>
                Përgjigjja nuk ka fletë për t’u paguar (p.sh. nuk u gjetën dokumente)? Qytetari nuk paguan dhe ju
                ngarkoni direkt përgjigjen.
              </p>
              <div className="action-list" style={{ marginTop: 8 }}>
                <Button type="button" variant="ghost" size="sm" onClick={() => setMode(null)}>
                  Anulo
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  loading={issue.isPending && issue.variables === 0}
                  onClick={() => issue.mutate(0)}
                >
                  Po, pa fletë për pagesë
                </Button>
              </div>
            </div>
          ) : (
            <button type="button" className="link-btn pages-form__skip" onClick={() => setMode('none')}>
              Përgjigjja nuk ka fletë për pagesë
            </button>
          )}
        </form>
      ) : inv ? (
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
                <h3 className="action-form__title">Konfirmo pagesën për përgjigjen</h3>
                <p className="muted" style={{ fontSize: 13.5 }}>
                  Mandati përputhet me faturën ({formatLek(inv.amountLek)})? Pas konfirmimit ngarkoni përgjigjen dhe ia
                  dërgoni qytetarit.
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
          {s === 'PRET_FOTOKOPJET' && inv.status !== 'MANDAT_I_NGARKUAR' && (
            <p className="response__waiting" style={{ marginTop: 12 }}>
              <Hourglass size={16} aria-hidden /> Në pritje të mandatit të pagesës nga qytetari.
            </p>
          )}
          {correctable && s === 'PRET_FOTOKOPJET' && (
            <button
              type="button"
              className="link-btn"
              style={{ marginTop: 10 }}
              onClick={() => {
                setPages(String(inv.pages ?? ''));
                setEditing(true);
              }}
            >
              <Pencil size={13} aria-hidden /> Ndrysho numrin e fletëve
            </button>
          )}
        </div>
      ) : detail.pagesFound === 0 ? (
        <p className="response__empty">Pa fletë për pagesë.</p>
      ) : (
        <p className="response__empty">Numri i fletëve nuk është vendosur ende.</p>
      )}
    </div>
  );
}

function ResponsePanel({ detail, me }: { detail: StaffRequestDetail; me: StaffMe }) {
  const r = detail.response;
  const s = detail.status;
  const info = can(me.roles, 'payment');
  // Përgjigjja ngarkohet pasi të paguhen fletët (ose kur nuk ka fletë), kur kërkesa është "Për dërgim"
  const settled = detail.pagesFound === 0 || detail.pagesInvoice?.status === 'E_KONFIRMUAR';
  const editable = s === 'PER_DERGIM' && info;
  const pagesVisible = !!detail.pagesInvoice || detail.pagesFound !== null || s === 'PERGJIGJE_GATI';
  // Pas ankimit, përgjigjja e dërguar mbetet te qytetari derisa të dërgohet e rishikuara
  const sent = r?.publishedAt ? r : null;
  const draft = r && !r.publishedAt ? r : null;
  const files = draft ? [...(draft.coverLetter ? [draft.coverLetter] : []), ...draft.materials] : [];
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<string | null>(null);

  const upload = useMutation({
    mutationFn: async (list: File[]) => {
      let last: StaffRequestDetail | null = null;
      for (const [i, f] of list.entries()) {
        if (f.size > RESPONSE_FILE_MAX_BYTES)
          throw new Error(`„${f.name}” është më i madh se ${RESPONSE_FILE_MAX_BYTES / 1024 / 1024} MB`);
        if (list.length > 1) setProgress(`Po ngarkohet ${i + 1} nga ${list.length}…`);
        last = await staffApi.uploadResponseFile(detail.id, 'MATERIAL_PERGJIGJE', f);
        updateDetail(last);
      }
      return last;
    },
    onMutate: () => setError(null),
    onSettled: () => setProgress(null),
    onError: (e) => setError(e instanceof ApiError ? e.message : e instanceof Error ? e.message : errorText(e)),
  });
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

  if (!r && !editable && !pagesVisible) return null;
  const busy = upload.isPending || remove.isPending;
  const sentFiles = sent ? [...(sent.coverLetter ? [sent.coverLetter] : []), ...sent.materials] : [];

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
                <small>E skanuar dhe e vulosur elektronikisht. Qytetari e gjen në llogari.</small>
              </div>
            </div>
            <ul className="rfiles">
              {sentFiles.map((f) => (
                <ResponseFileRow key={f.id} file={f} />
              ))}
            </ul>
          </div>
        )}

        {(editable || draft) &&
          (!settled && !detail.appeal ? (
            <div className="response__locked">
              <Lock size={16} aria-hidden />
              <span>Përgjigjja ngarkohet pasi të konfirmohet pagesa për përgjigjen.</span>
            </div>
          ) : (
            <>
              <div className="response__part">
                <div className="response__label">
                  <FileText size={16} aria-hidden />
                  <div>
                    <strong>
                      {pagesVisible ? '2. ' : ''}
                      {sent ? 'Përgjigjja e rishikuar' : 'Përgjigjja'}
                    </strong>
                    <small>
                      PDF e skanuar dhe e vulosur elektronikisht, deri në {RESPONSE_FILE_MAX_BYTES / 1024 / 1024} MB.
                      Mund të ngarkoni më shumë se një skedar.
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
                      label={files.length ? 'Shto skedar tjetër' : 'Ngarko përgjigjen (PDF)'}
                      accept="application/pdf"
                      multiple
                      busy={upload.isPending}
                      onFiles={(list) => upload.mutate(list)}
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
                      <strong>{pagesVisible ? '3. ' : ''}Dërgo te qytetari</strong>
                      <small>
                        Qytetari njoftohet me email dhe e gjen përgjigjen në llogari. Mund të bëjë ankim brenda{' '}
                        {APPEAL_DAYS} ditëve kalendarike.
                      </small>
                    </div>
                  </div>
                  <div className="response__send">
                    {!files.length && <span className="muted">Ngarkoni përgjigjen që të aktivizohet dërgimi.</span>}
                    <Button loading={send.isPending} disabled={!files.length || busy} onClick={() => send.mutate()}>
                      <Send size={16} aria-hidden /> Dërgo te qytetari
                    </Button>
                  </div>
                </div>
              )}
            </>
          ))}

        {!editable && !sent && !draft && pagesVisible && settled && s === 'PER_DERGIM' && (
          <div className="response__waiting">
            <Hourglass size={16} aria-hidden /> Informacioni ngarkon përgjigjen dhe ia dërgon qytetarit.
          </div>
        )}
      </div>
    </section>
  );
}

/** Ankimi i qytetarit: Informacioni e refuzon, e rishikon vetë ose ia kalon përgjegjësit */
function AppealPanel({ detail, me }: { detail: StaffRequestDetail; me: StaffMe }) {
  const a = detail.appeal;
  const [mode, setMode] = useState<'reject' | 'revise' | 'forward' | null>(null);
  const act = useMutation({
    mutationFn: (kind: 'revise' | 'forward') =>
      kind === 'revise' ? staffApi.reviseAppeal(detail.id) : staffApi.forwardAppeal(detail.id),
    onSuccess: (d) => {
      updateDetail(d);
      setMode(null);
    },
  });
  if (!a) return null;
  const open = a.status === 'HAPUR';
  const deciding = open && detail.status === 'RISHIKIM' && can(me.roles, 'payment');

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
          {a.forwardedAt && ` · I kaluar përgjegjësit të Sektorit më ${formatDateTime(a.forwardedAt)}`}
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
        {open && detail.status !== 'RISHIKIM' && (
          <p className="muted" style={{ fontSize: 13.5 }}>
            {detail.status === 'PRANUAR'
              ? 'Te përgjegjësi i Sektorit për rishqyrtim. Përgjigjja e rishikuar dërgohet pa pagesë të re.'
              : detail.status === 'PER_DERGIM'
                ? 'Ngarkoni përgjigjen e rishikuar dhe dërgojeni te qytetari. Nuk ka pagesë të re.'
                : null}
          </p>
        )}

        {deciding &&
          (mode === 'reject' ? (
            <MessageForm
              mode="reject-appeal"
              detail={detail}
              onDone={(d) => {
                updateDetail(d);
                setMode(null);
              }}
              onCancel={() => setMode(null)}
            />
          ) : mode ? (
            <div className="action-form enter">
              <h3 className="action-form__title">
                {mode === 'revise' ? 'Rishiko përgjigjen' : 'Kaloja përgjegjësit të Sektorit'}
              </h3>
              <p className="muted" style={{ fontSize: 13.5 }}>
                {mode === 'revise'
                  ? 'Ngarkoni vetë përgjigjen e rishikuar dhe dërgojeni te qytetari, pa pagesë të re.'
                  : 'Përgjegjësi e rishqyrton dhe ju njofton kur përgjigjja e rishikuar është gati. Qytetari njoftohet me email.'}
              </p>
              {act.error && <Alert tone="error" icon={<AlertCircle size={18} />} title={errorText(act.error)} />}
              <div className="action-form__buttons">
                <Button type="button" variant="ghost" size="sm" onClick={() => setMode(null)}>
                  Anulo
                </Button>
                <Button type="button" size="sm" loading={act.isPending} onClick={() => act.mutate(mode)} autoFocus>
                  Po, vazhdo
                </Button>
              </div>
            </div>
          ) : (
            <div className="action-list action-list--row">
              <Button size="sm" onClick={() => setMode('revise')}>
                <Pencil size={16} aria-hidden /> Rishiko përgjigjen
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setMode('forward')}>
                <Forward size={16} aria-hidden /> Kaloja përgjegjësit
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
  const idDocs = (
    c
      ? [
          c.idFrontId && { id: c.idFrontId, label: 'Para' },
          c.idBackId && { id: c.idBackId, label: 'Mbrapa' },
          c.idSelfieId && { id: c.idSelfieId, label: 'Selfie' },
        ]
      : []
  ).filter(Boolean) as {
    id: string;
    label: string;
  }[];
  // Ankimi i hapur dhe hapat e përgjigjes te Informacioni shfaqen në krye
  const appealOpen = d.appeal?.status === 'HAPUR';
  const responseFirst =
    !!me && can(me.roles, 'payment') && ['PERGJIGJE_GATI', 'PRET_FOTOKOPJET', 'PER_DERGIM'].includes(d.status);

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
            <span className="mono">{d.code}</span> <StatusBadge status={d.status} />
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
          {d.rejectionReason && (
            <Alert tone="error" icon={<XCircle size={18} />} title="Kërkesa u refuzua">
              {d.rejectionReason}
            </Alert>
          )}

          <section className="panel">
            <div className="panel__body">
              {c && (
                <>
                  <h2 className="section-label" style={{ marginTop: 0 }}>
                    Llogaria e qytetarit
                  </h2>
                  <div className="citizen">
                    <Facts
                      rows={[
                        ['Emri', c.name],
                        ['Nr. personal', c.nid && <span className="mono">{c.nid}</span>],
                        ['Nr. i kartës', c.idDocumentNumber && <span className="mono">{c.idDocumentNumber}</span>],
                        ['Email', c.email],
                        ['Telefoni', c.phone],
                        [
                          'Karta',
                          !me?.idCheck && c.idStatus !== 'E_VERIFIKUAR' ? (
                            <span className="muted">Nuk kërkohet</span>
                          ) : c.idStatus === 'E_VERIFIKUAR' ? (
                            <span className="text-ok">
                              Verifikuar{c.idVerifiedAt && ` më ${formatDate(c.idVerifiedAt)}`}
                            </span>
                          ) : (
                            <span className="text-warn">Pa verifikuar</span>
                          ),
                        ],
                      ]}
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
                </>
              )}

              <h2 className="section-label" style={c ? undefined : { marginTop: 0 }}>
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
                      <strong>{requestStatusLabels[h.toStatus]}</strong>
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
          {inv && (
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
