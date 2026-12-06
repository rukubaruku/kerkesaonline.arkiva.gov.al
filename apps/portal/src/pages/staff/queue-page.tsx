import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { AlertCircle, Paperclip, Search, Undo2, Zap } from 'lucide-react';
import { can, requestStatusLabels, type RequestStatus, type RoleGroup, type StaffRequestRow, type StaffRole } from '@arkiva/shared';
import { Alert } from '../../components/form';
import { StatusBadge } from '../request/request-page';
import { formatDate } from '../request/format';
import { errorText, staffApi, useStaffMe } from '../../lib/staff-api';

const MINE = 'te-miat';

/** Radhët e punës, sipas rendit të trajtimit; secili rol sheh radhët e veta (superadmini të gjitha) */
const TABS: { key: RequestStatus | typeof MINE | ''; label: string; groups?: RoleGroup[] }[] = [
  { key: 'NE_VERIFIKIM', label: 'Mandate për verifikim', groups: ['payment'] },
  { key: 'PRET_PAGESEN', label: 'Pret pagesën', groups: ['payment'] },
  { key: 'PRANUAR', label: 'Të pranuara', groups: ['payment', 'sector'] },
  { key: MINE, label: 'Të miat', groups: ['sector'] },
  { key: 'NE_SHQYRTIM', label: 'Në shqyrtim', groups: ['sector', 'head'] },
  { key: 'NE_MIRATIM', label: 'Për miratim', groups: ['sector', 'head'] },
  { key: 'PER_PLOTESIM', label: 'Te qytetari për plotësim', groups: ['payment', 'sector'] },
  { key: 'PERFUNDUAR', label: 'Të përfunduara' },
  { key: 'REFUZUAR', label: 'Refuzuar' },
  { key: '', label: 'Të gjitha' },
];

/** Radha që hapet e para, sipas rolit */
function defaultTab(roles: StaffRole[]) {
  if (roles.includes('ADMIN') || roles.includes('INFORMACION')) return 'NE_VERIFIKIM';
  if (roles.includes('PERGJEGJES')) return 'NE_MIRATIM';
  if (roles.includes('SEKTORI')) return 'PRANUAR';
  return '';
}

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
  const { data: me } = useStaffMe();
  const roles = me?.roles ?? [];
  const tabs = TABS.filter((t) => !t.groups || t.groups.some((g) => can(roles, g)));
  const tab = params.get('statusi') ?? defaultTab(roles);
  const mine = tab === MINE;
  const status = mine ? '' : tab;
  const [term, setTerm] = useState(params.get('q') ?? '');
  const [q, setQ] = useState(term);

  useEffect(() => {
    const t = setTimeout(() => setQ(term), 300);
    return () => clearTimeout(t);
  }, [term]);

  const query = useQuery({
    queryKey: ['staff-queue', tab, q],
    queryFn: () => staffApi.queue(status, q, mine),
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
        {tabs.map((t) => (
          <button key={t.label} role="tab" aria-selected={tab === t.key} className="tab" onClick={() => select(t.key)}>
            {t.label}
            <span className="tab__count">
              {t.key === MINE ? (query.data?.mine ?? 0) : t.key ? (counts[t.key] ?? 0) : total}
            </span>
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
                <th className="hide-md">Punonjësi</th>
                <th className="hide-md">Dërguar</th>
                <th>Afati</th>
              </tr>
            </thead>
            <tbody>
              {!query.data &&
                [0, 1, 2, 3].map((i) => (
                  <tr key={i} className="table__skeleton">
                    {[90, 140, 120, 80, 100, 70, 80].map((w, j) => (
                      <td key={j} className={j === 2 || j === 4 || j === 5 ? 'hide-md' : undefined}>
                        <span className="skeleton" style={{ width: w }} />
                      </td>
                    ))}
                  </tr>
                ))}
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
                    {r.returned && (
                      <span className="flag flag--warn" title="Kthyer nga përgjegjësi">
                        <Undo2 size={13} aria-hidden />
                        <span className="sr-only">Kthyer nga përgjegjësi</span>
                      </span>
                    )}
                  </td>
                  <td className="hide-md muted">{r.assignee ?? '—'}</td>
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
              {q
                ? 'Asnjë kërkesë nuk përputhet me kërkimin.'
                : mine
                  ? 'Nuk keni kërkesa në shqyrtim. Merrni një nga „Të pranuara”.'
                  : `Nuk ka kërkesa ${status ? `me statusin „${requestStatusLabels[status as RequestStatus]}”` : ''}.`}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
