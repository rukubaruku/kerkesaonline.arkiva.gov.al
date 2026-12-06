import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Bell } from 'lucide-react';
import { api, queryClient } from '../lib/api';
import { formatDateTime } from '../pages/request/format';

/** Rifreskon numrin e njoftimeve, listën dhe kërkesat pas një veprimi mbi njoftimet */
export const refreshNotifications = () => {
  queryClient.invalidateQueries({ queryKey: ['me'] });
  queryClient.invalidateQueries({ queryKey: ['notifications'] });
};

/** Zilja e njoftimeve në kokën e faqes, për qytetarin e identifikuar */
export function CitizenBell({ unread }: { unread: number }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const list = useQuery({ queryKey: ['notifications'], queryFn: api.notifications, enabled: open, staleTime: 0 });

  // Kur vjen një njoftim i ri, edhe lista e kërkesave rifreskohet (statusi ka ndryshuar)
  const prev = useRef(unread);
  useEffect(() => {
    if (unread > prev.current) {
      queryClient.invalidateQueries({ queryKey: ['requests'] });
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    }
    prev.current = unread;
  }, [unread]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div className="bell" ref={ref}>
      <button
        type="button"
        className="bell__btn"
        aria-expanded={open}
        aria-label={unread ? `Njoftimet, ${unread} të palexuara` : 'Njoftimet'}
        title="Njoftimet"
        onClick={() => setOpen((o) => !o)}
      >
        <Bell size={17} aria-hidden />
        {unread > 0 && <span className="bell__count">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="bell__panel" role="dialog" aria-label="Njoftimet">
          <div className="bell__head">
            <strong>Njoftimet</strong>
            {unread > 0 && (
              <button type="button" className="linklike" onClick={() => api.readAllNotifications().then(refreshNotifications)}>
                Shënoji të lexuara
              </button>
            )}
          </div>
          {list.isLoading ? (
            <p className="bell__empty">
              <span className="spinner spinner--xs" aria-hidden /> Duke u hapur…
            </p>
          ) : !list.data?.length ? (
            <p className="bell__empty">Nuk keni njoftime. Do t’ju njoftojmë këtu dhe me email për çdo ndryshim të kërkesave tuaja.</p>
          ) : (
            <ul className="bell__list">
              {list.data.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    className="bell__item"
                    data-unread={!n.readAt || undefined}
                    onClick={async () => {
                      setOpen(false);
                      if (!n.readAt) await api.readNotification(n.id).catch(() => undefined);
                      refreshNotifications();
                      if (n.requestId) navigate(`/kerkesa/${n.requestId}`);
                    }}
                  >
                    <span>{n.text}</span>
                    <small>{formatDateTime(n.createdAt)}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
