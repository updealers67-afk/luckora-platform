import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  History,
  Home,
  Shield,
  Ticket,
  Trophy,
  User
} from 'lucide-react';
import { apiFetch, getStoredToken, setStoredToken } from './api';
import {
  CounterSnapshot,
  DigitalTicket,
  DrawResultItem,
  NotificationItem,
  PrizeItem,
  SupportTicketItem,
  TransactionRecord,
  UserProfile
} from './types';
import { BrandLogo, PrototypeDisclaimerBanner } from './components/BrandMark';
import { ReserveDemoModal } from './components/ReserveDemoModal';
import { HomePage } from './pages/HomePage';
import { DailyDrawPage } from './pages/DailyDrawPage';
import { ResultsPage } from './pages/ResultsPage';
import { HowItWorksPage, SupportPage } from './pages/HowItWorksSupportPages';
import { AccountAndTicketsPage } from './pages/AccountAndTicketsPage';
import { AdminDashboard } from './pages/AdminDashboard';

type RouteId =
  | 'home'
  | 'daily-draw'
  | 'results'
  | 'how-it-works'
  | 'support'
  | 'tickets'
  | 'history'
  | 'profile'
  | 'admin';

export function App() {
  const [route, setRoute] = useState<RouteId>(() => {
    if (window.location.pathname.startsWith('/admin')) return 'admin';
    return 'home';
  });
  const [counter, setCounter] = useState<CounterSnapshot | null>(null);
  const [allDraws, setAllDraws] = useState<CounterSnapshot[]>([]);
  const [prizes, setPrizes] = useState<PrizeItem[]>([]);
  const [results, setResults] = useState<DrawResultItem[]>([]);
  const [streamConnected, setStreamConnected] = useState(false);

  const [user, setUser] = useState<UserProfile | null>(null);
  const [tickets, setTickets] = useState<DigitalTicket[]>([]);
  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicketItem[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [reserveOpen, setReserveOpen] = useState(false);

  const navigate = (next: RouteId | string) => {
    const r = next as RouteId;
    setRoute(r);
    setNotifOpen(false);
    const targetPath = r === 'admin' ? '/admin' : r === 'home' ? '/' : `/${r}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  useEffect(() => {
    const onPop = () => {
      const p = window.location.pathname.replace(/^\/+/, '');
      if (!p) setRoute('home');
      else if (p.startsWith('admin')) setRoute('admin');
      else if (['daily-draw', 'results', 'how-it-works', 'support', 'tickets', 'history', 'profile'].includes(p)) {
        setRoute(p as RouteId);
      }
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const loadPublicData = useCallback(async () => {
    try {
      const [todayRes, drawsRes, resultsRes] = await Promise.all([
        apiFetch<{ counter: CounterSnapshot; prizes: PrizeItem[] }>('/api/draws/today'),
        apiFetch<{ draws: CounterSnapshot[] }>('/api/draws'),
        apiFetch<{ results: DrawResultItem[] }>('/api/results')
      ]);
      setCounter(todayRes.counter);
      setPrizes(todayRes.prizes);
      setAllDraws(drawsRes.draws);
      setResults(resultsRes.results);
    } catch {
      // Keep UI resilient if backend is starting
    }
  }, []);

  const loadAccountData = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setTickets([]);
      setTransactions([]);
      setNotifications([]);
      setSupportTickets([]);
      return;
    }
    try {
      const me = await apiFetch<{ user: UserProfile }>('/api/account/me');
      setUser(me.user);
      const [tktRes, txRes, ntfRes, supRes] = await Promise.all([
        apiFetch<{ tickets: DigitalTicket[] }>('/api/account/tickets'),
        apiFetch<{ transactions: TransactionRecord[] }>('/api/account/transactions'),
        apiFetch<{ notifications: NotificationItem[] }>('/api/account/notifications'),
        apiFetch<{ tickets: SupportTicketItem[] }>('/api/account/support')
      ]);
      setTickets(tktRes.tickets);
      setTransactions(txRes.transactions);
      setNotifications(ntfRes.notifications);
      setSupportTickets(supRes.tickets);
    } catch {
      setStoredToken(null);
      setUser(null);
    }
  }, []);

  useEffect(() => {
    loadPublicData();
    loadAccountData();
  }, [loadPublicData, loadAccountData]);

  // Real-time SSE + WebSocket listener for Exact Ticket Counter
  useEffect(() => {
    const es = new EventSource('/api/stream/counter');
    es.onopen = () => setStreamConnected(true);
    es.addEventListener('counter', (evt) => {
      try {
        const snapshot = JSON.parse((evt as MessageEvent).data) as CounterSnapshot | null;
        if (snapshot) {
          setCounter(snapshot);
          setStreamConnected(true);
        }
      } catch {
        // ignore parse errors
      }
    });
    es.onerror = () => setStreamConnected(false);

    let ws: WebSocket | null = null;
    try {
      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${wsProto}//${window.location.host}/ws`);
      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg.type === 'COUNTER_UPDATE' && msg.data) {
            setCounter(msg.data);
            setStreamConnected(true);
          }
        } catch {
          // ignore
        }
      };
    } catch {
      // SSE still covers real-time updates
    }

    return () => {
      es.close();
      ws?.close();
    };
  }, []);

  if (route === 'admin') {
    return (
      <AdminDashboard
        user={user}
        liveCounter={counter}
        onUserUpdated={(u) => {
          setUser(u);
          if (u) loadAccountData();
        }}
        onExitAdmin={() => navigate('home')}
      />
    );
  }

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  const headerLinks: { id: RouteId; label: string }[] = [
    { id: 'home', label: 'Home' },
    { id: 'daily-draw', label: 'Daily Draw' },
    { id: 'results', label: 'Results' },
    { id: 'how-it-works', label: 'How It Works' },
    { id: 'support', label: 'Support' }
  ];

  const mobileNavItems: { id: RouteId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'home', label: 'HOME', icon: Home },
    { id: 'tickets', label: 'MY TICKETS', icon: Ticket },
    { id: 'results', label: 'RESULTS', icon: Trophy },
    { id: 'history', label: 'HISTORY', icon: History },
    { id: 'profile', label: 'PROFILE', icon: User }
  ];

  return (
    <div className="min-h-screen bg-[#0B0C10] text-[#F5F2EA] flex flex-col pb-20 md:pb-0">
      <PrototypeDisclaimerBanner />

      {/* Customer Header */}
      <header className="sticky top-0 z-40 bg-[#0B0C10]/90 backdrop-blur-md border-b border-[#D8B66D]/15">
        <div className="max-w-7xl mx-auto px-4 h-16 sm:h-20 flex items-center justify-between gap-4">
          <button type="button" onClick={() => navigate('home')} className="cursor-pointer text-left">
            <BrandLogo size="sm" />
          </button>

          <nav aria-label="Primary Navigation" className="hidden lg:flex items-center gap-1">
            {headerLinks.map((link) => {
              const active = route === link.id;
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => navigate(link.id)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-medium tracking-wide transition cursor-pointer ${
                    active
                      ? 'bg-[#1D1E24] text-[#F2D99B] border border-[#D8B66D]/30'
                      : 'text-[#A6A39B] hover:text-[#F5F2EA]'
                  }`}
                >
                  {link.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5 relative">
            {/* Notification Bell */}
            <button
              type="button"
              aria-label="Notifications"
              onClick={() => setNotifOpen((v) => !v)}
              className="relative p-2.5 rounded-xl bg-[#15161B] border border-[#D8B66D]/20 text-[#F5F2EA] hover:border-[#D8B66D]/50 transition cursor-pointer"
            >
              <Bell className="w-4 h-4 text-[#D8B66D]" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#35B879] text-[#0B0C10] text-[10px] font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-14 w-80 luxury-card rounded-2xl p-4 z-50 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#F2D99B]">Notifications</span>
                  <button
                    type="button"
                    onClick={() => navigate('profile')}
                    className="text-[11px] text-[#D8B66D] hover:underline cursor-pointer"
                  >
                    View all
                  </button>
                </div>
                {notifications.length === 0 ? (
                  <p className="text-xs text-[#A6A39B]">
                    {user ? 'No notifications.' : 'Sign in to view your demo notifications.'}
                  </p>
                ) : (
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {notifications.slice(0, 4).map((n) => (
                      <div key={n.id} className="p-2.5 rounded-xl bg-[#0B0C10] border border-white/10 text-[11px]">
                        <div className="font-semibold text-[#F5F2EA]">{n.title}</div>
                        <div className="text-[#A6A39B] mt-0.5">{n.message}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Login / Profile */}
            <button
              type="button"
              onClick={() => navigate('profile')}
              className="px-3.5 py-2 rounded-xl bg-[#1D1E24] border border-[#D8B66D]/30 text-xs font-semibold text-[#F2D99B] hover:border-[#F2D99B] transition inline-flex items-center gap-2 cursor-pointer"
            >
              <User className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{user ? user.fullName.split(' ')[0] : 'Login / Profile'}</span>
            </button>

            {/* Separate Admin Dashboard Portal Button */}
            <button
              type="button"
              onClick={() => navigate('admin')}
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#15161B] border border-white/10 text-[11px] font-semibold text-[#A6A39B] hover:text-[#F2D99B] hover:border-[#D8B66D]/30 transition cursor-pointer"
              title="Open Separate Admin Dashboard"
            >
              <Shield className="w-3.5 h-3.5 text-[#D8B66D]" />
              <span>Admin</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Page Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-8 sm:py-10">
        {route === 'home' && (
          <HomePage
            counter={counter}
            prizes={prizes}
            streamConnected={streamConnected}
            sampleTicket={tickets[0] || null}
            onNavigate={(p) => navigate(p)}
            onOpenReserveModal={() => setReserveOpen(true)}
          />
        )}
        {route === 'daily-draw' && (
          <DailyDrawPage
            counter={counter}
            allDraws={allDraws}
            prizes={prizes}
            streamConnected={streamConnected}
            onOpenReserveModal={() => setReserveOpen(true)}
          />
        )}
        {route === 'results' && <ResultsPage results={results} />}
        {route === 'how-it-works' && <HowItWorksPage />}
        {route === 'support' && (
          <SupportPage
            user={user}
            supportTickets={supportTickets}
            onSubmitted={loadAccountData}
            onRequireLogin={() => navigate('profile')}
          />
        )}
        {(route === 'tickets' || route === 'history' || route === 'profile') && (
          <AccountAndTicketsPage
            key={route}
            user={user}
            tickets={tickets}
            transactions={transactions}
            notifications={notifications}
            supportTickets={supportTickets}
            initialTab={route}
            onAuthSuccess={(u) => {
              setUser(u);
              loadAccountData();
            }}
            onLogout={() => {
              setStoredToken(null);
              setUser(null);
              setTickets([]);
              setTransactions([]);
            }}
            onRefreshAccount={loadAccountData}
            onOpenReserveModal={() => setReserveOpen(true)}
            onOpenSupport={() => navigate('support')}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-[#D8B66D]/15 bg-[#15161B] py-8 px-4 text-xs text-[#A6A39B]">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="font-display text-sm font-bold tracking-[0.2em] text-[#F5F2EA]">
              LUCKORA — YOUR DAY. YOUR CHANCE.
            </div>
            <p className="max-w-2xl leading-relaxed">
              Legal Review Prototype: Simulated ticket records, simulated inventory figures, and simulated draw results. Real-money purchases, live ticket issuance, and real prize claims remain strictly disabled pending applicable Sri Lankan legal authorizations.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <button type="button" onClick={() => navigate('how-it-works')} className="hover:text-[#F2D99B] cursor-pointer">
              Compliance
            </button>
            <button type="button" onClick={() => navigate('support')} className="hover:text-[#F2D99B] cursor-pointer">
              Support
            </button>
            <button type="button" onClick={() => navigate('admin')} className="text-[#D8B66D] hover:underline cursor-pointer">
              Admin Dashboard
            </button>
          </div>
        </div>
      </footer>

      {/* Five-item One-Handed Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#15161B]/95 backdrop-blur-lg border-t border-[#D8B66D]/25 px-2 py-1.5"
      >
        <div className="grid grid-cols-5 gap-1">
          {mobileNavItems.map((item) => {
            const Icon = item.icon;
            const active = route === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`flex flex-col items-center justify-center py-1.5 rounded-xl transition cursor-pointer ${
                  active ? 'text-[#F2D99B] bg-[#1D1E24]' : 'text-[#A6A39B]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="mt-1 text-[9px] font-bold tracking-wider">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Atomic Reservation & Simulated Issuance Modal */}
      <ReserveDemoModal
        open={reserveOpen}
        onClose={() => setReserveOpen(false)}
        counter={counter}
        user={user}
        onRequireLogin={() => navigate('profile')}
        onCounterUpdated={(c) => setCounter(c)}
        onTicketsChanged={() => {
          loadAccountData();
          loadPublicData();
        }}
      />
    </div>
  );
}
export default App;
