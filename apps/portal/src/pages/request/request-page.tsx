import { PageSkeleton } from '../../components/loading';
import { useEffect, useState } from 'react';
import { refreshNotifications } from '../../components/citizen-bell';
import { Link, Navigate, useParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Download, FileText, Hourglass, Paperclip, Scale, Stamp } from 'lucide-react';
import {
  APPEAL_DAYS,
  appealDeadline,
  citizenResponseFileLabels,
  relationLabel,
  formatLek,
  invoiceStatusLabels,
  requestDocLabels,
  requestStatusLabels,
  staffStatusLabels,
  pagesReviewLabel,
  type BiographicRequestDetail,
} from '@arkiva/shared';
import { Alert, Button, Field } from '../../components/form';
import { Textarea } from '../../components/choice';
import { ApiError, api, queryClient, useMe } from '../../lib/api';
import { Wizard } from './wizard';

export { formatDate } from './format';
import { formatDate } from './format';
import { InvoiceButton, PagesPaymentSteps, PaymentSteps } from './payment';

export function StatusBadge({
  status,
  staff,
  review,
}: {
  status: BiographicRequestDetail['status'];
  staff?: boolean;
  /** Mandati i kopjeve pret verifikimin */
  review?: boolean;
}) {
  const inReview = review && status === 'PRET_FOTOKOPJET';
  return (
    <span className="badge" data-status={inReview ? 'NE_VERIFIKIM' : status}>
      {inReview
        ? pagesReviewLabel[staff ? 'staff' : 'citizen']
        : (staff ? staffStatusLabels : requestStatusLabels)[status]}
    </span>
  );
}

/** Ankimi për përgjigjen: brenda 14 ditëve kalendarike nga dërgimi, një herë për çdo përgjigje */
function AppealBox({ detail: d }: { detail: BiographicRequestDetail }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: () => api.appeal(d.id, reason.trim()),
    onSuccess: (next) => {
      queryClient.setQueryData(['request', d.id], next);
      setOpen(false);
    },
    onError: (e) =>
      setError(e instanceof ApiError ? (e.fieldErrors.reason ?? e.message) : 'Ankimi nuk u dërgua. Provoni përsëri.'),
  });
  const a = d.appeal;
  // Ankimi i mëparshëm shfaqet derisa qytetari të mund të ankohet sërish (për përgjigjen e rishikuar)
  if (a && !(d.canAppeal && a.status !== 'HAPUR')) {
    return (
      <div className="appeal-box" data-status={a.status}>
        <div className="appeal-box__head">
          {a.status === 'HAPUR' ? (
            <Hourglass size={18} aria-hidden />
          ) : a.status === 'PRANUAR' ? (
            <CheckCircle2 size={18} aria-hidden />
          ) : (
            <Scale size={18} aria-hidden />
          )}
          <div>
            <h3>
              {a.status === 'HAPUR'
                ? 'Ankimi juaj po shqyrtohet'
                : a.status === 'PRANUAR'
                  ? 'Ankimi u pranua: përgjigjja u rishikua'
                  : 'Ankimi nuk u pranua'}
            </h3>
            <p>
              Bërë më {formatDate(a.createdAt)}
              {a.decidedAt && ` · Vendosur më ${formatDate(a.decidedAt)}`}
            </p>
          </div>
        </div>
        <p className="appeal-box__reason">{a.reason}</p>
        {a.status === 'REFUZUAR' && a.decisionNote && (
          <p className="appeal-box__decision">
            <strong>Arsyeja:</strong> {a.decisionNote}
          </p>
        )}
        {a.status === 'HAPUR' && (
          <p className="muted" style={{ fontSize: 13.5, margin: 0 }}>
            {a.forwardedAt
              ? 'Ankimi u pranua për rishqyrtim nga specialistët e arkivit. Përgjigjja e rishikuar do t’ju dërgohet këtu, pa pagesë shtesë.'
              : 'Do t’ju njoftojmë me email kur të shqyrtohet.'}
          </p>
        )}
      </div>
    );
  }
  if (!d.canAppeal || !d.response) return null;
  const until = appealDeadline(d.response.publishedAt);

  return (
    <div className="appeal-box">
      {!open ? (
        <div className="appeal-box__cta">
          <div>
            <h3>Nuk jeni dakord me përgjigjen?</h3>
            <p>
              Mund të bëni ankim për rishikim të përgjigjes brenda {APPEAL_DAYS} ditëve kalendarike, deri më{' '}
              {formatDate(until.toISOString())}.
            </p>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(true)}>
            <Scale size={16} aria-hidden /> Bëj ankim
          </Button>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const t = reason.trim();
            if (!t) return setError('Arsyeja e ankimit nuk mund të jetë bosh');
            if (t.length < 20) return setError('Shpjegoni arsyen e ankimit (të paktën 20 karaktere)');
            setError(null);
            m.mutate();
          }}
          noValidate
        >
          <h3>Ankim për rishikim të përgjigjes</h3>
          <Field
            label="Arsyeja e ankimit"
            hint="Shpjegoni pse nuk jeni dakord me përgjigjen dhe çfarë kërkoni të rishikohet. Ankimi bëhet një herë për çdo përgjigje."
            error={error ?? undefined}
          >
            {({ id, describedBy, invalid }) => (
              <Textarea
                id={id}
                aria-describedby={describedBy}
                invalid={invalid}
                rows={5}
                maxLength={3000}
                value={reason}
                placeholder="P.sh. Përgjigjja nuk përfshin regjistrin e vitit 1975, ku babai im ka punuar në NB Tiranë."
                onChange={(e) => setReason(e.target.value)}
                autoFocus
              />
            )}
          </Field>
          <div className="appeal-box__buttons">
            <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
              Anulo
            </Button>
            <Button type="submit" size="sm" loading={m.isPending}>
              Dërgo ankimin
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}

/** Pamja e kërkesës pas dërgimit */
function RequestStatusView({ detail: d }: { detail: BiographicRequestDetail }) {
  const f = d.form;
  const just =
    d.status === 'PRET_PAGESEN' && d.submittedAt && Date.now() - new Date(d.submittedAt).getTime() < 10 * 60_000;
  const subject =
    f.relation === 'VETE_PERSONI'
      ? `${f.applicantFirstName} ${f.applicantLastName}`
      : `${f.subjectFirstName} ${f.subjectLastName}`;

  return (
    <div className="page">
      <div className="page__head">
        <ol className="crumbs" aria-label="Vendndodhja">
          <li>
            <Link to="/llogaria">Llogaria ime</Link>
          </li>
          <li>Kërkesë për të dhëna {d.serviceType === 'PRONESORE' ? 'pronësore' : 'biografike'}</li>
        </ol>
        <h1 className="page__title page__title--code">
          {d.code} <StatusBadge status={d.status} review={d.pagesSlipInReview} />
        </h1>
        <p className="page__lead">
          {d.serviceType === 'PRONESORE' ? 'Pronari' : 'Për'} {subject}. Dërguar më{' '}
          {d.submittedAt && formatDate(d.submittedAt)}.
        </p>
      </div>

      <div className="account">
        <section className="panel">
          <div className="panel__body">
            {just && (
              <div style={{ marginBottom: 24 }}>
                <Alert tone="ok" icon={<CheckCircle2 size={18} />} title="Kërkesa u dërgua">
                  Ruajeni kodin <strong className="mono">{d.code}</strong>. Do t’ju duhet për pagesën.
                </Alert>
              </div>
            )}

            {d.status === 'REFUZUAR' && d.staffMessage && (
              <div style={{ marginBottom: 24 }}>
                <Alert tone="error" icon={<AlertCircle size={18} />} title="Kërkesa u refuzua">
                  <p style={{ whiteSpace: 'pre-line' }}>{d.staffMessage}</p>
                </Alert>
              </div>
            )}

            {!d.response && d.status === 'PER_DERGIM' && (
              <div style={{ marginBottom: 24 }}>
                <Alert
                  tone="info"
                  icon={<CheckCircle2 size={18} />}
                  title={d.pagesInvoice ? 'Pagesa për kopjet u konfirmua' : 'Përgjigjja po dërgohet'}
                >
                  <p>Përgjigjja do t’ju dërgohet së shpejti këtu. Do t’ju njoftojmë me email.</p>
                </Alert>
              </div>
            )}
            {!d.response && d.status === 'PRANUAR' && (
              <div style={{ marginBottom: 24 }}>
                <Alert
                  tone="info"
                  icon={<CheckCircle2 size={18} />}
                  title="Pagesa u konfirmua. Kërkesa është në trajtim."
                >
                  <p>
                    Kërkesën e trajtojnë specialistët e arkivit. Kur përgjigjja të jetë gati, do të merrni me email
                    faturën për fletët e saj.
                  </p>
                </Alert>
              </div>
            )}

            {d.response && (
              <div className="answer">
                <div className="answer__head">
                  <Stamp size={20} aria-hidden />
                  <div>
                    <h2>Përgjigjja e arkivit</h2>
                    <p>Dërguar më {formatDate(d.response.publishedAt)}. E nënshkruar elektronikisht.</p>
                  </div>
                </div>
                <ul className="answer__files">
                  {[...d.response.files]
                    .sort((a, b) => Number(b.type === 'SHKRESE_PERCJELLESE') - Number(a.type === 'SHKRESE_PERCJELLESE'))
                    .map((f) => (
                      <li key={f.id}>
                        <a href={api.documentUrl(d.id, f.id)} target="_blank" rel="noreferrer" className="answer__file">
                          <FileText size={18} aria-hidden />
                          <span>
                            <strong>
                              {citizenResponseFileLabels[f.type]}
                              {f.institution && ` · ${f.institution}`}
                            </strong>
                            <small>{f.originalName}</small>
                          </span>
                          <Download size={16} aria-hidden className="answer__dl" />
                        </a>
                      </li>
                    ))}
                </ul>
                <AppealBox detail={d} />
              </div>
            )}

            {!d.response && <PaymentSteps detail={d} />}
            {!d.response && <PagesPaymentSteps detail={d} />}

            <h3 className="section-label">Përmbledhja</h3>
            <dl className="facts facts--tight">
              <div className="facts__row">
                <dt>Shërbimi</dt>
                <dd>{f.priority === 'PERSHPEJTUAR' ? 'I përshpejtuar' : 'Normal'}</dd>
              </div>
              <div className="facts__row">
                <dt>Kërkuesi</dt>
                <dd>
                  {f.applicantFirstName} {f.applicantFatherName} {f.applicantLastName}
                  {f.applicantRole === 'I_AUTORIZUAR' && ' (me prokurë)'}
                </dd>
              </div>
              <div className="facts__row">
                <dt>Lidhja</dt>
                <dd>{relationLabel(f.relation)}</dd>
              </div>
              <div className="facts__row">
                <dt>Vendi</dt>
                <dd>{[f.cityOrVillage, f.county].filter(Boolean).join(', ')}</dd>
              </div>
            </dl>

            {d.documents.length > 0 && (
              <>
                <h3 className="section-label">Dokumentet</h3>
                <ul className="files">
                  {d.documents.map((doc) => (
                    <li key={doc.id} className="file">
                      <Paperclip size={15} aria-hidden />
                      <a href={api.documentUrl(d.id, doc.id)} target="_blank" rel="noreferrer" className="file__name">
                        {doc.originalName}
                      </a>
                      <span className="file__meta">{requestDocLabels[doc.type]}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </section>

        <aside className="panel">
          <div className="panel__body">
            <h2 className="panel__title" style={{ fontSize: 16 }}>
              Pagesa
            </h2>
            {d.pagesInvoice && <h3 className="section-label section-label--first">Tarifa e kërkesës</h3>}
            {d.invoice && (
              <dl className="facts">
                <dt>Shuma</dt>
                <dd>{formatLek(d.invoice.amountLek)}</dd>
                <dt>Kodi</dt>
                <dd className="mono">{d.invoice.referenceCode}</dd>
                <dt>Statusi</dt>
                <dd>{invoiceStatusLabels[d.invoice.status]}</dd>
              </dl>
            )}
            <div style={{ marginTop: 18 }}>
              <InvoiceButton detail={d} variant="ghost" />
            </div>
            {d.pagesInvoice && (
              <>
                <h3 className="section-label">Pagesa për kopjet</h3>
                <dl className="facts">
                  <dt>Fletë</dt>
                  <dd>{d.pagesInvoice.pages}</dd>
                  <dt>Shuma</dt>
                  <dd>{formatLek(d.pagesInvoice.amountLek)}</dd>
                  <dt>Kodi</dt>
                  <dd className="mono">{d.pagesInvoice.referenceCode}</dd>
                  <dt>Statusi</dt>
                  <dd>{invoiceStatusLabels[d.pagesInvoice.status]}</dd>
                </dl>
                <div style={{ marginTop: 18 }}>
                  <InvoiceButton detail={d} variant="ghost" kind="fletet" />
                </div>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

export function RequestPage() {
  const { id = '' } = useParams();
  const { data: me, isLoading: meLoading } = useMe();
  const q = useQuery({ queryKey: ['request', id], queryFn: () => api.getRequest(id), enabled: !!me, staleTime: 0 });
  // Hapja e kërkesës i shënon njoftimet e saj si të lexuara: numri te zilja përditësohet
  const loaded = !!q.data;
  const unread = me?.unreadNotifications ?? 0;
  useEffect(() => {
    if (loaded && unread > 0) refreshNotifications();
  }, [loaded, id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (meLoading) return <PageSkeleton kind="form" />;
  if (!me) return <Navigate to="/hyrje" replace />;
  // Drafti hapet vetëm me të dhënat më të fundit nga serveri, jo nga kopja në memorie
  if (q.isLoading || (q.isFetching && !q.isFetchedAfterMount))
    return <PageSkeleton kind="form" label="Po hapet kërkesa…" />;
  if (q.error || !q.data)
    return (
      <div className="page">
        <Alert
          tone="error"
          icon={<AlertCircle size={18} />}
          title={q.error instanceof ApiError ? q.error.message : 'Kërkesa nuk u hap'}
        >
          <Link to="/llogaria">Kthehuni te llogaria</Link>
        </Alert>
      </div>
    );
  if (q.data.status === 'DRAFT' || q.data.status === 'PER_PLOTESIM') return <Wizard key={q.data.id} detail={q.data} />;
  return <RequestStatusView detail={q.data} />;
}
