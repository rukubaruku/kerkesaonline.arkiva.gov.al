import { Moon, Sun } from 'lucide-react';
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
