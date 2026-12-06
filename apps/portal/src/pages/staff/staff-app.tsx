import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, NavLink, Navigate, Outlet, Route, Routes, useNavigate } from 'react-router-dom';
import { AlertCircle, Archive, LogOut } from 'lucide-react';
import { staffLoginSchema, staffRoleLabels, type StaffLoginInput } from '@arkiva/shared';
import { Alert, Button, Field, Input, PasswordInput } from '../../components/form';
import { queryClient } from '../../lib/api';
import { errorText, setStaffMe, staffApi, useStaffMe } from '../../lib/staff-api';
import { QueuePage } from './queue-page';
import { StaffRequestPage } from './request-detail';
import { IdReviewsPage } from './id-reviews';

function StaffLayout() {
  const { data: me, isLoading } = useStaffMe();
  const navigate = useNavigate();
  if (isLoading) return null;
  if (!me) return <Navigate to="/staf/hyrje" replace />;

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
          <nav className="staff-nav" aria-label="Paneli">
            <NavLink to="/staf" end>
              Kërkesat
            </NavLink>
            <NavLink to="/staf/karta">
              Kartat e identitetit
              {me.pendingIdReviews > 0 && <span className="count">{me.pendingIdReviews}</span>}
            </NavLink>
          </nav>
          <div className="header-actions">
            <span className="staff-user hide-sm">
              {me.firstName} {me.lastName}
              <small>{me.roles.map((r) => staffRoleLabels[r]).join(', ')}</small>
            </span>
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
      setStaffMe(await staffApi.login(data));
      navigate('/staf');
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
        <Route path="*" element={<Navigate to="/staf" replace />} />
      </Route>
    </Routes>
  );
}
