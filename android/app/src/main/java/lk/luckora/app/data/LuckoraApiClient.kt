package lk.luckora.app.data

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import lk.luckora.app.BuildConfig
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.sse.EventSource
import okhttp3.sse.EventSourceListener
import okhttp3.sse.EventSources
import org.json.JSONObject
import java.io.IOException
import java.util.UUID
import java.util.concurrent.TimeUnit

class LuckoraApiClient(
    private val baseUrl: String = BuildConfig.API_BASE_URL
) {
    private val restClient = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .writeTimeout(15, TimeUnit.SECONDS)
        .build()

    private val sseClient = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(0, TimeUnit.MILLISECONDS)
        .build()

    private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

    @Volatile
    var authToken: String? = null

    suspend fun fetchTodayDraw(): Pair<CounterSnapshot, List<PrizeItem>> = withContext(Dispatchers.IO) {
        val body = getJson("/api/draws/today")
        val counter = parseCounter(body.getJSONObject("counter"))
        val arr = body.getJSONArray("prizes")
        val prizes = (0 until arr.length()).map { idx ->
            val p = arr.getJSONObject(idx)
            PrizeItem(
                id = p.getString("id"),
                tier = p.getString("tier"),
                tierLabel = p.getString("tierLabel"),
                title = p.getString("title"),
                subtitle = p.getString("subtitle"),
                description = p.getString("description"),
                displayValue = p.getString("displayValue")
            )
        }
        counter to prizes
    }

    suspend fun fetchResults(): List<DrawResultItem> = withContext(Dispatchers.IO) {
        val body = getJson("/api/results")
        val arr = body.getJSONArray("results")
        (0 until arr.length()).map { idx ->
            val r = arr.getJSONObject(idx)
            DrawResultItem(
                id = r.getString("id"),
                drawId = r.getString("drawId"),
                drawCode = r.getString("drawCode"),
                drawDate = r.getString("drawDate"),
                firstWinningTicket = r.getString("firstWinningTicket"),
                secondWinningTicket = r.getString("secondWinningTicket"),
                thirdWinningTicket = r.getString("thirdWinningTicket"),
                verificationStatus = r.getString("verificationStatus"),
                publishedAt = r.getString("publishedAt")
            )
        }
    }

    suspend fun login(email: String, password: String): UserProfile = withContext(Dispatchers.IO) {
        val payload = JSONObject()
            .put("email", email)
            .put("password", password)
        val res = postJson("/api/auth/login", payload)
        authToken = res.getString("token")
        parseUser(res.getJSONObject("user"))
    }

    suspend fun fetchMyTickets(): List<DigitalTicket> = withContext(Dispatchers.IO) {
        val res = getJson("/api/account/tickets")
        val arr = res.getJSONArray("tickets")
        (0 until arr.length()).map { idx ->
            val t = arr.getJSONObject(idx)
            DigitalTicket(
                id = t.getString("id"),
                drawId = t.getString("drawId"),
                drawCode = t.optString("drawCode", t.getString("drawId")),
                ticketCode = t.getString("ticketCode"),
                status = t.getString("status"),
                price = t.getInt("price"),
                qrPayload = t.getString("qrPayload"),
                verificationHash = t.getString("verificationHash"),
                issuedAt = if (t.isNull("issuedAt")) null else t.optString("issuedAt"),
                createdAt = t.getString("createdAt")
            )
        }
    }

    suspend fun fetchMyTransactions(): List<TransactionRecord> = withContext(Dispatchers.IO) {
        val res = getJson("/api/account/transactions")
        val arr = res.getJSONArray("transactions")
        (0 until arr.length()).map { idx ->
            val tx = arr.getJSONObject(idx)
            TransactionRecord(
                id = tx.getString("id"),
                drawCode = tx.getString("drawCode"),
                amount = tx.getInt("amount"),
                currency = tx.getString("currency"),
                paymentMode = tx.getString("paymentMode"),
                status = tx.getString("status"),
                referenceCode = tx.getString("referenceCode"),
                note = tx.optString("note", ""),
                createdAt = tx.getString("createdAt")
            )
        }
    }

    suspend fun reserveAndConfirmDemo(drawId: String, quantity: Int): CounterSnapshot = withContext(Dispatchers.IO) {
        val res1 = postJson(
            "/api/tickets/reserve",
            JSONObject().put("drawId", drawId).put("quantity", quantity),
            idempotencyKey = UUID.randomUUID().toString()
        )
        val reservationId = res1.getJSONObject("reservation").getString("id")
        val res2 = postJson(
            "/api/tickets/confirm-simulated",
            JSONObject()
                .put("reservationId", reservationId)
                .put("simulatedAcknowledgement", true),
            idempotencyKey = UUID.randomUUID().toString()
        )
        parseCounter(res2.getJSONObject("counter"))
    }

    suspend fun submitKyc(documentNumber: String): UserProfile = withContext(Dispatchers.IO) {
        val res = postJson("/api/account/kyc", JSONObject().put("documentNumber", documentNumber))
        parseUser(res.getJSONObject("user"))
    }

    suspend fun fetchWallet(): WalletSnapshot = withContext(Dispatchers.IO) {
        parseWallet(getJson("/api/account/wallet"))
    }

    suspend fun requestSimulatedWithdrawal(bankAccountId: String, amount: Long): WalletSnapshot = withContext(Dispatchers.IO) {
        val res = postJson(
            "/api/account/withdrawals",
            JSONObject()
                .put("bankAccountId", bankAccountId)
                .put("amount", amount)
                .put("simulatedAcknowledgement", true),
            idempotencyKey = UUID.randomUUID().toString()
        )
        parseWallet(res)
    }

    private fun parseWallet(res: JSONObject): WalletSnapshot {
        val s = res.getJSONObject("summary")
        val summary = WalletSummary(
            totalEarningsLkr = s.getLong("totalEarningsLkr"),
            withdrawnLkr = s.getLong("withdrawnLkr"),
            pendingWithdrawalLkr = s.getLong("pendingWithdrawalLkr"),
            availableBalanceLkr = s.getLong("availableBalanceLkr")
        )
        val bArr = res.getJSONArray("bankAccounts")
        val banks = (0 until bArr.length()).map { idx ->
            val b = bArr.getJSONObject(idx)
            BankAccountItem(
                id = b.getString("id"),
                bankName = b.getString("bankName"),
                accountHolderName = b.getString("accountHolderName"),
                accountNumberMasked = b.getString("accountNumberMasked"),
                branchName = b.getString("branchName"),
                isDefault = b.optBoolean("isDefault", false)
            )
        }
        val wArr = res.getJSONArray("withdrawals")
        val withdrawals = (0 until wArr.length()).map { idx ->
            val w = wArr.getJSONObject(idx)
            WithdrawalRecord(
                id = w.getString("id"),
                bankName = w.getString("bankName"),
                accountNumberMasked = w.getString("accountNumberMasked"),
                amount = w.getLong("amount"),
                status = w.getString("status"),
                referenceCode = w.getString("referenceCode")
            )
        }
        return WalletSnapshot(summary = summary, bankAccounts = banks, withdrawals = withdrawals)
    }

    fun subscribeCounterStream(
        onSnapshot: (CounterSnapshot) -> Unit,
        onStatusChanged: (Boolean) -> Unit
    ): EventSource {
        val req = Request.Builder().url("$baseUrl/api/stream/counter").build()
        return EventSources.createFactory(sseClient).newEventSource(
            req,
            object : EventSourceListener() {
                override fun onOpen(eventSource: EventSource, response: Response) {
                    onStatusChanged(true)
                }

                override fun onEvent(eventSource: EventSource, id: String?, type: String?, data: String) {
                    if (type == "counter") {
                        runCatching { parseCounter(JSONObject(data)) }.onSuccess(onSnapshot)
                    }
                }

                override fun onFailure(eventSource: EventSource, t: Throwable?, response: Response?) {
                    onStatusChanged(false)
                }
            }
        )
    }

    private fun getJson(path: String): JSONObject {
        var attempt = 0
        var lastErr: Exception? = null
        while (attempt < 3) {
            attempt += 1
            val builder = Request.Builder().url("$baseUrl$path")
            authToken?.let { builder.header("Authorization", "Bearer $it") }
            try {
                restClient.newCall(builder.build()).execute().use { res ->
                    val raw = res.body?.string().orEmpty()
                    val json = if (raw.isNotBlank()) JSONObject(raw) else JSONObject()
                    if (!res.isSuccessful) {
                        throw IllegalStateException(json.optString("error", "Request failed (${res.code})"))
                    }
                    return json
                }
            } catch (err: IOException) {
                lastErr = err
                if (attempt < 3) Thread.sleep(400L * attempt)
            }
        }
        throw lastErr ?: IOException("Network unavailable")
    }

    private fun postJson(path: String, payload: JSONObject, idempotencyKey: String? = null): JSONObject {
        val builder = Request.Builder()
            .url("$baseUrl$path")
            .post(payload.toString().toRequestBody(jsonMediaType))
        authToken?.let { builder.header("Authorization", "Bearer $it") }
        idempotencyKey?.let { builder.header("Idempotency-Key", it) }
        restClient.newCall(builder.build()).execute().use { res ->
            val raw = res.body?.string().orEmpty()
            val json = if (raw.isNotBlank()) JSONObject(raw) else JSONObject()
            if (!res.isSuccessful) {
                throw IllegalStateException(json.optString("error", "Request failed (${res.code})"))
            }
            return json
        }
    }

    private fun parseCounter(o: JSONObject) = CounterSnapshot(
        drawId = o.getString("drawId"),
        drawCode = o.getString("drawCode"),
        title = o.getString("title"),
        drawDate = o.getString("drawDate"),
        drawTime = o.getString("drawTime"),
        ticketPrice = o.getInt("ticketPrice"),
        status = o.getString("status"),
        isDemo = o.optBoolean("isDemo", true),
        totalCapacity = o.getLong("totalCapacity"),
        ticketsSold = o.getLong("ticketsSold"),
        ticketsRemaining = o.getLong("ticketsRemaining"),
        unpaidReservations = o.getLong("unpaidReservations"),
        percentageSold = o.getDouble("percentageSold"),
        percentageSoldFormatted = o.getString("percentageSoldFormatted"),
        lastUpdatedAt = o.getString("lastUpdatedAt")
    )

    private fun parseUser(o: JSONObject) = UserProfile(
        id = o.getString("id"),
        fullName = o.getString("fullName"),
        email = o.getString("email"),
        phone = o.getString("phone"),
        role = o.getString("role"),
        kycStatus = o.getString("kycStatus"),
        language = o.optString("language", "en")
    )
}
