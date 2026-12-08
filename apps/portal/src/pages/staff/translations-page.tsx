import { useEffect, useMemo, useRef, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, Check, RotateCcw, Search } from 'lucide-react';
import type { TranslationRow } from '@arkiva/shared';
import { Alert, Button } from '../../components/form';
import { queryClient } from '../../lib/api';
import { reloadDictionary } from '../../lib/i18n';
import { errorText, staffApi, useStaffMe } from '../../lib/staff-api';
import { formatDateTime } from '../request/format';

type Filter = 'all' | 'missing' | 'custom';
const PAGE = 40;

const slots = (s: string) => (s.match(/\{\d+\}/g) ?? []).sort().join(',');

/** Përkthime: superadmini shkruan anglishten për çdo tekst të ndërfaqes */
export function TranslationsPage() {
  const { data: me } = useStaffMe();
  const isAdmin = !!me?.roles.includes('ADMIN');
  const query = useQuery({ queryKey: ['staff-translations'], queryFn: staffApi.translations, enabled: isAdmin });
  const [filter, setFilter] = useState<Filter>('all');
  const [term, setTerm] = useState('');
  const [limit, setLimit] = useState(PAGE);

  useEffect(() => setLimit(PAGE), [filter, term]);

  const rows = useMemo(() => {
    const all = query.data?.rows ?? [];
    const q = term.trim().toLowerCase();
    return all.filter((r) => {
      if (filter === 'missing' && r.en.trim()) return false;
      if (filter === 'custom' && !r.custom) return false;
      return !q || r.source.toLowerCase().includes(q) || r.en.toLowerCase().includes(q);
    });
  }, [query.data, filter, term]);

  if (me && !isAdmin) return <Navigate to="/staf" replace />;
  const data = query.data;
  const custom = data?.rows.filter((r) => r.custom).length ?? 0;

  return (
    <div className="staff-page">
      <div className="staff-page__head">
        <div>
          <h1 className="page__title">Përkthime</h1>
          <p className="page__lead">
            Teksti anglisht që shfaqet kur përdoruesi zgjedh EN. Ndryshimi ruhet kur dilni nga fusha dhe shihet menjëherë.
          </p>
        </div>
        {data && (
          <div className="tr-stats" aria-live="polite">
            <strong>
              {data.translated} / {data.total}
            </strong>{' '}
            të përkthyera
            <div className="tr-stats__bar" aria-hidden>
              <span style={{ width: `${data.total ? (data.translated / data.total) * 100 : 0}%` }} />
            </div>
          </div>
        )}
      </div>

      <div className="audit-filters tr-filters">
        <div className="seg" role="tablist" aria-label="Filtri">
          {(
            [
              ['all', 'Të gjitha', data?.total],
              ['missing', 'Pa përkthim', data ? data.total - data.translated : undefined],
              ['custom', 'Të ndryshuara', custom],
            ] as const
          ).map(([k, label, n]) => (
            <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(k)}>
              {label}
              {n !== undefined && <span className="seg__n">{n}</span>}
            </button>
          ))}
        </div>
        <label className="search">
          <Search size={16} aria-hidden />
          <span className="sr-only">Kërko tekstin</span>
          <input type="search" placeholder="Kërko në shqip ose anglisht" value={term} onChange={(e) => setTerm(e.target.value)} />
        </label>
      </div>

      {query.error ? (
        <Alert tone="error" icon={<AlertCircle size={18} />} title={errorText(query.error)} />
      ) : !data ? (
        <div className="tr-list" aria-busy>
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="tr-row skel" style={{ height: 92 }} />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="muted tr-empty">Asnjë tekst nuk përputhet me kërkimin.</p>
      ) : (
        <>
          <ol className="tr-list">
            {rows.slice(0, limit).map((r) => (
              <TranslationItem key={r.source} row={r} />
            ))}
          </ol>
          {rows.length > limit && (
            <div className="tr-more">
              <Button variant="secondary" onClick={() => setLimit((l) => l + PAGE * 2)}>
                Shfaq më shumë ({rows.length - limit})
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

type Status = 'idle' | 'saving' | 'saved' | 'error';

function TranslationItem({ row }: { row: TranslationRow }) {
  const [value, setValue] = useState(row.en);
  const [status, setStatus] = useState<Status>('idle');
  const [error, setError] = useState('');
  const saved = useRef(row.en);

  useEffect(() => {
    saved.current = row.en;
    setValue(row.en);
  }, [row.en]);

  const save = async (en: string) => {
    if (en === saved.current) return;
    setStatus('saving');
    setError('');
    try {
      const next = await staffApi.saveTranslation({ source: row.source, en });
      saved.current = next.en;
      setValue(next.en);
      queryClient.setQueryData<typeof undefined | { rows: TranslationRow[]; total: number; translated: number }>(
        ['staff-translations'],
        (old) => {
          if (!old) return old;
          const rows = old.rows.map((r) => (r.source === next.source ? next : r));
          return { ...old, rows, translated: rows.filter((r) => r.en.trim()).length };
        },
      );
      setStatus('saved');
      void reloadDictionary();
    } catch (e) {
      setStatus('error');
      setError(errorText(e));
    }
  };

  const missing = value.trim() && slots(value) !== slots(row.source);

  return (
    <li className={`tr-row${row.custom ? ' tr-row--custom' : ''}${!value.trim() ? ' tr-row--empty' : ''}`}>
      <div className="tr-row__src" translate="no" lang="sq">
        {row.source}
      </div>
      <div className="tr-row__dst">
        <textarea
          lang="en"
          aria-label="Përkthimi anglisht"
          rows={Math.min(6, Math.max(1, Math.ceil(Math.max(value.length, row.source.length) / 70)))}
          value={value}
          placeholder="Shkruani përkthimin anglisht"
          onChange={(e) => {
            setValue(e.target.value);
            if (status !== 'saving') setStatus('idle');
          }}
          onBlur={() => void save(value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              void save(value);
            }
            if (e.key === 'Escape') setValue(saved.current);
          }}
        />
        <div className="tr-row__meta">
          {missing && (
            <span className="tr-warn">
              <AlertCircle size={13} aria-hidden /> Mungojnë vendet {'{1}'}, {'{2}'}… të tekstit origjinal
            </span>
          )}
          {status === 'saving' && <span className="muted">Po ruhet…</span>}
          {status === 'saved' && (
            <span className="tr-ok">
              <Check size={13} aria-hidden /> U ruajt
            </span>
          )}
          {status === 'error' && <span className="tr-warn">{error}</span>}
          {status === 'idle' && row.custom && row.updatedBy && (
            <span className="muted">
              Ndryshuar nga {row.updatedBy}
              {row.updatedAt && `, ${formatDateTime(row.updatedAt)}`}
            </span>
          )}
          {row.custom && (
            <button type="button" className="link-btn" onClick={() => void save(row.defaultEn)} title={row.defaultEn || undefined}>
              <RotateCcw size={13} aria-hidden /> Rikthe fillestarin
            </button>
          )}
        </div>
      </div>
    </li>
  );
}
