import React, { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import {
  Bell,
  History,
  Home,
  Menu,
  RefreshCw,
  Shield,
  Ticket,
  Trophy,
  User,
  WifiOff,
  X
} from 'lucide-react';
import {
  apiFetch,
  getStoredToken,
  resolveApiUrl,
  resolveWsUrl,
  setStoredToken
} from './api';
import {
  CounterSnapshot,
  DigitalTicket,
  DrawResultItem,
  NotificationItem,
  PaginationMeta,
  PrizeItem,
  SupportTicketItem,
  TransactionRecord,
  UserProfile,
  WalletSnapshot
} from './types';
import { BrandLogo, PrototypeDisclaimerBanner } from './components/BrandMark';
import { HomePage } from './pages/HomePage';

const ReserveDemoModal = lazy(() => import('./components/ReserveDemoModal').then((m) => ({ default: m.ReserveDemoModal })));
const DailyDrawPage = lazy(() => import('./pages/DailyDrawPage').then((m) => ({ default: m.DailyDrawPage })));
const ResultsPage = lazy(() => import('./pages/ResultsPage').then((m) => ({ default: m.ResultsPage })));
const HowItWorksPage = lazy(() => import('./pages/HowItWorksSupportPages').then((m) => ({ default: m.HowItWorksPage })));
const SupportPage = lazy(() => import('./pages/HowItWorksSupportPages').then((m) => ({ default: m.SupportPage })));
const AccountAndTicketsPage = lazy(() =>
  import('./pages/AccountAndTicketsPage').then((m) => ({ default: m.AccountAndTicketsPage }))
);
const AdminDashboard = lazy(() => import('./pages/AdminDashboard').then((m) => ({ default: m.AdminDashboard })));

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
    const p = window.location.pathname.replace(/^\/+/, '');
    if (['daily-draw', 'results', 'how-it-works', 'support', 'tickets', 'history', 'profile'].includes(p)) {
      return p as RouteId;
    }
    return 'home';
  });

  const [counter, setCounter] = useState<CounterSnapshot | null>(null);
  const [allDraws, setAllDraws] = useState<CounterSnapshot[]>([]);
  const [prizes, setPrizes] = useState<PrizeItem[]>([]);
  const [results, setResults] = useState<DrawResultItem[]>([]);
  const [streamConnected, setStreamConnected] = useState(false);

  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [networkError, setNetworkError] = useState<string | null>(null);

  const [user, setUser] = useState<UserProfile | null>(null);
  const [tickets, setTickets] = useState<DigitalTicket[]>([]);
  const [ticketsPagination, setTicketsPagination] = useState<PaginationMeta | null>(null);
  const [ticketsPage, setTicketsPage] = useState(1);

  const [transactions, setTransactions] = useState<TransactionRecord[]>([]);
  const [transactionsPagination, setTransactionsPagination] = useState<PaginationMeta | null>(null);
  const [transactionsPage, setTransactionsPage] = useState(1);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [supportTickets, setSupportTickets] = useState<SupportTicketItem[]>([]);
  const [wallet, setWallet] = useState<WalletSnapshot | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [reserveOpen, setReserveOpen] = useState(false);

  const navigate = (next: RouteId | string) => {
    const r = next as RouteId;
    setRoute(r);
    setNotifOpen(false);
    setMobileMenuOpen(false);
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
      setNetworkError(null);
    } catch (err) {
      setNetworkError(err instanceof Error ? err.message : 'Unable to reach LUCKORA servers.');
    }
  }, []);

  const loadAccountData = useCallback(async (tPage = ticketsPage, txPage = transactionsPage) => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setTickets([]);
      setTicketsPagination(null);
      setTransactions([]);
      setTransactionsPagination(null);
      setNotifications([]);
      setSupportTickets([]);
      setWallet(null);
      return;
    }
    try {
      const me = await apiFetch<{ user: UserProfile }>('/api/account/me');
      setUser(me.user);
      const [tktRes, txRes, ntfRes, supRes, walletRes] = await Promise.all([
        apiFetch<{ tickets: DigitalTicket[]; pagination: PaginationMeta }>(`/api/account/tickets?page=${tPage}&limit=12`),
        apiFetch<{ transactions: TransactionRecord[]; pagination: PaginationMeta }>(`/api/account/transactions?page=${txPage}&limit=15`),
        apiFetch<{ notifications: NotificationItem[] }>('/api/account/notifications'),
        apiFetch<{ tickets: SupportTicketItem[] }>('/api/account/support'),
        apiFetch<WalletSnapshot>('/api/account/wallet')
      ]);
      setTickets(tktRes.tickets);
      setTicketsPagination(tktRes.pagination);
      setTransactions(txRes.transactions);
      setTransactionsPagination(txRes.pagination);
      setNotifications(ntfRes.notifications);
      setSupportTickets(supRes.tickets);
      setWallet(walletRes);
    } catch (err: any) {
      if (err?.status === 401) {
        setStoredToken(null);
        setUser(null);
      }
    }
  }, [ticketsPage, transactionsPage]);

  useEffect(() => {
    loadPublicData();
    loadAccountData();
  }, [loadPublicData, loadAccountData]);

  // Network connectivity listeners for automatic recovery on mobile data / Wi-Fi drops
  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      setNetworkError(null);
      loadPublicData();
      loadAccountData();
    };
    const onOffline = () => {
      setIsOnline(false);
      setStreamConnected(false);
      setNetworkError('Offline: Waiting for mobile data or Wi-Fi connection...');
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [loadPublicData, loadAccountData]);

  // Real-time SSE + WebSocket listener with graceful reconnection
  useEffect(() => {
    let es: EventSource | null = null;
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let disposed = false;

    const connectRealtime = () => {
      if (disposed) return;
      es = new EventSource(resolveApiUrl('/api/stream/counter'));
      es.onopen = () => setStreamConnected(true);
      es.addEventListener('counter', (evt) => {
        try {
          const snapshot = JSON.parse((evt as MessageEvent).data) as CounterSnapshot | null;
          if (snapshot) {
            setCounter(snapshot);
            setStreamConnected(true);
            setNetworkError(null);
          }
        } catch {
          // ignore
        }
      });
      es.onerror = () => {
        setStreamConnected(false);
      };

      try {
        ws = new WebSocket(resolveWsUrl('/ws'));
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
        ws.onclose = () => {
          if (!disposed) {
            reconnectTimer = setTimeout(connectRealtime, 5000);
          }
        };
      } catch {
        // SSE remains active
      }
    };

    connectRealtime();

    return () => {
      disposed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      es?.close();
      ws?.close();
    };
  }, []);

  if (route === 'admin') {
    return (
      <Suspense fallback={<div className="min-h-screen bg-[#0B0C10] text-[#D8B66D] flex items-center justify-center text-xs">Loading Admin Console...</div>}>
        <AdminDashboard
          user={user}
          liveCounter={counter}
          onUserUpdated={(u) => {
            setUser(u);
            if (u) loadAccountData();
          }}
          onExitAdmin={() => navigate('home')}
        />
      </Suspense>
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

      {(!isOnline || networkError) && (
        <div className="bg-amber-500/15 border-b border-amber-500/35 px-4 py-2.5 text-xs text-amber-200">
          <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>{networkError || 'Offline: Check your internet connection.'}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                loadPublicData();
                loadAccountData();
              }}
              className="px-3 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Retry
            </button>
          </div>
        </div>
      )}

      {/* Customer Header */}
      <header className="sticky top-0 z-40 bg-[#0B0C10]/90 backdrop-blur-md border-b border-[#D8B66D]/15">
        <div className="max-w-7xl mx-auto px-3 sm:px-4 h-16 sm:h-20 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden min-w-[44px] min-h-[44px] rounded-xl bg-[#15161B] border border-[#D8B66D]/20 flex items-center justify-center text-[#F2D99B] cursor-pointer shrink-0"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <button type="button" onClick={() => navigate('home')} className="cursor-pointer text-left min-w-0">
              <BrandLogo size="sm" />
            </button>
          </div>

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

          <div className="flex items-center gap-2 relative shrink-0">
            <button
              type="button"
              aria-label="Notifications"
              onClick={() => setNotifOpen((v) => !v)}
              className="relative min-w-[44px] min-h-[44px] rounded-xl bg-[#15161B] border border-[#D8B66D]/20 text-[#F5F2EA] hover:border-[#D8B66D]/50 transition flex items-center justify-center cursor-pointer"
            >
              <Bell className="w-4 h-4 text-[#D8B66D]" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#35B879] text-[#0B0C10] text-[10px] font-bold flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-14 w-[calc(100vw-2rem)] sm:w-80 max-w-sm luxury-card rounded-2xl p-4 z-50 space-y-3">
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

            <button
              type="button"
              onClick={() => navigate('profile')}
              className="min-h-[44px] px-3 sm:px-3.5 py-2 rounded-xl bg-[#1D1E24] border border-[#D8B66D]/30 text-xs font-semibold text-[#F2D99B] hover:border-[#F2D99B] transition inline-flex items-center gap-2 cursor-pointer"
            >
              <User className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{user ? user.fullName.split(' ')[0] : 'Login / Profile'}</span>
            </button>

            <button
              type="button"
              onClick={() => navigate('admin')}
              className="hidden md:inline-flex min-h-[44px] items-center gap-1.5 px-3 py-2 rounded-xl bg-[#15161B] border border-white/10 text-[11px] font-semibold text-[#A6A39B] hover:text-[#F2D99B] hover:border-[#D8B66D]/30 transition cursor-pointer"
              title="Open Separate Admin Dashboard"
            >
              <Shield className="w-3.5 h-3.5 text-[#D8B66D]" />
              <span>Admin</span>
            </button>
          </div>
        </div>

        {/* Tablet & Mobile Slide-down Menu for Complete Navigation */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-[#D8B66D]/15 bg-[#15161B] px-4 py-3 space-y-1.5">
            {headerLinks.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => navigate(link.id)}
                className={`w-full min-h-[44px] px-3.5 rounded-xl text-left text-xs font-semibold transition cursor-pointer ${
                  route === link.id ? 'bg-[#D8B66D] text-[#0B0C10]' : 'text-[#F5F2EA] hover:bg-[#1D1E24]'
                }`}
              >
                {link.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => navigate('admin')}
              className="w-full min-h-[44px] px-3.5 rounded-xl text-left text-xs font-semibold text-[#D8B66D] bg-[#0B0C10] border border-[#D8B66D]/25 cursor-pointer flex items-center gap-2"
            >
              <Shield className="w-4 h-4" /> Admin Operations Console
            </button>
          </div>
        )}
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-3 sm:px-4 py-6 sm:py-10">
        <Suspense fallback={<div className="luxury-card rounded-2xl p-8 text-center text-xs text-[#A6A39B]">Loading view...</div>}>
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
              onSubmitted={() => loadAccountData()}
              onRequireLogin={() => navigate('profile')}
            />
          )}
          {(route === 'tickets' || route === 'history' || route === 'profile') && (
            <AccountAndTicketsPage
              key={route}
              user={user}
              tickets={tickets}
              ticketsPagination={ticketsPagination}
              transactions={transactions}
              transactionsPagination={transactionsPagination}
              notifications={notifications}
              supportTickets={supportTickets}
              wallet={wallet}
              initialTab={route}
              onWalletUpdated={(w) => setWallet(w)}
              onPageChangeTickets={(p) => {
                setTicketsPage(p);
                loadAccountData(p, transactionsPage);
              }}
              onPageChangeTransactions={(p) => {
                setTransactionsPage(p);
                loadAccountData(ticketsPage, p);
              }}
              onAuthSuccess={(u) => {
                setUser(u);
                loadAccountData(1, 1);
              }}
              onLogout={() => {
                setStoredToken(null);
                setUser(null);
                setTickets([]);
                setTransactions([]);
                setWallet(null);
              }}
              onRefreshAccount={() => loadAccountData()}
              onCounterUpdated={(c) => setCounter(c)}
              onOpenReserveModal={() => setReserveOpen(true)}
              onOpenSupport={() => navigate('support')}
            />
          )}
        </Suspense>
      </main>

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

      <nav
        aria-label="Mobile Bottom Navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#15161B]/95 backdrop-blur-lg border-t border-[#D8B66D]/25 px-1.5 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]"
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
                className={`min-h-[48px] flex flex-col items-center justify-center py-1 rounded-xl transition cursor-pointer ${
                  active ? 'text-[#F2D99B] bg-[#1D1E24]' : 'text-[#A6A39B]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="mt-1 text-[9px] font-bold tracking-wider truncate max-w-full px-0.5">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {reserveOpen && (
        <Suspense fallback={null}>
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
        </Suspense>
      )}
    </div>
  );
}
export default App;
