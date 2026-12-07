/**
 * Valë e lehtë në pikën ku klikohet një buton, që klikimi të ndihet.
 * Një dëgjues i vetëm për gjithë faqen; s'ka efekt kur përdoruesi ka zgjedhur pa animacione.
 */
const TARGETS = '.btn, .tab, .theme-btn, .assign-link, .staff-nav a, .choice';

export function installPressEffect() {
  if (typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0) return;
      const el = (e.target as Element | null)?.closest<HTMLElement>(TARGETS);
      if (!el || el.matches(':disabled, [aria-disabled="true"]')) return;
      const box = el.getBoundingClientRect();
      const size = Math.max(box.width, box.height) * 2;
      const wave = document.createElement('span');
      wave.className = 'press-wave';
      wave.style.width = wave.style.height = `${size}px`;
      wave.style.left = `${e.clientX - box.left - size / 2}px`;
      wave.style.top = `${e.clientY - box.top - size / 2}px`;
      el.appendChild(wave);
      wave.addEventListener('animationend', () => wave.remove(), { once: true });
    },
    { passive: true },
  );
}
