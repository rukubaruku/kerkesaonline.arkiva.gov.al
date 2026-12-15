import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, MailCheck } from 'lucide-react';
import { EMAIL_CODE_LENGTH, EMAIL_CODE_TTL_MINUTES, type MeResponse } from '@arkiva/shared';
import { Alert, Button } from '../../components/form';
import { OtpInput } from '../../components/otp-input';
import { ApiError, api, setMe } from '../../lib/api';

function useCountdown(until: string | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!until) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [until]);
  return until ? Math.max(0, Math.ceil((new Date(until).getTime() - now) / 1000)) : 0;
}

export function StepEmail({ me, onChangeEmail, total }: { me: MeResponse; onChangeEmail: () => void; total: number }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [shake, setShake] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resent, setResent] = useState(false);
  const [resending, setResending] = useState(false);
  const wait = useCountdown(me.codeResendAvailableAt);

  const submit = async (value = code) => {
    if (value.length !== EMAIL_CODE_LENGTH || busy) return;
    setBusy(true);
    setError(null);
    try {
      setMe(await api.verifyEmail(value));
    } catch (e) {
      setError(e instanceof ApiError ? (e.fieldErrors.code ?? e.message) : 'Ndodhi një gabim. Provoni përsëri.');
      setShake(true);
      setTimeout(() => setShake(false), 400);
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    setResending(true);
    setError(null);
    try {
      setMe(await api.resendCode());
      setResent(true);
      setCode('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Kodi nuk u dërgua. Provoni përsëri.');
    } finally {
      setResending(false);
    }
  };

  const mm = Math.floor(wait / 60);
  const ss = String(wait % 60).padStart(2, '0');

  return (
    <form
      className="enter"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      noValidate
    >
      <div className="panel__body">
        <div className="step-head">
          <div>
            <h2 className="panel__title">Konfirmoni email-in</h2>
            <p className="panel__desc">Shkruani kodin me {EMAIL_CODE_LENGTH} shifra që sapo ju dërguam.</p>
          </div>
          <span className="step-head__count">2 / {total}</span>
        </div>

        <div className="sent-to">
          <span className="sent-to__icon" aria-hidden>
            <MailCheck size={20} />
          </span>
          <div style={{ minWidth: 0 }}>
            <p style={{ fontSize: 13.5, color: 'var(--muted)' }}>Kodi u dërgua te</p>
            <p className="sent-to__email">{me.email}</p>
          </div>
          <button
            type="button"
            className="linklike"
            style={{ marginLeft: 'auto', fontSize: 14 }}
            onClick={onChangeEmail}
          >
            Ndrysho
          </button>
        </div>

        <label style={{ fontSize: 14, fontWeight: 500 }} id="otp-label">
          Kodi i konfirmimit
        </label>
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
          describedBy={error ? 'otp-error' : 'otp-hint'}
        />
        {error ? (
          <p className="field__error" id="otp-error" role="alert">
            <AlertCircle size={14} aria-hidden />
            {error}
          </p>
        ) : (
          <p className="field__hint" id="otp-hint">
            Kodi vlen {EMAIL_CODE_TTL_MINUTES} minuta. Nëse nuk e gjeni, kontrolloni edhe dosjen Spam.
          </p>
        )}

        {resent && !error && (
          <div style={{ marginTop: 18 }}>
            <Alert tone="ok" icon={<CheckCircle2 size={18} />} title="U dërgua një kod i ri">
              Kodi i mëparshëm nuk vlen më.
            </Alert>
          </div>
        )}

        <div className="resend">
          <span>Nuk ju erdhi kodi?</span>
          {wait > 0 ? (
            <span>
              Mund të kërkoni një të ri pas{' '}
              <span className="resend__timer">
                {mm}:{ss}
              </span>
            </span>
          ) : (
            <button type="button" className="linklike" onClick={resend} disabled={resending}>
              {resending ? 'Po dërgohet…' : 'Dërgo një kod të ri'}
            </button>
          )}
        </div>
      </div>

      <div className="panel__footer">
        <span />
        <Button type="submit" loading={busy} disabled={code.length !== EMAIL_CODE_LENGTH}>
          Konfirmo
        </Button>
      </div>
    </form>
  );
}
