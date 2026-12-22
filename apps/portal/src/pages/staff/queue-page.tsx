import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { AlertCircle, Paperclip, Scale, Search, Zap } from 'lucide-react';
import {
  defaultQueueTab,
  institutionLabel,
  queueTabLabel,
  queueTabsFor,
  type QueueTab,
  type StaffRequestRow,
} from '@arkiva/shared';
import { Alert } from '../../components/form';
import { StatusBadge } from '../request/request-page';
import { formatDate } from '../request/format';
import { errorText, staffApi, useStaffMe } from '../../lib/staff-api';

/** Teksti kur menuja është bosh */
const EMPTY: Record<QueueTab, string> = {
  'te-gjitha': 'Nuk ka ende kërkesa.',
  verifikim: 'Nuk ka mandate për verifikim.',
  'pret-pagesen': 'Nuk ka kërkesa në pritje të pagesës.',
  'per-specialistet': 'Nuk ka kërkesa për shpërndarje te specialistët.',
  plotesim: 'Nuk ka kërkesa te qytetari për plotësim dokumentesh.',
  'te-specialistet': 'Nuk ka kërkesa te specialistët.',
  'per-zgjidhje': 'Nuk ka kërkesa për zgjidhje.',
  'te-pergjigjura': 'Nuk ka kërkesa të përgjigjura që presin mbylljen.',
  'pagese-pergjigje': 'Nuk ka kërkesa në pritje të pagesës për kopjet.',
  'per-nenshkrim': 'Nuk ka përgjigje për nënshkrim.',
  ankime: 'Nuk ka ankime për shqyrtim.',
  'ankime-shperndarje': 'Nuk ka ankime për shpërndarje.',
  perfunduar: 'Nuk ka kërkesa të përfunduara.',
  refuzuar: 'Nuk ka kërkesa të refuzuara.',
};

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
  const tabs = queueTabsFor(roles);
  const asked = params.get('menu') as QueueTab | null;
  const tab: QueueTab = tabs.some((t) => t.key === asked) ? asked! : defaultQueueTab(roles);
  const [term, setTerm] = useState(params.get('q') ?? '');
  const [q, setQ] = useState(term);

  useEffect(() => {
    const t = setTimeout(() => setQ(term), 300);
    return () => clearTimeout(t);
  }, [term]);

  const query = useQuery({
    queryKey: ['staff-queue', tab, q],
    queryFn: () => staffApi.queue(tab, q),
    placeholderData: keepPreviousData,
    staleTime: 0,
    refetchInterval: 60_000,
  });
  const counts = query.data?.counts ?? {};
  const switching = query.isFetching && query.isPlaceholderData;

  // Treguesi i skedës aktive rrëshqet nga njëra skedë te tjetra
  const tabsRef = useRef<HTMLDivElement>(null);
  const [ink, setInk] = useState<{ width: number; height: number; transform: string } | null>(null);
  const active = q ? null : tab;
  useLayoutEffect(() => {
    const place = () => {
      const el = tabsRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
      // Menutë kalojnë në disa rreshta kur nuk nxënë; treguesi ndjek edhe rreshtin
      setInk(
        el
          ? {
              width: el.offsetWidth,
              height: el.offsetHeight,
              transform: `translate(${el.offsetLeft}px, ${el.offsetTop}px)`,
            }
          : null,
      );
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [active, tabs.length, query.data]);

  const select = (s: string) => {
    const next = new URLSearchParams(params);
    next.set('menu', s);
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

      <div className="tabs" role="tablist" aria-label="Statusi" ref={tabsRef}>
        <span className="tabs__ink" aria-hidden style={ink ?? { opacity: 0 }} />
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={!q && tab === t.key}
            className="tab"
            onClick={() => select(t.key)}
          >
            {queueTabLabel(t, roles)}
            {switching && tab === t.key ? (
              <span className="spinner spinner--xs" aria-hidden />
            ) : (
              <span className="tab__count">{counts[t.key] ?? 0}</span>
            )}
          </button>
        ))}
      </div>

      {query.error ? (
        <Alert tone="error" icon={<AlertCircle size={18} />} title={errorText(query.error)} />
      ) : (
        <div className="table-wrap" aria-busy={query.isFetching || undefined} data-loading={switching || undefined}>
          {q && <p className="table__note">Rezultatet nga të gjitha menutë tuaja</p>}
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
              {!query.data &&
                [0, 1, 2, 3].map((i) => (
                  <tr key={i} className="table__skeleton">
                    {[90, 140, 120, 80, 70, 80].map((w, j) => (
                      <td key={j} className={j === 2 || j === 4 ? 'hide-md' : undefined}>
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
                    <StatusBadge status={r.status} staff review={r.hasSlip} />
                    {(r.status === 'NE_VERIFIKIM' || r.status === 'PRET_FOTOKOPJET') && r.hasSlip && (
                      <span className="flag flag--plain" title="Mandati i ngarkuar">
                        <Paperclip size={13} aria-hidden />
                      </span>
                    )}
                    {r.appealForwarded && (
                      <span className="flag flag--warn" title="Rishqyrtim pas ankimit">
                        <Scale size={13} aria-hidden />
                        <span className="sr-only">Rishqyrtim pas ankimit</span>
                      </span>
                    )}
                    {r.status === 'NE_SHQYRTIM' && r.institutions.length > 0 && (
                      <span className="inst-tags">
                        {r.institutions.map((x) => (
                          <span
                            key={x.institution}
                            className="inst-tag"
                            data-done={x.done || undefined}
                            title={x.done ? 'Përgjigjja u dërgua' : 'Në punë'}
                          >
                            {institutionLabel(x.institution)}
                          </span>
                        ))}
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
            <p className="table__empty">{q ? 'Asnjë kërkesë nuk përputhet me kërkimin.' : EMPTY[tab]}</p>
          )}
        </div>
      )}
    </div>
  );
}
