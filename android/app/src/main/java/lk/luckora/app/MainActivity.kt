package lk.luckora.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import lk.luckora.app.data.*
import lk.luckora.app.ui.screens.*
import lk.luckora.app.ui.theme.LuckoraColors
import lk.luckora.app.ui.theme.LuckoraTheme
import okhttp3.sse.EventSource

enum class MobileTab(val label: String, val icon: ImageVector) {
    HOME("HOME", Icons.Default.Home),
    MY_TICKETS("MY TICKETS", Icons.Default.ConfirmationNumber),
    RESULTS("RESULTS", Icons.Default.EmojiEvents),
    HISTORY("HISTORY", Icons.Default.History),
    PROFILE("PROFILE", Icons.Default.Person)
}

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            LuckoraTheme {
                LuckoraMobileRoot()
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LuckoraMobileRoot() {
    val api = remember { LuckoraApiClient() }
    val scope = rememberCoroutineScope()

    var currentTab by remember { mutableStateOf(MobileTab.HOME) }
    var loading by remember { mutableStateOf(true) }
    var busy by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf<String?>(null) }

    var counter by remember { mutableStateOf<CounterSnapshot?>(null) }
    var prizes by remember { mutableStateOf<List<PrizeItem>>(emptyList()) }
    var results by remember { mutableStateOf<List<DrawResultItem>>(emptyList()) }
    var streamLive by remember { mutableStateOf(false) }

    var user by remember { mutableStateOf<UserProfile?>(null) }
    var tickets by remember { mutableStateOf<List<DigitalTicket>>(emptyList()) }
    var transactions by remember { mutableStateOf<List<TransactionRecord>>(emptyList()) }
    var wallet by remember { mutableStateOf<WalletSnapshot?>(null) }

    suspend fun refreshPublic() {
        runCatching {
            val (c, p) = api.fetchTodayDraw()
            counter = c
            prizes = p
            results = api.fetchResults()
        }.onFailure { err ->
            errorMsg = err.message ?: "Unable to connect to LUCKORA backend"
        }
    }

    suspend fun refreshAccount() {
        if (api.authToken == null) return
        runCatching {
            tickets = api.fetchMyTickets()
            transactions = api.fetchMyTransactions()
            wallet = api.fetchWallet()
        }
    }

    LaunchedEffect(Unit) {
        loading = true
        refreshPublic()
        loading = false
    }

    DisposableEffect(Unit) {
        val sse: EventSource = api.subscribeCounterStream(
            onSnapshot = { snapshot ->
                scope.launch { counter = snapshot }
            },
            onStatusChanged = { live ->
                scope.launch { streamLive = live }
            }
        )
        onDispose { sse.cancel() }
    }

    Scaffold(
        containerColor = LuckoraColors.BgPrimary,
        topBar = {
            TopAppBar(
                colors = TopAppBarDefaults.topAppBarColors(containerColor = LuckoraColors.BgSecondary),
                title = {
                    Column {
                        Text(
                            text = "LUCKORA",
                            fontFamily = FontFamily.Serif,
                            fontWeight = FontWeight.Bold,
                            letterSpacing = 3.sp,
                            fontSize = 18.sp,
                            color = LuckoraColors.TextPrimary
                        )
                        Text(
                            text = "YOUR DAY. YOUR CHANCE.",
                            fontSize = 9.sp,
                            letterSpacing = 2.sp,
                            color = LuckoraColors.GoldPrimary
                        )
                    }
                }
            )
        },
        bottomBar = {
            NavigationBar(
                containerColor = LuckoraColors.BgSecondary,
                tonalElevation = 8.dp
            ) {
                MobileTab.entries.forEach { tab ->
                    val selected = currentTab == tab
                    NavigationBarItem(
                        selected = selected,
                        onClick = { currentTab = tab },
                        icon = { Icon(tab.icon, contentDescription = tab.label) },
                        label = {
                            Text(
                                text = tab.label,
                                fontSize = 9.sp,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1
                            )
                        },
                        colors = NavigationBarItemDefaults.colors(
                            selectedIconColor = LuckoraColors.GoldHighlight,
                            selectedTextColor = LuckoraColors.GoldHighlight,
                            unselectedIconColor = LuckoraColors.TextSecondary,
                            unselectedTextColor = LuckoraColors.TextSecondary,
                            indicatorColor = LuckoraColors.CardBg
                        )
                    )
                }
            }
        }
    ) { padding ->
        Box(modifier = Modifier.fillMaxSize().padding(padding)) {
            if (loading) {
                CircularProgressIndicator(
                    color = LuckoraColors.GoldPrimary,
                    modifier = Modifier.align(Alignment.Center)
                )
            } else {
                Column(modifier = Modifier.fillMaxSize()) {
                    errorMsg?.let { msg ->
                        Surface(
                            color = LuckoraColors.Error.copy(alpha = 0.15f),
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp)
                        ) {
                            Text(
                                text = msg,
                                color = LuckoraColors.TextPrimary,
                                fontSize = 12.sp,
                                modifier = Modifier.padding(10.dp)
                            )
                        }
                    }

                    when (currentTab) {
                        MobileTab.HOME -> HomeScreen(
                            counter = counter,
                            prizes = prizes,
                            streamLive = streamLive,
                            onSimulateTicket = {
                                val activeDrawId = counter?.drawId ?: return@HomeScreen
                                if (user == null) {
                                    currentTab = MobileTab.PROFILE
                                    return@HomeScreen
                                }
                                scope.launch {
                                    busy = true
                                    errorMsg = null
                                    runCatching {
                                        counter = api.reserveAndConfirmDemo(activeDrawId, 1)
                                        refreshAccount()
                                    }.onFailure { errorMsg = it.message }
                                    busy = false
                                }
                            }
                        )
                        MobileTab.MY_TICKETS -> MyTicketsScreen(
                            user = user,
                            tickets = tickets,
                            onGoToProfile = { currentTab = MobileTab.PROFILE }
                        )
                        MobileTab.RESULTS -> ResultsScreen(results = results)
                        MobileTab.HISTORY -> HistoryScreen(user = user, transactions = transactions)
                        MobileTab.PROFILE -> ProfileScreen(
                            user = user,
                            wallet = wallet,
                            busy = busy,
                            onDemoLogin = {
                                scope.launch {
                                    busy = true
                                    errorMsg = null
                                    runCatching {
                                        user = api.login("customer@luckora.lk", "Luckora@2026")
                                        refreshAccount()
                                    }.onFailure { errorMsg = it.message }
                                    busy = false
                                }
                            },
                            onSubmitKyc = { doc ->
                                scope.launch {
                                    busy = true
                                    runCatching { user = api.submitKyc(doc) }
                                        .onFailure { errorMsg = it.message }
                                    busy = false
                                }
                            },
                            onWithdraw = { bankId, amount ->
                                scope.launch {
                                    busy = true
                                    errorMsg = null
                                    runCatching { wallet = api.requestSimulatedWithdrawal(bankId, amount) }
                                        .onFailure { errorMsg = it.message }
                                    busy = false
                                }
                            },
                            onLogout = {
                                api.authToken = null
                                user = null
                                tickets = emptyList()
                                transactions = emptyList()
                                wallet = null
                            }
                        )
                    }
                }
            }
        }
    }
}
