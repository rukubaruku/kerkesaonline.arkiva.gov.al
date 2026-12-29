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
  REVISION_NOTICE,
  REVISION_REASONS,
  revisionNeedsDetail,
  revisionOutcomeLabels,
  revisionReasonLabels,
  type BiographicRequestDetail,
  type RevisionReasonType,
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

/** Rishikimi i përgjigjes: kartela e rishikimit, brenda 14 ditëve kalendarike nga dërgimi, një herë për çdo përgjigje */
function AppealBox({ detail: d }: { detail: BiographicRequestDetail }) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Partial<Record<RevisionReasonType, string>>>({});
  const [ack, setAck] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const reasons = REVISION_REASONS.filter((t) => t in picked).map((type) => ({
    type,
    detail: (picked[type] ?? '').trim(),
  }));
  const m = useMutation({
    mutationFn: () => api.appeal(d.id, { reasons, acknowledged: ack }),
    onSuccess: (next) => {
      queryClient.setQueryData(['request', d.id], next);
      setOpen(false);
    },
    onError: (e) => {
      if (e instanceof ApiError && Object.keys(e.fieldErrors).length) setErrors(e.fieldErrors);
      setError(e instanceof ApiError ? e.message : 'Kartela nuk u dërgua. Provoni përsëri.');
    },
  });
  const a = d.appeal;
  // Kartela e mëparshme shfaqet derisa qytetari të mund të kërkojë sërish rishikim (për përgjigjen e rishikuar)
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
                ? 'Kërkesa juaj për rishikim po shqyrtohet'
                : a.status === 'PRANUAR'
                  ? `Kërkesa u rishikua dhe u kthye përgjigje${a.outcome ? ` ${revisionOutcomeLabels[a.outcome].toLowerCase()}` : ''}`
                  : 'Kërkesa për rishikim nuk u pranua'}
            </h3>
            <p>
              Dërguar më {formatDate(a.createdAt)}
              {a.decidedAt && ` · Vendosur më ${formatDate(a.decidedAt)}`}
            </p>
          </div>
        </div>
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
          <p className="appeal-box__reason">{a.reason}</p>
        )}
        {a.status === 'REFUZUAR' && a.decisionNote && (
          <p className="appeal-box__decision">
            <strong>Arsyeja:</strong> {a.decisionNote}
          </p>
        )}
        {a.status === 'HAPUR' && (
          <p className="muted" style={{ fontSize: 13.5, margin: 0 }}>
            {a.forwardedAt
              ? 'Kërkesa për rishikim u pranua dhe po trajtohet. Kur përgjigjja e rishikuar të jetë gati, do t’ju dërgohet fatura për fletët e saj.'
              : 'Do t’ju njoftojmë me email kur të shqyrtohet.'}
          </p>
        )}
      </div>
    );
  }
  if (!d.canAppeal || !d.response) return null;
  const until = appealDeadline(d.response.publishedAt);

  const toggle = (t: RevisionReasonType) =>
    setPicked((p) => {
      const next = { ...p };
      if (t in next) delete next[t];
      else next[t] = '';
      return next;
    });

  const submit = () => {
    const e: Record<string, string> = {};
    if (!reasons.length) e.reasons = 'Zgjidhni arsyen e rishikimit';
    reasons.forEach((r, i) => {
      if (revisionNeedsDetail(r.type) && r.detail.length < 3) e[`reasons.${i}.detail`] = 'Cilësoni çfarë kërkoni';
    });
    if (!ack) e.acknowledged = 'Konfirmoni që e keni lexuar njoftimin';
    setErrors(e);
    setError(null);
    if (!Object.keys(e).length) m.mutate();
  };

  return (
    <div className="appeal-box">
      {!open ? (
        <div className="appeal-box__cta">
          <div>
            <h3>Nuk jeni dakord me përgjigjen?</h3>
            <p>
              Mund të kërkoni rishikim të përgjigjes brenda {APPEAL_DAYS} ditëve kalendarike, deri më{' '}
              {formatDate(until.toISOString())}, duke plotësuar kartelën e rishikimit.
            </p>
          </div>
          <Button type="button" variant="secondary" size="sm" onClick={() => setOpen(true)}>
            <Scale size={16} aria-hidden /> Kërko rishikim
          </Button>
        </div>
      ) : (
        <form
          className="revision-form"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          noValidate
        >
          <h3>Kartela e rishikimit</h3>
          <p className="muted" style={{ fontSize: 13.5, marginTop: 4 }}>
            Zgjidhni arsyen e rishikimit dhe cilësoni çfarë kërkoni. Kartela protokollohet dhe trajtohet si kërkesa; për
            përgjigjen e rishikuar paguani fletët e saj.
          </p>
          <fieldset className="revision-form__reasons" data-field="reasons">
            <legend className="field__label">Arsyeja e rishikimit</legend>
            {REVISION_REASONS.map((t) => {
              const on = t in picked;
              const i = reasons.findIndex((r) => r.type === t);
              const err = i >= 0 ? errors[`reasons.${i}.detail`] : undefined;
              return (
                <div key={t} className="revision-form__reason" data-checked={on || undefined}>
                  <label className="check">
                    <input type="checkbox" checked={on} onChange={() => toggle(t)} />
                    <span>
                      {revisionReasonLabels[t]}
                      {!revisionNeedsDetail(t) && (
                        <small className="block muted">
                          Bashkëlidhni fotokopjen dhe shkresën përcjellëse të marrë më përpara.
                        </small>
                      )}
                    </span>
                  </label>
                  {on && revisionNeedsDetail(t) && (
                    <Field label="Cilëso" error={err}>
                      {({ id, describedBy, invalid }) => (
                        <Textarea
                          id={id}
                          aria-describedby={describedBy}
                          invalid={invalid}
                          rows={2}
                          maxLength={1000}
                          value={picked[t] ?? ''}
                          onChange={(e) => setPicked((p) => ({ ...p, [t]: e.target.value }))}
                        />
                      )}
                    </Field>
                  )}
                </div>
              );
            })}
            {errors.reasons && (
              <p className="field__error" role="alert">
                <AlertCircle size={14} aria-hidden />
                {errors.reasons}
              </p>
            )}
          </fieldset>
          <Alert tone="warn" icon={<AlertCircle size={18} />} title="Kujdes">
            <p>{REVISION_NOTICE}</p>
          </Alert>
          <label className="check" style={{ marginTop: 12 }} data-field="acknowledged">
            <input type="checkbox" checked={ack} onChange={(e) => setAck(e.target.checked)} />
            <span>E kuptova: rishikimi nuk ndryshon objektin e kërkesës.</span>
          </label>
          {errors.acknowledged && (
            <p className="field__error" role="alert">
              <AlertCircle size={14} aria-hidden />
              {errors.acknowledged}
            </p>
          )}
          {error && (
            <div style={{ marginTop: 12 }}>
              <Alert tone="error" icon={<AlertCircle size={18} />} title={error} />
            </div>
          )}
          <div className="appeal-box__buttons">
            <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
              Anulo
            </Button>
            <Button type="submit" size="sm" loading={m.isPending}>
              Dërgo kartelën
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
                    Kërkesën e trajton Sektori i Shërbimit ndaj Qytetarëve. Kur përgjigjja të jetë gati, do të merrni me
                    email faturën për fletët e saj.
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
