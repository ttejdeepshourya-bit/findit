import { useEffect, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard';
import { AuthModal } from './components/AuthModal';
import { BrowseCatalog } from './components/BrowseCatalog';
import { LandingPage } from './components/LandingPage';
import { Navbar, type AppRoute } from './components/Navbar';
import { ReportForm } from './components/ReportForm';
import { UserDashboard } from './components/UserDashboard';
import {
  fetchCurrentUser,
  fetchPublicStats,
  fetchUserDashboard,
  logoutSession,
  type RecentRecoveryItem,
} from './lib/api';
import { signOutFirebase } from './lib/firebase';
import {
  DEFAULT_MATCHING_WEIGHTS,
  type MatchingWeights,
  type PublicStats,
  type UserProfile,
} from './types/domain';

export default function App() {
  const [route, setRoute] = useState<AppRoute>('landing');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const [stats, setStats] = useState<PublicStats>({
    totalLostReports: 4,
    totalFoundReports: 4,
    totalMatchesFound: 2,
    successfulRecoveries: 1,
    recoveryRatePercent: 90,
    avgMatchTimeMinutes: 14,
  });
  const [recentRecoveries, setRecentRecoveries] = useState<RecentRecoveryItem[]>([]);
  const [weights, setWeights] = useState<MatchingWeights>(DEFAULT_MATCHING_WEIGHTS);

  const refreshPublic = () => {
    fetchPublicStats()
      .then((res) => {
        setStats(res.stats);
        setRecentRecoveries(res.recentRecoveries);
        setWeights(res.weights);
      })
      .catch((err) => {
        console.error('Stats fetch error:', err);
      });
  };

  useEffect(() => {
    refreshPublic();
    fetchCurrentUser().then((res) => {
      if (res?.user) {
        setUser(res.user);
        fetchUserDashboard()
          .then((d) => setUnreadCount(d.summary.unreadNotifications))
          .catch(() => {});
      }
    });
  }, []);

  const handleNavigate = (next: AppRoute) => {
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (next === 'landing') {
      refreshPublic();
    }
  };

  const handleAuthenticated = (authedUser: UserProfile) => {
    setUser(authedUser);
    fetchUserDashboard()
      .then((d) => setUnreadCount(d.summary.unreadNotifications))
      .catch(() => {});
    if (route === 'landing' || route === 'browse') {
      setRoute(authedUser.role === 'admin' ? 'admin' : 'dashboard');
    }
  };

  const handleLogout = async () => {
    await Promise.all([logoutSession(), signOutFirebase()]);
    setUser(null);
    setUnreadCount(0);
    if (route === 'admin') {
      setRoute('landing');
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <Navbar
        currentRoute={route}
        user={user}
        unreadCount={unreadCount}
        onNavigate={handleNavigate}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleLogout}
      />

      <div className="flex-1">
        {route === 'landing' && (
          <LandingPage
            stats={stats}
            recentRecoveries={recentRecoveries}
            weights={weights}
            onNavigate={handleNavigate}
          />
        )}

        {route === 'browse' && <BrowseCatalog onNavigate={handleNavigate} />}

        {route === 'report-lost' && (
          <ReportForm
            mode="lost"
            user={user}
            onOpenAuth={() => setAuthOpen(true)}
            onNavigate={handleNavigate}
          />
        )}

        {route === 'report-found' && (
          <ReportForm
            mode="found"
            user={user}
            onOpenAuth={() => setAuthOpen(true)}
            onNavigate={handleNavigate}
          />
        )}

        {route === 'dashboard' && (
          <UserDashboard
            user={user}
            onOpenAuth={() => setAuthOpen(true)}
            onNavigate={handleNavigate}
            onUserUpdated={setUser}
            onUnreadCountChange={setUnreadCount}
          />
        )}

        {route === 'admin' && (
          <AdminDashboard user={user} onWeightsUpdated={setWeights} />
        )}
      </div>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
