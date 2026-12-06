import { useEffect, useState } from 'react';

export type Theme = 'light' | 'dark';
const KEY = 'tema';
const media = () => window.matchMedia('(prefers-color-scheme: dark)');

const stored = (): Theme | null => {
  try {
    const t = localStorage.getItem(KEY);
    return t === 'light' || t === 'dark' ? t : null;
  } catch {
    return null;
  }
};

const current = (): Theme => (document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');

/**
 * Tema e çelët/e errët. Pa zgjedhje të ruajtur ndjek sistemin operativ;
 * pasi përdoruesi zgjedh, zgjedhja ruhet në këtë shfletues.
 */
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(current);

  useEffect(() => {
    const m = media();
    const follow = () => {
      if (stored()) return;
      const t: Theme = m.matches ? 'dark' : 'light';
      document.documentElement.setAttribute('data-theme', t);
      setTheme(t);
    };
    m.addEventListener('change', follow);
    return () => m.removeEventListener('change', follow);
  }, []);

  const toggle = () => {
    const next: Theme = current() === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      /* shfletues privat: zgjedhja vlen vetëm për këtë faqe */
    }
    setTheme(next);
  };

  return { theme, toggle };
}
