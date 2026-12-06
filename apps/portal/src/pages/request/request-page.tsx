import { Link, Navigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, ArrowLeft, Banknote, CheckCircle2, FileUp, Paperclip, ReceiptText } from 'lucide-react';
import {
  biographicRelations,
  deadlineText,
  formatLek,
  onlySchool,
  requestDocLabels,
  requestStatusLabels,
  type BiographicRequestDetail,
} from '@arkiva/shared';
import { Alert } from '../../components/form';
import { ApiError, api, useMe } from '../../lib/api';
import { Wizard } from './wizard';

/** 06.12.2026: shfletuesit nuk e njohin njësoj formatin shqip, ndaj e ndërtojmë vetë */
export const formatDate = (iso: string) => {
  const d = new Date(iso);
  const p2 = (n: number) => String(n).padStart(2, '0');
  return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()}`;
};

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
  const just = d.submittedAt && Date.now() - new Date(d.submittedAt).getTime() < 10 * 60_000;
  const subject =
    f.relation === 'VETE_PERSONI'
      ? `${f.applicantFirstName} ${f.applicantLastName}`
      : `${f.subjectFirstName} ${f.subjectLastName}`;

  return (
    <div className="page">
      <Link to="/llogaria" className="back">
        <ArrowLeft size={16} aria-hidden /> Llogaria ime
      </Link>
      <div className="page__head">
        <p className="eyebrow">Kërkesë për të dhëna biografike</p>
        <h1 className="page__title page__title--code">
          {d.code} <StatusBadge status={d.status} />
        </h1>
        <p className="page__lead">
          Për {subject}. Dërguar më {d.submittedAt && formatDate(d.submittedAt)}.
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

            {d.status === 'PRET_PAGESEN' && d.invoice && (
              <>
                <h2 className="panel__title">Hapi tjetër: pagesa</h2>
                <ol className="next-steps">
                  <li>
                    <ReceiptText size={18} aria-hidden />
                    <div>
                      <p className="next-steps__title">Paguani {formatLek(d.invoice.amountLek)} në çdo bankë</p>
                      <p className="next-steps__desc">
                        Në përshkrimin e pagesës shkruani kodin <strong className="mono">{d.invoice.referenceCode}</strong>.
                        Fatura me llogarinë bankare të arkivit do të jetë e shkarkueshme këtu.
                      </p>
                    </div>
                  </li>
                  <li>
                    <FileUp size={18} aria-hidden />
                    <div>
                      <p className="next-steps__title">Ngarkoni mandatin e pagesës</p>
                      <p className="next-steps__desc">Foto ose skanim i mandatit që ju jep banka.</p>
                    </div>
                  </li>
                  <li>
                    <Banknote size={18} aria-hidden />
                    <div>
                      <p className="next-steps__title">Punonjësi konfirmon pagesën</p>
                      <p className="next-steps__desc">
                        Nga ky moment fillon afati i përgjigjes:{' '}
                        {f.priority && deadlineText('BIOGRAFIKE', f.priority, onlySchool(f))}.
                      </p>
                    </div>
                  </li>
                </ol>
              </>
            )}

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
                <dd>{biographicRelations.find((r) => r.value === f.relation)?.label}</dd>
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
            {d.invoice && (
              <dl className="facts">
                <dt>Shuma</dt>
                <dd>{formatLek(d.invoice.amountLek)}</dd>
                <dt>Kodi</dt>
                <dd className="mono">{d.invoice.referenceCode}</dd>
                <dt>Statusi</dt>
                <dd>{d.invoice.status === 'E_KONFIRMUAR' ? 'E konfirmuar' : 'E papaguar'}</dd>
              </dl>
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

  if (meLoading) return null;
  if (!me) return <Navigate to="/hyrje" replace />;
  // Drafti hapet vetëm me të dhënat më të fundit nga serveri, jo nga kopja në memorie
  if (q.isLoading || (q.isFetching && !q.isFetchedAfterMount)) return <div className="page" aria-busy="true" />;
  if (q.error || !q.data)
    return (
      <div className="page">
        <Alert tone="error" icon={<AlertCircle size={18} />} title={q.error instanceof ApiError ? q.error.message : 'Kërkesa nuk u hap'}>
          <Link to="/llogaria">Kthehuni te llogaria</Link>
        </Alert>
      </div>
    );
  if (q.data.status === 'DRAFT') return <Wizard key={q.data.id} detail={q.data} />;
  return <RequestStatusView detail={q.data} />;
}
