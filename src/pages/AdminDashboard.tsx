import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon, type IconName } from '../components/Icon';
import { Logo } from '../components/primitives';
import { SpotlightLogo } from '../components/SpotlightLogo';
import { useAuth } from '../lib/auth';
import { VerificationsPanel, UsersPanel, BookingsPanel, CarsPanel } from '../components/admin/panels';
import { SignalDemoPanel } from '../components/admin/SignalDemoPanel';
import { SpotlightPanel } from '../components/admin/SpotlightPanel';
import { AdsPanel } from '../components/admin/AdsPanel';
import { PayoutsPanel } from '../components/admin/PayoutsPanel';
import { ReportsPanel } from '../components/admin/ReportsPanel';
import { CatalogPanel } from '../components/admin/CatalogPanel';
import { ReviewPanel } from '../components/admin/ReviewPanel';
import { AnnouncementsPanel } from '../components/admin/AnnouncementsPanel';
import { CasesPanel } from '../components/admin/CasesPanel';
import { MediaPanel } from '../components/admin/MediaPanel';
import { SubmissionsPanel } from '../components/admin/SubmissionsPanel';

type Tab = 'verifications' | 'users' | 'bookings' | 'cars' | 'spotlight' | 'ads' | 'payouts' | 'reports' | 'announcements' | 'cases' | 'media' | 'submissions' | 'catalog' | 'review' | 'signal-demo';

const TABS: { id: Tab; label: string; icon: IconName }[] = [
  { id: 'verifications', label: 'Verifications', icon: 'shield' },
  { id: 'submissions', label: 'SIGNAL inbox', icon: 'camera' },
  { id: 'users', label: 'Users', icon: 'users' },
  { id: 'bookings', label: 'Bookings', icon: 'trips' },
  { id: 'review', label: 'Review', icon: 'checkCircle' },
  { id: 'cars', label: 'Cars', icon: 'cars' },
  { id: 'spotlight', label: 'Spotlight', icon: 'star' },
  { id: 'ads', label: 'Sponsored', icon: 'euro' },
  { id: 'payouts', label: 'Payouts', icon: 'wallet' },
  { id: 'reports', label: 'Reports', icon: 'shield' },
  { id: 'announcements', label: 'Announcements', icon: 'bell' },
  { id: 'cases', label: 'Cases', icon: 'pin' },
  { id: 'media', label: 'Media', icon: 'image' },
  { id: 'catalog', label: 'Catalog', icon: 'cars' },
  { id: 'signal-demo', label: 'Signal Demo', icon: 'sparkles' },
];

export default function AdminDashboard() {
  const { signOut, profile } = useAuth();
  const [tab, setTab] = useState<Tab>(() => {
    // the page can be opened on a given tab with a #hash (a notification links to #reports)
    const h = typeof window !== 'undefined' ? window.location.hash.replace('#', '') : '';
    const known: Tab[] = ['verifications', 'users', 'bookings', 'cars', 'spotlight', 'ads', 'payouts', 'reports', 'announcements', 'cases', 'media', 'submissions', 'catalog', 'review', 'signal-demo'];
    return (known as string[]).includes(h) ? (h as Tab) : 'verifications';
  });

  const handleSignOut = async () => {
    await signOut();
    window.location.assign('/');
  };

  return (
    <div className="min-h-dvh bg-bg">
      <header className="sticky top-0 z-40 flex min-h-16 items-center gap-4 border-b border-line bg-surface/90 px-5 pt-safe backdrop-blur-xl">
        <Logo variant="symbol" />
        <div>
          <p className="font-display text-body font-semibold text-ink">Admin</p>
          <p className="text-caption text-muted">{(profile?.full_name || '').split(' ')[0] || 'Signed in'}</p>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Link to="/" className="btn btn-secondary btn-sm">Back to site</Link>
          <button onClick={handleSignOut} className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-panel" aria-label="Sign out">
            <Icon name="logout" size={17} />
          </button>
        </div>
      </header>

      <div className="container-page py-6">
        <nav className="mb-6 flex gap-1.5 overflow-x-auto rounded-xl border border-line bg-panel/60 p-1.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-2 text-detail font-medium transition-colors ${
                tab === t.id ? 'bg-ink text-white' : 'text-ink-soft hover:bg-white'
              }`}
            >
              {t.id === 'spotlight' ? <SpotlightLogo size={20} /> : <Icon name={t.icon} size={16} />} {t.label}
            </button>
          ))}
        </nav>

        {tab === 'verifications' && <VerificationsPanel />}
        {tab === 'users' && <UsersPanel />}
        {tab === 'bookings' && <BookingsPanel />}
        {tab === 'cars' && <CarsPanel />}
        {tab === 'spotlight' && <SpotlightPanel />}
        {tab === 'ads' && <AdsPanel />}
        {tab === 'payouts' && <PayoutsPanel />}
        {tab === 'reports' && <ReportsPanel />}
        {tab === 'announcements' && <AnnouncementsPanel />}
        {tab === 'cases' && <CasesPanel />}
        {tab === 'media' && <MediaPanel />}
        {tab === 'submissions' && <SubmissionsPanel />}
        {tab === 'catalog' && <CatalogPanel />}
        {tab === 'review' && <ReviewPanel />}
        {tab === 'signal-demo' && <SignalDemoPanel />}
      </div>
    </div>
  );
}
