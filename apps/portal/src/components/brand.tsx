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

export function ThemeToggle({ className = 'theme-toggle', compact = false }: { className?: string; compact?: boolean }) {
  const { theme, toggle } = useTheme();
  const dark = theme === 'dark';
  const label = dark ? 'Tema e çelët' : 'Tema e errët';
  return (
    <button type="button" className={className} onClick={toggle} title={`Kalo në ${label.toLowerCase()}`} aria-label={compact ? label : undefined}>
      {dark ? <Sun size={compact ? 17 : 14} aria-hidden /> : <Moon size={compact ? 17 : 14} aria-hidden />}
      {!compact && <span>{label}</span>}
    </button>
  );
}
