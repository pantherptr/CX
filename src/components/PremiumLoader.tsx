import { CxWordmark } from './CxWordmark';
import { useEffect, useState } from 'react';

/**
 * The loading system.
 *
 *   `PremiumPageLoader`    — the compact spinner dropped into any page or
 *                            section that is waiting on data (and the
 *                            Suspense fallback for route chunks): a thin
 *                            ring with a green arc turning around the CX
 *                            mark's own green. Same `size` contract as the
 *                            old orbit it replaces, so call sites didn't move.
 *   `PremiumInitialLoader` — the full-screen overlay shown once per session
 *                            while the app first boots.
 *
 * Both are pure CSS animation (transform only), and both stop under
 * `prefers-reduced-motion`.
 */

/** The in-page spinner. `size` is the box it occupies (so layouts that
 *  reserved room for the old orbit keep it); the ring itself is drawn at
 *  roughly half of that, clamped to a sensible range. */
export function PremiumPageLoader({ size = 90, label = 'Loading' }: { size?: number; label?: string }) {
  const ring = Math.max(26, Math.min(44, Math.round(size * 0.42)));
  return (
    <div role="status" aria-label={label} className="grid place-items-center" style={{ width: size, height: size }}>
      <span className="cx-spinner" style={{ width: ring, height: ring }} />
    </div>
  );
}

/** Full-screen loading overlay — shown once per session while the app first boots. Off-white (no
 *  colour jump from the native launch screen or the pre-paint background in `index.html`). The mark
 *  rises into place, then the Home's own car drives in and holds the middle of its lane while the
 *  dashes stream past; when the app is ready it drives away and the background fades. No card, no
 *  numbers, no text.
 */
export function PremiumInitialLoader({ hiding, onReady }: { hiding: boolean; onReady?: () => void }) {
  // The animation only starts once the artwork has actually loaded (or after a short
  // fallback), so it never plays on invisible images and then pops in half-way through.
  const [ready, setReady] = useState(false);
  const markLoaded = () => setReady(true);
  useEffect(() => {
    const t = window.setTimeout(() => setReady(true), 1200);
    return () => window.clearTimeout(t);
  }, []);
  useEffect(() => { if (ready) onReady?.(); }, [ready, onReady]);
  return (
    <div
      data-ready={ready}
      data-hiding={hiding}
      className={`fixed inset-0 z-[200] flex flex-col items-center justify-center overflow-hidden bg-bg transition-opacity duration-[260ms] delay-[220ms] ease-out ${
        hiding ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
      role="status"
      aria-label="Loading"
    >
      <div
        aria-hidden="true"
        className="cx-bloom pointer-events-none absolute left-1/2 top-1/2 h-[120vmin] w-[120vmin] rounded-full"
        style={{ background: 'radial-gradient(closest-side, rgba(0,212,71,0.13), rgba(0,212,71,0.04) 55%, transparent 100%)' }}
      />
      <div style={{ width: 'clamp(150px, 44vw, 230px)' }} className={`transition-opacity duration-200 ${hiding ? 'opacity-0' : 'opacity-100'}`}>
        <CxWordmark title="" className="cx-reveal block h-auto w-full text-ink" />
      </div>
      {/* The lane: two faded edges of dashes; the car between them */}
      <div className="cx-road relative mt-7" aria-hidden="true">
        <span className="cx-road-dashes top-0" />
        <span className="cx-road-dashes bottom-0" />
        <div className="cx-car-exit absolute inset-0 grid place-items-center">
          <div className="cx-car relative">
            <span className="cx-beam pointer-events-none absolute left-[94%] top-[12%] h-[34%] w-20" />
            <span className="cx-beam pointer-events-none absolute bottom-[12%] left-[94%] h-[34%] w-20" />
            {/* the artwork faces left: mirrored, so it drives to the right */}
            <img src="/hero-car.webp?v=3" alt="" width={859} height={386} draggable={false} className="cx-car-body relative block h-auto w-full -scale-x-100 select-none" onLoad={markLoaded} onError={markLoaded} />
          </div>
        </div>
      </div>
    </div>
  );
}
