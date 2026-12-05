import React, { useState } from 'react';
import {
  Bell,
  CheckCircle2,
  CreditCard,
  Globe,
  History,
  Lock,
  LogOut,
  Shield,
  Ticket,
  UserCheck
} from 'lucide-react';
import { apiFetch, formatDateTime, setStoredToken } from '../api';
import {
  DigitalTicket,
  NotificationItem,
  SupportTicketItem,
  TransactionRecord,
  UserProfile
} from '../types';
import { DigitalTicketCard } from '../components/DigitalTicketCard';

interface AccountPageProps {
  user: UserProfile | null;
  tickets: DigitalTicket[];
  transactions: TransactionRecord[];
  notifications: NotificationItem[];
  supportTickets: SupportTicketItem[];
  initialTab?: 'tickets' | 'history' | 'profile';
  onAuthSuccess: (user: UserProfile) => void;
  onLogout: () => void;
  onRefreshAccount: () => void;
  onOpenReserveModal: () => void;
  onOpenSupport: () => void;
}

export function AccountAndTicketsPage({
  user,
  tickets,
  transactions,
  notifications,
  initialTab = 'profile',
  onAuthSuccess,
  onLogout,
  onRefreshAccount,
  onOpenReserveModal,
  onOpenSupport
}: AccountPageProps) {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('customer@luckora.lk');
  const [phone, setPhone] = useState('+94 77 000 0000');
  const [password, setPassword] = useState('Luckora@2026');
  const [authError, setAuthError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [tab, setTab] = useState<'tickets' | 'history' | 'profile' | 'kyc' | 'notifications' | 'settings'>(
    initialTab === 'tickets' ? 'tickets' : initialTab === 'history' ? 'history' : 'profile'
  );
  const [kycDoc, setKycDoc] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setAuthError(null);
    try {
      const endpoint = authMode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body = authMode === 'login' ? { email, password } : { fullName, email, phone, password };
      const res = await apiFetch<{ token: string; user: UserProfile }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body)
      });
      setStoredToken(res.token);
      onAuthSuccess(res.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  const quickDemoLogin = async (demoEmail: string, demoPassword: string) => {
    setBusy(true);
    setAuthError(null);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: demoEmail, password: demoPassword })
      });
      setStoredToken(res.token);
      onAuthSuccess(res.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Demo login failed');
    } finally {
      setBusy(false);
    }
  };

  if (!user) {
    return (
      <div className="max-w-lg mx-auto luxury-card rounded-2xl p-6 sm:p-8 space-y-6">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D8B66D]">
            Customer Vault Access
          </span>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#F5F2EA]">
            {authMode === 'login' ? 'Sign In to LUCKORA' : 'Create Prototype Account'}
          </h1>
          <p className="mt-1 text-xs text-[#A6A39B]">
            Real-money transactions are disabled. Account access manages simulated tickets, KYC preview, and history.
          </p>
        </div>

        <div className="flex rounded-xl bg-[#0B0C10] p-1 border border-[#D8B66D]/20">
          <button
            type="button"
            onClick={() => setAuthMode('login')}
            className={`flex-1 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
              authMode === 'login' ? 'bg-[#D8B66D] text-[#0B0C10]' : 'text-[#A6A39B]'
            }`}
          >
            Login
          </button>
          <button
            type="button"
            onClick={() => setAuthMode('register')}
            className={`flex-1 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
              authMode === 'register' ? 'bg-[#D8B66D] text-[#0B0C10]' : 'text-[#A6A39B]'
            }`}
          >
            Register
          </button>
        </div>

        {authError && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/35 text-xs text-red-200">
            {authError}
          </div>
        )}

        <form onSubmit={handleAuth} className="space-y-4">
          {authMode === 'register' && (
            <>
              <div>
                <label className="block text-xs text-[#A6A39B] mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/25 text-sm text-[#F5F2EA]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A6A39B] mb-1">Phone</label>
                <input
                  type="text"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/25 text-sm text-[#F5F2EA]"
                />
              </div>
            </>
          )}
          <div>
            <label className="block text-xs text-[#A6A39B] mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/25 text-sm text-[#F5F2EA]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#A6A39B] mb-1">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/25 text-sm text-[#F5F2EA]"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="w-full py-3 rounded-xl bg-[#D8B66D] hover:bg-[#F2D99B] text-[#0B0C10] text-xs font-bold tracking-wide transition cursor-pointer"
          >
            {busy ? 'Authenticating...' : authMode === 'login' ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <div className="pt-4 border-t border-white/10 space-y-2">
          <div className="text-[11px] uppercase tracking-wider text-[#A6A39B]">
            Reviewer Quick Access (Demo Credentials)
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => quickDemoLogin('customer@luckora.lk', 'Luckora@2026')}
              className="py-2 px-3 rounded-xl bg-[#15161B] border border-[#D8B66D]/25 text-xs text-[#F2D99B] hover:border-[#D8B66D] cursor-pointer"
            >
              Demo Customer Login
            </button>
            <button
              type="button"
              onClick={() => quickDemoLogin('admin@luckora.lk', 'Admin@Luckora2026')}
              className="py-2 px-3 rounded-xl bg-[#15161B] border border-white/15 text-xs text-[#F5F2EA] hover:border-[#D8B66D] cursor-pointer"
            >
              Demo Super Admin
            </button>
          </div>
        </div>
      </div>
    );
  }

  const handleKycSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await apiFetch<{ user: UserProfile; message: string }>('/api/account/kyc', {
        method: 'POST',
        body: JSON.stringify({ documentNumber: kycDoc })
      });
      onAuthSuccess(res.user);
      setKycDoc('');
      setFeedback(res.message);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'KYC update failed');
    }
  };

  const handleUpdateSetting = async (patch: Record<string, unknown>) => {
    setFeedback(null);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/account/me', {
        method: 'PATCH',
        body: JSON.stringify(patch)
      });
      onAuthSuccess(res.user);
      setFeedback('Account preferences saved.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Save failed');
    }
  };

  const handleMarkAllRead = async () => {
    await apiFetch('/api/account/notifications/read-all', { method: 'POST' });
    onRefreshAccount();
  };

  const subTabs = [
    { id: 'tickets', label: 'My Tickets', icon: Ticket },
    { id: 'history', label: 'Transactions & History', icon: History },
    { id: 'profile', label: 'Profile', icon: UserCheck },
    { id: 'kyc', label: 'Identity KYC', icon: Shield },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'settings', label: 'Language & Privacy', icon: Globe }
  ] as const;

  return (
    <div className="space-y-8">
      {/* Header Summary */}
      <div className="luxury-card rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="font-display text-2xl font-bold text-[#F5F2EA]">{user.fullName}</h1>
            <span className="px-2.5 py-0.5 rounded-full bg-[#D8B66D]/15 border border-[#D8B66D]/35 text-[#F2D99B] text-[10px] font-semibold">
              {user.role}
            </span>
            <span className="px-2.5 py-0.5 rounded-full bg-[#35B879]/15 border border-[#35B879]/35 text-[#35B879] text-[10px] font-semibold">
              KYC: {user.kycStatus}
            </span>
          </div>
          <div className="text-xs text-[#A6A39B] mt-1">
            {user.email} • {user.phone}
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenReserveModal}
            className="px-4 py-2 rounded-xl bg-[#D8B66D] text-[#0B0C10] text-xs font-bold cursor-pointer"
          >
            Simulate Ticket
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="px-3.5 py-2 rounded-xl bg-[#15161B] border border-white/10 text-xs text-[#A6A39B] hover:text-[#F5F2EA] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {subTabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition cursor-pointer ${
                active
                  ? 'bg-[#D8B66D] text-[#0B0C10]'
                  : 'bg-[#15161B] text-[#A6A39B] border border-[#D8B66D]/15 hover:text-[#F5F2EA]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {feedback && (
        <div className="p-3 rounded-xl bg-[#35B879]/15 border border-[#35B879]/35 text-xs text-[#35B879] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Tab Views */}
      {tab === 'tickets' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold text-[#F5F2EA]">
              Digital Ticket Vault ({tickets.length})
            </h2>
            <span className="text-xs text-[#A6A39B]">All tickets marked DEMO ONLY</span>
          </div>
          {tickets.length === 0 ? (
            <div className="luxury-panel rounded-2xl p-8 text-center text-sm text-[#A6A39B]">
              No simulated tickets in your vault yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {tickets.map((t) => (
                <DigitalTicketCard key={t.id} ticket={t} />
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'history' && (
        <div className="luxury-panel rounded-2xl p-6 overflow-x-auto space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-bold text-[#F5F2EA]">
              Simulated Transaction &amp; Purchase History
            </h2>
            <span className="inline-flex items-center gap-1.5 text-xs text-[#D8B66D]">
              <Lock className="w-3.5 h-3.5" /> Real-Money Purchases Disabled
            </span>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="text-[#A6A39B] uppercase border-b border-white/10">
              <tr>
                <th className="py-3 pr-4">Reference</th>
                <th className="py-3 pr-4">Draw</th>
                <th className="py-3 pr-4">Mode</th>
                <th className="py-3 pr-4 text-right">Amount</th>
                <th className="py-3 pr-4">Status</th>
                <th className="py-3">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 tabular-nums">
              {transactions.map((tx) => (
                <tr key={tx.id}>
                  <td className="py-3 pr-4 font-mono-code text-[#F2D99B]">{tx.referenceCode}</td>
                  <td className="py-3 pr-4 text-[#F5F2EA]">{tx.drawCode}</td>
                  <td className="py-3 pr-4 text-[#A6A39B]">{tx.paymentMode}</td>
                  <td className="py-3 pr-4 text-right font-semibold text-[#F5F2EA]">
                    {tx.currency} {tx.amount.toLocaleString()}
                  </td>
                  <td className="py-3 pr-4">
                    <span className="px-2 py-0.5 rounded bg-[#D8B66D]/15 text-[#F2D99B] text-[10px] font-semibold">
                      {tx.status}
                    </span>
                  </td>
                  <td className="py-3 text-[#A6A39B]">{formatDateTime(tx.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'profile' && (
        <div className="luxury-panel rounded-2xl p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-3">
            <h2 className="font-display text-lg font-bold text-[#F5F2EA]">Account Identity</h2>
            <div className="text-xs space-y-2 text-[#A6A39B]">
              <div>
                Full Name: <strong className="text-[#F5F2EA]">{user.fullName}</strong>
              </div>
              <div>
                Email: <strong className="text-[#F5F2EA]">{user.email}</strong>
              </div>
              <div>
                Phone: <strong className="text-[#F5F2EA]">{user.phone}</strong>
              </div>
              <div>
                KYC Reference: <strong className="text-[#F2D99B]">{user.nicOrPassportMasked || 'Not submitted'}</strong>
              </div>
            </div>
          </div>
          <div className="space-y-3">
            <h2 className="font-display text-lg font-bold text-[#F5F2EA]">Payment &amp; Support Controls</h2>
            <div className="p-3.5 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/25 text-xs text-[#A6A39B] flex items-start gap-2.5">
              <CreditCard className="w-4 h-4 text-[#D8B66D] shrink-0 mt-0.5" />
              <span>Real-money payment methods are deactivated until Sri Lankan regulatory authorization is completed.</span>
            </div>
            <button
              type="button"
              onClick={onOpenSupport}
              className="px-4 py-2 rounded-xl bg-[#1D1E24] border border-[#D8B66D]/30 text-xs text-[#F2D99B] cursor-pointer"
            >
              Open Support Centre
            </button>
          </div>
        </div>
      )}

      {tab === 'kyc' && (
        <form onSubmit={handleKycSubmit} className="luxury-panel rounded-2xl p-6 max-w-xl space-y-4">
          <h2 className="font-display text-lg font-bold text-[#F5F2EA]">
            Identity Verification (KYC Interface)
          </h2>
          <p className="text-xs text-[#A6A39B]">
            Current KYC Status: <strong className="text-[#F2D99B]">{user.kycStatus}</strong>. Submit a simulated Sri Lankan NIC or Passport reference for compliance review.
          </p>
          <input
            type="text"
            required
            value={kycDoc}
            onChange={(e) => setKycDoc(e.target.value)}
            placeholder="e.g., 199512345678 or N1234567"
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/25 text-sm text-[#F5F2EA]"
          />
          <button
            type="submit"
            className="px-5 py-2.5 rounded-xl bg-[#D8B66D] text-[#0B0C10] text-xs font-bold cursor-pointer"
          >
            Submit Simulated KYC
          </button>
        </form>
      )}

      {tab === 'notifications' && (
        <div className="luxury-panel rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[#F5F2EA]">Notifications</h2>
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="text-xs text-[#D8B66D] hover:underline cursor-pointer"
            >
              Mark all as read
            </button>
          </div>
          <div className="space-y-3">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`p-4 rounded-xl bg-[#0B0C10] border ${
                  n.isRead ? 'border-white/10' : 'border-[#D8B66D]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#F5F2EA]">{n.title}</span>
                  <span className="text-[10px] text-[#A6A39B] tabular-nums">{formatDateTime(n.createdAt)}</span>
                </div>
                <p className="mt-1 text-xs text-[#A6A39B]">{n.message}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'settings' && (
        <div className="luxury-panel rounded-2xl p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-3">
            <h2 className="font-display text-lg font-bold text-[#F5F2EA]">Language Settings</h2>
            <div className="flex flex-wrap gap-2">
              {[
                { code: 'en', label: 'English' },
                { code: 'si', label: 'සිංහල (Sinhala)' },
                { code: 'ta', label: 'தமிழ் (Tamil)' }
              ].map((lang) => (
                <button
                  key={lang.code}
                  type="button"
                  onClick={() => handleUpdateSetting({ language: lang.code })}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                    user.language === lang.code
                      ? 'bg-[#D8B66D] text-[#0B0C10]'
                      : 'bg-[#0B0C10] text-[#F5F2EA] border border-white/15'
                  }`}
                >
                  {lang.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="font-display text-lg font-bold text-[#F5F2EA]">Privacy Settings</h2>
            <label className="flex items-center justify-between p-3 rounded-xl bg-[#0B0C10] border border-white/10 text-xs cursor-pointer">
              <span>Telemetry &amp; Security Diagnostics</span>
              <input
                type="checkbox"
                checked={user.privacyAnalytics}
                onChange={(e) => handleUpdateSetting({ privacyAnalytics: e.target.checked })}
                className="accent-[#D8B66D]"
              />
            </label>
            <label className="flex items-center justify-between p-3 rounded-xl bg-[#0B0C10] border border-white/10 text-xs cursor-pointer">
              <span>Promotional Updates (Disabled in Legal Review)</span>
              <input
                type="checkbox"
                checked={user.privacyMarketing}
                onChange={(e) => handleUpdateSetting({ privacyMarketing: e.target.checked })}
                className="accent-[#D8B66D]"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
