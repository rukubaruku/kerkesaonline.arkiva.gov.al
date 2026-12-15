import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { registerSchema, type RegisterInput } from '@arkiva/shared';
import { Alert, Button, Field, Input, PasswordInput, PasswordStrength } from '../../components/form';
import { PrivacyDialog } from '../../components/privacy-dialog';
import { CardPhoto } from './card-fields';
import { ApiError, api, setMe } from '../../lib/api';

/** Formaton numrin ndërsa shkruhet: 69 123 4567 */
const formatPhoneTyping = (raw: string) => {
  let d = raw.replace(/\D/g, '');
  if (d.startsWith('355')) d = d.slice(3);
  if (d.startsWith('0')) d = d.slice(1);
  d = d.slice(0, 9);
  return [d.slice(0, 2), d.slice(2, 5), d.slice(5)].filter(Boolean).join(' ');
};

export function StepAccount({
  defaults,
  hasCard,
  onSaved,
  total,
}: {
  defaults?: Partial<RegisterInput>;
  /** Karta është ngarkuar më parë (qytetari po ndryshon të dhënat para konfirmimit të email-it) */
  hasCard?: boolean;
  onSaved: () => void;
  total: number;
}) {
  const privacyRef = useRef<HTMLDialogElement>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [front, setFront] = useState<File | null>(null);
  const [frontError, setFrontError] = useState<string | undefined>();
  const missingFront = () => (front || hasCard ? undefined : 'Fotoja e kartës së identitetit nuk mund të mungojë');
  const {
    register,
    handleSubmit,
    watch,
    setError,
    setValue,
    formState: { errors, isSubmitting, isSubmitted, touchedFields, dirtyFields },
  } = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    mode: 'onTouched',
    defaultValues: {
      firstName: '',
      fatherName: '',
      lastName: '',
      email: '',
      password: '',
      confirmPassword: '',
      documentNumber: '',
      ...defaults,
      phone: formatPhoneTyping(defaults?.phone ?? ''),
    },
  });

  const password = watch('password') ?? '';

  // Gabimi i fotos shfaqet bashkë me gabimet e fushave
  const onSubmit = handleSubmit(
    async (data) => {
      const missing = missingFront();
      if (missing) return setFrontError(missing);
      setFormError(null);
      const form = new FormData();
      Object.entries(data).forEach(([k, v]) => form.append(k, String(v)));
      if (front) form.append('front', front);
      try {
        setMe(await api.register(form));
        onSaved();
      } catch (e) {
        if (e instanceof ApiError) {
          const { front: fe, ...rest } = e.fieldErrors;
          if (fe) setFrontError(fe);
          const entries = Object.entries(rest);
          entries.forEach(([k, msg]) => setError(k as keyof RegisterInput, { message: msg }, { shouldFocus: true }));
          if (!fe && !entries.length) setFormError(e.message);
        } else setFormError('Ndodhi një gabim. Provoni përsëri pas pak.');
      }
    },
    () => setFrontError(missingFront()),
  );

  // Shenja e gjelbër shfaqet vetëm pasi fusha është prekur dhe është e saktë
  const ok = (name: keyof RegisterInput) => !!touchedFields[name] && !!dirtyFields[name] && !errors[name];

  return (
    <form onSubmit={onSubmit} noValidate className="enter">
      <div className="panel__body">
        <div className="step-head">
          <div>
            <h2 className="panel__title">Të dhënat dhe karta e identitetit</h2>
            <p className="panel__desc">Shkruajini ashtu siç janë në kartën e identitetit.</p>
          </div>
          <span className="step-head__count">1 / {total}</span>
        </div>

        {formError && (
          <div style={{ marginBottom: 20 }}>
            <Alert tone="error" icon={<AlertCircle size={18} />} title={formError} />
          </div>
        )}

        <div className="grid grid--3">
          <Field label="Emri" error={errors.firstName?.message}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                invalid={invalid}
                valid={ok('firstName')}
                autoComplete="given-name"
                {...register('firstName')}
              />
            )}
          </Field>
          <Field label="Atësia" error={errors.fatherName?.message}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                invalid={invalid}
                valid={ok('fatherName')}
                autoComplete="off"
                {...register('fatherName')}
              />
            )}
          </Field>
          <Field label="Mbiemri" error={errors.lastName?.message}>
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                aria-describedby={describedBy}
                invalid={invalid}
                valid={ok('lastName')}
                autoComplete="family-name"
                {...register('lastName')}
              />
            )}
          </Field>
        </div>

        <h3 className="section-label">Kontakti</h3>
        <div className="grid grid--2">
          <Field
            label="Email"
            error={errors.email?.message}
            hint="Këtu do t'ju vijë kodi i konfirmimit dhe përgjigjet."
          >
            {({ id, describedBy, invalid }) => (
              <Input
                id={id}
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="emri@shembull.com"
                aria-describedby={describedBy}
                invalid={invalid}
                valid={ok('email')}
                {...register('email')}
              />
            )}
          </Field>
          <Field
            label="Celulari"
            error={errors.phone?.message}
            hint="Për njoftimet me SMS kur kërkesa ndryshon status."
          >
            {({ id, describedBy, invalid }) => {
              const reg = register('phone');
              return (
                <Input
                  id={id}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  prefix="+355"
                  placeholder="69 123 4567"
                  aria-describedby={describedBy}
                  invalid={invalid}
                  valid={ok('phone')}
                  {...reg}
                  onChange={(e) =>
                    setValue('phone', formatPhoneTyping(e.target.value), {
                      shouldDirty: true,
                      shouldValidate: !!touchedFields.phone || isSubmitted,
                    })
                  }
                />
              );
            }}
          </Field>
        </div>

        <h3 className="section-label">Karta e identitetit</h3>
        {hasCard && !front && (
          <p className="panel__desc" style={{ marginBottom: 12 }}>
            Fotoja e kartës është ngarkuar. Ngarkoni një të re vetëm nëse doni ta zëvendësoni.
          </p>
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
            hint="Numri i kartës, p.sh. AA1234567"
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
                valid={ok('documentNumber')}
                {...register('documentNumber')}
              />
            )}
          </Field>
        </CardPhoto>

        <h3 className="section-label">Fjalëkalimi</h3>
        <div className="grid grid--2">
          <Field label="Fjalëkalimi" error={errors.password?.message} after={<PasswordStrength value={password} />}>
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
          <Field label="Përsëritni fjalëkalimin" error={errors.confirmPassword?.message}>
            {({ id, describedBy, invalid }) => (
              <PasswordInput
                id={id}
                autoComplete="new-password"
                aria-describedby={describedBy}
                invalid={invalid}
                valid={ok('confirmPassword')}
                {...register('confirmPassword')}
              />
            )}
          </Field>
        </div>

        <div style={{ marginTop: 28 }}>
          <label className="check" data-invalid={!!errors.acceptPrivacy || undefined}>
            <input type="checkbox" {...register('acceptPrivacy')} aria-invalid={!!errors.acceptPrivacy || undefined} />
            <span>
              Kam lexuar{' '}
              <button type="button" className="linklike" onClick={() => privacyRef.current?.showModal()}>
                njoftimin për privatësinë
              </button>{' '}
              dhe pranoj që të dhënat e mia të përdoren për shqyrtimin e kërkesave.
            </span>
          </label>
          {errors.acceptPrivacy && (
            <p className="field__error" role="alert" style={{ marginLeft: 32 }}>
              <AlertCircle size={14} aria-hidden />
              {errors.acceptPrivacy.message}
            </p>
          )}
        </div>
      </div>

      <div className="panel__footer">
        <span style={{ fontSize: 14, color: 'var(--muted)' }}>
          Keni llogari? <Link to="/hyrje">Hyni</Link>
        </span>
        <Button type="submit" loading={isSubmitting}>
          Vazhdo
        </Button>
      </div>

      <PrivacyDialog ref={privacyRef} />
    </form>
  );
}
