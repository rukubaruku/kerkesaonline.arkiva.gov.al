import { useEffect, useState } from 'react';
import { useIsFetching, useIsMutating } from '@tanstack/react-query';

/** Rreth që rrotullohet, për faqet që po hapen */
export function Loader({ label = 'Duke u hapur…' }: { label?: string }) {
  return (
    <div className="loader" role="status" aria-live="polite">
      <span className="loader__ring" aria-hidden />
      <span>{label}</span>
    </div>
  );
}

/**
 * Shirit i hollë në krye të faqes gjatë çdo kërkese drejt serverit.
 * Shfaqet vetëm pas 150 ms, që veprimet e shpejta të mos pulsojnë.
 */
export function TopProgress() {
  const busy = useIsFetching() + useIsMutating() > 0;
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (!busy) return setShow(false);
    const t = setTimeout(() => setShow(true), 150);
    return () => clearTimeout(t);
  }, [busy]);
  return <div className="topbar-progress" data-active={show} aria-hidden />;
}
