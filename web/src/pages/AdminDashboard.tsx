import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  CalendarClock,
  CreditCard,
  Database,
  Download,
  FileText,
  KeyRound,
  Lock,
  MessageSquare,
  Search,
  Shield,
  ShieldAlert,
  Ticket,
  Trophy,
  Users
} from 'lucide-react';
import { apiFetch, formatDateTime, formatExactInt, setStoredToken } from '../api';
import { CounterSnapshot, DrawStatus, PaginationMeta, SupportTicketItem, UserProfile } from '../types';
import { BrandLogo, DrawStatusBadge } from '../components/BrandMark';

type AdminModule =
  | 'analytics'
  | 'draws'
  | 'inventory'
  | 'allocation'
  | 'users'
  | 'payments'
  | 'prizes'
  | 'results'
  | 'reports'
  | 'audit'
  | 'security'
  | 'roles'
  | 'support';

interface AdminDashboardProps {
  user: UserProfile | null;
  liveCounter: CounterSnapshot | null;
  onUserUpdated: (u: UserProfile | null) => void;
  onExitAdmin: () => void;
}

const ALL_MODULES: { id: AdminModule; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'analytics', label: 'Dashboard Analytics', icon: BarChart3 },
  { id: 'draws', label: 'Daily Draw Management', icon: CalendarClock },
  { id: 'inventory', label: 'Ticket Inventory', icon: Activity },
  { id: 'allocation', label: 'Allocation Monitoring', icon: Ticket },
  { id: 'users', label: 'User Management', icon: Users },
  { id: 'payments', label: 'Payment Monitoring', icon: CreditCard },
  { id: 'prizes', label: 'Prize Management', icon: Award },
  { id: 'results', label: 'Results Management', icon: Trophy },
  { id: 'reports', label: 'Reports', icon: FileText },
  { id: 'audit', label: 'Audit Logs', icon: Shield },
  { id: 'security', label: 'Security Settings', icon: Lock },
  { id: 'roles', label: 'Admin Role Permissions', icon: KeyRound },
  { id: 'support', label: 'Support Inbox', icon: MessageSquare }
];

const MODULES = import.meta.env.PROD
  ? ALL_MODULES.filter((item) => ['users', 'audit', 'security', 'roles', 'support'].includes(item.id))
  : ALL_MODULES;

export function AdminDashboard({
  user,
  liveCounter,
  onUserUpdated,
  onExitAdmin
}: AdminDashboardProps) {
  const [module, setModule] = useState<AdminModule>(import.meta.env.PROD ? 'support' : 'analytics');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const [analytics, setAnalytics] = useState<any>(null);
  const [draws, setDraws] = useState<CounterSnapshot[]>([]);
  const [ticketData, setTicketData] = useState<{ tickets: any[]; reservations: any[]; pagination?: PaginationMeta }>({
    tickets: [],
    reservations: []
  });
  const [ticketQuery, setTicketQuery] = useState('');
  const [ticketPage, setTicketPage] = useState(1);

  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [supportInbox, setSupportInbox] = useState<SupportTicketItem[]>([]);
  const [supportPagination, setSupportPagination] = useState<PaginationMeta | null>(null);
  const [supportPage, setSupportPage] = useState(1);
  const [supportStatus, setSupportStatus] = useState('');
  const [supportBusyId, setSupportBusyId] = useState<string | null>(null);
  const [payments, setPayments] = useState<{ gatewayStatus: string; transactions: any[]; pagination?: PaginationMeta } | null>(null);
  const [withdrawalsAdmin, setWithdrawalsAdmin] = useState<any[]>([]);
  const [paymentsPage, setPaymentsPage] = useState(1);

  const [prizes, setPrizes] = useState<any[]>([]);
  const [editingPrize, setEditingPrize] = useState<any | null>(null);

  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [auditPage, setAuditPage] = useState(1);
  const [auditPagination, setAuditPagination] = useState<PaginationMeta | null>(null);

  const [securitySettings, setSecuritySettings] = useState<any[]>([]);
  const [rbacRows, setRbacRows] = useState<any[]>([]);
  const [moduleError, setModuleError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loadingModule, setLoadingModule] = useState(false);

  const [newDraw, setNewDraw] = useState({
    drawCode: 'LK-2026-1207',
    title: 'Daily Draw — Dec 07 Prototype',
    drawDate: '2026-12-07',
    drawTime: '20:30 SLST (GMT+5:30)',
    ticketPrice: 40,
    totalCapacity: 500000
  });
  const [resultForm, setResultForm] = useState({
    drawId: '',
    firstTicketCode: '',
    secondTicketCode: '',
    thirdTicketCode: ''
  });

  const isAdmin = user && user.role !== 'CUSTOMER';

  const loadModuleData = useCallback(async () => {
    if (!isAdmin) return;
    setModuleError(null);
    setLoadingModule(true);
    try {
      if (module === 'analytics' || module === 'inventory' || module === 'reports') {
        const data = await apiFetch<any>('/api/admin/analytics');
        setAnalytics(data);
        setDraws(data.draws || []);
      } else if (module === 'draws' || module === 'results') {
        const data = await apiFetch<{ draws: CounterSnapshot[] }>('/api/admin/draws');
        setDraws(data.draws);
        if (!resultForm.drawId && data.draws.length > 0) {
          const closedOrCompleted = data.draws.find((d) => ['CLOSED', 'COMPLETED'].includes(d.status)) || data.draws[0];
          setResultForm((prev) => ({ ...prev, drawId: closedOrCompleted.drawId }));
        }
      } else if (module === 'allocation') {
        const data = await apiFetch<any>(`/api/admin/tickets?q=${encodeURIComponent(ticketQuery)}&page=${ticketPage}&limit=20`);
        setTicketData(data);
      } else if (module === 'users') {
        const data = await apiFetch<{ users: UserProfile[] }>('/api/admin/users');
        setUsersList(data.users);
      } else if (module === 'support') {
        const statusQuery = supportStatus ? `&status=${encodeURIComponent(supportStatus)}` : '';
        const data = await apiFetch<{ tickets: SupportTicketItem[]; pagination: PaginationMeta }>(
          `/api/admin/support?page=${supportPage}&limit=25${statusQuery}`
        );
        setSupportInbox(data.tickets);
        setSupportPagination(data.pagination);
      } else if (module === 'payments') {
        const [data, wData] = await Promise.all([
          apiFetch<any>(`/api/admin/payments?page=${paymentsPage}&limit=20`),
          apiFetch<{ withdrawals: any[] }>('/api/admin/withdrawals')
        ]);
        setPayments(data);
        setWithdrawalsAdmin(wData.withdrawals || []);
      } else if (module === 'prizes') {
        const data = await apiFetch<{ prizes: any[] }>('/api/admin/prizes');
        setPrizes(data.prizes);
      } else if (module === 'audit') {
        const data = await apiFetch<{ logs: any[]; pagination: PaginationMeta }>(`/api/admin/audit-logs?page=${auditPage}&limit=25`);
        setAuditLogs(data.logs);
        setAuditPagination(data.pagination);
      } else if (module === 'security') {
        const data = await apiFetch<{ settings: any[] }>('/api/admin/security');
        setSecuritySettings(data.settings);
      } else if (module === 'roles') {
        const data = await apiFetch<{ permissions: any[] }>('/api/admin/roles');
        setRbacRows(data.permissions);
      }
    } catch (err) {
      setModuleError(err instanceof Error ? err.message : 'Unable to load admin module');
    } finally {
      setLoadingModule(false);
    }
  }, [isAdmin, module, ticketQuery, ticketPage, paymentsPage, auditPage, supportPage, supportStatus, resultForm.drawId]);

  useEffect(() => {
    loadModuleData();
  }, [loadModuleData]);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (authBusy) return;
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: loginEmail, password: loginPassword, webSession: true })
      });
      if (res.user.role === 'CUSTOMER') {
        setAuthError('Customer accounts cannot enter the Admin Dashboard.');
        return;
      }
      setStoredToken(res.token);
      onUserUpdated(res.user);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Login failed');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSupportStatusChange = async (ticketId: string, status: string) => {
    setSupportBusyId(ticketId);
    setModuleError(null);
    try {
      const result = await apiFetch<{ ticket: SupportTicketItem }>(`/api/admin/support/${ticketId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status })
      });
      setNotice('Support request status updated.');
      await loadModuleData();
    } catch (err) {
      setModuleError(err instanceof Error ? err.message : 'Unable to update support request.');
    } finally {
      setSupportBusyId(null);
    }
  };

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#0B0C10] text-[#F5F2EA] flex items-center justify-center p-4">
        <div className="luxury-card w-full max-w-md rounded-2xl p-6 sm:p-7 space-y-6">
          <div className="flex items-center justify-between gap-2">
            <BrandLogo size="sm" />
            <button
              type="button"
              onClick={onExitAdmin}
              className="min-h-[40px] px-2 text-xs text-[#D8B66D] hover:underline cursor-pointer"
            >
              Customer Site
            </button>
          </div>
          <div>
            <span className="text-[10px] font-bold tracking-[0.22em] uppercase text-[#D8B66D]">
              Restricted Operations Console
            </span>
            <h1 className="font-display text-2xl font-bold mt-1">Admin Portal Sign In</h1>
            <p className="text-xs text-[#A6A39B] mt-1">
              Role-based access enforced. All draw &amp; security actions write immutable audit records.
            </p>
          </div>

          {authError && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/35 text-xs text-red-200">
              {authError}
            </div>
          )}

          <form onSubmit={handleAdminLogin} className="space-y-4">
            <div>
              <label className="block text-xs text-[#A6A39B] mb-1">Admin Email</label>
              <input
                type="email"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/30 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-[#A6A39B] mb-1">Password</label>
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/30 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={authBusy}
              className="w-full min-h-[44px] py-3 rounded-xl bg-[#D8B66D] hover:bg-[#F2D99B] text-[#0B0C10] text-xs font-bold tracking-wide cursor-pointer disabled:opacity-50"
            >
              {authBusy ? 'Authenticating...' : 'Authenticate to Admin Console'}
            </button>
          </form>

        </div>
      </div>
    );
  }

  const activeDraw = liveCounter || analytics?.activeDraw;

  const handleDrawStatusChange = async (drawId: string, status: DrawStatus) => {
    setNotice(null);
    setModuleError(null);
    try {
      await apiFetch(`/api/admin/draws/${drawId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status })
      });
      setNotice(`Draw status updated to ${status} with immutable audit log.`);
      loadModuleData();
    } catch (err) {
      setModuleError(err instanceof Error ? err.message : 'Status update failed');
    }
  };

  const handleCreateDraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setModuleError(null);
    try {
      await apiFetch('/api/admin/draws', {
        method: 'POST',
        body: JSON.stringify(newDraw)
      });
      setNotice(`Created simulated draw ${newDraw.drawCode} with 3 default prize tiers.`);
      loadModuleData();
    } catch (err) {
      setModuleError(err instanceof Error ? err.message : 'Failed to create draw');
    }
  };

  const handleReleaseReservationAdmin = async (reservationId: string) => {
    setNotice(null);
    setModuleError(null);
    try {
      await apiFetch('/api/tickets/release', {
        method: 'POST',
        body: JSON.stringify({ reservationId })
      });
      setNotice(`Released unpaid reservation ${reservationId}.`);
      loadModuleData();
    } catch (err) {
      setModuleError(err instanceof Error ? err.message : 'Failed to release reservation');
    }
  };

  const handleSavePrize = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPrize) return;
    setNotice(null);
    setModuleError(null);
    try {
      await apiFetch(`/api/admin/prizes/${editingPrize.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: editingPrize.title,
          subtitle: editingPrize.subtitle,
          description: editingPrize.description,
          displayValue: editingPrize.display_value,
          approvalStatus: editingPrize.approval_status
        })
      });
      setNotice(`Updated prize metadata for ${editingPrize.tier_label}.`);
      setEditingPrize(null);
      loadModuleData();
    } catch (err) {
      setModuleError(err instanceof Error ? err.message : 'Failed to update prize');
    }
  };

  const handleUpdateKyc = async (userId: string, kycStatus: string) => {
    setNotice(null);
    setModuleError(null);
    try {
      await apiFetch(`/api/admin/users/${userId}/kyc`, {
        method: 'PATCH',
        body: JSON.stringify({ kycStatus })
      });
      setNotice(`KYC status set to ${kycStatus}.`);
      loadModuleData();
    } catch (err) {
      setModuleError(err instanceof Error ? err.message : 'Failed to update KYC');
    }
  };

  const handlePublishResults = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    setModuleError(null);
    try {
      await apiFetch('/api/admin/results', {
        method: 'POST',
        body: JSON.stringify(resultForm)
      });
      setNotice('Verified simulated draw results published with immutable audit log.');
      loadModuleData();
    } catch (err) {
      setModuleError(err instanceof Error ? err.message : 'Failed to publish results');
    }
  };

  const handleDownloadCsv = async () => {
    try {
      const csv = await apiFetch<string>('/api/admin/reports/inventory?format=csv');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'luckora-inventory-report.csv';
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setModuleError(err instanceof Error ? err.message : 'CSV export failed');
    }
  };

  const handleCreateBackup = async () => {
    setNotice(null);
    setModuleError(null);
    try {
      const res = await apiFetch<{ backupFile: string }>('/api/admin/backup', { method: 'POST' });
      setNotice(`Database backup created: ${res.backupFile}`);
    } catch (err) {
      setModuleError(err instanceof Error ? err.message : 'Database backup failed');
    }
  };

  const handleTogglePermission = async (role: string, permission: string, current: number) => {
    setNotice(null);
    setModuleError(null);
    try {
      await apiFetch('/api/admin/roles', {
        method: 'PATCH',
        body: JSON.stringify({ role, permission, allowed: current !== 1 })
      });
      setNotice(`Updated RBAC permission ${permission} for ${role}.`);
      loadModuleData();
    } catch (err) {
      setModuleError(err instanceof Error ? err.message : 'RBAC update failed');
    }
  };

  const handleWithdrawalAction = async (id: string, status: 'SIMULATED_SETTLED' | 'CANCELLED_DEMO') => {
    setNotice(null);
    setModuleError(null);
    try {
      await apiFetch(`/api/admin/withdrawals/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status })
      });
      setNotice(`Withdrawal updated to ${status} with immutable audit log.`);
      loadModuleData();
    } catch (err) {
      setModuleError(err instanceof Error ? err.message : 'Withdrawal update failed');
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0C10] text-[#F5F2EA] flex flex-col lg:flex-row">
      <aside className="w-full lg:w-72 bg-[#15161B] border-b lg:border-b-0 lg:border-r border-[#D8B66D]/20 p-4 sm:p-5 flex flex-col justify-between shrink-0">
        <div className="space-y-4 sm:space-y-6">
          <div className="flex items-center justify-between gap-2">
            <BrandLogo size="sm" />
            <span className="px-2 py-0.5 rounded bg-[#D8B66D]/15 text-[#F2D99B] text-[10px] font-bold">
              ADMIN
            </span>
          </div>

          <div className="p-3 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/20 text-xs flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="font-semibold text-[#F5F2EA] truncate">{user.fullName}</div>
              <div className="text-[11px] text-[#D8B66D] mt-0.5">{user.role}</div>
            </div>
          </div>

          {/* Mobile/Tablet Module Selector */}
          <div className="lg:hidden">
            <label htmlFor="admin-module-select" className="sr-only">
              Select Admin Module
            </label>
            <select
              id="admin-module-select"
              value={module}
              onChange={(e) => setModule(e.target.value as AdminModule)}
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/30 text-xs font-semibold text-[#F2D99B]"
            >
              {MODULES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          {/* Desktop Sidebar Navigation */}
          <nav className="hidden lg:grid grid-cols-1 gap-1.5">
            {MODULES.map((m) => {
              const Icon = m.icon;
              const active = module === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setModule(m.id)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium transition cursor-pointer text-left ${
                    active
                      ? 'bg-[#D8B66D] text-[#0B0C10] font-bold'
                      : 'text-[#A6A39B] hover:text-[#F5F2EA] hover:bg-[#1D1E24]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{m.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="pt-4 mt-4 lg:pt-6 lg:mt-6 border-t border-white/10 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onExitAdmin}
            className="min-h-[40px] text-xs text-[#D8B66D] hover:underline cursor-pointer"
          >
            ← Customer Portal
          </button>
          <button
            type="button"
            onClick={() => {
              setStoredToken(null);
              onUserUpdated(null);
            }}
            className="min-h-[40px] text-xs text-[#A6A39B] hover:text-[#F5F2EA] cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </aside>

      <main className="flex-1 p-4 sm:p-6 lg:p-8 space-y-6 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/10">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-[0.22em] text-[#D8B66D]">
              {import.meta.env.PROD ? 'LUCKORA Pre-Launch Operations' : 'LUCKORA Institutional Operations • Development Preview'}
            </span>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#F5F2EA] mt-0.5">
              {MODULES.find((m) => m.id === module)?.label}
            </h1>
          </div>
          <div className="px-3 py-1.5 rounded-xl bg-[#15161B] border border-[#D8B66D]/25 text-xs text-[#F2D99B]">
            {import.meta.env.PROD ? 'Draws and prizes unavailable before licensing' : 'Development simulation • audit active'}
          </div>
        </div>

        {notice && (
          <div className="p-3 rounded-xl bg-[#35B879]/15 border border-[#35B879]/35 text-xs text-[#35B879]">
            {notice}
          </div>
        )}
        {moduleError && (
          <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/35 text-xs text-red-200 flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>{moduleError}</span>
          </div>
        )}
        {loadingModule && (
          <div className="text-xs text-[#A6A39B]">Loading module data...</div>
        )}

        {(module === 'analytics' || module === 'inventory') && activeDraw && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
              <div className="luxury-card rounded-2xl p-5">
                <div className="text-[11px] uppercase tracking-wider text-[#A6A39B]">Total Capacity</div>
                <div className="mt-2 text-2xl font-bold tabular-nums">{formatExactInt(activeDraw.totalCapacity)}</div>
              </div>
              <div className="luxury-card rounded-2xl p-5 border-[#35B879]/30">
                <div className="text-[11px] uppercase tracking-wider text-[#35B879]">Confirmed Issued Tickets</div>
                <div className="mt-2 text-2xl font-bold text-[#35B879] tabular-nums">{formatExactInt(activeDraw.ticketsSold)}</div>
                <div className="text-[11px] text-[#A6A39B] mt-1">{activeDraw.percentageSoldFormatted} sold</div>
              </div>
              <div className="luxury-card rounded-2xl p-5">
                <div className="text-[11px] uppercase tracking-wider text-[#A6A39B]">Remaining Inventory</div>
                <div className="mt-2 text-2xl font-bold tabular-nums">{formatExactInt(activeDraw.ticketsRemaining)}</div>
              </div>
              <div className="luxury-card rounded-2xl p-5 border-[#D8B66D]/35">
                <div className="text-[11px] uppercase tracking-wider text-[#D8B66D]">Reservations (Separate)</div>
                <div className="mt-2 text-2xl font-bold text-[#F2D99B] tabular-nums">{formatExactInt(activeDraw.unpaidReservations)}</div>
                <div className="text-[11px] text-[#A6A39B] mt-1">Excluded from issued count</div>
              </div>
            </div>

            {analytics?.metrics && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="luxury-panel rounded-xl p-4">
                  <div className="text-xs text-[#A6A39B]">Customers</div>
                  <div className="mt-1 text-xl font-bold tabular-nums">{analytics.metrics.totalCustomers}</div>
                </div>
                <div className="luxury-panel rounded-xl p-4">
                  <div className="text-xs text-[#A6A39B]">Pending KYC</div>
                  <div className="mt-1 text-xl font-bold text-[#F2D99B] tabular-nums">{analytics.metrics.pendingKycCount}</div>
                </div>
                <div className="luxury-panel rounded-xl p-4">
                  <div className="text-xs text-[#A6A39B]">Simulated Volume (LKR)</div>
                  <div className="mt-1 text-xl font-bold tabular-nums">Rs. {formatExactInt(analytics.metrics.simulatedSalesValueLkr)}</div>
                </div>
                <div className="luxury-panel rounded-xl p-4">
                  <div className="text-xs text-[#A6A39B]">Immutable Audit Records</div>
                  <div className="mt-1 text-xl font-bold text-[#35B879] tabular-nums">{analytics.metrics.immutableAuditCount}</div>
                </div>
              </div>
            )}

            <div className="luxury-panel rounded-2xl p-5 sm:p-6 overflow-x-auto">
              <h2 className="font-display text-lg font-bold mb-4">Inventory Breakdown Across Draws</h2>
              <table className="w-full min-w-[650px] text-left text-xs">
                <thead className="text-[#A6A39B] uppercase border-b border-white/10">
                  <tr>
                    <th className="py-2.5 pr-4">Draw</th>
                    <th className="py-2.5 pr-4">Status</th>
                    <th className="py-2.5 pr-4 text-right">Capacity</th>
                    <th className="py-2.5 pr-4 text-right">Confirmed Issued</th>
                    <th className="py-2.5 pr-4 text-right">Remaining</th>
                    <th className="py-2.5 pr-4 text-right">Reservations</th>
                    <th className="py-2.5 text-right">% Sold</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5 tabular-nums">
                  {draws.map((d) => (
                    <tr key={d.drawId}>
                      <td className="py-2.5 pr-4 font-mono-code text-[#F2D99B]">{d.drawCode}</td>
                      <td className="py-2.5 pr-4"><DrawStatusBadge status={d.status} /></td>
                      <td className="py-2.5 pr-4 text-right">{formatExactInt(d.totalCapacity)}</td>
                      <td className="py-2.5 pr-4 text-right text-[#35B879] font-semibold">{formatExactInt(d.ticketsSold)}</td>
                      <td className="py-2.5 pr-4 text-right">{formatExactInt(d.ticketsRemaining)}</td>
                      <td className="py-2.5 pr-4 text-right text-[#F2D99B]">{formatExactInt(d.unpaidReservations)}</td>
                      <td className="py-2.5 text-right">{d.percentageSoldFormatted}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {module === 'draws' && (
          <div className="space-y-6">
            <form onSubmit={handleCreateDraw} className="luxury-panel rounded-2xl p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <input
                type="text"
                required
                value={newDraw.drawCode}
                onChange={(e) => setNewDraw({ ...newDraw, drawCode: e.target.value })}
                placeholder="Draw Code"
                className="min-h-[44px] px-3 py-2 rounded-xl bg-[#0B0C10] border border-white/15 text-xs"
              />
              <input
                type="text"
                required
                value={newDraw.title}
                onChange={(e) => setNewDraw({ ...newDraw, title: e.target.value })}
                placeholder="Title"
                className="min-h-[44px] px-3 py-2 rounded-xl bg-[#0B0C10] border border-white/15 text-xs"
              />
              <input
                type="date"
                required
                value={newDraw.drawDate}
                onChange={(e) => setNewDraw({ ...newDraw, drawDate: e.target.value })}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-[#0B0C10] border border-white/15 text-xs"
              />
              <input
                type="number"
                min={100}
                value={newDraw.totalCapacity}
                onChange={(e) => setNewDraw({ ...newDraw, totalCapacity: Number(e.target.value) })}
                placeholder="Total Capacity"
                className="min-h-[44px] px-3 py-2 rounded-xl bg-[#0B0C10] border border-white/15 text-xs"
              />
              <button
                type="submit"
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#D8B66D] text-[#0B0C10] text-xs font-bold cursor-pointer sm:col-span-2 lg:col-span-4 w-full sm:w-fit"
              >
                Create Scheduled Simulated Draw
              </button>
            </form>

            <div className="luxury-panel rounded-2xl p-5 sm:p-6 space-y-3">
              {draws.map((d) => (
                <div key={d.drawId} className="p-4 rounded-xl bg-[#0B0C10] border border-white/10 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono-code font-bold text-[#F2D99B]">{d.drawCode}</span>
                      <DrawStatusBadge status={d.status} />
                    </div>
                    <div className="text-xs text-[#A6A39B] mt-1">{d.drawDate} • {d.drawTime}</div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(['UPCOMING', 'OPEN', 'LIMITED', 'SOLD OUT', 'CLOSED', 'COMPLETED'] as DrawStatus[]).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => handleDrawStatusChange(d.drawId, st)}
                        className={`min-h-[36px] px-2.5 py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
                          d.status === st ? 'bg-[#D8B66D] text-[#0B0C10]' : 'bg-[#15161B] text-[#A6A39B] border border-white/10'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {module === 'allocation' && (
          <div className="space-y-6">
            <div className="flex flex-wrap gap-2">
              <div className="relative flex-1 min-w-[200px] max-w-md">
                <Search className="w-4 h-4 text-[#A6A39B] absolute left-3 top-3.5" />
                <input
                  type="text"
                  value={ticketQuery}
                  onChange={(e) => {
                    setTicketQuery(e.target.value);
                    setTicketPage(1);
                  }}
                  placeholder="Search 6-char code or customer email..."
                  className="w-full min-h-[44px] pl-9 pr-3 py-2.5 rounded-xl bg-[#15161B] border border-[#D8B66D]/25 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={loadModuleData}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#D8B66D] text-[#0B0C10] text-xs font-bold cursor-pointer"
              >
                Search
              </button>
            </div>

            <div className="luxury-panel rounded-2xl p-5 sm:p-6 space-y-4">
              <h2 className="font-display text-base font-bold">Allocated Tickets</h2>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-xs">
                  <thead className="text-[#A6A39B] uppercase border-b border-white/10">
                    <tr>
                      <th className="py-2 pr-4">6-Char Code</th>
                      <th className="py-2 pr-4">Draw</th>
                      <th className="py-2 pr-4">Holder</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2">Hash</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {ticketData.tickets.map((t) => (
                      <tr key={t.id}>
                        <td className="py-2.5 pr-4 font-mono-code font-bold text-[#F2D99B]">{t.ticket_code}</td>
                        <td className="py-2.5 pr-4">{t.draw_code}</td>
                        <td className="py-2.5 pr-4 text-[#A6A39B]">{t.user_email}</td>
                        <td className="py-2.5 pr-4">{t.status}</td>
                        <td className="py-2.5 font-mono-code text-[#A6A39B]">{t.verification_hash}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {ticketData.pagination && ticketData.pagination.totalPages > 1 && (
                <div className="flex items-center justify-between text-xs pt-2">
                  <span className="text-[#A6A39B]">
                    Page {ticketData.pagination.page} of {ticketData.pagination.totalPages} ({ticketData.pagination.total} tickets)
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={ticketData.pagination.page <= 1}
                      onClick={() => setTicketPage((p) => p - 1)}
                      className="min-h-[38px] px-3 rounded-lg bg-[#0B0C10] border border-white/10 disabled:opacity-40 cursor-pointer"
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={ticketData.pagination.page >= ticketData.pagination.totalPages}
                      onClick={() => setTicketPage((p) => p + 1)}
                      className="min-h-[38px] px-3 rounded-lg bg-[#0B0C10] border border-white/10 disabled:opacity-40 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="luxury-panel rounded-2xl p-5 sm:p-6 space-y-3">
              <h2 className="font-display text-base font-bold">Reservation Holds (Held Separately)</h2>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-left text-xs">
                  <thead className="text-[#A6A39B] uppercase border-b border-white/10">
                    <tr>
                      <th className="py-2 pr-4">Reservation ID</th>
                      <th className="py-2 pr-4">User</th>
                      <th className="py-2 pr-4">Qty</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {ticketData.reservations.map((r) => (
                      <tr key={r.id}>
                        <td className="py-2.5 pr-4 font-mono-code text-[#F2D99B]">{r.id}</td>
                        <td className="py-2.5 pr-4 text-[#A6A39B]">{r.user_email}</td>
                        <td className="py-2.5 pr-4 tabular-nums">{r.quantity}</td>
                        <td className="py-2.5 pr-4">{r.status}</td>
                        <td className="py-2.5">
                          {r.status === 'PENDING_SIMULATED' && (
                            <button
                              type="button"
                              onClick={() => handleReleaseReservationAdmin(r.id)}
                              className="min-h-[34px] px-2.5 rounded bg-amber-500/15 text-amber-200 text-[11px] font-semibold cursor-pointer"
                            >
                              Release Hold
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {module === 'users' && (
          <div className="luxury-panel rounded-2xl p-5 sm:p-6 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead className="text-[#A6A39B] uppercase border-b border-white/10">
                <tr>
                  <th className="py-2 pr-4">Name</th>
                  <th className="py-2 pr-4">Email</th>
                  <th className="py-2 pr-4">Role</th>
                  <th className="py-2 pr-4">{import.meta.env.PROD ? 'Email Status' : 'KYC Status'}</th>
                  {!import.meta.env.PROD && <th className="py-2">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {usersList.map((u) => (
                  <tr key={u.id}>
                    <td className="py-2.5 pr-4 font-medium">{u.fullName}</td>
                    <td className="py-2.5 pr-4 text-[#A6A39B]">{u.email}</td>
                    <td className="py-2.5 pr-4 text-[#F2D99B]">{u.role}</td>
                    <td className="py-2.5 pr-4">{import.meta.env.PROD ? (u.emailVerified ? 'Verified' : 'Unverified') : u.kycStatus}</td>
                    {!import.meta.env.PROD && (
                      <td className="py-2.5 flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleUpdateKyc(u.id, 'VERIFIED_DEMO')}
                          className="min-h-[34px] px-2.5 py-1 rounded bg-[#35B879]/15 text-[#35B879] text-[10px] font-semibold cursor-pointer"
                        >
                          Approve Demo KYC
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {module === 'support' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-[#A6A39B]">
                {supportPagination ? `${supportPagination.total} support requests` : 'Support requests'}
              </span>
              <label className="text-xs text-[#A6A39B]">
                Filter
                <select
                  aria-label="Filter support requests by status"
                  value={supportStatus}
                  onChange={(event) => {
                    setSupportStatus(event.target.value);
                    setSupportPage(1);
                  }}
                  className="ml-2 min-h-[38px] px-2.5 rounded-lg bg-[#0B0C10] border border-[#D8B66D]/30 text-[#F2D99B]"
                >
                  <option value="">All requests</option>
                  <option value="OPEN">Open</option>
                  <option value="IN_REVIEW">In review</option>
                  <option value="RESOLVED">Resolved</option>
                </select>
              </label>
            </div>
            {supportInbox.length === 0 ? (
              <div className="luxury-panel rounded-2xl p-6 text-sm text-[#A6A39B]">No support requests yet.</div>
            ) : supportInbox.map((ticket) => (
              <article key={ticket.id} className="luxury-panel rounded-2xl p-5 sm:p-6 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-bold text-[#F5F2EA]">{ticket.subject}</h2>
                    <div className="mt-1 text-xs text-[#A6A39B]">
                      {ticket.user_name} · {ticket.user_email} · {formatDateTime(ticket.created_at)}
                    </div>
                  </div>
                  <label className="text-xs text-[#A6A39B]">
                    Status
                    <select
                      aria-label={`Status for ${ticket.subject}`}
                      value={ticket.status}
                      disabled={supportBusyId === ticket.id}
                      onChange={(event) => handleSupportStatusChange(ticket.id, event.target.value)}
                      className="ml-2 min-h-[38px] px-2.5 rounded-lg bg-[#0B0C10] border border-[#D8B66D]/30 text-[#F2D99B] disabled:opacity-50"
                    >
                      <option value="OPEN">Open</option>
                      <option value="IN_REVIEW">In review</option>
                      <option value="RESOLVED">Resolved</option>
                    </select>
                  </label>
                </div>
                <p className="text-sm text-[#D9D6CF] whitespace-pre-wrap break-words">{ticket.message}</p>
              </article>
            ))}
            {supportPagination && supportPagination.totalPages > 1 && (
              <div className="flex items-center justify-between pt-2 text-xs">
                <span className="text-[#A6A39B] tabular-nums">
                  Page {supportPagination.page} of {supportPagination.totalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={supportPagination.page <= 1}
                    onClick={() => setSupportPage(supportPagination.page - 1)}
                    className="min-h-[40px] px-3 rounded-xl bg-[#15161B] border border-white/10 disabled:opacity-40 cursor-pointer"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={supportPagination.page >= supportPagination.totalPages}
                    onClick={() => setSupportPage(supportPagination.page + 1)}
                    className="min-h-[40px] px-3 rounded-xl bg-[#15161B] border border-white/10 disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {module === 'payments' && payments && (
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-[#15161B] border border-[#D8B66D]/30 text-xs text-[#F2D99B]">
              Gateway Status: <strong>{payments.gatewayStatus}</strong> — All rows below are simulated prototype events.
            </div>
            <div className="luxury-panel rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[620px] text-left text-xs">
                  <thead className="text-[#A6A39B] uppercase border-b border-white/10">
                    <tr>
                      <th className="py-2 pr-4">Ref</th>
                      <th className="py-2 pr-4">User</th>
                      <th className="py-2 pr-4">Draw</th>
                      <th className="py-2 pr-4 text-right">Amount</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2">Timestamp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 tabular-nums">
                    {payments.transactions.map((tx: any) => (
                      <tr key={tx.id}>
                        <td className="py-2.5 pr-4 font-mono-code text-[#F2D99B]">{tx.reference_code}</td>
                        <td className="py-2.5 pr-4 text-[#A6A39B]">{tx.user_email}</td>
                        <td className="py-2.5 pr-4">{tx.draw_code}</td>
                        <td className="py-2.5 pr-4 text-right">LKR {tx.amount}</td>
                        <td className="py-2.5 pr-4">{tx.status}</td>
                        <td className="py-2.5 text-[#A6A39B]">{formatDateTime(tx.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {payments.pagination && payments.pagination.totalPages > 1 && (
                <div className="flex items-center justify-between text-xs pt-2">
                  <span className="text-[#A6A39B]">
                    Page {payments.pagination.page} of {payments.pagination.totalPages}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={payments.pagination.page <= 1}
                      onClick={() => setPaymentsPage((p) => p - 1)}
                      className="min-h-[38px] px-3 rounded-lg bg-[#0B0C10] border border-white/10 disabled:opacity-40 cursor-pointer"
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={payments.pagination.page >= payments.pagination.totalPages}
                      onClick={() => setPaymentsPage((p) => p + 1)}
                      className="min-h-[38px] px-3 rounded-lg bg-[#0B0C10] border border-white/10 disabled:opacity-40 cursor-pointer"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="luxury-panel rounded-2xl p-5 sm:p-6 space-y-4">
              <h2 className="font-display text-base font-bold">Simulated Bank Withdrawal Requests</h2>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[660px] text-left text-xs">
                  <thead className="text-[#A6A39B] uppercase border-b border-white/10">
                    <tr>
                      <th className="py-2 pr-4">Ref</th>
                      <th className="py-2 pr-4">User</th>
                      <th className="py-2 pr-4">Bank Account</th>
                      <th className="py-2 pr-4 text-right">Amount</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 tabular-nums">
                    {withdrawalsAdmin.map((w: any) => (
                      <tr key={w.id}>
                        <td className="py-2.5 pr-4 font-mono-code text-[#F2D99B]">{w.reference_code}</td>
                        <td className="py-2.5 pr-4 text-[#A6A39B]">{w.user_email}</td>
                        <td className="py-2.5 pr-4">
                          {w.bank_name} <span className="font-mono-code text-[#A6A39B]">({w.account_number_masked})</span>
                        </td>
                        <td className="py-2.5 pr-4 text-right font-semibold">LKR {formatExactInt(w.amount)}</td>
                        <td className="py-2.5 pr-4">{w.status}</td>
                        <td className="py-2.5 flex gap-1.5">
                          {w.status === 'SIMULATED_REQUESTED' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleWithdrawalAction(w.id, 'SIMULATED_SETTLED')}
                                className="min-h-[34px] px-2.5 rounded bg-[#35B879]/20 text-[#35B879] text-[10px] font-bold cursor-pointer"
                              >
                                Mark Settled (Demo)
                              </button>
                              <button
                                type="button"
                                onClick={() => handleWithdrawalAction(w.id, 'CANCELLED_DEMO')}
                                className="min-h-[34px] px-2.5 rounded bg-red-500/15 text-red-200 text-[10px] font-bold cursor-pointer"
                              >
                                Cancel
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {module === 'prizes' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {prizes.map((p) => (
                <div key={p.id} className="luxury-card rounded-2xl p-5 flex flex-col justify-between gap-3">
                  <div className="space-y-2">
                    <div className="text-[10px] font-bold tracking-widest text-[#D8B66D]">
                      {p.tier_label} • {p.draw_code}
                    </div>
                    <div className="font-display text-xl font-bold">{p.title}</div>
                    <div className="text-xs text-[#F5F2EA]">{p.subtitle}</div>
                    <div className="text-xs text-[#A6A39B]">{p.description}</div>
                    <div className="pt-1 text-xs font-semibold text-[#F2D99B]">{p.approval_status}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingPrize({ ...p })}
                    className="min-h-[40px] px-3 rounded-xl bg-[#15161B] border border-[#D8B66D]/30 text-xs font-semibold text-[#D8B66D] cursor-pointer"
                  >
                    Edit Prize Metadata
                  </button>
                </div>
              ))}
            </div>

            {editingPrize && (
              <form onSubmit={handleSavePrize} className="luxury-panel rounded-2xl p-5 sm:p-6 max-w-xl space-y-3">
                <h2 className="font-display text-lg font-bold">
                  Edit {editingPrize.tier_label} ({editingPrize.draw_code})
                </h2>
                <input
                  type="text"
                  required
                  value={editingPrize.title}
                  onChange={(e) => setEditingPrize({ ...editingPrize, title: e.target.value })}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#0B0C10] border border-white/15 text-xs"
                />
                <input
                  type="text"
                  required
                  value={editingPrize.subtitle}
                  onChange={(e) => setEditingPrize({ ...editingPrize, subtitle: e.target.value })}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#0B0C10] border border-white/15 text-xs"
                />
                <textarea
                  rows={3}
                  required
                  value={editingPrize.description}
                  onChange={(e) => setEditingPrize({ ...editingPrize, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-[#0B0C10] border border-white/15 text-xs"
                />
                <select
                  value={editingPrize.approval_status}
                  onChange={(e) => setEditingPrize({ ...editingPrize, approval_status: e.target.value })}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#0B0C10] border border-white/15 text-xs"
                >
                  <option value="PENDING_LEGAL_APPROVAL">PENDING_LEGAL_APPROVAL</option>
                  <option value="DRAFT_CONCEPT">DRAFT_CONCEPT</option>
                  <option value="APPROVED_DEMO">APPROVED_DEMO</option>
                </select>
                <div className="flex gap-2">
                  <button
                    type="submit"
                    className="min-h-[44px] px-5 rounded-xl bg-[#D8B66D] text-[#0B0C10] text-xs font-bold cursor-pointer"
                  >
                    Save Prize
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingPrize(null)}
                    className="min-h-[44px] px-4 rounded-xl bg-[#0B0C10] border border-white/15 text-xs text-[#A6A39B] cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {module === 'results' && (
          <form onSubmit={handlePublishResults} className="luxury-panel rounded-2xl p-5 sm:p-6 max-w-xl space-y-4">
            <h2 className="font-display text-lg font-bold">Publish Verified Simulated Draw Results</h2>
            <p className="text-xs text-[#A6A39B]">
              Draw must be in CLOSED or COMPLETED state. Creates an immutable audit log entry.
            </p>
            <select
              value={resultForm.drawId}
              onChange={(e) => setResultForm({ ...resultForm, drawId: e.target.value })}
              className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-[#0B0C10] border border-white/15 text-xs"
            >
              {draws.map((d) => (
                <option key={d.drawId} value={d.drawId}>
                  {d.drawCode} ({d.status})
                </option>
              ))}
            </select>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                maxLength={6}
                placeholder="1st (6-char)"
                value={resultForm.firstTicketCode}
                onChange={(e) => setResultForm({ ...resultForm, firstTicketCode: e.target.value.toUpperCase() })}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-[#0B0C10] border border-[#D8B66D]/30 font-mono-code text-xs uppercase"
              />
              <input
                maxLength={6}
                placeholder="2nd (6-char)"
                value={resultForm.secondTicketCode}
                onChange={(e) => setResultForm({ ...resultForm, secondTicketCode: e.target.value.toUpperCase() })}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-[#0B0C10] border border-white/15 font-mono-code text-xs uppercase"
              />
              <input
                maxLength={6}
                placeholder="3rd (6-char)"
                value={resultForm.thirdTicketCode}
                onChange={(e) => setResultForm({ ...resultForm, thirdTicketCode: e.target.value.toUpperCase() })}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-[#0B0C10] border border-white/15 font-mono-code text-xs uppercase"
              />
            </div>
            <button
              type="submit"
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#D8B66D] text-[#0B0C10] text-xs font-bold cursor-pointer"
            >
              Verify &amp; Publish Demo Results
            </button>
          </form>
        )}

        {module === 'reports' && (
          <div className="luxury-panel rounded-2xl p-5 sm:p-6 space-y-4">
            <h2 className="font-display text-lg font-bold">Regulatory Inventory Reconciliation Reports</h2>
            <p className="text-xs text-[#A6A39B]">
              Download exact, unrounded ticket capacity, confirmed issuance, remaining balance, and unpaid reservation separation CSV.
            </p>
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#D8B66D] text-[#0B0C10] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4" /> Export Inventory CSV
            </button>
          </div>
        )}

        {module === 'audit' && (
          <div className="luxury-panel rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="text-xs text-[#35B879] font-semibold">
              Database Triggers Active: UPDATE and DELETE operations on audit_logs are blocked at the SQLite engine level.
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-xs">
                <thead className="text-[#A6A39B] uppercase border-b border-white/10">
                  <tr>
                    <th className="py-2 pr-4">Timestamp</th>
                    <th className="py-2 pr-4">Actor</th>
                    <th className="py-2 pr-4">Action</th>
                    <th className="py-2 pr-4">Entity</th>
                    <th className="py-2">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {auditLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-2.5 pr-4 text-[#A6A39B] tabular-nums">{formatDateTime(l.created_at)}</td>
                      <td className="py-2.5 pr-4">{l.actor_email} <span className="text-[#D8B66D]">({l.actor_role})</span></td>
                      <td className="py-2.5 pr-4 font-mono-code text-[#F2D99B]">{l.action}</td>
                      <td className="py-2.5 pr-4">{l.entity_type}</td>
                      <td className="py-2.5 font-mono-code text-[11px] text-[#A6A39B]">{l.details_json}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {auditPagination && auditPagination.totalPages > 1 && (
              <div className="flex items-center justify-between text-xs pt-2">
                <span className="text-[#A6A39B]">
                  Page {auditPagination.page} of {auditPagination.totalPages} ({auditPagination.total} records)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={auditPagination.page <= 1}
                    onClick={() => setAuditPage((p) => p - 1)}
                    className="min-h-[38px] px-3 rounded-lg bg-[#0B0C10] border border-white/10 disabled:opacity-40 cursor-pointer"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={auditPagination.page >= auditPagination.totalPages}
                    onClick={() => setAuditPage((p) => p + 1)}
                    className="min-h-[38px] px-3 rounded-lg bg-[#0B0C10] border border-white/10 disabled:opacity-40 cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {module === 'security' && (
          <div className="space-y-4">
            <div className="luxury-panel rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-sm font-semibold text-[#F5F2EA]">Database Backup &amp; Recovery</div>
                <div className="text-xs text-[#A6A39B]">Creates a consistent point-in-time SQLite snapshot (`VACUUM INTO`).</div>
              </div>
              <button
                type="button"
                onClick={handleCreateBackup}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#D8B66D] text-[#0B0C10] text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
              >
                <Database className="w-4 h-4" /> Create Backup Snapshot
              </button>
            </div>

            {securitySettings.map((s) => (
              <div key={s.key} className="luxury-panel rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="font-mono-code text-xs font-bold text-[#F2D99B]">{s.key}</div>
                  <div className="text-xs text-[#A6A39B] mt-0.5">{s.description}</div>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-3 py-1 rounded bg-[#0B0C10] border border-white/10 font-mono-code text-xs">
                    {s.value}
                  </span>
                  {s.locked_by_prototype_policy ? (
                    <span className="px-2.5 py-1 rounded bg-[#D8B66D]/15 text-[#F2D99B] text-[10px] font-bold">
                      LOCKED BY LEGAL POLICY
                    </span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}

        {module === 'roles' && (
          <div className="luxury-panel rounded-2xl p-5 sm:p-6 overflow-x-auto">
            <table className="w-full min-w-[460px] text-left text-xs">
              <thead className="text-[#A6A39B] uppercase border-b border-white/10">
                <tr>
                  <th className="py-2 pr-4">Role</th>
                  <th className="py-2 pr-4">Permission</th>
                  <th className="py-2">State</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {rbacRows.map((r) => (
                  <tr key={`${r.role}:${r.permission}`}>
                    <td className="py-2 pr-4 font-semibold text-[#F2D99B]">{r.role}</td>
                    <td className="py-2 pr-4 font-mono-code">{r.permission}</td>
                    <td className="py-2">
                      <button
                        type="button"
                        disabled={r.role === 'SUPER_ADMIN'}
                        onClick={() => handleTogglePermission(r.role, r.permission, r.allowed)}
                        className={`min-h-[34px] px-2.5 py-1 rounded text-[10px] font-bold cursor-pointer ${
                          r.allowed ? 'bg-[#35B879]/20 text-[#35B879]' : 'bg-white/5 text-[#A6A39B]'
                        }`}
                      >
                        {r.allowed ? 'ALLOWED' : 'DENIED'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
