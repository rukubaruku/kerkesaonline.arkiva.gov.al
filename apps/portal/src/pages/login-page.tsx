import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle } from 'lucide-react';
import { loginSchema, type LoginInput } from '@arkiva/shared';
import { Alert, Button, Field, Input, PasswordInput } from '../components/form';
import { ApiError, api, setMe, useMe } from '../lib/api';

export function LoginPage() {
  const { data: me } = useMe();
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({ resolver: zodResolver(loginSchema), mode: 'onTouched' });

  if (me) return <Navigate to={me.emailVerified && me.idStatus === 'E_VERIFIKUAR' ? '/llogaria' : '/regjistrim'} replace />;

  const onSubmit = handleSubmit(async (data) => {
    setError(null);
    try {
      const m = await api.login(data);
      setMe(m);
      navigate(m.emailVerified && m.idStatus === 'E_VERIFIKUAR' ? '/llogaria' : '/regjistrim');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Ndodhi një gabim. Provoni përsëri.');
    }
  });

  return (
    <div className="page" style={{ maxWidth: 480 }}>
      <div className="page__head">
        <h1 className="page__title">Hyni në llogari</h1>
        <p className="page__lead">Për të ndjekur kërkesat tuaja ose për të bërë një kërkesë të re.</p>
      </div>
      <form className="panel enter" onSubmit={onSubmit} noValidate>
        <div className="panel__body" style={{ display: 'grid', gap: 18 }}>
          {error && <Alert tone="error" icon={<AlertCircle size={18} />} title={error} />}
          <Field label="Email" error={errors.email?.message}>
            {({ id, describedBy, invalid }) => (
              <Input id={id} type="email" autoComplete="email" inputMode="email" aria-describedby={describedBy} invalid={invalid} {...register('email')} />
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
        <div className="panel__footer" style={{ justifyContent: 'center', fontSize: 14, color: 'var(--muted)' }}>
          <span>
            Nuk keni llogari? <Link to="/regjistrim">Hapni një llogari</Link>
          </span>
        </div>
      </form>
    </div>
  );
}
