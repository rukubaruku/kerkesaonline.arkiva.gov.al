import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight } from 'lucide-react';
import { registerSchema, type RegisterInput } from '@arkiva/shared';
import { Alert, Button, Field, Input, PasswordInput, PasswordStrength } from '../../components/form';
import { PrivacyDialog } from '../../components/privacy-dialog';
import { ApiError, api, setMe } from '../../lib/api';

/** Formaton numrin ndërsa shkruhet: 69 123 4567 */
const formatPhoneTyping = (raw: string) => {
  let d = raw.replace(/\D/g, '');
  if (d.startsWith('355')) d = d.slice(3);
  if (d.startsWith('0')) d = d.slice(1);
  d = d.slice(0, 9);
  return [d.slice(0, 2), d.slice(2, 5), d.slice(5)].filter(Boolean).join(' ');
};

export function StepAccount({ defaults, onSaved }: { defaults?: Partial<RegisterInput>; onSaved: () => void }) {
  const privacyRef = useRef<HTMLDialogElement>(null);
  const [formError, setFormError] = useState<string | null>(null);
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
      ...defaults,
      phone: formatPhoneTyping(defaults?.phone ?? ''),
    },
  });

  const password = watch('password') ?? '';

  const onSubmit = handleSubmit(async (data) => {
    setFormError(null);
    try {
      setMe(await api.register(data));
      onSaved();
    } catch (e) {
      if (e instanceof ApiError) {
        const entries = Object.entries(e.fieldErrors);
        entries.forEach(([k, msg]) => setError(k as keyof RegisterInput, { message: msg }, { shouldFocus: true }));
        if (!entries.length) setFormError(e.message);
      } else setFormError('Ndodhi një gabim. Provoni përsëri pas pak.');
    }
  });

  // Shenja e gjelbër shfaqet vetëm pasi fusha është prekur dhe është e saktë
  const ok = (name: keyof RegisterInput) => !!touchedFields[name] && !!dirtyFields[name] && !errors[name];

  return (
    <form onSubmit={onSubmit} noValidate className="enter">
      <div className="panel__body">
        <div className="step-head">
          <div>
            <h2 className="panel__title">Të dhënat e llogarisë</h2>
            <p className="panel__desc">Shkruajini ashtu siç janë në kartën e identitetit.</p>
          </div>
          <span className="step-head__count">1 / 3</span>
        </div>

        {formError && (
          <div style={{ marginBottom: 20 }}>
            <Alert tone="error" icon={<AlertCircle size={18} />} title={formError} />
          </div>
        )}

        <div className="grid grid--3">
          <Field label="Emri" error={errors.firstName?.message}>
            {({ id, describedBy, invalid }) => (
              <Input id={id} aria-describedby={describedBy} invalid={invalid} valid={ok('firstName')} autoComplete="given-name" {...register('firstName')} />
            )}
          </Field>
          <Field label="Atësia" error={errors.fatherName?.message}>
            {({ id, describedBy, invalid }) => (
              <Input id={id} aria-describedby={describedBy} invalid={invalid} valid={ok('fatherName')} autoComplete="off" {...register('fatherName')} />
            )}
          </Field>
          <Field label="Mbiemri" error={errors.lastName?.message}>
            {({ id, describedBy, invalid }) => (
              <Input id={id} aria-describedby={describedBy} invalid={invalid} valid={ok('lastName')} autoComplete="family-name" {...register('lastName')} />
            )}
          </Field>
        </div>

        <h3 className="section-label">Kontakti</h3>
        <div className="grid grid--2">
          <Field label="Email" error={errors.email?.message} hint="Këtu do t'ju vijë kodi i konfirmimit dhe përgjigjet.">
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
          <Field label="Celulari" error={errors.phone?.message} hint="Për njoftimet me SMS kur kërkesa ndryshon status.">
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

        <h3 className="section-label">Fjalëkalimi</h3>
        <div className="grid grid--2">
          <Field label="Fjalëkalimi" error={errors.password?.message} after={<PasswordStrength value={password} />}>
            {({ id, describedBy, invalid }) => (
              <PasswordInput id={id} autoComplete="new-password" aria-describedby={describedBy} invalid={invalid} {...register('password')} />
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
          {!isSubmitting && <ArrowRight size={17} aria-hidden />}
        </Button>
      </div>

      <PrivacyDialog ref={privacyRef} />
    </form>
  );
}
