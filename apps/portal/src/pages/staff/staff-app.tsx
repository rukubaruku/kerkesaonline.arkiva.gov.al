import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Archive, Bell, LogOut } from 'lucide-react';
import { can, staffLoginSchema, staffRoleLabels, type StaffLoginInput } from '@arkiva/shared';
import { Alert, Button, Field, Input, PasswordInput } from '../../components/form';
import { queryClient } from '../../lib/api';
import { errorText, setStaffMe, staffApi, useStaffMe } from '../../lib/staff-api';
import { QueuePage } from './queue-page';
import { StaffRequestPage } from './request-detail';
import { IdReviewsPage } from './id-reviews';
import { AuditPage } from './audit-page';
import { MembersPage } from './members-page';
import { PasswordPage } from './password-page';
import { formatDateTime } from '../request/format';

/** Njoftimet e punonjësit: p.sh. përgjegjësi e ktheu përgjigjen, qytetari ridërgoi kërkesën */
function NotificationBell({ unread }: { unread: number }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const list = useQuery({ queryKey: ['staff-notifications'], queryFn: staffApi.notifications, enabled: open, staleTime: 0 });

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

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['staff-notifications'] });
    queryClient.invalidateQueries({ queryKey: ['staff-me'] });
  };

  return (
    <div className="bell" ref={ref}>
      <button
        type="button"
        className="bell__btn"
        aria-expanded={open}
        aria-label={unread ? `Njoftimet, ${unread} të palexuara` : 'Njoftimet'}
        onClick={() => setOpen((o) => !o)}
      >
        <Bell size={18} aria-hidden />
        {unread > 0 && <span className="bell__count">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <div className="bell__panel" role="dialog" aria-label="Njoftimet">
          <div className="bell__head">
            <strong>Njoftimet</strong>
            {unread > 0 && (
              <button type="button" className="linklike" onClick={() => staffApi.readAllNotifications().then(refresh)}>
                Shënoji të lexuara
              </button>
            )}
          </div>
          {list.isLoading ? (
            <p className="bell__empty">Duke u hapur…</p>
          ) : !list.data?.length ? (
            <p className="bell__empty">Nuk keni njoftime.</p>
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
                      if (!n.readAt) await staffApi.readNotification(n.id).catch(() => undefined);
                      refresh();
                      if (n.requestId) navigate(`/staf/kerkesa/${n.requestId}`);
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

function StaffLayout() {
  const { data: me, isLoading } = useStaffMe();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  if (isLoading) return null;
  if (!me) return <Navigate to="/staf/hyrje" replace />;
  // Me fjalëkalim të përkohshëm, punonjësi sheh vetëm faqen e fjalëkalimit
  const pending = me.mustChangePassword;
  if (pending && pathname !== '/staf/fjalekalimi') return <Navigate to="/staf/fjalekalimi" replace />;

  const logout = async () => {
    await staffApi.logout().catch(() => undefined);
    setStaffMe(null);
    queryClient.removeQueries({ predicate: (q) => String(q.queryKey[0]).startsWith('staff-') && q.queryKey[0] !== 'staff-me' });
    navigate('/staf/hyrje');
  };

  return (
    <div className="staff">
      <header className="staff-header">
        <div className="staff-header__inner">
          <Link to="/staf" className="brand brand--staff" aria-label="Paneli i punonjësit">
            <span className="brand__seal" aria-hidden>
              <Archive size={18} strokeWidth={1.75} />
            </span>
            <span>
              <span className="brand__name">Arkiva Online</span>
              <span className="brand__sub" style={{ display: 'block' }}>
                Paneli i punonjësit
              </span>
            </span>
          </Link>
          {pending ? (
            <span className="staff-nav" />
          ) : (
            <nav className="staff-nav" aria-label="Paneli">
              <NavLink to="/staf" end>
                Kërkesat
              </NavLink>
              {can(me.roles, 'payment') && (
                <NavLink to="/staf/karta">
                  Kartat e identitetit
                  {me.pendingIdReviews > 0 && <span className="count">{me.pendingIdReviews}</span>}
                </NavLink>
              )}
              {me.roles.includes('ADMIN') && (
                <>
                  <NavLink to="/staf/punonjesit">Punonjësit</NavLink>
                  <NavLink to="/staf/regjistri">Regjistri</NavLink>
                </>
              )}
            </nav>
          )}
          <div className="header-actions">
            {!pending && <NotificationBell unread={me.unreadNotifications} />}
            <Link to="/staf/fjalekalimi" className="staff-user hide-sm" title="Fjalëkalimi im">
              {me.firstName} {me.lastName}
              <small>{me.roles.map((r) => staffRoleLabels[r]).join(', ')}</small>
            </Link>
            <button className="btn btn--ghost btn--sm" onClick={logout}>
              <LogOut size={16} aria-hidden />
              Dilni
            </button>
          </div>
        </div>
      </header>
      <main className="staff-main">
        <Outlet />
      </main>
    </div>
  );
}

function StaffLogin() {
  const { data: me } = useStaffMe();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<StaffLoginInput>({ resolver: zodResolver(staffLoginSchema) });

  if (me) return <Navigate to="/staf" replace />;

  const onSubmit = handleSubmit(async (data) => {
    setError(null);
    try {
      const me = await staffApi.login(data);
      setStaffMe(me);
      navigate(me.mustChangePassword ? '/staf/fjalekalimi' : '/staf');
    } catch (e) {
      setError(errorText(e));
    }
  });

  return (
    <div className="staff staff--login">
      <form className="panel staff-login" onSubmit={onSubmit} noValidate>
        <div className="panel__body" style={{ display: 'grid', gap: 18 }}>
          <div className="brand brand--staff">
            <span className="brand__seal" aria-hidden>
              <Archive size={18} strokeWidth={1.75} />
            </span>
            <span>
              <span className="brand__name">Drejtoria e Përgjithshme e Arkivave</span>
              <span className="brand__sub" style={{ display: 'block' }}>
                Paneli i punonjësit
              </span>
            </span>
          </div>
          {error && <Alert tone="error" icon={<AlertCircle size={18} />} title={error} />}
          <Field label="Email-i i punës" error={errors.email?.message}>
            {({ id, describedBy, invalid }) => (
              <Input id={id} type="email" autoComplete="username" aria-describedby={describedBy} invalid={invalid} {...register('email')} />
            )}
          </Field>
          <Field label="Fjalëkalimi" error={errors.password?.message}>
            {({ id, describedBy, invalid }) => (
              <PasswordInput id={id} autoComplete="current-password" aria-describedby={describedBy} invalid={invalid} {...register('password')} />
            )}
          </Field>
          <Button type="submit" block loading={isSubmitting}>
            Hyni
          </Button>
        </div>
      </form>
    </div>
  );
}

export function StaffApp() {
  return (
    <Routes>
      <Route path="hyrje" element={<StaffLogin />} />
      <Route element={<StaffLayout />}>
        <Route index element={<QueuePage />} />
        <Route path="kerkesa/:id" element={<StaffRequestPage />} />
        <Route path="karta" element={<IdReviewsPage />} />
        <Route path="regjistri" element={<AuditPage />} />
        <Route path="punonjesit" element={<MembersPage />} />
        <Route path="fjalekalimi" element={<PasswordPage />} />
        <Route path="*" element={<Navigate to="/staf" replace />} />
      </Route>
    </Routes>
  );
}
