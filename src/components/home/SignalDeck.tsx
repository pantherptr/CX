import { useEffect, useRef, useState } from 'react';
import { motion } from '../motionKit';
import { Icon } from '../Icon';
import { SignalIdentityAvatar, SignalIdentityBadge } from '../signalFeed/SignalIdentityBadge';
import { resolveSignalIdentity } from '../../lib/data/signalIdentity';
import { useLocale } from '../../lib/i18n';

interface Post { name: string; place: string; avatar: string; text: string; image: string; image2?: string; pos?: string; respected?: boolean; video?: string }
const POSTS: Post[] = [
  { name: 'Giulia', place: 'Milano · 2h', avatar: '/signal/av-giulia.webp', text: 'Fast & Furious, edizione Milano. Finestrini giù, la famiglia prima di tutto, niente freni. 🏁', image: '/signal/luca-drive.webp', video: '/signal/luca-drive.mp4', pos: '50% 50%' },
  { name: 'Luca', place: 'Milano · 1d', avatar: '/signal/av-luca.webp', text: 'Pioggia sul vetro, lealtà sul sedile. Niente finto, niente show: solo quelli veri. 🖤', image: '/signal/luca3.webp', pos: '50% 62%' },
  { name: 'Adam', place: 'San Pietroburgo', avatar: '/signal/av-adam.webp', text: 'Cattedrale di Kazan, San Pietroburgo. Volto coperto, nome conosciuto: il rispetto viene prima. 🖤', image: '/signal/adam-a.webp', image2: '/signal/adam-b.webp', pos: '50% 55%', respected: true },
];

/** A post's video: starts by itself (muted, as phones require), loops, and only runs while its card is on top and on screen. */
function PostVideo({ src, poster, active }: { src: string; poster: string; active: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.2 });
    io.observe(v);
    return () => io.disconnect();
  }, []);
  const playing = active && visible;
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (!playing) { v.pause(); return; }
    const go = () => { void v.play().catch(() => {}); };
    go();
    // the file may still be loading when the card comes up: start the moment it can
    v.addEventListener('loadeddata', go);
    v.addEventListener('canplay', go);
    return () => { v.removeEventListener('loadeddata', go); v.removeEventListener('canplay', go); };
  }, [playing]);
  return (
    <video
      ref={ref}
      src={src}
      poster={poster}
      muted
      loop
      playsInline
      preload="auto"
      disablePictureInPicture
      aria-hidden
      className="min-h-0 min-w-0 flex-1 object-cover"
    />
  );
}

/**
 * Home → SIGNAL, on the light page: a row of stories on top and a stack of posts you flick through with a finger (or that
 * turns by itself every few seconds while it is on screen). The top card slides away, the next one rises and settles.
 */
export function SignalDeck() {
  const { t } = useLocale();
  const [top, setTop] = useState(0);
  const [paused, setPaused] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // Every post here is a picked shot, shown like in SIGNAL: the member first, CX with them.
  const cx = resolveSignalIdentity('cx', '', null);
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { threshold: 0.3 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (reduced || paused || !onScreen) return;
    // a post with a video stays up for one full run of it; the others for a few seconds
    const id = window.setTimeout(() => setTop((n) => (n + 1) % POSTS.length), POSTS[top].video ? 12500 : 4200);
    return () => window.clearTimeout(id);
  }, [reduced, paused, onScreen, top]);

  const stories = [
    { n: 'CX', src: '/brand/avatar-cx-chrome.png?v=3', seen: false },
    { n: 'Adam', src: '/signal/av-adam.webp', seen: false },
    { n: 'Giulia', src: '/signal/av-giulia.webp', seen: false },
    { n: 'Luca', src: '/signal/av-luca.webp', seen: true },
    { n: 'Sophie', src: '/signal/av-marco.webp', seen: true },
  ];

  return (
    <div ref={box} className="mx-auto w-full max-w-md" onPointerDown={() => setPaused(true)} onPointerLeave={() => setPaused(false)}>
      {/* stories */}
      <div className="scrollbar-none -mx-1 flex gap-4 overflow-x-auto px-1 pb-4" aria-hidden>
        {stories.map((s, i) => (
          <div key={s.n} className="flex shrink-0 flex-col items-center gap-1.5">
            <span className={`rounded-full p-[3px] ${s.seen ? 'bg-line-strong' : 'bg-gradient-to-tr from-accent-bright via-accent to-accent-700'} ${i === 0 ? 'cx-story-pulse' : ''}`}>
              <span className="block rounded-full bg-surface p-[2px]"><img src={s.src} alt="" width={56} height={56} className="h-14 w-14 rounded-full object-cover" /></span>
            </span>
            <span className="text-caption font-medium text-ink-soft">{s.n}</span>
          </div>
        ))}
      </div>

      {/* the stack */}
      <div className="relative h-[27.5rem]" role="group" aria-label="SIGNAL">
        {POSTS.map((p, i) => {
          const pos = (i - top + POSTS.length) % POSTS.length; // 0 = on top
          const isTop = pos === 0;
          return (
            <motion.article
              key={p.name}
              className="absolute inset-x-0 top-0 flex h-[24.5rem] flex-col overflow-hidden rounded-3xl border border-line bg-surface shadow-[0_28px_50px_-30px_rgba(0,50,20,0.5)]"
              style={{ zIndex: 10 - pos, touchAction: 'pan-y', transformOrigin: '50% 100%' }}
              animate={{ y: pos * 16, scale: 1 - pos * 0.05, rotate: pos === 0 ? 0 : pos % 2 ? 1.6 : -1.6, opacity: pos > 2 ? 0 : 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 28 }}
              drag={isTop ? 'x' : false}
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.5}
              onDragEnd={(_e, info) => { if (Math.abs(info.offset.x) > 70 || Math.abs(info.velocity.x) > 500) setTop((n) => (n + 1) % POSTS.length); }}
              onClick={() => { if (!isTop) setTop(i); }}
            >
              <div className="flex shrink-0 items-center gap-2.5 p-3.5">
                <span className="relative shrink-0">
                  <img src={p.avatar} alt="" width={40} height={40} className="h-10 w-10 rounded-full object-cover" />
                  <span aria-hidden className="absolute -bottom-1 -right-1.5 rounded-full ring-2 ring-surface">
                    <SignalIdentityAvatar identity={cx} size={20} />
                  </span>
                </span>
                <span className="min-w-0 flex-1 pl-1">
                  <span translate="no" className="flex items-center gap-1.5 text-detail font-semibold text-ink">
                    {p.name} <span className="font-normal text-muted">&amp;</span> {cx.name} <SignalIdentityBadge identity={cx} />
                  </span>
                  <span className="block truncate text-caption text-muted">{p.place} · {t('Picked by CX')}</span>
                </span>
                <Icon name="moreHorizontal" size={18} className="text-ink-soft" />
              </div>
              <p className="line-clamp-2 shrink-0 px-3.5 pb-3 text-detail leading-relaxed text-ink">{p.text}</p>
              <div className="relative flex min-h-0 w-full flex-1 gap-0.5">
                {p.video ? (
                  <PostVideo src={p.video} poster={p.image} active={isTop} />
                ) : (
                  <img src={p.image} alt="" draggable={false} loading="lazy" className="min-h-0 min-w-0 flex-1 object-cover" style={{ objectPosition: p.pos ?? '50% 35%' }} />
                )}
                {p.respected && isTop && (
                  <span key={`stamp-${top}`} aria-hidden className="cx-stamp-8 pointer-events-none absolute bottom-3 right-3 -rotate-[8deg] rounded-md border-[3px] border-double border-white/90 bg-[#0c7a38]/55 px-3 py-1.5 text-[15px] font-black uppercase tracking-[0.2em] text-white shadow-[0_6px_16px_-6px_rgba(0,0,0,0.6)] backdrop-blur-[2px]">
                    {t('Respected')}
                  </span>
                )}
                {p.image2 && <img src={p.image2} alt="" draggable={false} loading="lazy" className="min-h-0 min-w-0 flex-1 object-cover" style={{ objectPosition: p.pos ?? '50% 35%' }} />}
              </div>
              <div className="flex shrink-0 items-center gap-5 px-4 py-3 text-detail font-semibold text-ink-soft">
                <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 transition-colors ${p.respected ? 'bg-accent-050 text-accent-700' : ''}`}>
                  <Icon name="like" size={18} fill={p.respected} /> {p.respected ? t('Respected') : t('Respect')}
                </span>
                <span className="inline-flex items-center gap-1.5"><Icon name="bookmark" size={17} /> {t('Save')}</span>
                <span className="ml-auto inline-flex items-center gap-1.5"><Icon name="share" size={17} /> {t('Share')}</span>
              </div>
            </motion.article>
          );
        })}
      </div>

      <div className="mt-3 flex items-center justify-center gap-2" aria-hidden>
        {POSTS.map((p, i) => <span key={p.name} className={`h-1.5 rounded-full transition-all ${i === top ? 'w-6 bg-ink' : 'w-1.5 bg-ink/25'}`} />)}
      </div>
    </div>
  );
}
