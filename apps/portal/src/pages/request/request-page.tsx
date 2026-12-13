import { PageSkeleton } from '../../components/loading';
import { useEffect } from 'react';
import { refreshNotifications } from '../../components/citizen-bell';
import { Link, Navigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Download, FileText, Paperclip, Stamp } from 'lucide-react';
import {
  responseFileLabels,
  relationLabel,
  formatLek,
  invoiceStatusLabels,
  requestDocLabels,
  requestStatusLabels,
  type BiographicRequestDetail,
} from '@arkiva/shared';
import { Alert } from '../../components/form';
import { ApiError, api, useMe } from '../../lib/api';
import { Wizard } from './wizard';

export { formatDate } from './format';
import { formatDate } from './format';
import { InvoiceButton, PagesPaymentSteps, PaymentSteps } from './payment';

export function StatusBadge({ status }: { status: BiographicRequestDetail['status'] }) {
  return (
    <span className="badge" data-status={status}>
      {requestStatusLabels[status]}
    </span>
  );
}

/** Pamja e kërkesës pas dërgimit */
function RequestStatusView({ detail: d }: { detail: BiographicRequestDetail }) {
  const f = d.form;
  const just = d.status === 'PRET_PAGESEN' && d.submittedAt && Date.now() - new Date(d.submittedAt).getTime() < 10 * 60_000;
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
          {d.code} <StatusBadge status={d.status} />
        </h1>
        <p className="page__lead">
          {d.serviceType === 'PRONESORE' ? 'Pronari' : 'Për'} {subject}. Dërguar më {d.submittedAt && formatDate(d.submittedAt)}.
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

            {(d.status === 'PRANUAR' || d.status === 'NE_SHQYRTIM') &&
              (d.pagesInvoice?.status === 'E_KONFIRMUAR' ? (
                <div style={{ marginBottom: 24 }}>
                  <Alert tone="info" icon={<CheckCircle2 size={18} />} title="Pagesa për përgjigjen u konfirmua">
                    <p>Përgjigjja do të shfaqet këtu pasi të miratohet nga përgjegjësi i Sektorit. Do t’ju njoftojmë me email.</p>
                  </Alert>
                </div>
              ) : (
                <div style={{ marginBottom: 24 }}>
                  <Alert tone="info" icon={<CheckCircle2 size={18} />} title="Pagesa u konfirmua. Kërkesa është në shqyrtim.">
                    <p>
                      Kërkesën e shqyrtojnë punonjësit e Sektorit të Shërbimit ndaj Qytetarëve. Nëse nevojiten materiale apo
                      informacione të tjera, do t’ju shkruajnë me email. Përgjigjja do të shfaqet këtu.
                    </p>
                  </Alert>
                </div>
              ))}

            {d.response && (
              <div className="answer">
                <div className="answer__head">
                  <Stamp size={20} aria-hidden />
                  <div>
                    <h2>Përgjigjja e arkivit</h2>
                    <p>Publikuar më {formatDate(d.response.publishedAt)}. Shkresa është e vulosur elektronikisht.</p>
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
                            <strong>{responseFileLabels[f.type]}</strong>
                            <small>{f.originalName}</small>
                          </span>
                          <Download size={16} aria-hidden className="answer__dl" />
                        </a>
                      </li>
                    ))}
                </ul>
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
                <h3 className="section-label">Pagesa për përgjigjen</h3>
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
  if (q.isLoading || (q.isFetching && !q.isFetchedAfterMount)) return <PageSkeleton kind="form" label="Po hapet kërkesa…" />;
  if (q.error || !q.data)
    return (
      <div className="page">
        <Alert tone="error" icon={<AlertCircle size={18} />} title={q.error instanceof ApiError ? q.error.message : 'Kërkesa nuk u hap'}>
          <Link to="/llogaria">Kthehuni te llogaria</Link>
        </Alert>
      </div>
    );
  if (q.data.status === 'DRAFT' || q.data.status === 'PER_PLOTESIM') return <Wizard key={q.data.id} detail={q.data} />;
  return <RequestStatusView detail={q.data} />;
}
