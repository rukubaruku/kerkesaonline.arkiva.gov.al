import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, Navigate } from 'react-router-dom';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  IdCard,
  KeyRound,
  Mail,
  MailCheck,
  Smartphone,
  UserRound,
} from 'lucide-react';
import {
  EMAIL_CODE_LENGTH,
  EMAIL_CODE_TTL_MINUTES,
  formatMobile,
  idDetailsSchema,
  profileEmailSchema,
  profilePasswordSchema,
  profilePhoneSchema,
  type IdDetailsInput,
  type MeResponse,
  type ProfileEmailInput,
  type ProfilePasswordInput,
  type ProfilePhoneInput,
} from '@arkiva/shared';
import { Alert, Button, Field, Input, PasswordInput, PasswordStrength } from '../components/form';
import { OtpInput } from '../components/otp-input';
import { PageSkeleton } from '../components/loading';
import { ApiError, api, setMe, useMe } from '../lib/api';
import { CardPhoto } from './register/card-fields';
import '../styles/register.css';
import '../styles/profile.css';

/** Formaton numrin ndërsa shkruhet: 69 123 4567 */
const formatPhoneTyping = (raw: string) => {
  let d = raw.replace(/\D/g, '');
  if (d.startsWith('355')) d = d.slice(3);
  if (d.startsWith('0')) d = d.slice(1);
  d = d.slice(0, 9);
  return [d.slice(0, 2), d.slice(2, 5), d.slice(5)].filter(Boolean).join(' ');
};

/** Gabimet e serverit shkojnë te fushat; të tjerat dalin si mesazh i përgjithshëm */
function applyErrors<T extends Record<string, unknown>>(
  e: unknown,
  setError: (k: keyof T & string, v: { message: string }) => void,
  setFormError: (m: string) => void,
) {
  if (e instanceof ApiError) {
    const entries = Object.entries(e.fieldErrors);
    entries.forEach(([k, msg]) => setError(k as keyof T & string, { message: msg }));
    if (!entries.length) setFormError(e.message);
  } else setFormError('Ndodhi një gabim. Provoni përsëri.');
}

/** Një rresht i profilit: vlera aktuale dhe butoni "Ndrysho" që hap formularin */
function Row({
  icon,
  title,
  value,
  open,
  onOpen,
  action = 'Ndrysho',
  children,
}: {
  icon: ReactNode;
  title: string;
  value: ReactNode;
  open: boolean;
  onOpen: () => void;
  action?: string;
  children?: ReactNode;
}) {
  return (
    <section className="profile-row" data-open={open || undefined}>
      <div className="profile-row__head">
        <span className="profile-row__icon" aria-hidden>
          {icon}
        </span>
        <div className="profile-row__text">
          <h2 className="profile-row__title">{title}</h2>
          <div className="profile-row__value">{value}</div>
        </div>
        {!open && (
          <Button size="sm" variant="secondary" onClick={onOpen}>
            {action}
          </Button>
        )}
      </div>
      {open && <div className="profile-row__body enter">{children}</div>}
    </section>
  );
}

function Actions({ onCancel, busy, label }: { onCancel: () => void; busy: boolean; label: string }) {
  return (
    <div className="profile-row__actions">
      <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
        Anulo
      </Button>
      <Button type="submit" size="sm" loading={busy}>
        {label}
      </Button>
    </div>
  );
}

type Section = 'email' | 'phone' | 'password' | 'card' | null;

export function ProfilePage() {
  const { data: me, isLoading } = useMe();
  const [open, setOpen] = useState<Section>(null);
  const [done, setDone] = useState<string | null>(null);

  if (isLoading) return <PageSkeleton kind="account" />;
  if (!me) return <Navigate to="/hyrje" replace />;
  if (!me.emailVerified) return <Navigate to="/regjistrim" replace />;

  const finish = (msg: string) => {
    setOpen(null);
    setDone(msg);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const toggle = (s: Section) => {
    setDone(null);
    setOpen(s);
  };
  // Ndryshimi i email-it në pritje mbetet i hapur derisa të konfirmohet ose anulohet
  const emailOpen = open === 'email' || !!me.pendingEmail;

  return (
    <div className="page">
      <div className="page__head">
        <Link to="/llogaria" className="back-link">
          <ArrowLeft size={16} aria-hidden /> Llogaria
        </Link>
        <h1 className="page__title">Profili im</h1>
        <p className="page__lead">Ndryshoni email-in, numrin e celularit, fjalëkalimin ose kartën e identitetit.</p>
      </div>

      <div className="profile">
        {done && (
          <div style={{ marginBottom: 16 }}>
            <Alert tone="ok" icon={<CheckCircle2 size={18} />} title={done} />
          </div>
        )}

        <div className="panel profile__list">
          <section className="profile-row">
            <div className="profile-row__head">
              <span className="profile-row__icon" aria-hidden>
                <UserRound size={18} />
              </span>
              <div className="profile-row__text">
                <h2 className="profile-row__title">Emri</h2>
                <div className="profile-row__value">
                  {me.firstName} {me.fatherName} {me.lastName}
                </div>
                <p className="profile-row__note">Sipas kartës së identitetit. Për ta ndryshuar, na kontaktoni.</p>
              </div>
            </div>
          </section>

          <Row icon={<Mail size={18} />} title="Email" value={me.email} open={emailOpen} onOpen={() => toggle('email')}>
            {me.pendingEmail ? (
              <EmailCode me={me} onDone={() => finish('Email-i u ndryshua.')} />
            ) : (
              <EmailForm onCancel={() => setOpen(null)} />
            )}
          </Row>

          <Row
            icon={<Smartphone size={18} />}
            title="Celulari"
            value={formatMobile(me.phone)}
            open={open === 'phone'}
            onOpen={() => toggle('phone')}
          >
            <PhoneForm me={me} onCancel={() => setOpen(null)} onDone={() => finish('Numri i celularit u ndryshua.')} />
          </Row>

          <Row
            icon={<KeyRound size={18} />}
            title="Fjalëkalimi"
            value="••••••••"
            open={open === 'password'}
            onOpen={() => toggle('password')}
          >
            <PasswordForm onCancel={() => setOpen(null)} onDone={() => finish('Fjalëkalimi u ndryshua.')} />
          </Row>

          {me.idCheckRequired && (
            <Row
              icon={<IdCard size={18} />}
              title="Karta e identitetit"
              value={<CardStatus me={me} />}
              open={open === 'card'}
              onOpen={() => toggle('card')}
              action="Ngarko kartën e re"
            >
              <CardForm
                onCancel={() => setOpen(null)}
                onDone={() => finish('Karta e re u dërgua për verifikim te Informacioni.')}
              />
            </Row>
          )}
        </div>
      </div>
    </div>
  );
}

function CardStatus({ me }: { me: MeResponse }) {
  if (me.idStatus === 'E_VERIFIKUAR')
    return (
      <span className="profile-status" data-tone="ok">
        <CheckCircle2 size={15} aria-hidden /> E verifikuar
        {me.idDocumentNumber && <span className="mono"> · {me.idDocumentNumber}</span>}
      </span>
    );
  if (me.idStatus === 'PER_KONTROLL_MANUAL')
    return (
      <span className="profile-status" data-tone="warn">
        <Clock size={15} aria-hidden /> Në verifikim nga Informacioni
      </span>
    );
  return (
    <span className="profile-status" data-tone="warn">
      <AlertTriangle size={15} aria-hidden /> E paverifikuar
    </span>
  );
}

/* ───────── Email-i ───────── */

function EmailForm({ onCancel }: { onCancel: () => void }) {
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ProfileEmailInput>({
    resolver: zodResolver(profileEmailSchema),
    mode: 'onTouched',
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = handleSubmit(async (data) => {
    setFormError(null);
    try {
      setMe(await api.changeEmail(data));
    } catch (e) {
      applyErrors<ProfileEmailInput>(e, setError, setFormError);
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      <p className="profile-row__note" style={{ marginBottom: 16 }}>
        Do t'ju dërgojmë një kod me {EMAIL_CODE_LENGTH} shifra te email-i i ri. Email-i ndryshon pasi të shkruani kodin.
      </p>
      {formError && (
        <div style={{ marginBottom: 16 }}>
          <Alert tone="error" icon={<AlertCircle size={18} />} title={formError} />
        </div>
      )}
      <div className="grid grid--2">
        <Field label="Email-i i ri" error={errors.email?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="email"
              inputMode="email"
              autoComplete="email"
              placeholder="emri@shembull.com"
              aria-describedby={describedBy}
              invalid={invalid}
              {...register('email')}
            />
          )}
        </Field>
        <Field label="Fjalëkalimi aktual" error={errors.password?.message}>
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
      </div>
      <Actions onCancel={onCancel} busy={isSubmitting} label="Dërgo kodin" />
    </form>
  );
}

function EmailCode({ me, onDone }: { me: MeResponse; onDone: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (value = code) => {
    if (value.length !== EMAIL_CODE_LENGTH || busy) return;
    setBusy(true);
    setError(null);
    try {
      setMe(await api.confirmEmail(value));
      onDone();
    } catch (e) {
      setError(e instanceof ApiError ? (e.fieldErrors.code ?? e.message) : 'Ndodhi një gabim. Provoni përsëri.');
      setShake(true);
      setTimeout(() => setShake(false), 400);
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  const cancel = async () => {
    setBusy(true);
    try {
      setMe(await api.cancelEmailChange());
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      noValidate
    >
      <div className="sent-to">
        <span className="sent-to__icon" aria-hidden>
          <MailCheck size={20} />
        </span>
        <div style={{ minWidth: 0 }}>
          <p style={{ fontSize: 13.5, color: 'var(--muted)' }}>Kodi u dërgua te</p>
          <p className="sent-to__email">{me.pendingEmail}</p>
        </div>
      </div>
      <label style={{ fontSize: 14, fontWeight: 500 }}>Kodi i konfirmimit</label>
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
        describedBy={error ? 'email-otp-error' : 'email-otp-hint'}
      />
      {error ? (
        <p className="field__error" id="email-otp-error" role="alert">
          <AlertCircle size={14} aria-hidden />
          {error}
        </p>
      ) : (
        <p className="field__hint" id="email-otp-hint">
          Kodi vlen {EMAIL_CODE_TTL_MINUTES} minuta. Nëse nuk e gjeni, kontrolloni edhe dosjen Spam.
        </p>
      )}
      <div className="profile-row__actions">
        <Button type="button" variant="ghost" size="sm" onClick={cancel} disabled={busy}>
          Anulo ndryshimin
        </Button>
        <Button type="submit" size="sm" loading={busy} disabled={code.length !== EMAIL_CODE_LENGTH}>
          Konfirmo
        </Button>
      </div>
    </form>
  );
}

/* ───────── Celulari ───────── */

function PhoneForm({ me, onCancel, onDone }: { me: MeResponse; onCancel: () => void; onDone: () => void }) {
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    setValue,
    formState: { errors, isSubmitting, isSubmitted },
  } = useForm<ProfilePhoneInput>({
    resolver: zodResolver(profilePhoneSchema),
    defaultValues: { phone: formatPhoneTyping(me.phone) },
  });

  const onSubmit = handleSubmit(async (data) => {
    setFormError(null);
    try {
      setMe(await api.changePhone(data));
      onDone();
    } catch (e) {
      applyErrors<ProfilePhoneInput>(e, setError, setFormError);
    }
  });

  const reg = register('phone');
  return (
    <form onSubmit={onSubmit} noValidate>
      {formError && (
        <div style={{ marginBottom: 16 }}>
          <Alert tone="error" icon={<AlertCircle size={18} />} title={formError} />
        </div>
      )}
      <div className="grid grid--2">
        <Field
          label="Numri i ri i celularit"
          error={errors.phone?.message}
          hint="Për njoftimet me SMS kur kërkesa ndryshon status."
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="tel"
              inputMode="tel"
              autoComplete="tel-national"
              prefix="+355"
              placeholder="69 123 4567"
              aria-describedby={describedBy}
              invalid={invalid}
              autoFocus
              {...reg}
              onChange={(e) =>
                setValue('phone', formatPhoneTyping(e.target.value), { shouldDirty: true, shouldValidate: isSubmitted })
              }
            />
          )}
        </Field>
      </div>
      <Actions onCancel={onCancel} busy={isSubmitting} label="Ruaj" />
    </form>
  );
}

/* ───────── Fjalëkalimi ───────── */

function PasswordForm({ onCancel, onDone }: { onCancel: () => void; onDone: () => void }) {
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<ProfilePasswordInput>({
    resolver: zodResolver(profilePasswordSchema),
    mode: 'onTouched',
    defaultValues: { currentPassword: '', password: '', confirmPassword: '' },
  });

  const onSubmit = handleSubmit(async (data) => {
    setFormError(null);
    try {
      setMe(await api.changePassword(data));
      onDone();
    } catch (e) {
      applyErrors<ProfilePasswordInput>(e, setError, setFormError);
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate>
      {formError && (
        <div style={{ marginBottom: 16 }}>
          <Alert tone="error" icon={<AlertCircle size={18} />} title={formError} />
        </div>
      )}
      <div className="grid grid--2">
        <Field label="Fjalëkalimi aktual" error={errors.currentPassword?.message}>
          {({ id, describedBy, invalid }) => (
            <PasswordInput
              id={id}
              autoComplete="current-password"
              aria-describedby={describedBy}
              invalid={invalid}
              {...register('currentPassword')}
            />
          )}
        </Field>
        <span className="hide-sm" />
        <Field
          label="Fjalëkalimi i ri"
          error={errors.password?.message}
          after={<PasswordStrength value={watch('password') ?? ''} />}
        >
          {({ id, describedBy, invalid }) => (
            <PasswordInput
              id={id}
              autoComplete="new-password"
              aria-describedby={describedBy}
              invalid={invalid}
              {...register('password')}
            />
          )}
        </Field>
        <Field label="Përsëritni fjalëkalimin e ri" error={errors.confirmPassword?.message}>
          {({ id, describedBy, invalid }) => (
            <PasswordInput
              id={id}
              autoComplete="new-password"
              aria-describedby={describedBy}
              invalid={invalid}
              {...register('confirmPassword')}
            />
          )}
        </Field>
      </div>
      <Actions onCancel={onCancel} busy={isSubmitting} label="Ndrysho fjalëkalimin" />
    </form>
  );
}

/* ───────── Karta e identitetit ───────── */

function CardForm({ onCancel, onDone }: { onCancel: () => void; onDone: () => void }) {
  const [front, setFront] = useState<File | null>(null);
  const [frontError, setFrontError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<IdDetailsInput>({
    resolver: zodResolver(idDetailsSchema),
    mode: 'onTouched',
    defaultValues: { documentNumber: '' },
  });

  const missing = () => (front ? undefined : 'Fotoja e kartës së identitetit nuk mund të mungojë');

  const onSubmit = handleSubmit(
    async (data) => {
      const m = missing();
      if (m) return setFrontError(m);
      setFormError(null);
      const form = new FormData();
      form.append('documentNumber', data.documentNumber);
      form.append('front', front!);
      try {
        await api.submitId(form);
        setMe(await api.me());
        onDone();
      } catch (e) {
        if (e instanceof ApiError) {
          const { front: fe, ...rest } = e.fieldErrors;
          if (fe) setFrontError(fe);
          Object.entries(rest).forEach(([k, msg]) => setError(k as keyof IdDetailsInput, { message: msg }));
          if (!fe && !Object.keys(rest).length) setFormError(e.message);
        } else setFormError('Ndodhi një gabim. Provoni përsëri.');
      }
    },
    () => setFrontError(missing()),
  );

  return (
    <form onSubmit={onSubmit} noValidate>
      <div style={{ marginBottom: 18 }}>
        <Alert tone="info" icon={<Clock size={18} />} title="Karta e re verifikohet nga Informacioni">
          Ngarkojeni kur karta e vjetër ka skaduar ose është zëvendësuar. Gjatë verifikimit nuk mund të filloni kërkesa
          të reja; kërkesat që keni dërguar vazhdojnë normalisht.
        </Alert>
      </div>
      {formError && (
        <div style={{ marginBottom: 16 }}>
          <Alert tone="error" icon={<AlertCircle size={18} />} title={formError} />
        </div>
      )}
      <CardPhoto
        file={front}
        onChange={(f) => {
          setFront(f);
          if (f) setFrontError(undefined);
        }}
        error={frontError}
        onError={setFrontError}
      >
        <Field
          label="Numri i dokumentit"
          error={errors.documentNumber?.message}
          hint="Numri i kartës së re, p.sh. AA1234567"
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              mono
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="AA1234567"
              aria-describedby={describedBy}
              invalid={invalid}
              {...register('documentNumber')}
            />
          )}
        </Field>
      </CardPhoto>
      <Actions onCancel={onCancel} busy={isSubmitting} label="Dërgo për verifikim" />
    </form>
  );
}
