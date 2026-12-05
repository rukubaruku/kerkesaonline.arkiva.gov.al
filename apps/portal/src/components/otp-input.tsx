import { useEffect, useRef, type ClipboardEvent, type KeyboardEvent } from 'react';

interface Props {
  length: number;
  value: string;
  onChange: (value: string) => void;
  onComplete?: (value: string) => void;
  invalid?: boolean;
  shake?: boolean;
  disabled?: boolean;
  describedBy?: string;
}

/** Kutitë e kodit: kalim automatik, ngjitje e kodit të plotë, plotësim nga SMS/email në celular */
export function OtpInput({ length, value, onChange, onComplete, invalid, shake, disabled, describedBy }: Props) {
  const refs = useRef<(HTMLInputElement | null)[]>([]);
  // Vlera më e fundit, e disponueshme menjëherë (para se prindi të rirendërojë),
  // që shkrimi i shpejtë dhe kalimi i fokusit të mos lexojnë vlerë të vjetër.
  const latest = useRef(value);
  latest.current = value;

  useEffect(() => {
    refs.current[0]?.focus();
  }, []);

  const set = (next: string, focus?: number) => {
    const clean = next.replace(/\D/g, '').slice(0, length);
    latest.current = clean;
    onChange(clean);
    if (focus !== undefined) refs.current[Math.min(focus, length - 1)]?.focus();
    if (clean.length === length) onComplete?.(clean);
  };

  const handleInput = (i: number, raw: string, prev: string) => {
    let typed = raw.replace(/\D/g, '');
    if (!typed) return;
    // Nëse kutia kishte shifër, mbajmë vetëm atë që u shtua
    if (prev && typed.length === 2 && typed.startsWith(prev)) typed = typed.slice(1);
    const cur = latest.current;
    if (typed.length > 1) {
      // Plotësimi automatik i celularit fut të gjithë kodin në një kuti
      set(cur.slice(0, i) + typed, i + typed.length);
      return;
    }
    const arr = Array.from({ length }, (_, k) => cur[k] ?? '');
    arr[i] = typed;
    set(arr.join(''), i + 1);
  };

  const handleKey = (i: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const value = latest.current;
      const digits = Array.from({ length }, (_, k) => value[k] ?? '');
      // Shifrat plotësohen nga e majta, ndaj fshirja pret gjithçka nga kjo kuti e tutje
      if (digits[i]) set(value.slice(0, i), i);
      else if (i > 0) set(value.slice(0, i - 1), i - 1);
    } else if (e.key === 'ArrowLeft' && i > 0) {
      refs.current[i - 1]?.focus();
    } else if (e.key === 'ArrowRight' && i < length - 1) {
      refs.current[i + 1]?.focus();
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const text = e.clipboardData.getData('text').replace(/\D/g, '');
    if (!text) return;
    e.preventDefault();
    set(text, text.length);
  };

  const half = Math.floor(length / 2);
  const digits = Array.from({ length }, (_, i) => value[i] ?? '');

  return (
    <div className="otp" data-invalid={invalid || undefined} data-shake={shake || undefined} role="group" aria-label="Kodi i konfirmimit">
      {digits.map((d, i) => (
        <span key={i} style={{ display: 'contents' }}>
          {i === half && <span className="otp__gap" aria-hidden />}
          <input
            ref={(el) => {
              refs.current[i] = el;
            }}
            className="otp__cell"
            value={d}
            inputMode="numeric"
            autoComplete={i === 0 ? 'one-time-code' : 'off'}
            pattern="[0-9]*"
            maxLength={length}
            aria-label={`Shifra ${i + 1} nga ${length}`}
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            data-filled={!!d}
            disabled={disabled}
            onChange={(e) => handleInput(i, e.target.value, d)}
            onKeyDown={(e) => handleKey(i, e)}
            onPaste={handlePaste}
            onFocus={(e) => {
              // Nuk lejohen boshllëqe: fokusi shkon te kutia e parë bosh
              const filled = latest.current.length;
              if (i > filled) refs.current[filled]?.focus();
              else e.target.select();
            }}
          />
        </span>
      ))}
    </div>
  );
}
