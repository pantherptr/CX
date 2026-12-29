import { useCallback, useEffect, useLayoutEffect, useRef, useState, lazy, Suspense } from 'react';
import { Routes, Route, Outlet, useLocation, useNavigationType, Navigate, useParams } from 'react-router-dom';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { BatPullToRefresh } from './components/BatPullToRefresh';
import { EdgeSwipeBack } from './components/EdgeSwipeBack';
import { WorkspaceTracker } from './lib/workspace';
import { setInSignal } from './lib/theme';
import { applyPageMeta, staticMeta } from './lib/pageMeta';
import { preloadMap } from './lib/mapPreload';
import { PremiumInitialLoader, PremiumPageLoader } from './components/PremiumLoader';
import { ProtectedRoute } from './components/ProtectedRoute';
import { PublicOnlyRoute } from './components/PublicOnlyRoute';
import { HostRoute } from './components/HostRoute';
import { AdminRoute } from './components/AdminRoute';
import { OwnerRoute } from './components/OwnerRoute';
import { BottomNav, useBottomNavVisible } from './components/BottomNav';
import { useMediaQuery } from './components/motion';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Toaster } from './lib/store';
import { useAuth } from './lib/auth';
import { CompareTray } from './components/CompareTray';
import { MaintenanceGate } from './components/MaintenanceGate';
import { NotificationToaster } from './components/NotificationToaster';
import { InstallSheet, InstallBanner } from './components/InstallApp';
import { CommandPalette } from './components/CommandPalette';

// Eager — the three routes a first-time visitor actually lands on. Keeping
// these in the main chunk avoids a loading flash on the critical path.
import Home from './pages/Home';
import CountryGateway from './pages/CountryGateway';
import { IS_APP } from './lib/appMode';
import { WelcomePass } from './components/WelcomePass';
import ScanPass from './pages/ScanPass';
import SignalReels from './pages/SignalReels';
import SignalCreator from './pages/SignalCreator';
import { useLocale } from './lib/i18n';
const Browse = lazy(() => import('./pages/Browse'));
const CarDetails = lazy(() => import('./pages/CarDetails'));
import NotFound from './pages/NotFound';

// Lazy — everything else. Most of these are behind auth (Booking,
// TripDetails, ListCar, the dashboards, Settings) so an anonymous visitor
// was previously downloading ~3,500 lines of code they could never reach.
// Split per route so each page's cost is paid only when it's opened.
const Compare = lazy(() => import('./pages/Compare'));
const Signal = lazy(() => import('./pages/Signal'));
const Booking = lazy(() => import('./pages/Booking'));
const ListCar = lazy(() => import('./pages/ListCar'));
const HostLanding = lazy(() => import('./pages/HostLanding'));
const ManageCar = lazy(() => import('./pages/ManageCar'));
const Terms = lazy(() => import('./pages/Legal').then((m) => ({ default: m.Terms })));
const Privacy = lazy(() => import('./pages/Legal').then((m) => ({ default: m.Privacy })));
const Cancellation = lazy(() => import('./pages/Legal').then((m) => ({ default: m.Cancellation })));
const HowItWorks = lazy(() => import('./pages/HowItWorks'));
const About = lazy(() => import('./pages/About'));
const Login = lazy(() => import('./pages/Login'));
const Signup = lazy(() => import('./pages/Signup'));
const Help = lazy(() => import('./pages/Help'));
const CustomerDashboard = lazy(() => import('./pages/CustomerDashboard'));
const OwnerHome = lazy(() => import('./pages/OwnerHome'));
const HostDashboard = lazy(() => import('./pages/HostDashboard'));
const Messages = lazy(() => import('./pages/Messages'));
const Notifications = lazy(() => import('./pages/Notifications'));
const Settings = lazy(() => import('./pages/Settings'));
const TripDetails = lazy(() => import('./pages/TripDetails'));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard'));
const OwnerDashboard = lazy(() => import('./pages/OwnerDashboard'));

// Dev-only layout fixture (hardcoded numbers, no real data) — the import
// itself is gated the same as the route below so it's excluded from a
// production build entirely, not just hidden behind a check at runtime.
const SignalMetricsPreview = import.meta.env.DEV
  ? lazy(() => import('./pages/dev/SignalMetricsPreview'))
  : null;

// Every /signal* path (Official, Community, and both spaces' post/profile/
// highlight overlays) renders the same <Signal/> shell — see the `pageKey`
// use below and SIGNAL_ROUTE's twin in BottomNav.tsx.
const SIGNAL_ROUTE = /^\/signal(\/|$)/;
// Which of the two spaces a Signal path belongs to, or null outside Signal
// entirely — used to tell "opened/closed an overlay, same space" (keep
// scroll — Signal.tsx owns one scrollable feed underneath any overlay,
// and resetting it here would throw away the reader's place every time
// they open then close a post) apart from "switched Official<->Community"
// (a genuinely different feed — scroll to top like any tab switch).
function signalSpaceOf(pathname: string): 'official' | 'community' | null {
  if (!SIGNAL_ROUTE.test(pathname)) return null;
  return pathname.startsWith('/signal/community') ? 'community' : 'official';
}

// Warm every main page's code in the background once the app is idle, so moving between pages never
// meets a loading screen: the click lands on a chunk that is already there. Skipped on Data Saver.
const WARM_ORDER: Array<() => Promise<unknown>> = [
  () => import('./pages/Signal'),
  () => import('./pages/Browse'),
  () => preloadMap(),
  () => import('./pages/CarDetails'),
  () => import('./pages/Messages'),
  () => import('./pages/Notifications'),
  () => import('./pages/CustomerDashboard'),
  () => import('./pages/Settings'),
  () => import('./pages/HostDashboard'),
  () => import('./pages/TripDetails'),
  () => import('./pages/Booking'),
  () => import('./pages/ListCar'),
  () => import('./pages/ManageCar'),
];
function useWarmRoutes() {
  useEffect(() => {
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    // Not under automation (tests wait for the network to go quiet) and not on Data Saver.
    if (conn?.saveData || navigator.webdriver) return;
    let cancelled = false;
    let i = 0;
    const w = window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number };
    const idle = (cb: () => void) => {
      if (w.requestIdleCallback) w.requestIdleCallback(cb, { timeout: 4000 });
      else window.setTimeout(cb, 1500);
    };
    const next = () => {
      if (cancelled || i >= WARM_ORDER.length) return;
      void WARM_ORDER[i++]().catch(() => {}).finally(() => idle(next));
    };
    const start = window.setTimeout(() => idle(next), 2500);
    return () => { cancelled = true; window.clearTimeout(start); };
  }, []);
}

// Where each history entry was scrolled to. Going back/forward puts the page where it was left; opening
// something new starts at the top. Kept in sessionStorage so a reload of the app keeps the places too.
const SCROLL_STORE = 'cx-scroll-pos';
const scrollPositions: Record<string, number> = (() => {
  try { return JSON.parse(sessionStorage.getItem(SCROLL_STORE) || '{}'); } catch { return {}; }
})();
function persistScrollPositions() {
  try {
    const keys = Object.keys(scrollPositions);
    if (keys.length > 60) for (const k of keys.slice(0, keys.length - 60)) delete scrollPositions[k];
    sessionStorage.setItem(SCROLL_STORE, JSON.stringify(scrollPositions));
  } catch { /* storage unavailable */ }
}

function ScrollToTop() {
  const { pathname, hash, key } = useLocation();
  const navType = useNavigationType();
  useEffect(() => {
    // We restore positions ourselves; the browser's own restoration would fight it.
    try { window.history.scrollRestoration = 'manual'; } catch { /* ignore */ }
  }, []);
  const prevPathname = useRef(pathname);
  const keyRef = useRef(key);

  // Remember the scroll of the entry on screen. The key switches in a layout effect (right after the new
  // page is committed, before the browser reports any scroll caused by the page changing height), so the
  // old entry keeps the last position the reader really had.
  useLayoutEffect(() => { keyRef.current = key; }, [key]);
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => { raf = 0; scrollPositions[keyRef.current] = window.scrollY; });
    };
    const onHide = () => { scrollPositions[keyRef.current] = window.scrollY; persistScrollPositions(); };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onHide);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);

  useEffect(() => {
    const prevSpace = signalSpaceOf(prevPathname.current);
    prevPathname.current = pathname;
    if (prevSpace && prevSpace === signalSpaceOf(pathname)) return;
    if (navType === 'POP' && !hash) {
      const target = scrollPositions[key] ?? 0;
      if (target <= 0) {
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
        return;
      }
      // The page (a lazy chunk, then its data) may still be growing: wait until it is tall enough.
      let cancelled = false;
      let tries = 0;
      const stop = () => { cancelled = true; };
      window.addEventListener('touchstart', stop, { once: true, passive: true });
      window.addEventListener('wheel', stop, { once: true, passive: true });
      const tick = () => {
        if (cancelled) return;
        const room = document.documentElement.scrollHeight - window.innerHeight;
        if (room >= target - 2 || tries > 90) {
          window.scrollTo({ top: target, behavior: 'instant' as ScrollBehavior });
          return;
        }
        tries += 1;
        window.requestAnimationFrame(tick);
      };
      tick();
      return () => {
        cancelled = true;
        window.removeEventListener('touchstart', stop);
        window.removeEventListener('wheel', stop);
      };
    }
    if (!hash) {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      return;
    }

    // The target element (e.g. #trips, #saved) often belongs to a
    // route behind ProtectedRoute's async auth check, so it can mount
    // several frames after this effect fires. Poll briefly rather than
    // assuming one frame is enough — some hashes (e.g. /settings#payments)
    // select a tab rather than naming a real element, so give up and land
    // at the top if nothing shows up.
    let cancelled = false;
    let attempts = 0;
    const tryScroll = () => {
      if (cancelled) return;
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'instant' as ScrollBehavior, block: 'start' });
        return;
      }
      attempts += 1;
      if (attempts < 30) {
        window.requestAnimationFrame(tryScroll);
      } else {
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }
    };
    tryScroll();

    return () => {
      cancelled = true;
    };
  }, [pathname, hash, key, navType]);
  return null;
}

/** `/dashboard` is every signed-in account's "home" — but the Owner
 *  account doesn't rent cars, so the customer view (trips, saved cars,
 *  book-a-car) has nothing real to show it. Swapping the whole page here,
 *  rather than branching inside CustomerDashboard.tsx, keeps that already
 *  large file untouched and the Owner's home entirely separate. */
function DashboardHome() {
  const { profile } = useAuth();
  return (
    <>
      {profile?.is_owner ? <OwnerHome /> : <CustomerDashboard />}
      <WelcomePass />
    </>
  );
}

/** Signal was renamed from Empire — old /empire* links (already shared,
 *  bookmarked, or indexed) still need to land somewhere real rather than
 *  404. Redirects to the equivalent /signal* path, preserving whatever
 *  deep-link id was in the URL. */
function EmpireToSignalRedirect() {
  const { postId, highlightId } = useParams<{ postId?: string; highlightId?: string }>();
  if (postId) return <Navigate to={`/signal/post/${postId}`} replace />;
  if (highlightId) return <Navigate to={`/signal/highlight/${highlightId}`} replace />;
  return <Navigate to="/signal" replace />;
}

function ListCarEntry() {
  const { session, loading } = useAuth();
  if (loading) return null;
  return session ? <ListCar /> : <HostLanding />;
}

/** `/` is the country gateway until a visitor has picked a country; after
 *  that it is the Home page, in that country's language. */
function HomeEntry() {
  const { country } = useLocale();
  return country ? <Home /> : <CountryGateway />;
}

function MarketingLayout() {
  // The full marketing footer (product/company/support/legal columns,
  // socials, newsletter tone) belongs to the public site — an
  // authenticated session on a sidebar-less page (Browse, car details,
  // help, booking, list-a-car) should feel like the same private app as
  // the dashboard, which never renders this footer at all.
  const { session } = useAuth();
  const { country } = useLocale();
  const { pathname } = useLocation();
  const phoneWidth = useMediaQuery('(max-width: 1023px)');
  const { session: layoutSession } = useAuth();
  // The gateway is a page of its own — no navbar, no footer around it.
  if (pathname === '/' && !country) return <Outlet />;
  // Browse on a phone is a map page of its own (its own top bar, no site header or footer around it).
  if (pathname === '/browse' && phoneWidth && layoutSession) return <main id="main" tabIndex={-1} className="min-h-dvh outline-none"><Outlet /></main>;
  return (
    <div className="flex min-h-dvh flex-col">
      <Navbar />
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        <Outlet />
      </main>
      {!session && !IS_APP && <Footer />}
    </div>
  );
}

function useSplash(minMs = 2200) {
  const [visible, setVisible] = useState(() => !sessionStorage.getItem('cx-splashed'));
  const [hiding, setHiding] = useState(false);

  // Locks the underlying page's own scroll for as long as the splash
  // covers it — without this, a tall page behind the splash keeps its
  // scrollbar, which shrinks the fixed full-screen splash's own width
  // by the scrollbar's size and throws its centered content very
  // slightly off true viewport-center. A true full-screen overlay
  // shouldn't leave the page under it interactable anyway.
  useEffect(() => {
    if (!visible) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [visible]);

  // The clock starts when the splash's artwork is on screen (`ready`), so the whole
  // animation always plays; and never waits longer than a few seconds for the page's
  // other resources (slow fonts or photos used to leave it hanging).
  const [ready, setReady] = useState(false);
  const onReady = useCallback(() => setReady(true), []);
  useEffect(() => {
    if (!visible || !ready) return;
    const start = performance.now();
    let fired = false;
    const finish = () => {
      if (fired) return;
      fired = true;
      const wait = Math.max(0, minMs - (performance.now() - start));
      window.setTimeout(() => {
        setHiding(true);
        sessionStorage.setItem('cx-splashed', '1');
        window.setTimeout(() => setVisible(false), 520);
      }, wait);
    };
    const cap = window.setTimeout(finish, 3500);
    if (document.readyState === 'complete') finish();
    else window.addEventListener('load', finish, { once: true });
    return () => {
      window.clearTimeout(cap);
      window.removeEventListener('load', finish);
    };
  }, [visible, ready, minMs]);

  return { visible, hiding, onReady };
}

export default function App() {
  const location = useLocation();
  const splash = useSplash();
  const bottomNavVisible = useBottomNavVisible();
  // One stable key for the whole /signal* family instead of the raw
  // pathname — every variant (Official, Community, and both spaces' post/
  // profile/highlight overlays) renders the same <Signal/> shell, and
  // keying by the exact pathname forced React to fully unmount and
  // remount it — refetching the feed, Stories, pinned/featured, and
  // resetting scroll — on every single overlay open/close or space
  // switch. Signal.tsx already derives everything it needs (space, which
  // overlay if any) reactively from useLocation()/useParams(), so it
  // never needed a fresh mount for any of this in the first place. Every
  // other route keeps its exact previous per-pathname remount behavior.
  const pageKey = SIGNAL_ROUTE.test(location.pathname) ? '/signal' : location.pathname;
  // Pull-to-refresh (the bat): remounting the page re-runs all of its data
  // hooks. Not on SIGNAL (its feed has its own) nor on pages that hold form
  // state a remount would wipe (booking, listing a car, settings, sign-in).
  const [refreshNonce, setRefreshNonce] = useState(0);
  const pageNavType = useNavigationType();
  // Entering the site is not a page change: until the person navigates (a PUSH), the first screen (and any
  // redirect from it, e.g. / → /dashboard) appears in place, so the top bar does not slide in sideways.
  const hasNavigated = useRef(false);
  if (pageNavType === 'PUSH') hasNavigated.current = true;
  const pageNav = !hasNavigated.current ? 'entry' : pageNavType === 'POP' ? 'back' : 'forward';
  useEffect(() => { setInSignal(SIGNAL_ROUTE.test(location.pathname)); }, [location.pathname]);
  // Title, description, canonical and noindex follow the route (a car page then sets its own, see CarDetails)
  const { t: tMeta, lang: metaLang } = useLocale();
  useEffect(() => {
    if (location.pathname.startsWith('/cars/')) { applyPageMeta(location.pathname, null); return; }
    applyPageMeta(location.pathname, staticMeta(location.pathname, tMeta));
  }, [location.pathname, tMeta, metaLang]);
  useWarmRoutes();
  const pullEnabled =
    !SIGNAL_ROUTE.test(location.pathname) &&
    !/^\/(book|list-your-car|settings|login|signup|empire|host\/cars)(\/|$)/.test(location.pathname);
  return (
    <>
      {splash.visible && <PremiumInitialLoader hiding={splash.hiding} onReady={splash.onReady} />}
      <ScrollToTop />
      <a href="#main" className="skip-link">{tMeta('Skip to content')}</a>
      <NotificationToaster />
      <InstallSheet />
      <InstallBanner />
      <CommandPalette />
      <EdgeSwipeBack />
      <WorkspaceTracker />
      <BatPullToRefresh enabled={pullEnabled && !splash.visible} onRefresh={() => { setRefreshNonce((n) => n + 1); return new Promise<void>((r) => window.setTimeout(r, 600)); }} />
      {/* Outer safety net — the inner ErrorBoundary below only covers the
          routed page itself; MaintenanceGate, BottomNav, CompareTray and
          Toaster all render on every single page and sit outside it, so a
          crash in any of those would still take the whole app to a blank
          white screen unrecovered. This one catches that case too. */}
      <ErrorBoundary>
      <MaintenanceGate>
      <div key={`${pageKey}:${refreshNonce}`} data-nav={pageNav} className={`animate-page ${bottomNavVisible && !/^\/messages/.test(location.pathname) ? 'pb-[calc(5rem+env(safe-area-inset-bottom,0px))]' : ''}`}>
      {/* One boundary for every lazy route below. The fallback is
          deliberately quiet — a centred marque rather than a full-screen
          splash — because these chunks resolve in a few hundred ms on a
          warm connection and a heavy loader would read as slower than
          the navigation actually is. */}
      {/* Wraps the Suspense/Routes tree, inside the `key={pageKey}` div
          above — a render error on one page shows a real recovery screen
          instead of a blank white one (see ErrorBoundary's own header
          comment for why this app needed one at all), and navigating
          away to a different page remounts this along with everything
          else in that div, clearing the error automatically. */}
      <ErrorBoundary>
      <Suspense
        fallback={
          <div className="flex min-h-[60dvh] items-center justify-center" role="status" aria-label="Loading">
            <PremiumPageLoader size={80} />
          </div>
        }
      >
      <Routes location={location}>
        <Route element={<MarketingLayout />}>
          {/* Home, login and signup only make sense while signed out — an
              authenticated session bounces straight to the dashboard,
              whether arriving by direct URL, link, or browser back/forward. */}
          <Route element={<PublicOnlyRoute />}>
            <Route path="/" element={<HomeEntry />} />
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
          </Route>
          <Route path="/browse" element={<Browse />} />
          <Route path="/cars/:slug" element={<CarDetails />} />
          <Route path="/compare" element={<Compare />} />
          {/* Not wrapped in ProtectedRoute — the page itself shows a
              sign-in teaser for a signed-out visitor rather than a hard
              redirect, per its own spec. */}
          <Route path="/garage" element={<Navigate to="/dashboard" replace />} />
          <Route path="/how-it-works" element={<HowItWorks />} />
          <Route path="/about" element={<About />} />
          <Route path="/help" element={<Help />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/cancellation-policy" element={<Cancellation />} />

          {/* Signed-out visitors get the host landing page; the listing form itself needs an account. */}
          <Route path="/list-your-car" element={<ListCarEntry />} />

          {/* Booking needs a real signed-in user, but
              keep the marketing chrome (Navbar/Footer) rather than the
              dashboard shell — nest ProtectedRoute inside MarketingLayout
              for them. */}
          <Route element={<ProtectedRoute />}>
            <Route path="/book/:slug" element={<Booking />} />
          </Route>
        </Route>

        <Route element={<ProtectedRoute />}>
          <Route path="/dashboard" element={<DashboardHome />} />
          <Route path="/messages" element={<Messages />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/trips/:id" element={<TripDetails />} />

          <Route element={<HostRoute />}>
            <Route path="/host" element={<HostDashboard />} />
            <Route path="/host/cars/:carId" element={<ManageCar />} />
          </Route>

          <Route element={<AdminRoute />}>
            <Route path="/admin" element={<AdminDashboard />} />
          </Route>

          <Route element={<OwnerRoute />}>
            <Route path="/owner" element={<OwnerDashboard />} />
          </Route>
        </Route>

        {/* Signal is a deliberate sibling of MarketingLayout, not a child
            of it — it supplies 100% of its own chrome the same way the
            dashboard-area routes below opt out of MarketingLayout in favor
            of DashboardShell. No ProtectedRoute wrapper: the page itself
            shows a sign-in title screen for a signed-out visitor rather
            than a hard redirect. */}
        <Route path="/signal/reels" element={<SignalReels />} />
        <Route path="/signal/creator" element={<SignalCreator />} />
        <Route path="/scan" element={<ScanPass />} />
        <Route path="/signal" element={<Signal />} />
        {/* Deep links — a shared post/Highlight open the same Signal shell
            with the item focused in an overlay, rather than a standalone
            page, so "back" always returns to a live, scroll-preserved
            feed underneath. */}
        <Route path="/signal/spotlight" element={<Signal />} />
        <Route path="/signal/post/:postId" element={<Signal />} />
        <Route path="/signal/highlight/:highlightId" element={<Signal />} />
        <Route path="/signal/profile/:authorId" element={<Signal />} />
        {/* SIGNAL COMMUNITY — the same shell/component, reading its own
            pathname to know which space it's in (see Signal.tsx's `space`).
            Highlights stay Official-only, so there's no
            /signal/community/highlight/:id route. */}
        <Route path="/signal/community" element={<Signal />} />
        <Route path="/signal/community/post/:postId" element={<Signal />} />
        <Route path="/signal/community/profile/:authorId" element={<Signal />} />

        {/* Dev-only: hardcoded-number layout fixture, never present in a
            production build (see the gated import above). */}
        {SignalMetricsPreview && <Route path="/dev/signal-metrics" element={<SignalMetricsPreview />} />}

        {/* Signal was renamed from Empire — keep the old routes alive as
            redirects so links shared before the rename still resolve. */}
        <Route path="/empire" element={<EmpireToSignalRedirect />} />
        <Route path="/empire/post/:postId" element={<EmpireToSignalRedirect />} />
        <Route path="/empire/highlight/:highlightId" element={<EmpireToSignalRedirect />} />

        <Route path="*" element={<NotFound />} />
      </Routes>
      </Suspense>
      </ErrorBoundary>
      </div>
      <BottomNav />
      </MaintenanceGate>
      <CompareTray />
      <Toaster />
      </ErrorBoundary>
    </>
  );
}
