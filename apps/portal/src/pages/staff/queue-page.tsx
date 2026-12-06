import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { AlertCircle, Paperclip, Search, Zap } from 'lucide-react';
import { requestStatusLabels, type RequestStatus, type StaffRequestRow } from '@arkiva/shared';
import { Alert } from '../../components/form';
import { StatusBadge } from '../request/request-page';
import { formatDate } from '../request/format';
import { errorText, staffApi } from '../../lib/staff-api';

/** Radhët e punës, sipas rendit të trajtimit */
const TABS: { status: RequestStatus | ''; label: string }[] = [
  { status: 'NE_VERIFIKIM', label: 'Mandate për verifikim' },
  { status: 'NE_KERKIM', label: 'Në kërkim' },
  { status: 'PRET_PAGESEN', label: 'Pret pagesën' },
  { status: 'PER_PLOTESIM', label: 'Për plotësim' },
  { status: 'REFUZUAR', label: 'Refuzuar' },
  { status: '', label: 'Të gjitha' },
];

function Deadline({ row }: { row: StaffRequestRow }) {
  if (!row.deadlineAt) return <span className="muted">—</span>;
  const d = new Date(row.deadlineAt);
  const days = Math.ceil((d.getTime() - Date.now()) / 86_400_000);
  const open = row.status !== 'PERFUNDUAR' && row.status !== 'REFUZUAR';
  const tone = !open ? '' : days < 0 ? 'late' : days <= 2 ? 'soon' : '';
  return (
    <span className="deadline" data-tone={tone || undefined}>
      {formatDate(row.deadlineAt)}
      {open && <small>{days < 0 ? `${-days} ditë vonesë` : days === 0 ? 'sot' : `${days} ditë`}</small>}
    </span>
  );
}

export function QueuePage() {
  const [params, setParams] = useSearchParams();
  const status = params.get('statusi') ?? 'NE_VERIFIKIM';
  const [term, setTerm] = useState(params.get('q') ?? '');
  const [q, setQ] = useState(term);

  useEffect(() => {
    const t = setTimeout(() => setQ(term), 300);
    return () => clearTimeout(t);
  }, [term]);

  const query = useQuery({
    queryKey: ['staff-queue', status, q],
    queryFn: () => staffApi.queue(status, q),
    placeholderData: keepPreviousData,
    staleTime: 0,
    refetchInterval: 60_000,
  });
  const counts = query.data?.counts ?? {};
  const total = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0);

  const select = (s: string) => {
    const next = new URLSearchParams(params);
    next.set('statusi', s);
    setParams(next, { replace: true });
  };

  return (
    <div className="staff-page">
      <div className="staff-page__head">
        <h1 className="page__title">Kërkesat</h1>
        <label className="search">
          <Search size={16} aria-hidden />
          <span className="sr-only">Kërko</span>
          <input
            type="search"
            placeholder="Kodi, emri, nr. personal ose email"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
        </label>
      </div>

      <div className="tabs" role="tablist" aria-label="Statusi">
        {TABS.map((t) => (
          <button
            key={t.label}
            role="tab"
            aria-selected={status === t.status}
            className="tab"
            onClick={() => select(t.status)}
          >
            {t.label}
            <span className="tab__count">{t.status ? (counts[t.status] ?? 0) : total}</span>
          </button>
        ))}
      </div>

      {query.error ? (
        <Alert tone="error" icon={<AlertCircle size={18} />} title={errorText(query.error)} />
      ) : (
        <div className="table-wrap" aria-busy={query.isFetching || undefined}>
          <table className="table">
            <thead>
              <tr>
                <th>Kodi</th>
                <th>Personi</th>
                <th className="hide-md">Kërkuesi</th>
                <th>Statusi</th>
                <th className="hide-md">Dërguar</th>
                <th>Afati</th>
              </tr>
            </thead>
            <tbody>
              {query.data?.rows.map((r) => (
                <tr key={r.id}>
                  <td>
                    <Link to={`/staf/kerkesa/${r.id}`} className="table__code mono">
                      {r.code}
                    </Link>
                    {r.priority === 'PERSHPEJTUAR' && (
                      <span className="flag" title="I përshpejtuar">
                        <Zap size={13} aria-hidden />
                        <span className="sr-only">I përshpejtuar</span>
                      </span>
                    )}
                  </td>
                  <td>{r.subjectName}</td>
                  <td className="hide-md muted">{r.applicantName}</td>
                  <td>
                    <StatusBadge status={r.status} />
                    {r.status === 'NE_VERIFIKIM' && r.hasSlip && (
                      <span className="flag flag--plain" title="Mandati i ngarkuar">
                        <Paperclip size={13} aria-hidden />
                      </span>
                    )}
                  </td>
                  <td className="hide-md muted">{r.submittedAt && formatDate(r.submittedAt)}</td>
                  <td>
                    <Deadline row={r} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {query.data && query.data.rows.length === 0 && (
            <p className="table__empty">
              {q ? 'Asnjë kërkesë nuk përputhet me kërkimin.' : `Nuk ka kërkesa ${status ? `me statusin „${requestStatusLabels[status as RequestStatus]}”` : ''}.`}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
