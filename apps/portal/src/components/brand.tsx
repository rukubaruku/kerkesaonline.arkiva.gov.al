import { useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import type { Lang } from '@arkiva/shared';
import { setLang, useLang } from '../lib/i18n';
import { useTheme } from '../lib/theme';

/** Logoja zyrtare e DPA-së; varianti i errët ka vijat e çelura */
export function Logo({ onDark = false, className = '' }: { onDark?: boolean; className?: string }) {
  if (onDark) return <img src="/logo-dark.svg" alt="" className={`logo logo--on-dark ${className}`} width={75} height={52} />;
  return (
    <>
      <img src="/logo.svg" alt="" className={`logo logo--light ${className}`} width={75} height={52} />
      <img src="/logo-dark.svg" alt="" className={`logo logo--dark ${className}`} width={75} height={52} />
    </>
  );
}

/** Butoni që ndërron pamjen e çelët / të errët (vetëm ikonë) */
export function ThemeToggle({ className = 'theme-btn' }: { className?: string }) {
  const { theme, toggle } = useTheme();
  const dark = theme === 'dark';
  const label = dark ? 'Kalo në pamjen e çelët' : 'Kalo në pamjen e errët';
  return (
    <button type="button" className={className} onClick={toggle} title={label} aria-label={label}>
      <span className="theme-btn__icon" key={theme}>
        {dark ? <Sun size={17} aria-hidden /> : <Moon size={17} aria-hidden />}
      </span>
    </button>
  );
}

/** AL | EN: gjuha aktive është e theksuar; zgjedhja ruhet në këtë shfletues */
export function LangToggle({ onDark = false }: { onDark?: boolean }) {
  const lang = useLang();
  const [busy, setBusy] = useState(false);
  const pick = async (next: Lang) => {
    if (next === lang || busy) return;
    setBusy(true);
    try {
      await setLang(next);
    } catch {
      window.alert(next === 'en' ? 'Translation could not be loaded. Please try again.' : 'Përkthimi nuk u ngarkua. Provoni përsëri.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={`lang-switch${onDark ? ' lang-switch--dark' : ''}`} role="group" aria-label="Gjuha / Language" translate="no" aria-busy={busy || undefined}>
      <button type="button" aria-pressed={lang === 'sq'} onClick={() => pick('sq')} lang="sq" title="Shqip">
        AL
      </button>
      <span aria-hidden className="lang-switch__sep" />
      <button type="button" aria-pressed={lang === 'en'} onClick={() => pick('en')} lang="en" title="English">
        EN
      </button>
    </div>
  );
}
