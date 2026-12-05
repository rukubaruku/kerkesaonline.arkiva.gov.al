import { forwardRef, useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { AlertCircle, Check, Eye, EyeOff } from 'lucide-react';
import { passwordRules, passwordScore } from '@arkiva/shared';

/* ───────── Fusha: etiketa, ndihma, gabimi ───────── */

interface FieldProps {
  label: string;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  children: (ids: { id: string; describedBy?: string; invalid: boolean }) => ReactNode;
  after?: ReactNode;
}

export function Field({ label, hint, error, optional, children, after }: FieldProps) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errId = error ? `${id}-err` : undefined;
  const describedBy = [errId, hintId].filter(Boolean).join(' ') || undefined;
  return (
    <div className="field">
      <label className="field__label" htmlFor={id}>
        {label}
        {optional && <span className="field__optional">opsionale</span>}
      </label>
      {children({ id, describedBy, invalid: !!error })}
      {error ? (
        <p className="field__error" id={errId} role="alert">
          <AlertCircle size={14} aria-hidden />
          {error}
        </p>
      ) : (
        hint && (
          <p className="field__hint" id={hintId}>
            {hint}
          </p>
        )
      )}
      {after}
    </div>
  );
}

/* ───────── Kutia e tekstit ───────── */

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  invalid?: boolean;
  valid?: boolean;
  prefix?: string;
  mono?: boolean;
  trailing?: ReactNode;
};

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { invalid, valid, prefix, mono, trailing, className, ...rest },
  ref,
) {
  return (
    <div
      className={`control${mono ? ' control--mono' : ''}${className ? ` ${className}` : ''}`}
      data-invalid={invalid || undefined}
      data-valid={valid || undefined}
    >
      {prefix && <span className="control__prefix">{prefix}</span>}
      <input ref={ref} aria-invalid={invalid || undefined} {...rest} />
      {trailing}
      {valid && !trailing && (
        <span className="control__status" aria-hidden>
          <Check size={16} />
        </span>
      )}
    </div>
  );
});

/* ───────── Fjalëkalimi me shfaq/fshih ───────── */

export const PasswordInput = forwardRef<HTMLInputElement, Omit<InputProps, 'type' | 'trailing'>>(
  function PasswordInput(props, ref) {
    const [shown, setShown] = useState(false);
    return (
      <Input
        ref={ref}
        {...props}
        type={shown ? 'text' : 'password'}
        trailing={
          <button
            type="button"
            className="control__btn"
            onClick={() => setShown((s) => !s)}
            aria-label={shown ? 'Fshih fjalëkalimin' : 'Shfaq fjalëkalimin'}
            aria-pressed={shown}
          >
            {shown ? <EyeOff size={17} /> : <Eye size={17} />}
          </button>
        }
      />
    );
  },
);

const strengthLabels = ['', 'I dobët', 'Mesatar', 'I mirë', 'I fortë'];

export function PasswordStrength({ value }: { value: string }) {
  const score = passwordScore(value);
  return (
    <div className="strength" data-score={score} aria-live="polite">
      <div className="strength__bar" aria-hidden>
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className="strength__seg" />
        ))}
      </div>
      <div className="strength__meta">
        <ul className="rules">
          {passwordRules.map((r) => {
            const ok = r.test(value);
            return (
              <li key={r.id} data-ok={ok}>
                {ok ? <Check size={13} aria-hidden /> : <span aria-hidden style={{ width: 13, textAlign: 'center' }}>·</span>}
                {r.label}
                <span className="sr-only">{ok ? ' – plotësuar' : ' – pa plotësuar'}</span>
              </li>
            );
          })}
        </ul>
        {value && <span className="strength__label">{strengthLabels[score]}</span>}
      </div>
    </div>
  );
}

/* ───────── Butoni me gjendje ngarkimi ───────── */

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost';
  size?: 'md' | 'sm';
  loading?: boolean;
  block?: boolean;
}

export function Button({ variant = 'primary', size = 'md', loading, block, children, disabled, className, ...rest }: ButtonProps) {
  return (
    <button
      className={`btn btn--${variant}${size === 'sm' ? ' btn--sm' : ''}${block ? ' btn--block' : ''}${className ? ` ${className}` : ''}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading && <span className="spinner" aria-hidden />}
      {children}
    </button>
  );
}

/* ───────── Njoftimi ───────── */

export function Alert({
  tone,
  title,
  children,
  icon,
}: {
  tone: 'error' | 'warn' | 'info' | 'ok';
  title?: string;
  children?: ReactNode;
  icon: ReactNode;
}) {
  return (
    <div className={`alert alert--${tone}`} role={tone === 'error' ? 'alert' : 'status'}>
      {icon}
      <div>
        {title && <p className="alert__title">{title}</p>}
        {children && <div>{children}</div>}
      </div>
    </div>
  );
}
