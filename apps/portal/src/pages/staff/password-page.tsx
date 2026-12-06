import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, CheckCircle2, KeyRound } from 'lucide-react';
import { STAFF_PASSWORD_MIN, changePasswordSchema, type ChangePasswordInput } from '@arkiva/shared';
import { Alert, Button, Field, PasswordInput } from '../../components/form';
import { ApiError } from '../../lib/api';
import { errorText, setStaffMe, staffApi, useStaffMe } from '../../lib/staff-api';

/** Fjalëkalimi im; në hyrjen e parë është i detyrueshëm */
export function PasswordPage() {
  const { data: me } = useStaffMe();
  const navigate = useNavigate();
  const first = !!me?.mustChangePassword;
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const {
    register,
    handleSubmit,
    reset,
    setError: setFieldError,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordInput>({ resolver: zodResolver(changePasswordSchema) });

  const onSubmit = handleSubmit(async (data) => {
    setError(null);
    try {
      setStaffMe(await staffApi.changePassword(data));
      reset({ current: '', next: '', repeat: '' });
      if (first) navigate('/staf', { replace: true });
      else setDone(true);
    } catch (e) {
      if (e instanceof ApiError && Object.keys(e.fieldErrors).length) {
        for (const [k, v] of Object.entries(e.fieldErrors)) setFieldError(k as keyof ChangePasswordInput, { message: v });
      } else setError(errorText(e));
    }
  });

  return (
    <div className="staff-page staff-page--narrow">
      <div className="staff-page__head">
        <div>
          <h1 className="page__title">{first ? 'Vendosni fjalëkalimin tuaj' : 'Fjalëkalimi im'}</h1>
          <p className="page__lead">
            {first
              ? 'Hytë me një fjalëkalim të përkohshëm. Zgjidhni një fjalëkalim që e dini vetëm ju, para se të vazhdoni.'
              : 'Pas ndryshimit, sesionet e hapura në pajisje të tjera mbyllen.'}
          </p>
        </div>
      </div>
      <form className="panel" onSubmit={onSubmit} noValidate>
        <div className="panel__body" style={{ display: 'grid', gap: 18 }}>
          {done && <Alert tone="ok" icon={<CheckCircle2 size={18} />} title="Fjalëkalimi u ndryshua." />}
          {error && <Alert tone="error" icon={<AlertCircle size={18} />} title={error} />}
          <Field label={first ? 'Fjalëkalimi i përkohshëm' : 'Fjalëkalimi aktual'} error={errors.current?.message}>
            {(p) => <PasswordInput id={p.id} autoComplete="current-password" aria-describedby={p.describedBy} invalid={p.invalid} {...register('current')} />}
          </Field>
          <Field label="Fjalëkalimi i ri" hint={`Të paktën ${STAFF_PASSWORD_MIN} karaktere, me shkronja dhe shifra.`} error={errors.next?.message}>
            {(p) => <PasswordInput id={p.id} autoComplete="new-password" aria-describedby={p.describedBy} invalid={p.invalid} {...register('next')} />}
          </Field>
          <Field label="Përsëriteni" error={errors.repeat?.message}>
            {(p) => <PasswordInput id={p.id} autoComplete="new-password" aria-describedby={p.describedBy} invalid={p.invalid} {...register('repeat')} />}
          </Field>
          <Button type="submit" loading={isSubmitting}>
            <KeyRound size={16} aria-hidden /> {first ? 'Ruaj dhe vazhdo' : 'Ndrysho fjalëkalimin'}
          </Button>
        </div>
      </form>
    </div>
  );
}
