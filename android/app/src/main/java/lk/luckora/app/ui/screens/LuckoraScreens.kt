package lk.luckora.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import lk.luckora.app.data.*
import lk.luckora.app.ui.components.*
import lk.luckora.app.ui.theme.LuckoraColors

@Composable
fun HomeScreen(
    counter: CounterSnapshot?,
    prizes: List<PrizeItem>,
    streamLive: Boolean,
    onSimulateTicket: () -> Unit
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item { PrototypeDisclaimerCard() }

        item {
            Surface(
                color = LuckoraColors.BgSecondary,
                shape = RoundedCornerShape(22.dp),
                border = BorderStroke(1.dp, LuckoraColors.GoldPrimary.copy(alpha = 0.25f)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(20.dp)) {
                    Text(
                        text = "DEMO STATUS • LEGAL REVIEW",
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 1.8.sp,
                        color = LuckoraColors.GoldPrimary
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = "TODAY'S DAILY DRAW",
                        fontFamily = FontFamily.Serif,
                        fontSize = 26.sp,
                        fontWeight = FontWeight.Bold,
                        color = LuckoraColors.TextPrimary
                    )
                    Text(
                        text = "YOUR DAY. YOUR CHANCE.",
                        fontSize = 12.sp,
                        letterSpacing = 2.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = LuckoraColors.GoldPrimary
                    )
                    Spacer(modifier = Modifier.height(10.dp))
                    Text(
                        text = "Starting at Rs. ${counter?.ticketPrice ?: 40} • Capacity: 500,000 tickets • ${counter?.drawDate ?: ""} ${counter?.drawTime ?: ""}",
                        fontSize = 12.sp,
                        color = LuckoraColors.TextSecondary
                    )
                }
            }
        }

        if (counter != null) {
            item {
                ExactSalesCounterCard(
                    counter = counter,
                    streamLive = streamLive,
                    onSimulateClick = onSimulateTicket
                )
            }
        }

        item {
            Text(
                text = "PRIZE ARCHITECTURE",
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 1.6.sp,
                color = LuckoraColors.GoldPrimary
            )
        }

        items(prizes, key = { it.id }) { prize ->
            PrizeCardView(prize = prize)
        }
    }
}

@Composable
fun MyTicketsScreen(
    user: UserProfile?,
    tickets: List<DigitalTicket>,
    onGoToProfile: () -> Unit
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Text(
                text = "MY DIGITAL TICKETS",
                fontFamily = FontFamily.Serif,
                fontSize = 22.sp,
                fontWeight = FontWeight.Bold,
                color = LuckoraColors.TextPrimary
            )
        }
        if (user == null) {
            item {
                Surface(
                    color = LuckoraColors.CardBg,
                    shape = RoundedCornerShape(16.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(18.dp)) {
                        Text("Sign in on Profile to view your simulated digital tickets.", color = LuckoraColors.TextSecondary)
                        Spacer(modifier = Modifier.height(10.dp))
                        Button(
                            onClick = onGoToProfile,
                            colors = ButtonDefaults.buttonColors(containerColor = LuckoraColors.GoldPrimary, contentColor = LuckoraColors.BgPrimary)
                        ) {
                            Text("Go to Profile Login", fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        } else {
            items(tickets, key = { it.id }) { ticket ->
                DigitalTicketCardView(ticket = ticket)
            }
        }
    }
}

@Composable
fun ResultsScreen(results: List<DrawResultItem>) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item { PrototypeDisclaimerCard() }
        item {
            Text(
                text = "VERIFIED DRAW RESULTS (DEMO)",
                fontFamily = FontFamily.Serif,
                fontSize = 22.sp,
                fontWeight = FontWeight.Bold,
                color = LuckoraColors.TextPrimary
            )
        }
        items(results, key = { it.id }) { r ->
            Surface(
                color = LuckoraColors.CardBg,
                shape = RoundedCornerShape(18.dp),
                border = BorderStroke(1.dp, LuckoraColors.GoldPrimary.copy(alpha = 0.28f)),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(r.drawCode, fontWeight = FontWeight.Bold, color = LuckoraColors.GoldHighlight)
                        Text(r.verificationStatus, fontSize = 11.sp, color = LuckoraColors.Success)
                    }
                    Text("Date: ${r.drawDate} • Published: ${r.publishedAt}", fontSize = 11.sp, color = LuckoraColors.TextSecondary)
                    Text("1st Winning Ticket: ${r.firstWinningTicket}", fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold, color = LuckoraColors.GoldHighlight)
                    Text("2nd Winning Ticket: ${r.secondWinningTicket}", fontFamily = FontFamily.Monospace, color = LuckoraColors.Silver)
                    Text("3rd Winning Ticket: ${r.thirdWinningTicket}", fontFamily = FontFamily.Monospace, color = LuckoraColors.Bronze)
                }
            }
        }
    }
}

@Composable
fun HistoryScreen(
    user: UserProfile?,
    transactions: List<TransactionRecord>
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Text(
                text = "SIMULATED TRANSACTION HISTORY",
                fontFamily = FontFamily.Serif,
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold,
                color = LuckoraColors.TextPrimary
            )
        }
        if (user == null) {
            item {
                Text("Sign in to view simulated transaction records.", color = LuckoraColors.TextSecondary)
            }
        } else {
            items(transactions, key = { it.id }) { tx ->
                Surface(
                    color = LuckoraColors.CardBg,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(14.dp)) {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(tx.referenceCode, fontFamily = FontFamily.Monospace, color = LuckoraColors.GoldHighlight)
                            Text("${tx.currency} ${tx.amount}", fontWeight = FontWeight.Bold, color = LuckoraColors.TextPrimary)
                        }
                        Text("${tx.drawCode} • ${tx.status}", fontSize = 12.sp, color = LuckoraColors.Success)
                        Text(tx.note, fontSize = 11.sp, color = LuckoraColors.TextSecondary)
                    }
                }
            }
        }
    }
}

@Composable
fun ProfileScreen(
    user: UserProfile?,
    wallet: WalletSnapshot?,
    busy: Boolean,
    onDemoLogin: () -> Unit,
    onSubmitKyc: (String) -> Unit,
    onWithdraw: (String, Long) -> Unit,
    onLogout: () -> Unit
) {
    var kycInput by remember { mutableStateOf("") }
    var selectedBankId by remember(wallet) {
        mutableStateOf(wallet?.bankAccounts?.firstOrNull { it.isDefault }?.id ?: wallet?.bankAccounts?.firstOrNull()?.id.orEmpty())
    }
    var withdrawInput by remember { mutableStateOf("1000") }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item { PrototypeDisclaimerCard() }

        if (user == null) {
            item {
                Surface(
                    color = LuckoraColors.CardBg,
                    shape = RoundedCornerShape(18.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Text("Customer Account", fontFamily = FontFamily.Serif, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                        Text("Sign in with the demo customer profile to manage simulated tickets, KYC, and transaction history.", fontSize = 12.sp, color = LuckoraColors.TextSecondary)
                        Button(
                            onClick = onDemoLogin,
                            enabled = !busy,
                            colors = ButtonDefaults.buttonColors(containerColor = LuckoraColors.GoldPrimary, contentColor = LuckoraColors.BgPrimary),
                            modifier = Modifier.fillMaxWidth().height(48.dp)
                        ) {
                            Text(if (busy) "Signing in..." else "Sign In as Demo Customer", fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
        } else {
            item {
                Surface(
                    color = LuckoraColors.CardBg,
                    shape = RoundedCornerShape(18.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text(user.fullName, fontFamily = FontFamily.Serif, fontSize = 20.sp, fontWeight = FontWeight.Bold)
                        Text("${user.email} • ${user.phone}", fontSize = 12.sp, color = LuckoraColors.TextSecondary)
                        Text("KYC Status: ${user.kycStatus}", fontSize = 12.sp, color = LuckoraColors.Success)
                        Text("Language: ${user.language.uppercase()} • Real-money payments: DISABLED", fontSize = 11.sp, color = LuckoraColors.GoldHighlight)
                    }
                }
            }
            item {
                Surface(
                    color = LuckoraColors.CardBg,
                    shape = RoundedCornerShape(18.dp),
                    border = BorderStroke(1.dp, LuckoraColors.GoldPrimary.copy(alpha = 0.35f)),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Total Earnings & Withdrawal (Demo)", fontWeight = FontWeight.Bold, color = LuckoraColors.GoldHighlight)
                        Text(
                            "Total Earnings: Rs. ${formatExact(wallet?.summary?.totalEarningsLkr ?: 0L)} • Available: Rs. ${formatExact(wallet?.summary?.availableBalanceLkr ?: 0L)}",
                            fontSize = 13.sp,
                            color = LuckoraColors.Success
                        )
                        Text("Select Bank Account Option:", fontSize = 12.sp, color = LuckoraColors.TextSecondary)
                        (wallet?.bankAccounts ?: emptyList()).forEach { bank ->
                            val isSelected = selectedBankId == bank.id
                            Surface(
                                color = if (isSelected) LuckoraColors.BgPrimary else LuckoraColors.BgSecondary,
                                shape = RoundedCornerShape(12.dp),
                                border = BorderStroke(1.dp, if (isSelected) LuckoraColors.GoldPrimary else LuckoraColors.TextSecondary.copy(alpha = 0.2f)),
                                onClick = { selectedBankId = bank.id },
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Row(modifier = Modifier.padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                                    Column {
                                        Text(bank.bankName, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                        Text("${bank.accountNumberMasked} • ${bank.branchName}", fontSize = 11.sp, color = LuckoraColors.TextSecondary)
                                    }
                                    RadioButton(selected = isSelected, onClick = { selectedBankId = bank.id })
                                }
                            }
                        }
                        OutlinedTextField(
                            value = withdrawInput,
                            onValueChange = { withdrawInput = it },
                            label = { Text("Withdrawal Amount (Min Rs. 500)") },
                            modifier = Modifier.fillMaxWidth()
                        )
                        Button(
                            onClick = {
                                val amt = withdrawInput.toLongOrNull() ?: 0L
                                if (selectedBankId.isNotEmpty() && amt >= 500) {
                                    onWithdraw(selectedBankId, amt)
                                }
                            },
                            enabled = !busy && selectedBankId.isNotEmpty(),
                            colors = ButtonDefaults.buttonColors(containerColor = LuckoraColors.Success, contentColor = LuckoraColors.BgPrimary),
                            modifier = Modifier.fillMaxWidth().height(48.dp)
                        ) {
                            Text("Submit Simulated Withdrawal (Demo)", fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
            item {
                Surface(
                    color = LuckoraColors.BgSecondary,
                    shape = RoundedCornerShape(18.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("Identity Verification (Simulated KYC)", fontWeight = FontWeight.SemiBold)
                        OutlinedTextField(
                            value = kycInput,
                            onValueChange = { kycInput = it },
                            label = { Text("NIC or Passport Reference") },
                            modifier = Modifier.fillMaxWidth()
                        )
                        Button(
                            onClick = { if (kycInput.length >= 6) onSubmitKyc(kycInput) },
                            colors = ButtonDefaults.buttonColors(containerColor = LuckoraColors.GoldPrimary, contentColor = LuckoraColors.BgPrimary),
                            modifier = Modifier.fillMaxWidth().height(46.dp)
                        ) {
                            Text("Submit Simulated KYC", fontWeight = FontWeight.Bold)
                        }
                    }
                }
            }
            item {
                OutlinedButton(
                    onClick = onLogout,
                    border = BorderStroke(1.dp, LuckoraColors.GoldPrimary.copy(alpha = 0.4f)),
                    modifier = Modifier.fillMaxWidth().height(46.dp)
                ) {
                    Text("Sign Out", color = LuckoraColors.GoldHighlight)
                }
            }
        }
    }
}
