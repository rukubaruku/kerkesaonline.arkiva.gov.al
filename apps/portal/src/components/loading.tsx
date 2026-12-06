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

/* ───────── Skeletet: forma e faqes para se të vijnë të dhënat ───────── */

const Bone = ({ w = '100%', h = 14, r }: { w?: number | string; h?: number; r?: number }) => (
  <span className="skeleton" style={{ width: w, height: h, borderRadius: r }} />
);

function PanelBones({ lines = 4, title = true }: { lines?: number; title?: boolean }) {
  return (
    <div className="panel skel-panel">
      <div className="panel__body skel-stack">
        {title && <Bone w="38%" h={20} />}
        {Array.from({ length: lines }, (_, i) => (
          <Bone key={i} w={`${[92, 78, 85, 64, 88, 70][i % 6]}%`} />
        ))}
      </div>
    </div>
  );
}

function HeadBones({ lead = true }: { lead?: boolean }) {
  return (
    <div className="skel-head">
      <Bone w={110} h={12} />
      <Bone w="min(420px, 70%)" h={30} r={8} />
      {lead && <Bone w="min(560px, 90%)" h={14} />}
    </div>
  );
}

type SkeletonKind = 'page' | 'account' | 'form' | 'detail' | 'staff';

/** Skeleti i një faqeje, sipas llojit; zëvendëson rrethin e ngarkimit te faqet kryesore */
export function PageSkeleton({ kind = 'page', label = 'Duke u hapur…' }: { kind?: SkeletonKind; label?: string }) {
  const sr = <span className="sr-only">{label}</span>;
  if (kind === 'detail')
    return (
      <div className="staff-page skel" role="status" aria-live="polite">
        {sr}
        <HeadBones />
        <div className="staff-grid">
          <div className="staff-grid__main">
            <PanelBones lines={6} />
            <PanelBones lines={4} />
          </div>
          <div className="staff-grid__side">
            <PanelBones lines={3} />
            <PanelBones lines={2} />
          </div>
        </div>
      </div>
    );
  if (kind === 'staff')
    return (
      <div className="staff-page skel" role="status" aria-live="polite">
        {sr}
        <HeadBones lead={false} />
        <div className="skel-tabs">
          {[70, 110, 140, 90, 120].map((w, i) => (
            <Bone key={i} w={w} h={30} r={8} />
          ))}
        </div>
        <PanelBones lines={6} title={false} />
      </div>
    );
  if (kind === 'account')
    return (
      <div className="page skel" role="status" aria-live="polite">
        {sr}
        <HeadBones lead={false} />
        <div className="account">
          <div className="account__main">
            <PanelBones lines={3} />
            <PanelBones lines={5} />
          </div>
          <PanelBones lines={4} />
        </div>
      </div>
    );
  if (kind === 'form')
    return (
      <div className="page skel" role="status" aria-live="polite">
        {sr}
        <HeadBones />
        <div className="register">
          <div className="skel-stack skel-steps">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className="skel-step">
                <Bone w={30} h={30} r={999} />
                <Bone w={140} />
              </span>
            ))}
          </div>
          <PanelBones lines={7} />
        </div>
      </div>
    );
  return (
    <div className="page skel" role="status" aria-live="polite">
      {sr}
      <HeadBones />
      <PanelBones lines={5} />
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
