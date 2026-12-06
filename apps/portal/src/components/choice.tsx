import { forwardRef, useId, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { AlertCircle, Check } from 'lucide-react';

/* ───────── Zgjedhje me karta (radio) ───────── */

export interface ChoiceOption<T extends string> {
  value: T;
  label: ReactNode;
  desc?: ReactNode;
  aside?: ReactNode;
}

export function ChoiceCards<T extends string>({
  legend,
  options,
  value,
  onChange,
  error,
  columns = 1,
  name,
}: {
  legend?: string;
  options: ChoiceOption<T>[];
  value: T | null;
  onChange: (v: T) => void;
  error?: string;
  columns?: 1 | 2 | 3;
  name: string;
}) {
  const errId = useId();
  return (
    <fieldset className="choices" data-cols={columns} aria-describedby={error ? errId : undefined} data-field={name}>
      {legend && <legend className="field__label">{legend}</legend>}
      <div className="choices__grid">
        {options.map((o) => (
          <label key={o.value} className="choice" data-checked={value === o.value || undefined} data-invalid={!!error || undefined}>
            <input type="radio" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
            <span className="choice__mark" aria-hidden />
            <span className="choice__body">
              <span className="choice__label">{o.label}</span>
              {o.desc && <span className="choice__desc">{o.desc}</span>}
            </span>
            {o.aside && <span className="choice__aside">{o.aside}</span>}
          </label>
        ))}
      </div>
      {error && (
        <p className="field__error" id={errId} role="alert">
          <AlertCircle size={14} aria-hidden />
          {error}
        </p>
      )}
    </fieldset>
  );
}

/* ───────── Zgjedhje të shumëfishta (etiketa) ───────── */

export function Chips<T extends string>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: Record<T, string>;
  value: T[];
  onChange: (v: T[]) => void;
}) {
  const toggle = (k: T) => onChange(value.includes(k) ? value.filter((x) => x !== k) : [...value, k]);
  return (
    <fieldset className="chips">
      <legend className="field__label">{legend}</legend>
      <div className="chips__list">
        {(Object.keys(options) as T[]).map((k) => (
          <label key={k} className="chip" data-checked={value.includes(k) || undefined}>
            <input type="checkbox" checked={value.includes(k)} onChange={() => toggle(k)} />
            <Check size={14} aria-hidden className="chip__tick" />
            {options[k]}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/* ───────── Po / Jo ───────── */

export function YesNo({
  legend,
  hint,
  value,
  onChange,
  name,
}: {
  legend: string;
  hint?: ReactNode;
  value: boolean;
  onChange: (v: boolean) => void;
  name: string;
}) {
  return (
    <fieldset className="yesno">
      <legend className="field__label">{legend}</legend>
      <div className="segmented" role="radiogroup">
        {[
          { v: false, l: 'Jo' },
          { v: true, l: 'Po' },
        ].map((o) => (
          <label key={o.l} data-checked={value === o.v || undefined}>
            <input type="radio" name={name} checked={value === o.v} onChange={() => onChange(o.v)} />
            {o.l}
          </label>
        ))}
      </div>
      {hint && <p className="field__hint">{hint}</p>}
    </fieldset>
  );
}

/* ───────── Lista rënëse dhe teksti i gjatë ───────── */

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }>(
  function Select({ invalid, children, ...rest }, ref) {
    return (
      <div className="control control--select" data-invalid={invalid || undefined}>
        <select ref={ref} aria-invalid={invalid || undefined} {...rest}>
          {children}
        </select>
      </div>
    );
  },
);

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(
  function Textarea({ invalid, ...rest }, ref) {
    return (
      <div className="control control--area" data-invalid={invalid || undefined}>
        <textarea ref={ref} aria-invalid={invalid || undefined} {...rest} />
      </div>
    );
  },
);
