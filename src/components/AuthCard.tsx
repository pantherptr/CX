import { useRef, type ReactNode } from 'react';
import { motion, useReducedMotion, SPRING_SMOOTH } from './motionKit';
import { ChromeBat } from './CxBatIntro';
import { useLocale } from '../lib/i18n';

/** The shared sign-in / sign-up card: a white card on a soft light field
 *  with a staggered entrance, a pointer spotlight and a turning edge beam. */

const group = (reduce: boolean | null) => ({ hidden: {}, show: { transition: { staggerChildren: reduce ? 0 : 0.09, delayChildren: 0.15 } } });

/** One staggered row of the card. */
export function AuthItem({ children, className = '' }: { children: ReactNode; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      variants={{
        hidden: reduce ? { opacity: 1 } : { opacity: 0, y: 16, filter: 'blur(6px)' },
        show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: SPRING_SMOOTH },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function AuthCard({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  const { t } = useLocale();
  const reduceMotion = useReducedMotion();
  const heading = t(title);
  const frame = useRef<HTMLDivElement>(null);

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reduceMotion || e.pointerType === 'touch') return;
    const box = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - box.left) / box.width;
    const py = (e.clientY - box.top) / box.height;
    frame.current?.style.setProperty('--mx', `${px * 100}%`);
    frame.current?.style.setProperty('--my', `${py * 100}%`);
  };

  const letter = {
    hidden: reduceMotion ? { opacity: 1 } : { opacity: 0, y: 14, filter: 'blur(8px)' },
    show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { type: 'spring' as const, stiffness: 260, damping: 22 } },
  };

  return (
    <div className="relative isolate flex min-h-[calc(100dvh-4rem)] items-center justify-center overflow-hidden px-4 py-10">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_50%_at_50%_0%,rgba(0,212,71,0.10),transparent_70%),radial-gradient(50%_40%_at_90%_100%,rgba(0,133,54,0.07),transparent_70%)]" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 opacity-[0.5] [background-image:radial-gradient(rgba(22,22,26,0.07)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:radial-gradient(ellipse_at_center,#000_30%,transparent_75%)]" />
      <div aria-hidden="true" className="auth-aurora pointer-events-none absolute -z-10 h-[420px] w-[420px] rounded-full bg-accent-bright/15 blur-[90px]" />

      <motion.div
        initial={reduceMotion ? false : { opacity: 0, scale: 0.94, y: 28 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={SPRING_SMOOTH}
        className="w-full max-w-[420px]"
        onPointerMove={onPointerMove}
      >
        <div>
          <div ref={frame} className="auth-beam relative">
            <motion.div variants={group(reduceMotion)} initial="hidden" animate="show" className="relative overflow-hidden rounded-[28px] bg-surface p-7 shadow-pop sm:p-9">
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 [@media(hover:hover)]:opacity-100" style={{ background: 'radial-gradient(260px circle at var(--mx, 50%) var(--my, 0%), rgba(0,212,71,0.10), transparent 70%)' }} />

              <AuthItem className="mx-auto w-fit">
                <span data-spot role="img" aria-label="CX" className="block h-[96px] pb-2">
                  <ChromeBat className="h-full w-auto" />
                </span>
              </AuthItem>

              <h1 aria-label={heading} className="mt-5 text-center font-display text-[1.9rem] font-bold leading-tight tracking-tight text-ink">
                <motion.span variants={group(reduceMotion)} className="inline-block" aria-hidden="true">
                  {Array.from(heading).map((ch, i) => (
                    <motion.span key={i} variants={letter} className="inline-block whitespace-pre">
                      {ch}
                    </motion.span>
                  ))}
                </motion.span>
              </h1>
              <AuthItem><p className="mt-1.5 text-center text-body text-muted">{subtitle}</p></AuthItem>

              {children}
            </motion.div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
