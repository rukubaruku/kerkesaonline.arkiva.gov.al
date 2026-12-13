import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, NavLink, Navigate, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, Bell, CheckCircle2, LogOut, X } from 'lucide-react';
import {
  EMAIL_CODE_LENGTH,
  STAFF_CODE_TTL_MINUTES,
  can,
  isLoginChallenge,
  staffLoginSchema,
  staffRoleLabels,
  type StaffLoginChallenge,
  type StaffLoginInput,
  type StaffMe,
  type StaffNotificationItem,
} from '@arkiva/shared';
import { Alert, Button, Field, Input, PasswordInput } from '../../components/form';
import { ApiError, queryClient } from '../../lib/api';
import { LangToggle, Logo, ThemeToggle } from '../../components/brand';
import { OtpInput } from '../../components/otp-input';
import { PageSkeleton } from '../../components/loading';
import { errorText, setStaffMe, staffApi, useStaffMe } from '../../lib/staff-api';
import { QueuePage } from './queue-page';
import { StaffRequestPage } from './request-detail';
import { IdReviewsPage } from './id-reviews';
import { AuditPage } from './audit-page';
import { MembersPage } from './members-page';
import { TranslationsPage } from './translations-page';
import { PasswordPage } from './password-page';
import { StaffHelpPage } from './help-page';
import { formatDateTime } from '../request/format';

/** Njoftimet e punonjësit: p.sh. përgjegjësi e ktheu përgjigjen, qytetari ridërgoi kërkesën */
function NotificationBell({ unread }: { unread: number }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const list = useQuery({
    queryKey: ['staff-notifications'],
    queryFn: staffApi.notifications,
    enabled: open,
    staleTime: 0,
  });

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
            <p className="bell__empty">
              <span className="spinner spinner--xs" aria-hidden /> Duke u hapur…
            </p>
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

/** Kur numri i njoftimeve rritet, njoftimi i ri shfaqet për pak sekonda në cep të ekranit */
function NotificationToast({ unread }: { unread: number }) {
  const prev = useRef<number | null>(null);
  const navigate = useNavigate();
  const [toast, setToast] = useState<StaffNotificationItem | null>(null);

  useEffect(() => {
    const before = prev.current;
    prev.current = unread;
    if (before === null || unread <= before) return;
    // Diçka ndryshoi: radhët dhe kërkesa e hapur rifreskohen pa rifreskuar faqen
    queryClient.invalidateQueries({ queryKey: ['staff-queue'] });
    queryClient.invalidateQueries({ queryKey: ['staff-request'] });
    let alive = true;
    staffApi
      .notifications()
      .then((list) => {
        queryClient.setQueryData(['staff-notifications'], list);
        const latest = list.find((n) => !n.readAt);
        if (alive && latest) setToast(latest);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [unread]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(t);
  }, [toast]);

  if (!toast) return null;
  return (
    <div className="toast" role="status" key={toast.id}>
      <span className="toast__icon" aria-hidden>
        <Bell size={16} />
      </span>
      <button
        type="button"
        className="toast__body"
        onClick={async () => {
          setToast(null);
          await staffApi.readNotification(toast.id).catch(() => undefined);
          queryClient.invalidateQueries({ queryKey: ['staff-me'] });
          queryClient.invalidateQueries({ queryKey: ['staff-notifications'] });
          if (toast.requestId) navigate(`/staf/kerkesa/${toast.requestId}`);
        }}
      >
        <strong>Njoftim i ri</strong>
        <span>{toast.text}</span>
      </button>
      <button type="button" className="toast__close" onClick={() => setToast(null)} aria-label="Mbyll">
        <X size={15} />
      </button>
    </div>
  );
}

function StaffLayout() {
  const { data: me, isLoading } = useStaffMe();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  if (isLoading) return <PageSkeleton kind="staff" />;
  if (!me) return <Navigate to="/staf/hyrje" replace />;
  // Me fjalëkalim të përkohshëm, punonjësi sheh vetëm faqen e fjalëkalimit
  const pending = me.mustChangePassword;
  if (pending && pathname !== '/staf/fjalekalimi') return <Navigate to="/staf/fjalekalimi" replace />;

  const logout = async () => {
    await staffApi.logout().catch(() => undefined);
    setStaffMe(null);
    queryClient.removeQueries({
      predicate: (q) => String(q.queryKey[0]).startsWith('staff-') && q.queryKey[0] !== 'staff-me',
    });
    navigate('/staf/hyrje');
  };

  return (
    <div className="staff">
      <header className="staff-header">
        <div className="staff-header__inner">
          <Link to="/staf" className="brand brand--staff" aria-label="Paneli i punonjësit">
            <Logo onDark />
            <span className="brand__text">
              <span className="brand__name">Arkiva Online</span>
              <span className="brand__sub">Paneli i punonjësit</span>
            </span>
          </Link>
          {pending ? (
            <span className="staff-nav" />
          ) : (
            <nav className="staff-nav" aria-label="Paneli">
              <NavLink to="/staf" end>
                Kërkesat
              </NavLink>
              {can(me.roles, 'payment') && me.idCheck && (
                <NavLink to="/staf/karta">
                  Verifikimi i profilit
                  {me.pendingIdReviews > 0 && <span className="count">{me.pendingIdReviews}</span>}
                </NavLink>
              )}
              {me.roles.includes('ADMIN') && (
                <>
                  <NavLink to="/staf/punonjesit">Punonjësit</NavLink>
                  <NavLink to="/staf/auditimi">Auditimi</NavLink>
                  <NavLink to="/staf/perkthime">Përkthime</NavLink>
                </>
              )}
              <NavLink to="/staf/ndihme">Ndihmë</NavLink>
            </nav>
          )}
          <div className="header-actions">
            <LangToggle onDark />
            <ThemeToggle className="bell__btn" />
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
        <div className="route-enter" key={pathname}>
          <Outlet />
        </div>
      </main>
      {!pending && <NotificationToast unread={me.unreadNotifications} />}
    </div>
  );
}

function StaffLogin() {
  const { data: me } = useStaffMe();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [challenge, setChallenge] = useState<StaffLoginChallenge | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<StaffLoginInput>({ resolver: zodResolver(staffLoginSchema) });

  if (me) return <Navigate to="/staf" replace />;

  const enter = (m: StaffMe) => {
    setStaffMe(m);
    navigate(m.mustChangePassword ? '/staf/fjalekalimi' : '/staf');
  };

  const onSubmit = handleSubmit(async (data) => {
    setError(null);
    try {
      const r = await staffApi.login(data);
      if (isLoginChallenge(r)) setChallenge(r);
      else enter(r);
    } catch (e) {
      setError(errorText(e));
    }
  });

  return (
    <div className="staff staff--login">
      <aside className="auth-aside" aria-hidden>
        <div className="auth-aside__seal">
          <Logo onDark />
        </div>
        <div className="auth-aside__body">
          <p className="auth-aside__eyebrow">Drejtoria e Përgjithshme e Arkivave</p>
          <p className="auth-aside__title">Arkiva Online</p>
          <p className="auth-aside__text">
            Kërkesat për të dhëna biografike dhe pronësore, nga dorëzimi deri te përgjigjja e vulosur.
          </p>
        </div>
        <dl className="auth-aside__facts">
          <div>
            <dt>Hyrja</dt>
            <dd>Fjalëkalim dhe kod në email</dd>
          </div>
          <div>
            <dt>Veprimet</dt>
            <dd>Regjistrohen në auditim</dd>
          </div>
        </dl>
      </aside>
      <div className="staff-login__top">
        <LangToggle />
        <ThemeToggle />
      </div>
      <div className="staff-login">
        <div className="staff-login__brand">
          <Logo />
          <div>
            <p className="brand__name">Drejtoria e Përgjithshme e Arkivave</p>
            <p className="brand__sub">Arkiva Online · Paneli i punonjësit</p>
          </div>
        </div>
        {challenge ? (
          <LoginCode
            challenge={challenge}
            onResent={setChallenge}
            onDone={enter}
            onRestart={(msg) => {
              setChallenge(null);
              setError(msg);
            }}
          />
        ) : (
          <form className="panel" onSubmit={onSubmit} noValidate>
            <div className="panel__body staff-login__body">
              <div>
                <h1 className="panel__title">Menaxhimi i kërkesave</h1>
                <p className="panel__desc">Platforma e menaxhimit të kërkesave për të dhëna pronësore dhe biografike</p>
              </div>
              {error && <Alert tone="error" icon={<AlertCircle size={18} />} title={error} />}
              <Field label="Email-i" error={errors.email?.message}>
                {({ id, describedBy, invalid }) => (
                  <Input
                    id={id}
                    type="email"
                    autoComplete="username"
                    aria-describedby={describedBy}
                    invalid={invalid}
                    {...register('email')}
                  />
                )}
              </Field>
              <Field label="Fjalëkalimi" error={errors.password?.message}>
                {({ id, describedBy, invalid }) => (
                  <PasswordInput
                    id={id}
                    autoComplete="current-password"
                    aria-describedby={describedBy}
                    invalid={invalid}
                    {...register('password')}
                  />
                )}
              </Field>
              <Button type="submit" block loading={isSubmitting}>
                Vazhdo
              </Button>
            </div>
          </form>
        )}
        <p className="staff-login__note">Vetëm për punonjësit e DPA-së. Çdo hyrje dhe veprim regjistrohet.</p>
      </div>
    </div>
  );
}

/** Hapi i dytë i hyrjes: kodi me 6 shifra nga email-i */
function LoginCode({
  challenge,
  onResent,
  onDone,
  onRestart,
}: {
  challenge: StaffLoginChallenge;
  onResent: (c: StaffLoginChallenge) => void;
  onDone: (me: StaffMe) => void;
  onRestart: (message: string) => void;
}) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resent, setResent] = useState(false);
  const wait = useCountdown(challenge.resendAvailableAt);

  const submit = async (value = code) => {
    if (value.length !== EMAIL_CODE_LENGTH || busy) return;
    setBusy(true);
    setError(null);
    try {
      onDone(await staffApi.verifyLogin(value));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return onRestart(e.message);
      setError(e instanceof ApiError ? (e.fieldErrors.code ?? e.message) : errorText(e));
      setShake(true);
      setTimeout(() => setShake(false), 400);
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setError(null);
    try {
      onResent(await staffApi.resendLoginCode());
      setResent(true);
      setCode('');
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return onRestart(e.message);
      setError(errorText(e));
    }
  };

  return (
    <form
      className="panel"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      noValidate
    >
      <div className="panel__body staff-login__body">
        <div>
          <h1 className="panel__title">Kodi i hyrjes</h1>
          <p className="panel__desc">
            E dërguam te <strong>{challenge.sentTo}</strong>. Kodi vlen {STAFF_CODE_TTL_MINUTES} minuta.
          </p>
        </div>
        {resent && !error && (
          <Alert tone="ok" icon={<CheckCircle2 size={18} />} title="U dërgua një kod i ri. I mëparshmi nuk vlen më." />
        )}
        <div>
          <OtpInput
            length={EMAIL_CODE_LENGTH}
            value={code}
            onChange={(v) => {
              setCode(v);
              if (error) setError(null);
            }}
            onComplete={submit}
            invalid={!!error}
            shake={shake}
            disabled={busy}
            describedBy={error ? 'code-error' : undefined}
          />
          {error && (
            <p className="field__error" id="code-error" role="alert">
              <AlertCircle size={14} aria-hidden />
              {error}
            </p>
          )}
        </div>
        <Button type="submit" block loading={busy} disabled={code.length !== EMAIL_CODE_LENGTH}>
          Hyni
        </Button>
        <p className="staff-login__resend">
          {wait > 0 ? (
            <>Kod i ri mund të kërkohet pas {wait} sekondash.</>
          ) : (
            <button type="button" className="linklike" onClick={resend}>
              Dërgo një kod të ri
            </button>
          )}
          <button type="button" className="linklike" onClick={() => onRestart('')}>
            Kthehu te fjalëkalimi
          </button>
        </p>
      </div>
    </form>
  );
}

function useCountdown(until: string) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [until]);
  return Math.max(0, Math.ceil((new Date(until).getTime() - now) / 1000));
}

export function StaffApp() {
  return (
    <Routes>
      <Route path="hyrje" element={<StaffLogin />} />
      <Route element={<StaffLayout />}>
        <Route index element={<QueuePage />} />
        <Route path="kerkesa/:id" element={<StaffRequestPage />} />
        <Route path="karta" element={<IdReviewsPage />} />
        <Route path="auditimi" element={<AuditPage />} />
        <Route path="punonjesit" element={<MembersPage />} />
        <Route path="perkthime" element={<TranslationsPage />} />
        <Route path="fjalekalimi" element={<PasswordPage />} />
        <Route path="ndihme" element={<StaffHelpPage />} />
        <Route path="*" element={<Navigate to="/staf" replace />} />
      </Route>
    </Routes>
  );
}
