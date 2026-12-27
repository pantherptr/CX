import { PhoneScrollHero } from '../components/PhoneScrollHero';
import { LaunchCountdown } from '../components/ComingBackNotice';
import { LAUNCH_HOLD } from '../lib/launch';
import { MomentReveal } from '../components/MomentReveal';
import { ScrollRevealImage } from '../components/ScrollRevealImage';
import { PostMarquee } from '../components/home/PostMarquee';
import { SignalDeck } from '../components/home/SignalDeck';
import { ProtectionIcon, type ProtectionKind } from '../components/home/ProtectionIcon';
import { ProtectionTeam } from '../components/home/ProtectionTeam';
import { OwnersBento } from '../components/home/OwnersBento';
import { FindPoster } from '../components/home/scenes/FindPoster';
import { BlurText } from '../components/ui/blur-text';
import { lazy, Suspense, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTheme } from '../lib/theme';
import { SignalS } from '../components/SignalLogo';
import { Icon, type IconName } from '../components/Icon';
import { SearchBar } from '../components/SearchBar';
import { SectionHead } from '../components/primitives';
import { Reveal } from '../components/motion';
import { FindCarDeck } from '../components/FindCarDeck';
import { ConciergeLauncher, ConciergeMark } from '../components/Concierge';
import { useCars } from '../lib/data/cars';
import { eur } from '../lib/format';
import { FaqItem } from '../components/FaqItem';
import { faqs } from '../data/faqs';
import { useLocale } from '../lib/i18n';

// The scroll story for "How it works" carries gsap, so it is only fetched when the section is near.
const StickySteps = lazy(() => import('../components/StickySteps'));


/** The hero words, one letter at a time: each letter rises into place in sequence when the page opens.
 *  Plain text, solid color (inherited from the heading) — no per-letter gradient or glow. Purely visual —
 *  the full phrase is kept for screen readers by the caller. */
function Letters({ text, from = 0 }: { text: string; from?: number }) {
  return (
    <>
      {Array.from(text).map((ch, i) =>
        ch === ' ' ? ' ' : (
          <span key={i} aria-hidden="true" className="hero-letter" style={{ ['--i' as string]: from + i }}>{ch}</span>
        ),
      )}
    </>
  );
}

/** A heading that sets its own font size so the single-line text fills its box exactly, whatever the
 *  language (English is longer than Italian). */
function FitHeading({ as: Tag, className, style, max, ariaHidden, children }: {
  as: 'h1' | 'p'; ariaHidden?: boolean; className: string; style?: CSSProperties; max: number; children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const avail = el.clientWidth;
      el.style.fontSize = '100px';
      const line = el.querySelector<HTMLElement>('[data-fit]');
      const w = line?.scrollWidth ?? 0;
      if (!avail || !w) { el.style.fontSize = ''; return; }
      el.style.fontSize = `${Math.min(max, (avail / w) * 100 * 0.96)}px`;
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  });
  return <Tag ref={ref as never} aria-hidden={ariaHidden || undefined} className={className} style={style}>{children}</Tag>;
}


/** The SIGNAL preview: a Story and two posts, fanned side by side, built
 *  from SIGNAL's own pieces (verified badges, vehicle link, Respect / Save /
 *  Share row, CX team comment). Decorative sample content. Laid out at a
 *  fixed design size and scaled down to fit. */
/** Every claim here maps to a real, shippable feature — not aspirational
 *  copy. Booking.tsx's 5-step flow (easy booking), its editable pickup
 *  location + calendar (flexible pickup), its free-cancellation policy
 *  (also echoed in the hero trust row), the real /help + messaging-backed
 *  support channel (24/7 support), and profiles.verified host identity
 *  checks (verified hosts) are all live in the product today. */
const howSteps: { icon: IconName; title: string; desc: string }[] = [
  { icon: 'search', title: 'Find your car', desc: 'Search by city, dates and car type. Every host is verified.' },
  { icon: 'calendar', title: 'Book in minutes', desc: 'Reserve instantly on eligible cars and pay securely. See the cancellation policy before you pay.' },
  { icon: 'key', title: 'Hit the road', desc: 'Meet your host, enjoy the drive, then hand the keys back.' },
  { icon: 'pin', title: 'Or have it brought to you', desc: 'Prefer not to collect? Choose delivery and the car arrives right at your door.' },
];

const HOME_FAQ_QUESTIONS = [
  'How does booking a car work?',
  'Is my trip insured?',
  'What are the cancellation policies?',
  'Can I change my trip dates after booking?',
  'How do I coordinate pickup with my host?',
  'How do I become a host?',
];
const HOME_FAQS = HOME_FAQ_QUESTIONS.map((q) => faqs.find((f) => f.q === q)).filter((f): f is (typeof faqs)[number] => !!f);

export default function Home() {
  const [faqOpen, setFaqOpen] = useState(false);
  const { t } = useLocale();
  // The Home is pure white in the light theme (no cream tint, no grey band between sections); the dark theme keeps its own look.
  const theme = useTheme();
  useEffect(() => {
    if (theme === 'dark') return;
    const root = document.documentElement;
    root.classList.add('home-white');
    return () => root.classList.remove('home-white');
  }, [theme]);
  const { cars: allCars } = useCars();

  // The hero car drifts a few pixels as you scroll.
  const stageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = stageRef.current;
    if (!el || (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const h = el.offsetHeight || 1;
      el.style.setProperty('--hero-p', String(Math.min(1, Math.max(0, window.scrollY / h)).toFixed(3)));
    };
    const onScroll = () => { if (!raf) raf = window.requestAnimationFrame(update); };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); if (raf) window.cancelAnimationFrame(raf); };
  }, []);
  const cheapest = allCars && allCars.length > 0 ? Math.min(...allCars.map((c) => c.pricePerDay)) : null;

  // "How it works": the scroll story mounts (and gsap downloads) only when the section is near the screen.
  const howRef = useRef<HTMLDivElement>(null);
  const [howNear, setHowNear] = useState(false);
  useEffect(() => {
    const el = howRef.current;
    if (!el || howNear) return;
    if (typeof IntersectionObserver === 'undefined') { setHowNear(true); return; }
    const io = new IntersectionObserver(
      (entries) => { if (entries.some((e) => e.isIntersecting)) { setHowNear(true); io.disconnect(); } },
      { rootMargin: '900px 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [howNear]);
  // The three step photos and the delivery photo are CX's own pictures, served from /home (not photos of random fleet cars).
  // Step 2 keeps CX's photo; steps 1 and 3 and the delivery are animated illustrations (components/home/scenes).
  const howImages = ['', '/home/book-1100.webp', '/home/road-vanquish-1000.webp', '/home/faster-1100.webp'];
  const howPositions = [undefined, '50% 50%', '50% 66%', '78% 55%'];
  const howStatic = (
        <div role="list" className="mt-8 grid gap-3 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
          {howSteps.map((st, i) => (
            <Reveal key={st.title} delay={i * 80}>
              <div role="listitem" className="relative flex h-full items-start gap-4 rounded-2xl border border-line bg-surface p-5 sm:flex-col sm:gap-5 sm:p-6">
                {/* A thread from this step's icon to the next card — the
                    three really are one sequence, so they shouldn't read
                    as three unrelated boxes. Down the gap on phones,
                    across it on wider screens. */}
                {i < howSteps.length - 1 && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-[2.625rem] top-full h-3 w-px bg-accent/35 sm:left-full sm:top-[2.875rem] sm:h-px sm:w-5"
                  />
                )}
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-accent-050 text-accent-700">
                  <Icon name={st.icon} size={20} />
                </span>
                <div>
                  <p className="text-label font-semibold uppercase tracking-[0.14em] text-faint">{t('Step {n}', { n: i + 1 })}</p>
                  <h3 className="mt-1 font-display text-lg font-semibold text-ink">{t(st.title)}</h3>
                  <p className="mt-1.5 text-detail leading-relaxed text-muted">{t(st.desc)}</p>
                </div>
              </div>
            </Reveal>
          ))}
        </div>
  );

  return (
    <div>
      {/* ================= HERO — one headline, the cut-out car, then the search =================
          The car is public/hero-car.webp. The section pulls itself up under the sticky header by the
          same amount as before (see Navbar). */}
      <section className="relative isolate -mt-[calc(4rem+env(safe-area-inset-top,0px))] overflow-hidden">
        <div
          aria-hidden
          className="hero-bg pointer-events-none absolute inset-0"
          style={{ background: 'linear-gradient(180deg, var(--hero-top) 0%, var(--color-bg) 100%)' }}
        />

        <div className="relative z-10 mx-auto max-w-[1400px] px-5 pb-16 pt-24 sm:px-8 sm:pt-28 lg:px-10">
          <Reveal className="reveal-blur">
            <p className="text-balance text-center text-label font-semibold uppercase tracking-[0.14em] text-muted">
              {t('Wherever there’s a road, there’s a CX.')}
            </p>
            {/* The first line fills the width; the second is sized from it, so the two keep their order. */}
            <FitHeading
              as="h1"
              max={108}
              className="mt-3 text-center font-display text-[12vw] font-black uppercase leading-[0.9] tracking-[-0.03em] text-ink"
            >
              <span className="sr-only">{t('Premium cars. Real local hosts.')}</span>
              <span data-fit className="inline-block whitespace-nowrap"><Letters text={t('Premium cars.')} /></span>
              <span aria-hidden className="mt-[0.2em] block text-[max(1.15rem,0.34em)] font-medium normal-case leading-tight tracking-[-0.01em] text-muted">
                {t('Real local hosts.')}
              </span>
            </FitHeading>
          </Reveal>

          {/* -------- The car: it stands still, the lights switch on and the exhaust pops twice as the
              page opens (CSS only, see .hero-car in index.css). -------- */}
          <Reveal delay={80} className="reveal-blur">
            <div ref={stageRef} className="relative mx-auto mt-4 w-full select-none sm:mt-5 sm:max-w-[600px]">
              {/* A soft pool of green light behind the car, so it stands in a place */}
              <span
                aria-hidden
                className="pointer-events-none absolute left-1/2 top-1/2 h-[125%] w-full -translate-x-1/2 -translate-y-1/2 rounded-[50%]"
                style={{ background: 'radial-gradient(closest-side, rgba(0,222,84,0.24), rgba(0,222,84,0.08) 55%, rgba(0,222,84,0) 78%)', filter: 'blur(14px)' }}
              />
              <div
                className="hero-car relative w-full"
                style={{ aspectRatio: '859 / 386', top: 'calc(var(--hero-p, 0) * 14px)' }}
              >
                <div className="hero-car-body relative h-full w-full">
                  <span aria-hidden className="hero-shadow" />
                  <span aria-hidden className="hero-flame" style={{ top: '45%', animationDelay: '0.75s' }} />
                  <span aria-hidden className="hero-flame" style={{ top: '55%', animationDelay: '0.95s' }} />
                  <span aria-hidden className="hero-beam" style={{ top: '20%', ['--r' as string]: '7deg' }} />
                  <span aria-hidden className="hero-beam" style={{ top: '81%', ['--r' as string]: '-7deg' }} />
                  <span aria-hidden className="hero-lamp hero-head" style={{ left: '8.8%', top: '20%', ['--r' as string]: '-38deg' }} />
                  <span aria-hidden className="hero-lamp hero-head" style={{ left: '8.7%', top: '81%', ['--r' as string]: '38deg' }} />
                  <span aria-hidden className="hero-lamp hero-tail" style={{ left: '92.4%', top: '20.5%', ['--r' as string]: '42deg' }} />
                  <span aria-hidden className="hero-lamp hero-tail" style={{ left: '94.4%', top: '76%', ['--r' as string]: '-55deg' }} />
                  <img
                    src="/hero-car.webp?v=3"
                    alt={t('A premium CX car')}
                    width={859}
                    height={386}
                    fetchPriority="high"
                    draggable={false}
                    className="relative block h-full w-full"
                  />
                </div>
              </div>
            </div>
          </Reveal>

          {/* -------- Search -------- */}
          <Reveal delay={140}>
            <div className="mx-auto mt-6 w-full max-w-4xl">
              <SearchBar />
            </div>
          </Reveal>

          <Reveal delay={200}>
            <ul className="mt-5 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-detail text-muted">
              <li className="flex items-baseline gap-1.5">
                {t('From')}
                <span className="font-display text-lg font-bold text-accent">{cheapest != null ? eur(cheapest) : '—'}</span>
                {t('/day')}
              </li>
              <li className="flex items-center gap-1.5"><Icon name="globe" size={16} />{t('Worldwide')}</li>
              <li className="flex items-center gap-1.5"><Icon name="shield" size={16} />{t('Protected trips')}</li>
            </ul>
          </Reveal>

          <Reveal delay={240}>
            <div className="mt-6 flex justify-center">
              <Link to="/list-your-car" className="btn btn-accent-bright btn-lg">
                {t('List Your Car')} <Icon name="arrowRight" size={17} />
              </Link>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ================= SWIPE — find your car by swiping (+ a small invite to X) ================= */}
      {LAUNCH_HOLD ? (
        <PhoneScrollHero
          titleComponent={
            <>
              <p className="eyebrow">{t('Opening 10 November')}</p>
              <h2 className="mt-3 font-display text-[2.4rem] font-semibold leading-[1.02] tracking-[-0.03em] text-ink text-balance sm:text-[3.4rem] md:text-[4.5rem]">
                {t('Your moment.')}
                <br />
                {t('Your car.')}
              </h2>
            </>
          }
        >
          {/* the woman on the phone screen, with the countdown over her */}
          <video
            src="https://cdn.21st.dev/assets/mirror/08/087016656d54314ba07a3fd493f37c05a648544cd7b22137373ad7dd104a4340.mp4"
            autoPlay
            muted
            loop
            playsInline
            preload="metadata"
            aria-hidden="true"
            className="h-full w-full object-cover"
          />
          <div aria-hidden className="absolute inset-x-0 bottom-0 h-[55%] bg-gradient-to-t from-black/85 via-black/45 to-transparent" />
          <div className="absolute inset-x-0 bottom-0 z-10 px-3 pb-6">
            <p className="mb-2 text-center text-[11px] font-semibold uppercase tracking-[0.2em] text-white/80">{t('Work in progress')}</p>
            <LaunchCountdown light />
          </div>
        </PhoneScrollHero>
      ) : (
      <section className="container-page section-tight">
        <div className="mx-auto max-w-md sm:max-w-lg">
          <p className="eyebrow">{t('Swipe to find')}</p>
          <BlurText as="h2" className="mt-3 font-display text-[2.15rem] font-semibold leading-[1.04] tracking-[-0.028em] text-ink text-balance sm:text-[3rem]" text={t('Find your car by swiping.')} />
          <p className="mt-3 text-copy leading-relaxed text-muted">
            {t('Swipe right to save a car, left to skip it. Tap View to see it.')}
          </p>
          <div className="mt-7 -mx-5">
            <FindCarDeck />
          </div>
          <Link to="/browse" className="btn btn-lg mt-6 border border-line-strong bg-surface text-ink">
            {t('Browse all cars')} <Icon name="arrowRight" size={17} />
          </Link>
          <ConciergeLauncher className="mt-4 flex w-full items-center gap-3 rounded-2xl bg-surface p-3 text-left shadow-hair ring-1 ring-black/[0.05] transition-transform active:scale-[0.99]">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-panel"><ConciergeMark size={32} /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold text-ink">{t('Not sure which one? Ask X')}</span>
              <span className="block truncate text-detail text-muted">{t('Tell it how you want to drive')}</span>
            </span>
            <Icon name="chevronRight" size={16} className="shrink-0 text-faint" />
          </ConciergeLauncher>
        </div>
      </section>
      )}

      {/* ================= HOW IT WORKS — four real steps (the last one is the delivery), one glance ================= */}
      <section className="container-page section-tight">
        <SectionHead
          eyebrow={t('How it works')}
          title={t('From search to your door in four steps.')}
          action={
            <Link
              to="/how-it-works"
              className="hit-44 inline-flex items-center gap-1.5 text-body font-medium text-accent transition-colors hover:text-accent-600"
            >
              {t('Learn more')} <Icon name="arrowRight" size={15} />
            </Link>
          }
        />
        <div ref={howRef} className="mt-8">
          {howNear ? (
            <Suspense fallback={howStatic}>
              <StickySteps
                stepWord={t('How it works')}
                cta={{ label: t('Find a car near you'), to: '/browse' }}
                steps={howSteps.map((st, i) => ({
                  icon: st.icon,
                  label: t('Step {n}', { n: i + 1 }),
                  title: t(st.title),
                  desc: t(st.desc),
                  image: howImages[i],
                  position: howPositions[i],
                  scene: i === 0 ? <FindPoster /> : undefined,
                }))}
              />
            </Suspense>
          ) : (
            howStatic
          )}
        </div>
        {/* CX Delivery: the photo on its own, then how it works at checkout */}
        <ScrollRevealImage
          src="/home/delivery-1122.webp"
          srcSet="/home/delivery-800.webp 800w, /home/delivery-1122.webp 1122w"
          position="50% 40%"
          alt={t('Your car, delivered to your door')}
          className="mt-10 h-[30rem] sm:h-[36rem]"
        >
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-noir/45 via-transparent to-transparent" />
          <span className="absolute bottom-4 left-4 inline-flex items-center gap-2 rounded-full bg-white/90 px-3.5 py-2 text-caption font-semibold text-ink shadow-hair backdrop-blur">
            <Icon name="pin" size={14} className="text-accent" /> {t('Delivered to your door')}
          </span>
        </ScrollRevealImage>
        <Reveal>
          <div className="mt-8 rounded-[1.75rem] border border-line bg-surface px-5 py-7 sm:px-10 sm:py-10 lg:grid lg:grid-cols-2 lg:items-center lg:gap-14">
            <div>
              <p className="eyebrow">{t('CX Delivery')}</p>
              <h3 className="mt-2 font-display text-[1.7rem] font-semibold leading-[1.08] tracking-[-0.02em] text-ink text-balance sm:text-[2.2rem]">{t('Your journey starts at your door.')}</h3>
            </div>
            <div className="mt-6 lg:mt-0">
              <ul className="space-y-3">
                {[
                  'Choose delivery at checkout, to the address you pick',
                  'Hosts set their own delivery fee — you see it before you pay',
                  'Prefer to collect? Pick up from your host instead',
                ].map((line) => (
                  <li key={line} className="flex items-start gap-3 text-body text-ink-soft">
                    <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-accent-050 text-accent-700">
                      <Icon name="check" size={12} strokeWidth={3} />
                    </span>
                    {t(line)}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ================= SIGNAL — the community advantage ================= */}
      <section className="container-page section">
        <Reveal>
          <div className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-16">
            <div>
              <p className="inline-flex items-center gap-2.5 rounded-full border border-accent-bright/30 bg-accent-050 py-1.5 pl-3.5 pr-4 text-label font-semibold uppercase tracking-[0.2em] text-accent-700 shadow-hair">
                <SignalS size={17} animated />
                {t('CX SIGNAL')}
              </p>
              <BlurText as="h2" className="mt-5 max-w-xl font-display text-3xl font-semibold leading-[1.05] text-ink text-balance sm:text-5xl" text={t('Great drives deserve to be shared.')} />
              <p className="mt-3 max-w-md text-copy leading-snug text-muted">
                {t('News, new cars and real stories from the CX world.')}
              </p>
              <ul className="mt-5 grid grid-cols-3 gap-2">
                {([
                  { kind: 'broadcast', title: 'Straight from CX' },
                  { kind: 'heart', title: 'Real stories' },
                  { kind: 'growth', title: 'A stage for your car' },
                ] as { kind: ProtectionKind; title: string }[]).map((f) => (
                  <li key={f.title} className="flex flex-col items-start gap-2 rounded-2xl border border-line bg-surface p-3">
                    <ProtectionIcon kind={f.kind} size="sm" />
                    <span className="text-detail font-semibold leading-tight text-ink">{t(f.title)}</span>
                  </li>
                ))}
              </ul>
              <Link to="/signal" className="btn btn-primary btn-lg mt-6">
                {t('Open Signal')} <Icon name="arrowRight" size={17} />
              </Link>
            </div>
            <SignalDeck />
          </div>
          <div className="mt-12"><PostMarquee /></div>
        </Reveal>
      </section>

      {/* ================= PROTECTION — the team, and four promises ================= */}
      <ProtectionTeam />

      {/* ================= HOSTS — turn a parked car into income ================= */}
      <section className="container-page section-tight">
        <Reveal>
          <p className="eyebrow">{t('For car owners')}</p>
          <BlurText as="h2" className="mt-3 max-w-2xl font-display text-[2.15rem] font-semibold leading-[1.04] tracking-[-0.028em] text-ink text-balance sm:text-[3rem]" text={t('Your car is parked. It could be earning.')} />
          <p className="mt-3 max-w-lg text-copy leading-relaxed text-muted">
            {t('Share the car you love with drivers who will treat it right. Set your own price, decide how it is handed over, and stay in control of every trip.')}
          </p>
        </Reveal>
        <div className="mt-8"><OwnersBento /></div>
      </section>

      {/* ================= FAQ — the real answers from the Help Center ================= */}
      <section className="container-page section-tight">
        <Reveal>
          <div className="grid gap-8 lg:grid-cols-[1fr_1.4fr] lg:gap-16">
            <div>
              <p className="eyebrow">{t('Good to know')}</p>
              <BlurText as="h2" className="mt-3 font-display text-[2.15rem] font-semibold leading-[1.04] tracking-[-0.028em] text-ink text-balance sm:text-[3rem]" text={t('Questions, answered.')} />
              <p className="mt-4 max-w-sm text-copy leading-relaxed text-muted text-pretty">
                {t('The essentials about booking, protection and cancellations — before you book.')}
              </p>
              <Link to="/help" className="hit-44 mt-5 inline-flex items-center gap-1.5 text-body font-semibold text-accent-700 transition-colors hover:text-accent-600">
                {t('Visit the Help Center')} <Icon name="arrowRight" size={16} />
              </Link>
            </div>
            {/* all the questions behind one tap; open, each one opens on its own as always */}
            <div className="rounded-3xl border border-line bg-white shadow-hair lg:self-start">
              <button
                type="button"
                onClick={() => setFaqOpen((o) => !o)}
                aria-expanded={faqOpen}
                aria-controls="home-faq-list"
                className="flex w-full items-center justify-between gap-4 px-5 py-5 text-left sm:px-8"
              >
                <span>
                  <span className="block font-display text-[1.15rem] font-semibold leading-tight text-ink">{faqOpen ? t('Hide the questions') : t('See all the questions')}</span>
                  <span className="mt-0.5 block text-detail text-muted">{t('{n} questions', { n: HOME_FAQS.length })}</span>
                </span>
                <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-full bg-panel text-ink transition-transform duration-300 ${faqOpen ? 'rotate-180' : ''}`}>
                  <Icon name="chevronDown" size={18} />
                </span>
              </button>
              <div id="home-faq-list" className="grid transition-[grid-template-rows] duration-300 ease-out" style={{ gridTemplateRows: faqOpen ? '1fr' : '0fr' }}>
                <div className="min-h-0 overflow-hidden" {...(faqOpen ? {} : { inert: true })}>
                  <div className="border-t border-line px-5 pb-2 sm:px-8">
                    {HOME_FAQS.map((f) => (
                      <FaqItem key={f.q} q={t(f.q)} a={t(f.a)} />
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </Reveal>
      </section>

      {/* ================= FINAL CTA — light, quiet, no glow ================= */}
      <section className="container-page mt-20 mb-6 sm:mt-24">
        <div className="mx-auto max-w-[36rem] text-center">
          <h2 className="sr-only">{t('Ready for your next journey?')}</h2>
          {/* light theme: only the writing and the car, no background */}
          <div className="dark:hidden"><MomentReveal alt={t('Your moment. Your car.')} /></div>
          {/* dark theme: the same artwork on its paper (the black car and the ink would vanish on a dark page) */}
          <div className="hidden dark:block">
            <ScrollRevealImage
              src="/home/moment-1254.webp"
              srcSet="/home/moment-800.webp 800w, /home/moment-1254.webp 1254w"
              alt={t('Your moment. Your car.')}
              className="aspect-square"
              fromWidth={72}
              fromScale={1.2}
            />
          </div>
          <Reveal>
            <div className="mt-7 flex flex-col items-center gap-5">
              <p className="max-w-md text-copy leading-relaxed text-muted">
                {t('Premium cars from verified hosts, around the world.')}
              </p>
              <Link to="/browse" className="btn btn-accent-bright btn-lg">
                {t('Explore Cars')} <Icon name="arrowRight" size={17} />
              </Link>
            </div>
          </Reveal>
        </div>
      </section>
    </div>
  );
}
