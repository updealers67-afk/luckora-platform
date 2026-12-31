import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  Bell,
  Building2,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Globe,
  History,
  Landmark,
  Lock,
  LogOut,
  Plus,
  Shield,
  Ticket,
  Trash2,
  UserCheck,
  Wallet
} from 'lucide-react';
import { apiFetch, createIdempotencyKey, formatDateTime, formatExactInt, setStoredToken } from '../api';
import {
  CounterSnapshot,
  DigitalTicket,
  NotificationItem,
  PaginationMeta,
  SupportTicketItem,
  TransactionRecord,
  UserProfile,
  WalletSnapshot
} from '../types';
import { DigitalTicketCard } from '../components/DigitalTicketCard';

const SRI_LANKAN_BANKS = [
  'Commercial Bank of Ceylon PLC',
  'Sampath Bank PLC',
  'Hatton National Bank PLC',
  'Bank of Ceylon',
  'Peoples Bank',
  'Nations Trust Bank PLC',
  'Seylan Bank PLC',
  'DFCC Bank PLC',
  'National Development Bank PLC'
];

interface AccountPageProps {
  user: UserProfile | null;
  tickets: DigitalTicket[];
  ticketsPagination: PaginationMeta | null;
  transactions: TransactionRecord[];
  transactionsPagination: PaginationMeta | null;
  notifications: NotificationItem[];
  supportTickets: SupportTicketItem[];
  wallet: WalletSnapshot | null;
  initialTab?: 'tickets' | 'history' | 'profile';
  onWalletUpdated: (w: WalletSnapshot) => void;
  onPageChangeTickets: (page: number) => void;
  onPageChangeTransactions: (page: number) => void;
  onAuthSuccess: (user: UserProfile) => void;
  onLogout: () => void;
  onRefreshAccount: () => void;
  onCounterUpdated: (c: CounterSnapshot) => void;
  onOpenReserveModal: () => void;
  onOpenSupport: () => void;
}

export function AccountAndTicketsPage({
  user,
  tickets,
  ticketsPagination,
  transactions,
  transactionsPagination,
  notifications,
  wallet,
  initialTab = 'profile',
  onWalletUpdated,
  onPageChangeTickets,
  onPageChangeTransactions,
  onAuthSuccess,
  onLogout,
  onRefreshAccount,
  onCounterUpdated,
  onOpenReserveModal,
  onOpenSupport
}: AccountPageProps) {
  const [authMode, setAuthMode] = useState<'login' | 'register' | 'forgot' | 'reset' | 'verify'>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has('verifyEmail')) return 'verify';
    if (params.has('resetPassword')) return 'reset';
    return 'login';
  });
  const [authActionToken, setAuthActionToken] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('verifyEmail') || params.get('resetPassword') || '';
  });
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [busy, setBusy] = useState(false);
  const authSuccessRef = useRef(onAuthSuccess);
  const verificationRequestRef = useRef<Promise<{ token: string; user: UserProfile }> | null>(null);

  const [tab, setTab] = useState<'tickets' | 'withdraw' | 'history' | 'profile' | 'kyc' | 'notifications' | 'settings'>(
    import.meta.env.PROD ? 'profile' : initialTab === 'tickets' ? 'tickets' : initialTab === 'history' ? 'history' : 'profile'
  );
  const [kycDoc, setKycDoc] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [ticketActionBusy, setTicketActionBusy] = useState(false);
  const [ticketError, setTicketError] = useState<string | null>(null);

  // Withdrawal & Bank Account State
  const [selectedBankId, setSelectedBankId] = useState<string>('');
  const [withdrawAmount, setWithdrawAmount] = useState<string>('1000');
  const [withdrawAck, setWithdrawAck] = useState<boolean>(false);
  const [withdrawBusy, setWithdrawBusy] = useState<boolean>(false);
  const [withdrawError, setWithdrawError] = useState<string | null>(null);
  const [livePayoutMsg, setLivePayoutMsg] = useState<string | null>(null);
  const withdrawIdemRef = useRef<string>(createIdempotencyKey());

  const [showAddBank, setShowAddBank] = useState<boolean>(false);
  const [newBankName, setNewBankName] = useState<string>(SRI_LANKAN_BANKS[0]);
  const [newHolderName, setNewHolderName] = useState<string>('');
  const [newAccountNumber, setNewAccountNumber] = useState<string>('');
  const [newBranchName, setNewBranchName] = useState<string>('');
  const [bankBusy, setBankBusy] = useState<boolean>(false);

  useEffect(() => {
    authSuccessRef.current = onAuthSuccess;
  }, [onAuthSuccess]);

  useEffect(() => {
    if (wallet?.bankAccounts?.length) {
      const stillExists = wallet.bankAccounts.some((b) => b.id === selectedBankId);
      if (!stillExists) {
        const def = wallet.bankAccounts.find((b) => b.isDefault) || wallet.bankAccounts[0];
        setSelectedBankId(def.id);
      }
    } else {
      setSelectedBankId('');
    }
  }, [wallet, selectedBankId]);

  useEffect(() => {
    if (user && !newHolderName) {
      setNewHolderName(user.fullName);
    }
  }, [user, newHolderName]);

  useEffect(() => {
    const action = new URLSearchParams(window.location.search);
    if (action.has('verifyEmail') || action.has('resetPassword')) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  useEffect(() => {
    if (authMode !== 'verify' || !authActionToken) return;
    let active = true;
    setBusy(true);
    verificationRequestRef.current ??= apiFetch<{ token: string; user: UserProfile }>('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token: authActionToken, webSession: true })
    });
    verificationRequestRef.current
      .then((res) => {
        if (!active) return;
        setStoredToken(res.token);
        setAuthMode('login');
        setAuthActionToken('');
        setAuthNotice('Email verified. You are signed in.');
        authSuccessRef.current(res.user);
      })
      .catch((err) => {
        if (!active) return;
        setAuthError(err instanceof Error ? err.message : 'Email verification failed.');
        setAuthMode('login');
        setNeedsVerification(true);
      })
      .finally(() => {
        if (active) setBusy(false);
      });
    return () => {
      active = false;
    };
  }, [authMode, authActionToken]);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    setNeedsVerification(false);
    try {
      if (authMode === 'login') {
        const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password, webSession: true })
        });
        setStoredToken(res.token);
        onAuthSuccess(res.user);
      } else if (authMode === 'register') {
        const res = await apiFetch<{ message?: string; token?: string; user?: UserProfile }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ fullName, email, phone, password, webSession: true })
        });
        setPassword('');
        if (res.token && res.user) {
          setStoredToken(res.token);
          authSuccessRef.current(res.user);
        } else {
          setAuthMode('login');
          setNeedsVerification(true);
          setAuthNotice(res.message || 'Check your inbox to verify your email.');
        }
      } else if (authMode === 'forgot') {
        const res = await apiFetch<{ message: string }>('/api/auth/password-reset/request', {
          method: 'POST',
          body: JSON.stringify({ email })
        });
        setAuthMode('login');
        setAuthNotice(res.message);
      } else if (authMode === 'reset') {
        const res = await apiFetch<{ message: string }>('/api/auth/password-reset/confirm', {
          method: 'POST',
          body: JSON.stringify({ token: authActionToken, password })
        });
        setPassword('');
        setAuthActionToken('');
        setAuthMode('login');
        setAuthNotice(res.message);
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed');
      if (err instanceof Error && err.message.toLowerCase().includes('verify your email')) {
        setNeedsVerification(true);
      }
      if (err instanceof Error && err.message.toLowerCase().includes('verification email')) {
        setNeedsVerification(true);
      }
    } finally {
      setBusy(false);
    }
  };

  const resendVerification = async () => {
    if (busy) return;
    setBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/verify-email/resend', {
        method: 'POST',
        body: JSON.stringify({ email })
      });
      setAuthNotice(res.message);
      setNeedsVerification(false);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not resend verification email.');
    } finally {
      setBusy(false);
    }
  };

  if (!user) {
    return (
      <div className="max-w-lg mx-auto luxury-card rounded-2xl p-5 sm:p-8 space-y-6">
        <div>
          <span className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#D8B66D]">
            Customer Vault Access
          </span>
          <h1 className="mt-1 font-display text-2xl font-bold text-[#F5F2EA]">
            {authMode === 'login' ? 'Sign In to LUCKORA'
              : authMode === 'register' ? 'Create your account'
                : authMode === 'forgot' ? 'Reset your password'
                  : authMode === 'reset' ? 'Choose a new password'
                    : 'Verify your email'}
          </h1>
          <p className="mt-1 text-xs text-[#A6A39B]">
            Email verification protects your account. Payments and prize claims remain disabled pending required approvals.
          </p>
        </div>

        {(authMode === 'login' || authMode === 'register') ? (
          <div className="flex rounded-xl bg-[#0B0C10] p-1 border border-[#D8B66D]/20">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                setAuthError(null);
                setAuthNotice(null);
                setNeedsVerification(false);
              }}
              className={`flex-1 min-h-[44px] rounded-lg text-xs font-semibold transition cursor-pointer ${
                authMode === 'login' ? 'bg-[#D8B66D] text-[#0B0C10]' : 'text-[#A6A39B]'
              }`}
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('register');
                setAuthError(null);
                setAuthNotice(null);
                setNeedsVerification(false);
              }}
              className={`flex-1 min-h-[44px] rounded-lg text-xs font-semibold transition cursor-pointer ${
                authMode === 'register' ? 'bg-[#D8B66D] text-[#0B0C10]' : 'text-[#A6A39B]'
              }`}
            >
              Create Account
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              setAuthMode('login');
              setAuthError(null);
              setAuthNotice(null);
              setAuthActionToken('');
            }}
            className="text-left text-xs text-[#D8B66D] hover:underline cursor-pointer"
          >
            Back to sign in
          </button>
        )}

        {authError && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/35 text-xs text-red-200">
            {authError}
          </div>
        )}
        {authNotice && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-100">
            {authNotice}
          </div>
        )}
        {needsVerification && (
          <button
            type="button"
            disabled={busy || !email}
            onClick={resendVerification}
            className="text-left text-xs text-[#D8B66D] underline disabled:opacity-50"
          >
            Resend verification email
          </button>
        )}

        {authMode !== 'verify' ? <form onSubmit={handleAuth} className="space-y-4">
          {authMode === 'register' && (
            <>
              <div>
                <label className="block text-xs text-[#A6A39B] mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                autoComplete="name"
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/25 text-sm text-[#F5F2EA]"
                />
              </div>
              <div>
                <label className="block text-xs text-[#A6A39B] mb-1">Phone</label>
                <input
                  type="tel"
                  required
                  value={phone}
                autoComplete="tel"
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/25 text-sm text-[#F5F2EA]"
                />
              </div>
            </>
          )}
          {authMode !== 'reset' && <div>
            <label className="block text-xs text-[#A6A39B] mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              autoComplete="email"
              onChange={(e) => setEmail(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/25 text-sm text-[#F5F2EA]"
            />
          </div>}
          {(authMode === 'login' || authMode === 'register' || authMode === 'reset') && <div>
            <label className="block text-xs text-[#A6A39B] mb-1">
              {authMode === 'reset' ? 'New password' : 'Password'} {authMode !== 'login' && '(min 8 characters)'}
            </label>
            <input
              type="password"
              required
              minLength={authMode === 'login' ? 8 : 8}
              value={password}
              autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/25 text-sm text-[#F5F2EA]"
            />
          </div>}
          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] py-3 rounded-xl bg-[#D8B66D] hover:bg-[#F2D99B] text-[#0B0C10] text-xs font-bold tracking-wide transition cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Please wait...' : authMode === 'login' ? 'Sign In'
              : authMode === 'register' ? 'Create Account'
                : authMode === 'forgot' ? 'Send Reset Link' : 'Update Password'}
          </button>
        </form> : <div className="text-sm text-[#A6A39B]">Checking your verification link…</div>}

        {authMode === 'login' && (
          <button
            type="button"
            onClick={() => {
              setAuthMode('forgot');
              setAuthError(null);
              setAuthNotice(null);
            }}
            className="text-xs text-[#D8B66D] hover:underline cursor-pointer"
          >
            Forgot password?
          </button>
        )}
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

  const handleConfirmExistingReservation = async (reservationId: string) => {
    if (ticketActionBusy) return;
    setTicketActionBusy(true);
    setTicketError(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{ counter: CounterSnapshot }>('/api/tickets/confirm-simulated', {
        method: 'POST',
        headers: { 'Idempotency-Key': createIdempotencyKey() },
        body: JSON.stringify({ reservationId, simulatedAcknowledgement: true })
      });
      onCounterUpdated(res.counter);
      onRefreshAccount();
      setFeedback('Simulated ticket confirmation completed (DEMO ONLY).');
    } catch (err) {
      setTicketError(err instanceof Error ? err.message : 'Confirmation failed');
    } finally {
      setTicketActionBusy(false);
    }
  };

  const handleReleaseExistingReservation = async (reservationId: string) => {
    if (ticketActionBusy) return;
    setTicketActionBusy(true);
    setTicketError(null);
    setFeedback(null);
    try {
      const res = await apiFetch<{ counter: CounterSnapshot }>('/api/tickets/release', {
        method: 'POST',
        body: JSON.stringify({ reservationId })
      });
      onCounterUpdated(res.counter);
      onRefreshAccount();
      setFeedback('Unpaid reservation hold released back to inventory.');
    } catch (err) {
      setTicketError(err instanceof Error ? err.message : 'Release failed');
    } finally {
      setTicketActionBusy(false);
    }
  };

  const handleAddBankAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bankBusy) return;
    setBankBusy(true);
    setWithdrawError(null);
    setFeedback(null);
    try {
      const nextWallet = await apiFetch<WalletSnapshot>('/api/account/bank-accounts', {
        method: 'POST',
        body: JSON.stringify({
          bankName: newBankName,
          accountHolderName: newHolderName,
          accountNumber: newAccountNumber,
          branchName: newBranchName,
          isDefault: true
        })
      });
      onWalletUpdated(nextWallet);
      setNewAccountNumber('');
      setNewBranchName('');
      setShowAddBank(false);
      setFeedback('Bank account saved and selected as default payout option.');
    } catch (err) {
      setWithdrawError(err instanceof Error ? err.message : 'Unable to save bank account');
    } finally {
      setBankBusy(false);
    }
  };

  const handleSetDefaultBank = async (bankId: string) => {
    setWithdrawError(null);
    try {
      const nextWallet = await apiFetch<WalletSnapshot>(`/api/account/bank-accounts/${bankId}/default`, {
        method: 'PATCH'
      });
      onWalletUpdated(nextWallet);
      setSelectedBankId(bankId);
    } catch (err) {
      setWithdrawError(err instanceof Error ? err.message : 'Unable to set default bank');
    }
  };

  const handleRemoveBank = async (bankId: string) => {
    setWithdrawError(null);
    try {
      const nextWallet = await apiFetch<WalletSnapshot>(`/api/account/bank-accounts/${bankId}`, {
        method: 'DELETE'
      });
      onWalletUpdated(nextWallet);
      setFeedback('Bank account removed.');
    } catch (err) {
      setWithdrawError(err instanceof Error ? err.message : 'Unable to remove bank account');
    }
  };

  const handleSubmitWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (withdrawBusy) return;
    setWithdrawBusy(true);
    setWithdrawError(null);
    setFeedback(null);
    try {
      const parsedAmount = Number.parseInt(withdrawAmount, 10);
      const nextWallet = await apiFetch<WalletSnapshot & { referenceCode?: string }>('/api/account/withdrawals', {
        method: 'POST',
        headers: { 'Idempotency-Key': withdrawIdemRef.current },
        body: JSON.stringify({
          bankAccountId: selectedBankId,
          amount: parsedAmount,
          simulatedAcknowledgement: withdrawAck
        })
      });
      onWalletUpdated(nextWallet);
      withdrawIdemRef.current = createIdempotencyKey();
      setWithdrawAck(false);
      onRefreshAccount();
      setFeedback(`Simulated withdrawal ${nextWallet.referenceCode || ''} requested (DEMO ONLY).`);
    } catch (err) {
      setWithdrawError(err instanceof Error ? err.message : 'Withdrawal request failed');
    } finally {
      setWithdrawBusy(false);
    }
  };

  const handleTestLivePayoutBlocked = async () => {
    setLivePayoutMsg(null);
    try {
      await apiFetch('/api/account/withdrawals/live-payout', { method: 'POST' });
    } catch (err) {
      setLivePayoutMsg(err instanceof Error ? err.message : 'Real bank payouts are disabled.');
    }
  };

  const subTabs = [
    { id: 'tickets', label: 'My Tickets', icon: Ticket },
    { id: 'withdraw', label: 'Earnings & Withdraw', icon: Wallet },
    { id: 'history', label: 'Transactions', icon: History },
    { id: 'profile', label: 'Profile', icon: UserCheck },
    { id: 'kyc', label: 'Identity KYC', icon: Shield },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'settings', label: 'Language & Privacy', icon: Globe }
  ] as const;
  const visibleSubTabs = import.meta.env.PROD
    ? subTabs.filter((item) => ['profile', 'notifications', 'settings'].includes(item.id))
    : subTabs;

  const summary = wallet?.summary || {
    totalEarningsLkr: 0,
    withdrawnLkr: 0,
    pendingWithdrawalLkr: 0,
    availableBalanceLkr: 0,
    currency: 'LKR',
    isDemo: true,
    realPayoutsEnabled: false
  };
  const selectedBank = wallet?.bankAccounts.find((b) => b.id === selectedBankId) || null;

  return (
    <div className="space-y-6 sm:space-y-8">
      <div className="luxury-card rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#F5F2EA]">{user.fullName}</h1>
            <span className="px-2.5 py-0.5 rounded-full bg-[#D8B66D]/15 border border-[#D8B66D]/35 text-[#F2D99B] text-[10px] font-semibold">
              {user.role}
            </span>
            {import.meta.env.PROD ? (
              <span className="px-2.5 py-0.5 rounded-full bg-[#35B879]/15 border border-[#35B879]/35 text-[#35B879] text-[10px] font-semibold">
                {user.emailVerified ? 'Email verified' : 'Email not verified'}
              </span>
            ) : (
              <span className="px-2.5 py-0.5 rounded-full bg-[#35B879]/15 border border-[#35B879]/35 text-[#35B879] text-[10px] font-semibold">
                KYC preview: {user.kycStatus}
              </span>
            )}
          </div>
          <div className="text-xs text-[#A6A39B] mt-1 break-all">
            {user.email} • {user.phone}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {!import.meta.env.PROD && <button
            type="button"
            onClick={() => setTab('withdraw')}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#15161B] border border-[#D8B66D]/35 text-xs font-bold text-[#F2D99B] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Wallet className="w-3.5 h-3.5 text-[#D8B66D]" />
            <span className="tabular-nums">Earnings: Rs. {formatExactInt(summary.totalEarningsLkr)}</span>
          </button>}
          {!import.meta.env.PROD && <button
            type="button"
            onClick={onOpenReserveModal}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#D8B66D] text-[#0B0C10] text-xs font-bold cursor-pointer"
          >
            Simulate Ticket
          </button>}
          <button
            type="button"
            onClick={onLogout}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#15161B] border border-white/10 text-xs text-[#A6A39B] hover:text-[#F5F2EA] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {visibleSubTabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`min-h-[44px] px-3.5 sm:px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition cursor-pointer ${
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
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}
      {ticketError && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/35 text-xs text-red-200">
          {ticketError}
        </div>
      )}

      {tab === 'tickets' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-bold text-[#F5F2EA]">
              Digital Ticket Vault ({ticketsPagination?.total ?? tickets.length})
            </h2>
            <span className="text-xs text-[#A6A39B]">All tickets marked DEMO ONLY</span>
          </div>
          {tickets.length === 0 ? (
            <div className="luxury-panel rounded-2xl p-8 text-center text-sm text-[#A6A39B]">
              No simulated tickets in your vault yet.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {tickets.map((t) => (
                  <DigitalTicketCard
                    key={t.id}
                    ticket={t}
                    actionBusy={ticketActionBusy}
                    onConfirmReservation={handleConfirmExistingReservation}
                    onReleaseReservation={handleReleaseExistingReservation}
                  />
                ))}
              </div>
              {ticketsPagination && ticketsPagination.totalPages > 1 && (
                <div className="flex items-center justify-between pt-2 text-xs">
                  <span className="text-[#A6A39B] tabular-nums">
                    Page {ticketsPagination.page} of {ticketsPagination.totalPages}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={ticketsPagination.page <= 1}
                      onClick={() => onPageChangeTickets(ticketsPagination.page - 1)}
                      className="min-h-[40px] px-3 rounded-xl bg-[#15161B] border border-white/10 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" /> Prev
                    </button>
                    <button
                      type="button"
                      disabled={ticketsPagination.page >= ticketsPagination.totalPages}
                      onClick={() => onPageChangeTickets(ticketsPagination.page + 1)}
                      className="min-h-[40px] px-3 rounded-xl bg-[#15161B] border border-white/10 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                    >
                      Next <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === 'withdraw' && (
        <div className="space-y-6">
          {/* Total Earnings & Available Balance Overview */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="luxury-card rounded-2xl p-5 border-[#D8B66D]/35">
              <div className="text-[11px] uppercase tracking-[0.16em] text-[#D8B66D] font-semibold">
                Total Earnings (Demo)
              </div>
              <div className="mt-2 text-2xl sm:text-3xl font-bold text-[#F2D99B] tabular-nums">
                Rs. {formatExactInt(summary.totalEarningsLkr)}
              </div>
              <div className="mt-1 text-xs text-[#A6A39B]">Cumulative simulated prizes</div>
            </div>

            <div className="luxury-card rounded-2xl p-5 border-[#35B879]/35">
              <div className="text-[11px] uppercase tracking-[0.16em] text-[#35B879] font-semibold">
                Available to Withdraw
              </div>
              <div className="mt-2 text-2xl sm:text-3xl font-bold text-[#35B879] tabular-nums">
                Rs. {formatExactInt(summary.availableBalanceLkr)}
              </div>
              <div className="mt-1 text-xs text-[#A6A39B]">Ready for simulated bank transfer</div>
            </div>

            <div className="luxury-panel rounded-2xl p-5">
              <div className="text-[11px] uppercase tracking-[0.16em] text-[#A6A39B] font-semibold">
                Withdrawn (Settled)
              </div>
              <div className="mt-2 text-2xl font-bold text-[#F5F2EA] tabular-nums">
                Rs. {formatExactInt(summary.withdrawnLkr)}
              </div>
              <div className="mt-1 text-xs text-[#A6A39B]">Completed demo settlements</div>
            </div>

            <div className="luxury-panel rounded-2xl p-5">
              <div className="text-[11px] uppercase tracking-[0.16em] text-[#A6A39B] font-semibold">
                Pending Requests
              </div>
              <div className="mt-2 text-2xl font-bold text-[#F2D99B] tabular-nums">
                Rs. {formatExactInt(summary.pendingWithdrawalLkr)}
              </div>
              <div className="mt-1 text-xs text-[#A6A39B]">Awaiting admin review</div>
            </div>
          </div>

          {withdrawError && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/35 text-xs text-red-200">
              {withdrawError}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Bank Account Selector & Add Bank Form */}
            <div className="lg:col-span-6 luxury-panel rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-lg font-bold text-[#F5F2EA]">
                    1. Select Withdrawal Bank Account
                  </h2>
                  <p className="text-xs text-[#A6A39B]">
                    Choose a Sri Lankan bank account option for payout routing.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAddBank((v) => !v)}
                  className="min-h-[40px] px-3.5 rounded-xl bg-[#1D1E24] border border-[#D8B66D]/35 text-xs font-semibold text-[#F2D99B] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  {showAddBank ? 'Close Form' : 'Add Bank Account'}
                </button>
              </div>

              {showAddBank && (
                <form onSubmit={handleAddBankAccount} className="p-4 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/30 space-y-3">
                  <div className="text-xs font-semibold text-[#F2D99B]">Add New Payout Bank Account</div>
                  <div>
                    <label className="block text-[11px] text-[#A6A39B] mb-1">Bank Name</label>
                    <select
                      value={newBankName}
                      onChange={(e) => setNewBankName(e.target.value)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#15161B] border border-white/15 text-xs text-[#F5F2EA]"
                    >
                      {SRI_LANKAN_BANKS.map((bank) => (
                        <option key={bank} value={bank}>
                          {bank}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-[#A6A39B] mb-1">Account Holder Name</label>
                    <input
                      type="text"
                      required
                      value={newHolderName}
                      onChange={(e) => setNewHolderName(e.target.value)}
                      placeholder="Full name as registered at bank"
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#15161B] border border-white/15 text-xs text-[#F5F2EA]"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-[#A6A39B] mb-1">Account Number (stored masked)</label>
                      <input
                        type="text"
                        required
                        inputMode="numeric"
                        value={newAccountNumber}
                        onChange={(e) => setNewAccountNumber(e.target.value)}
                        placeholder="e.g. 1004567890"
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#15161B] border border-white/15 text-xs text-[#F5F2EA] font-mono-code"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#A6A39B] mb-1">Branch Name</label>
                      <input
                        type="text"
                        required
                        value={newBranchName}
                        onChange={(e) => setNewBranchName(e.target.value)}
                        placeholder="e.g. Colombo 03"
                        className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#15161B] border border-white/15 text-xs text-[#F5F2EA]"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={bankBusy}
                    className="min-h-[44px] px-5 rounded-xl bg-[#D8B66D] text-[#0B0C10] text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    {bankBusy ? 'Saving...' : 'Save Bank Account'}
                  </button>
                </form>
              )}

              <div className="space-y-3">
                {(wallet?.bankAccounts || []).length === 0 ? (
                  <div className="p-4 rounded-xl bg-[#0B0C10] border border-white/10 text-xs text-[#A6A39B]">
                    No bank accounts added yet. Click &ldquo;Add Bank Account&rdquo; above to add a payout option.
                  </div>
                ) : (
                  wallet?.bankAccounts.map((bank) => {
                    const selected = selectedBankId === bank.id;
                    return (
                      <div
                        key={bank.id}
                        onClick={() => {
                          setSelectedBankId(bank.id);
                          withdrawIdemRef.current = createIdempotencyKey();
                        }}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setSelectedBankId(bank.id);
                          }
                        }}
                        className={`p-4 rounded-xl border transition cursor-pointer ${
                          selected
                            ? 'bg-[#0B0C10] border-[#D8B66D] shadow-[0_0_0_1px_rgba(216,182,109,0.4)]'
                            : 'bg-[#0B0C10]/70 border-white/10 hover:border-[#D8B66D]/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-start gap-3 min-w-0">
                            <div
                              className={`mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                                selected ? 'border-[#D8B66D]' : 'border-[#A6A39B]/50'
                              }`}
                            >
                              {selected && <div className="w-2.5 h-2.5 rounded-full bg-[#D8B66D]" />}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="text-xs font-bold text-[#F5F2EA] flex items-center gap-1.5">
                                  <Landmark className="w-3.5 h-3.5 text-[#D8B66D]" />
                                  {bank.bankName}
                                </span>
                                {bank.isDefault && (
                                  <span className="px-2 py-0.5 rounded bg-[#35B879]/15 text-[#35B879] text-[10px] font-semibold">
                                    DEFAULT
                                  </span>
                                )}
                              </div>
                              <div className="mt-1 font-mono-code text-sm font-semibold text-[#F2D99B]">
                                {bank.accountNumberMasked}
                              </div>
                              <div className="mt-0.5 text-[11px] text-[#A6A39B]">
                                {bank.accountHolderName} • {bank.branchName}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                            {!bank.isDefault && (
                              <button
                                type="button"
                                onClick={() => handleSetDefaultBank(bank.id)}
                                className="min-h-[34px] px-2.5 rounded-lg bg-[#15161B] border border-white/10 text-[10px] text-[#D8B66D] cursor-pointer"
                              >
                                Set Default
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label={`Remove ${bank.bankName}`}
                              onClick={() => handleRemoveBank(bank.id)}
                              className="min-w-[34px] min-h-[34px] rounded-lg bg-[#15161B] border border-white/10 text-[#A6A39B] hover:text-red-300 flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* Withdrawal Request Form (Showing Total Earnings & Selected Bank) */}
            <form onSubmit={handleSubmitWithdrawal} className="lg:col-span-6 luxury-card rounded-2xl p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#F5F2EA]">
                  2. Withdraw Simulated Earnings
                </h2>
                <p className="text-xs text-[#A6A39B]">
                  Review your total earnings, selected bank account, and submit a simulated payout request.
                </p>
              </div>

              {/* Inline Total Earnings & Destination Recap */}
              <div className="p-4 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/25 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[#A6A39B]">Total Earnings Credited</span>
                  <span className="font-bold text-[#F2D99B] tabular-nums">
                    Rs. {formatExactInt(summary.totalEarningsLkr)}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#A6A39B]">Available Withdrawal Balance</span>
                  <span className="font-bold text-[#35B879] tabular-nums">
                    Rs. {formatExactInt(summary.availableBalanceLkr)}
                  </span>
                </div>
                <div className="pt-2 border-t border-white/10 flex items-center justify-between gap-2">
                  <span className="text-[#A6A39B] flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-[#D8B66D]" /> Destination Bank
                  </span>
                  <span className="font-semibold text-[#F5F2EA] text-right">
                    {selectedBank
                      ? `${selectedBank.bankName} (${selectedBank.accountNumberMasked})`
                      : 'Select a bank account'}
                  </span>
                </div>
              </div>

              <div>
                <label htmlFor="withdraw-amount-input" className="block text-xs text-[#A6A39B] mb-1.5">
                  Withdrawal Amount (Min Rs. 500)
                </label>
                <input
                  id="withdraw-amount-input"
                  type="number"
                  min={500}
                  max={Math.max(500, summary.availableBalanceLkr)}
                  step={1}
                  required
                  value={withdrawAmount}
                  onChange={(e) => {
                    setWithdrawAmount(e.target.value);
                    withdrawIdemRef.current = createIdempotencyKey();
                  }}
                  className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/30 font-mono-code text-base font-bold text-[#F2D99B] tabular-nums"
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  {[
                    { label: 'Rs. 1,000', val: 1000 },
                    { label: 'Rs. 2,500', val: 2500 },
                    { label: '50%', val: Math.floor(summary.availableBalanceLkr * 0.5) },
                    { label: 'Max Available', val: summary.availableBalanceLkr }
                  ]
                    .filter((opt) => opt.val >= 500 && opt.val <= summary.availableBalanceLkr)
                    .map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={() => {
                          setWithdrawAmount(String(opt.val));
                          withdrawIdemRef.current = createIdempotencyKey();
                        }}
                        className="min-h-[36px] px-3 rounded-lg bg-[#15161B] border border-[#D8B66D]/25 text-[11px] font-semibold text-[#F2D99B] cursor-pointer"
                      >
                        {opt.label}
                      </button>
                    ))}
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/25 text-xs text-[#F5F2EA] cursor-pointer">
                <input
                  type="checkbox"
                  checked={withdrawAck}
                  onChange={(e) => setWithdrawAck(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#D8B66D]"
                />
                <span>
                  I acknowledge this is a <strong>DEMO ONLY</strong> simulated bank withdrawal. Real-money payouts remain disabled pending Sri Lankan legal authorization.
                </span>
              </label>

              {livePayoutMsg && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200">
                  {livePayoutMsg}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="submit"
                  disabled={withdrawBusy || !selectedBank || !withdrawAck || summary.availableBalanceLkr < 500}
                  className="flex-1 min-h-[46px] px-5 rounded-xl bg-[#35B879] hover:bg-[#35B879]/90 text-[#0B0C10] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
                >
                  <ArrowDownToLine className="w-4 h-4" />
                  {withdrawBusy ? 'Submitting...' : 'Submit Simulated Withdrawal'}
                </button>
                <button
                  type="button"
                  onClick={handleTestLivePayoutBlocked}
                  className="min-h-[46px] px-4 rounded-xl bg-[#15161B] border border-amber-500/30 text-xs text-amber-300 cursor-pointer inline-flex items-center justify-center gap-1.5"
                >
                  <Lock className="w-3.5 h-3.5" /> Live Payout (Disabled)
                </button>
              </div>
            </form>
          </div>

          {/* Earnings & Withdrawal History Tables */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="luxury-panel rounded-2xl p-5 sm:p-6 space-y-3 overflow-x-auto">
              <h3 className="font-display text-base font-bold text-[#F5F2EA]">
                Simulated Earnings Breakdown
              </h3>
              <table className="w-full min-w-[420px] text-left text-xs">
                <thead className="text-[#A6A39B] uppercase border-b border-white/10">
                  <tr>
                    <th className="py-2 pr-3">Draw / Ticket</th>
                    <th className="py-2 pr-3">Tier</th>
                    <th className="py-2 pr-3 text-right">Amount</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 tabular-nums">
                  {(wallet?.earnings || []).map((e) => (
                    <tr key={e.id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-mono-code text-[#F2D99B]">{e.drawCode}</div>
                        <div className="text-[11px] text-[#A6A39B]">{e.ticketCode || e.description}</div>
                      </td>
                      <td className="py-2.5 pr-3">{e.tier}</td>
                      <td className="py-2.5 pr-3 text-right font-bold text-[#35B879]">
                        + Rs. {formatExactInt(e.amount)}
                      </td>
                      <td className="py-2.5">{e.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="luxury-panel rounded-2xl p-5 sm:p-6 space-y-3 overflow-x-auto">
              <h3 className="font-display text-base font-bold text-[#F5F2EA]">
                Withdrawal Requests History
              </h3>
              <table className="w-full min-w-[460px] text-left text-xs">
                <thead className="text-[#A6A39B] uppercase border-b border-white/10">
                  <tr>
                    <th className="py-2 pr-3">Ref</th>
                    <th className="py-2 pr-3">Bank Account</th>
                    <th className="py-2 pr-3 text-right">Amount</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 tabular-nums">
                  {(wallet?.withdrawals || []).map((w) => (
                    <tr key={w.id}>
                      <td className="py-2.5 pr-3 font-mono-code text-[#F2D99B]">{w.referenceCode}</td>
                      <td className="py-2.5 pr-3">
                        <div className="text-[#F5F2EA]">{w.bankName}</div>
                        <div className="text-[11px] text-[#A6A39B] font-mono-code">{w.accountNumberMasked}</div>
                      </td>
                      <td className="py-2.5 pr-3 text-right font-bold">Rs. {formatExactInt(w.amount)}</td>
                      <td className="py-2.5">
                        <span className="px-2 py-0.5 rounded bg-[#D8B66D]/15 text-[#F2D99B] text-[10px] font-semibold">
                          {w.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'history' && (
        <div className="luxury-panel rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-bold text-[#F5F2EA]">
              Simulated Transaction &amp; Purchase History
            </h2>
            <span className="inline-flex items-center gap-1.5 text-xs text-[#D8B66D]">
              <Lock className="w-3.5 h-3.5" /> Real-Money Purchases Disabled
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[600px] text-left text-xs">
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
          {transactionsPagination && transactionsPagination.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs">
              <span className="text-[#A6A39B] tabular-nums">
                Page {transactionsPagination.page} of {transactionsPagination.totalPages}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={transactionsPagination.page <= 1}
                  onClick={() => onPageChangeTransactions(transactionsPagination.page - 1)}
                  className="min-h-[40px] px-3 rounded-xl bg-[#0B0C10] border border-white/10 disabled:opacity-40 cursor-pointer"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={transactionsPagination.page >= transactionsPagination.totalPages}
                  onClick={() => onPageChangeTransactions(transactionsPagination.page + 1)}
                  className="min-h-[40px] px-3 rounded-xl bg-[#0B0C10] border border-white/10 disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'profile' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="luxury-panel rounded-2xl p-6 space-y-3">
            <h2 className="font-display text-lg font-bold text-[#F5F2EA]">Account Identity</h2>
            <div className="text-xs space-y-2 text-[#A6A39B]">
              <div>
                Full Name: <strong className="text-[#F5F2EA]">{user.fullName}</strong>
              </div>
              <div>
                Email: <strong className="text-[#F5F2EA] break-all">{user.email}</strong>
              </div>
              <div>
                Phone: <strong className="text-[#F5F2EA]">{user.phone}</strong>
              </div>
              <div>
                KYC Reference: <strong className="text-[#F2D99B]">{user.nicOrPassportMasked || 'Not submitted'}</strong>
              </div>
            </div>
          </div>

          <div className="luxury-card rounded-2xl p-6 space-y-3 border-[#D8B66D]/30">
            <h2 className="font-display text-lg font-bold text-[#F5F2EA]">Total Earnings &amp; Payout</h2>
            <div className="text-xs space-y-1.5 text-[#A6A39B]">
              <div className="flex justify-between">
                <span>Total Earnings (Demo):</span>
                <strong className="text-[#F2D99B] tabular-nums">Rs. {formatExactInt(summary.totalEarningsLkr)}</strong>
              </div>
              <div className="flex justify-between">
                <span>Available Balance:</span>
                <strong className="text-[#35B879] tabular-nums">Rs. {formatExactInt(summary.availableBalanceLkr)}</strong>
              </div>
              <div className="flex justify-between">
                <span>Saved Bank Accounts:</span>
                <strong className="text-[#F5F2EA] tabular-nums">{wallet?.bankAccounts.length ?? 0}</strong>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setTab('withdraw')}
              className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-[#D8B66D] text-[#0B0C10] text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Wallet className="w-4 h-4" />
              Withdraw / Select Bank Account
            </button>
          </div>

          <div className="luxury-panel rounded-2xl p-6 space-y-3">
            <h2 className="font-display text-lg font-bold text-[#F5F2EA]">Payment &amp; Support Controls</h2>
            <div className="p-3.5 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/25 text-xs text-[#A6A39B] flex items-start gap-2.5">
              <CreditCard className="w-4 h-4 text-[#D8B66D] shrink-0 mt-0.5" />
              <span>Real-money payment methods and payouts remain deactivated until Sri Lankan regulatory authorization is completed.</span>
            </div>
            <button
              type="button"
              onClick={onOpenSupport}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1D1E24] border border-[#D8B66D]/30 text-xs text-[#F2D99B] cursor-pointer"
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
            minLength={6}
            maxLength={24}
            value={kycDoc}
            onChange={(e) => setKycDoc(e.target.value)}
            placeholder="e.g., 199512345678 or N1234567"
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/25 text-sm text-[#F5F2EA]"
          />
          <button
            type="submit"
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#D8B66D] text-[#0B0C10] text-xs font-bold cursor-pointer"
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
              className="min-h-[40px] px-2 text-xs text-[#D8B66D] hover:underline cursor-pointer"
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
                <div className="flex flex-wrap items-center justify-between gap-2">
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
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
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
            <label className="min-h-[44px] flex items-center justify-between p-3 rounded-xl bg-[#0B0C10] border border-white/10 text-xs cursor-pointer">
              <span>Telemetry &amp; Security Diagnostics</span>
              <input
                type="checkbox"
                checked={user.privacyAnalytics}
                onChange={(e) => handleUpdateSetting({ privacyAnalytics: e.target.checked })}
                className="w-4 h-4 accent-[#D8B66D]"
              />
            </label>
            <label className="min-h-[44px] flex items-center justify-between p-3 rounded-xl bg-[#0B0C10] border border-white/10 text-xs cursor-pointer">
              <span>Promotional Updates (Disabled in Legal Review)</span>
              <input
                type="checkbox"
                checked={user.privacyMarketing}
                onChange={(e) => handleUpdateSetting({ privacyMarketing: e.target.checked })}
                className="w-4 h-4 accent-[#D8B66D]"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
