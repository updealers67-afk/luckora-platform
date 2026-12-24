package lk.luckora.app.data

data class CounterSnapshot(
    val drawId: String,
    val drawCode: String,
    val title: String,
    val drawDate: String,
    val drawTime: String,
    val ticketPrice: Int,
    val status: String,
    val isDemo: Boolean,
    val totalCapacity: Long,
    val ticketsSold: Long,
    val ticketsRemaining: Long,
    val unpaidReservations: Long,
    val percentageSold: Double,
    val percentageSoldFormatted: String,
    val lastUpdatedAt: String
)

data class PrizeItem(
    val id: String,
    val tier: String,
    val tierLabel: String,
    val title: String,
    val subtitle: String,
    val description: String,
    val displayValue: String
)

data class DrawResultItem(
    val id: String,
    val drawId: String,
    val drawCode: String,
    val drawDate: String,
    val firstWinningTicket: String,
    val secondWinningTicket: String,
    val thirdWinningTicket: String,
    val verificationStatus: String,
    val publishedAt: String
)

data class DigitalTicket(
    val id: String,
    val drawId: String,
    val drawCode: String,
    val ticketCode: String,
    val status: String,
    val price: Int,
    val qrPayload: String,
    val verificationHash: String,
    val issuedAt: String?,
    val createdAt: String
)

data class TransactionRecord(
    val id: String,
    val drawCode: String,
    val amount: Int,
    val currency: String,
    val paymentMode: String,
    val status: String,
    val referenceCode: String,
    val note: String,
    val createdAt: String
)

data class UserProfile(
    val id: String,
    val fullName: String,
    val email: String,
    val phone: String,
    val role: String,
    val kycStatus: String,
    val language: String
)

data class WalletSummary(
    val totalEarningsLkr: Long,
    val withdrawnLkr: Long,
    val pendingWithdrawalLkr: Long,
    val availableBalanceLkr: Long
)

data class BankAccountItem(
    val id: String,
    val bankName: String,
    val accountHolderName: String,
    val accountNumberMasked: String,
    val branchName: String,
    val isDefault: Boolean
)

data class WithdrawalRecord(
    val id: String,
    val bankName: String,
    val accountNumberMasked: String,
    val amount: Long,
    val status: String,
    val referenceCode: String
)

data class WalletSnapshot(
    val summary: WalletSummary,
    val bankAccounts: List<BankAccountItem>,
    val withdrawals: List<WithdrawalRecord>
)
