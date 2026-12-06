import { useEffect, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { useInfiniteQuery } from '@tanstack/react-query';
import { AlertCircle, Search } from 'lucide-react';
import { auditActionLabels } from '@arkiva/shared';
import { Alert, Button } from '../../components/form';
import { Select } from '../../components/choice';
import { errorText, staffApi, useStaffMe } from '../../lib/staff-api';
import { formatDateTime } from '../request/format';

/** Regjistri i veprimeve: kush bëri çfarë dhe kur. Vetëm për superadminin. */
export function AuditPage() {
  const { data: me } = useStaffMe();
  const [staffId, setStaffId] = useState('');
  const [action, setAction] = useState('');
  const [term, setTerm] = useState('');
  const [q, setQ] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setQ(term), 300);
    return () => clearTimeout(t);
  }, [term]);

  const query = useInfiniteQuery({
    queryKey: ['staff-audit', staffId, action, q],
    queryFn: ({ pageParam }) => staffApi.audit({ staffId, action, q, cursor: pageParam }),
    initialPageParam: '' as string,
    getNextPageParam: (last) => last.next ?? undefined,
    staleTime: 0,
    enabled: !!me?.roles.includes('ADMIN'),
  });

  if (me && !me.roles.includes('ADMIN')) return <Navigate to="/staf" replace />;
  const entries = query.data?.pages.flatMap((p) => p.entries) ?? [];
  const staff = query.data?.pages[0]?.staff ?? [];

  return (
    <div className="staff-page">
      <div className="staff-page__head">
        <div>
          <h1 className="page__title">Regjistri i veprimeve</h1>
          <p className="page__lead">Çdo veprim i punonjësve në sistem, nga më i fundit.</p>
        </div>
      </div>

      <div className="audit-filters">
        <Select aria-label="Punonjësi" value={staffId} onChange={(e) => setStaffId(e.target.value)}>
          <option value="">Të gjithë</option>
          {staff.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </Select>
        <Select aria-label="Veprimi" value={action} onChange={(e) => setAction(e.target.value)}>
          <option value="">Çdo veprim</option>
          {Object.entries(auditActionLabels).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
        <label className="search">
          <Search size={16} aria-hidden />
          <span className="sr-only">Kodi i kërkesës</span>
          <input type="search" placeholder="Kodi i kërkesës, p.sh. P-2026-000001" value={term} onChange={(e) => setTerm(e.target.value)} />
        </label>
      </div>

      {query.error ? (
        <Alert tone="error" icon={<AlertCircle size={18} />} title={errorText(query.error)} />
      ) : (
        <div className="table-wrap" aria-busy={query.isFetching || undefined}>
          <table className="table table--audit">
            <thead>
              <tr>
                <th>Koha</th>
                <th>Kush</th>
                <th>Veprimi</th>
                <th>Kërkesa</th>
                <th className="hide-md">Hollësi</th>
                <th className="hide-md">IP</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id}>
                  <td className="mono nowrap">{formatDateTime(e.createdAt)}</td>
                  <td>{e.actor ?? <span className="muted">{e.actorType === 'SISTEM' ? 'Sistemi' : '—'}</span>}</td>
                  <td data-action={e.action}>{auditActionLabels[e.action] ?? e.action}</td>
                  <td>
                    {e.request ? (
                      <Link to={`/staf/kerkesa/${e.request.id}`} className="table__code mono">
                        {e.request.code ?? 'draft'}
                      </Link>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td className="hide-md audit__details">{e.details ?? <span className="muted">—</span>}</td>
                  <td className="hide-md muted mono">{e.ip ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {query.data && entries.length === 0 && <p className="table__empty">Asnjë veprim nuk përputhet me filtrat.</p>}
        </div>
      )}
      {query.hasNextPage && (
        <div style={{ marginTop: 16, textAlign: 'center' }}>
          <Button variant="secondary" size="sm" loading={query.isFetchingNextPage} onClick={() => query.fetchNextPage()}>
            Shfaq më shumë
          </Button>
        </div>
      )}
    </div>
  );
}
