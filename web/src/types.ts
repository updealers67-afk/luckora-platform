export type DrawStatus = 'UPCOMING' | 'OPEN' | 'LIMITED' | 'SOLD OUT' | 'CLOSED' | 'COMPLETED';

export type UserRole = 'CUSTOMER' | 'SUPER_ADMIN' | 'DRAW_OPERATOR' | 'FINANCE_AUDITOR' | 'SUPPORT_AGENT';

export interface CounterSnapshot {
  drawId: string;
  drawCode: string;
  title: string;
  drawDate: string;
  drawTime: string;
  ticketPrice: number;
  status: DrawStatus;
  isDemo: boolean;
  totalCapacity: number;
  ticketsSold: number;
  ticketsRemaining: number;
  unpaidReservations: number;
  availableToReserve: number;
  percentageSold: number;
  percentageSoldFormatted: string;
  lastUpdatedAt: string;
}

export interface PrizeItem {
  id: string;
  drawId: string;
  tier: 'FIRST' | 'SECOND' | 'THIRD';
  tierLabel: string;
  title: string;
  subtitle: string;
  description: string;
  displayValue: string;
  approvalStatus: string;
  updatedAt: string;
}

export interface DrawResultItem {
  id: string;
  drawId: string;
  drawCode: string;
  drawTitle: string;
  drawDate: string;
  drawTime: string;
  firstWinningTicket: string;
  secondWinningTicket: string;
  thirdWinningTicket: string;
  verificationStatus: string;
  publishedAt: string;
  verifiedBy: string;
  isDemo: boolean;
}

export interface UserProfile {
  id: string;
  fullName: string;
  email: string;
  emailVerified: boolean;
  phone: string;
  role: UserRole;
  kycStatus: 'UNVERIFIED' | 'PENDING_REVIEW' | 'VERIFIED_DEMO';
  nicOrPassportMasked: string;
  language: 'en' | 'si' | 'ta';
  privacyMarketing: boolean;
  privacyAnalytics: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface DigitalTicket {
  id: string;
  drawId: string;
  drawCode: string;
  drawTitle?: string;
  drawDate?: string;
  drawTime?: string;
  drawStatus?: DrawStatus;
  reservationId?: string | null;
  ticketCode: string;
  status: 'RESERVED' | 'ISSUED_DEMO' | 'CANCELLED' | 'EXPIRED';
  price: number;
  qrPayload: string;
  verificationHash: string;
  isDemo: boolean;
  issuedAt: string | null;
  createdAt: string;
}

export interface TransactionRecord {
  id: string;
  drawId: string;
  drawCode: string;
  reservationId: string | null;
  amount: number;
  currency: string;
  paymentMode: string;
  status: string;
  referenceCode: string;
  note: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  category: string;
  isRead: boolean;
  createdAt: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface SupportTicketItem {
  id: string;
  user_id?: string;
  user_email?: string;
  user_name?: string;
  subject: string;
  message: string;
  status: string;
  created_at: string;
}

export interface WalletSummary {
  totalEarningsLkr: number;
  withdrawnLkr: number;
  pendingWithdrawalLkr: number;
  availableBalanceLkr: number;
  currency: string;
  isDemo: boolean;
  realPayoutsEnabled: boolean;
}

export interface EarningRecord {
  id: string;
  drawCode: string;
  ticketCode: string;
  tier: string;
  amount: number;
  currency: string;
  status: string;
  description: string;
  createdAt: string;
}

export interface BankAccountItem {
  id: string;
  bankName: string;
  accountHolderName: string;
  accountNumberMasked: string;
  accountNumberLast4: string;
  branchName: string;
  isDefault: boolean;
  createdAt: string;
}

export interface WithdrawalRecord {
  id: string;
  bankAccountId: string;
  bankName: string;
  accountNumberMasked: string;
  branchName: string;
  amount: number;
  currency: string;
  withdrawalMode: string;
  status: string;
  referenceCode: string;
  note: string;
  isDemo: boolean;
  createdAt: string;
  processedAt: string | null;
}

export interface WalletSnapshot {
  summary: WalletSummary;
  earnings: EarningRecord[];
  bankAccounts: BankAccountItem[];
  withdrawals: WithdrawalRecord[];
}
