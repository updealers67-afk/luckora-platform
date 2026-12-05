package lk.luckora.app.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import lk.luckora.app.data.CounterSnapshot
import lk.luckora.app.data.DigitalTicket
import lk.luckora.app.data.PrizeItem
import lk.luckora.app.ui.theme.LuckoraColors
import java.text.NumberFormat
import java.util.Locale

private val numberFormatter: NumberFormat = NumberFormat.getIntegerInstance(Locale.US)

fun formatExact(value: Long): String = numberFormatter.format(value)

@Composable
fun PrototypeDisclaimerCard() {
    Surface(
        color = LuckoraColors.BgSecondary,
        shape = RoundedCornerShape(14.dp),
        border = BorderStroke(1.dp, LuckoraColors.GoldPrimary.copy(alpha = 0.25f)),
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(
            modifier = Modifier.padding(12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .clip(RoundedCornerShape(6.dp))
                    .background(LuckoraColors.GoldPrimary.copy(alpha = 0.16f))
                    .padding(horizontal = 8.dp, vertical = 4.dp)
            ) {
                Text(
                    text = "DEMO ONLY",
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                    color = LuckoraColors.GoldHighlight
                )
            }
            Spacer(modifier = Modifier.width(10.dp))
            Text(
                text = "Legal review prototype. Real-money purchases & prize claims are disabled.",
                fontSize = 11.sp,
                color = LuckoraColors.TextSecondary,
                lineHeight = 15.sp
            )
        }
    }
}

@Composable
fun ExactSalesCounterCard(
    counter: CounterSnapshot,
    streamLive: Boolean,
    onSimulateClick: () -> Unit
) {
    Surface(
        color = LuckoraColors.CardBg,
        shape = RoundedCornerShape(20.dp),
        border = BorderStroke(1.dp, LuckoraColors.GoldPrimary.copy(alpha = 0.28f)),
        modifier = Modifier
            .fillMaxWidth()
            .semantics { contentDescription = "Exact ticket sales counter for ${counter.drawCode}" }
    ) {
        Column(modifier = Modifier.padding(18.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text(
                        text = "EXACT TICKET AVAILABILITY",
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 1.6.sp,
                        color = LuckoraColors.GoldPrimary
                    )
                    Text(
                        text = "${counter.drawCode} • ${counter.status}",
                        fontSize = 15.sp,
                        fontWeight = FontWeight.Bold,
                        color = LuckoraColors.TextPrimary
                    )
                }
                Text(
                    text = if (streamLive) "LIVE SSE" else "SYNC",
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                    color = if (streamLive) LuckoraColors.Success else LuckoraColors.GoldHighlight
                )
            }

            Spacer(modifier = Modifier.height(14.dp))

            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                StatCell(
                    label = "TOTAL CAPACITY",
                    value = formatExact(counter.totalCapacity),
                    color = LuckoraColors.TextPrimary,
                    modifier = Modifier.weight(1f)
                )
                StatCell(
                    label = "TICKETS SOLD",
                    value = formatExact(counter.ticketsSold),
                    color = LuckoraColors.GoldHighlight,
                    modifier = Modifier.weight(1f)
                )
            }

            Spacer(modifier = Modifier.height(10.dp))

            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                StatCell(
                    label = "TICKETS REMAINING",
                    value = formatExact(counter.ticketsRemaining),
                    color = LuckoraColors.TextPrimary,
                    modifier = Modifier.weight(1f)
                )
                StatCell(
                    label = "PERCENTAGE SOLD",
                    value = counter.percentageSoldFormatted,
                    color = LuckoraColors.Success,
                    modifier = Modifier.weight(1f)
                )
            }

            Spacer(modifier = Modifier.height(14.dp))

            // Smooth gold progress bar
            val progress = (counter.percentageSold / 100.0).toFloat().coerceIn(0f, 1f)
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(10.dp)
                    .clip(RoundedCornerShape(99.dp))
                    .background(LuckoraColors.BgPrimary)
                    .border(1.dp, LuckoraColors.GoldPrimary.copy(alpha = 0.25f), RoundedCornerShape(99.dp))
                    .padding(2.dp)
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth(progress)
                        .fillMaxHeight()
                        .clip(RoundedCornerShape(99.dp))
                        .background(
                            Brush.horizontalGradient(
                                listOf(LuckoraColors.GoldPrimary, LuckoraColors.GoldHighlight)
                            )
                        )
                )
            }

            Spacer(modifier = Modifier.height(12.dp))

            Text(
                text = "Unpaid Reservations (Separate): ${formatExact(counter.unpaidReservations)}",
                fontSize = 11.sp,
                color = LuckoraColors.TextSecondary,
                style = TextStyle(fontFeatureSettings = "tnum")
            )
            Text(
                text = "Last updated: ${counter.lastUpdatedAt}",
                fontSize = 10.sp,
                color = LuckoraColors.TextSecondary
            )

            Spacer(modifier = Modifier.height(14.dp))

            Button(
                onClick = onSimulateClick,
                colors = ButtonDefaults.buttonColors(
                    containerColor = LuckoraColors.GoldPrimary,
                    contentColor = LuckoraColors.BgPrimary
                ),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(48.dp)
            ) {
                Text(
                    text = "Simulate Demo Ticket (Rs. ${counter.ticketPrice})",
                    fontWeight = FontWeight.Bold,
                    fontSize = 13.sp
                )
            }
        }
    }
}

@Composable
private fun StatCell(
    label: String,
    value: String,
    color: Color,
    modifier: Modifier = Modifier
) {
    Surface(
        color = LuckoraColors.BgSecondary,
        shape = RoundedCornerShape(14.dp),
        border = BorderStroke(1.dp, LuckoraColors.GoldPrimary.copy(alpha = 0.14f)),
        modifier = modifier
    ) {
        Column(modifier = Modifier.padding(12.dp)) {
            Text(
                text = label,
                fontSize = 9.sp,
                fontWeight = FontWeight.SemiBold,
                letterSpacing = 1.sp,
                color = LuckoraColors.TextSecondary
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = value,
                fontSize = 18.sp,
                fontWeight = FontWeight.Bold,
                color = color,
                style = TextStyle(fontFeatureSettings = "tnum")
            )
        }
    }
}

@Composable
fun DigitalTicketCardView(ticket: DigitalTicket) {
    val qrBitmap = remember(ticket.qrPayload) {
        QrCodeGenerator.generateGoldQrBitmap(ticket.qrPayload, 200)
    }

    Surface(
        color = LuckoraColors.BgPrimary,
        shape = RoundedCornerShape(18.dp),
        border = BorderStroke(1.2.dp, LuckoraColors.GoldPrimary.copy(alpha = 0.65f)),
        modifier = Modifier
            .fillMaxWidth()
            .semantics { contentDescription = "Digital ticket ${ticket.ticketCode}, demo only" }
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "LUCKORA • ${ticket.drawCode}",
                    fontSize = 10.sp,
                    fontWeight = FontWeight.Bold,
                    letterSpacing = 1.6.sp,
                    color = LuckoraColors.GoldPrimary
                )
                Box(
                    modifier = Modifier
                        .clip(RoundedCornerShape(6.dp))
                        .background(LuckoraColors.BgSecondary)
                        .border(1.dp, LuckoraColors.GoldPrimary.copy(alpha = 0.5f), RoundedCornerShape(6.dp))
                        .padding(horizontal = 8.dp, vertical = 3.dp)
                ) {
                    Text(
                        text = "DEMO ONLY",
                        fontSize = 9.sp,
                        fontWeight = FontWeight.Bold,
                        color = LuckoraColors.GoldHighlight
                    )
                }
            }

            Spacer(modifier = Modifier.height(12.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = "6-CHARACTER CODE",
                        fontSize = 9.sp,
                        letterSpacing = 1.4.sp,
                        color = LuckoraColors.TextSecondary
                    )
                    Text(
                        text = ticket.ticketCode,
                        fontFamily = FontFamily.Monospace,
                        fontSize = 30.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = 4.sp,
                        color = LuckoraColors.GoldHighlight
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = "Status: ${ticket.status} • Rs. ${ticket.price}",
                        fontSize = 11.sp,
                        color = if (ticket.status == "ISSUED_DEMO") LuckoraColors.Success else LuckoraColors.GoldPrimary
                    )
                    Text(
                        text = "ID: ${ticket.id}",
                        fontSize = 10.sp,
                        color = LuckoraColors.TextSecondary
                    )
                }

                if (qrBitmap != null) {
                    Image(
                        bitmap = qrBitmap.asImageBitmap(),
                        contentDescription = "QR verification code for ${ticket.ticketCode}",
                        modifier = Modifier
                            .size(84.dp)
                            .clip(RoundedCornerShape(10.dp))
                            .border(1.dp, LuckoraColors.GoldPrimary.copy(alpha = 0.4f), RoundedCornerShape(10.dp))
                    )
                }
            }
        }
    }
}

@Composable
fun PrizeCardView(prize: PrizeItem) {
    val accent = when (prize.tier) {
        "FIRST" -> LuckoraColors.GoldHighlight
        "SECOND" -> LuckoraColors.Silver
        else -> LuckoraColors.Bronze
    }
    Surface(
        color = LuckoraColors.CardBg,
        shape = RoundedCornerShape(18.dp),
        border = BorderStroke(1.dp, accent.copy(alpha = 0.45f)),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Text(
                text = prize.tierLabel,
                fontSize = 10.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 1.6.sp,
                color = accent
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = prize.title,
                fontFamily = FontFamily.Serif,
                fontSize = 20.sp,
                fontWeight = FontWeight.Bold,
                color = accent
            )
            Text(
                text = prize.subtitle,
                fontSize = 13.sp,
                fontWeight = FontWeight.Medium,
                color = LuckoraColors.TextPrimary
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = prize.description,
                fontSize = 12.sp,
                color = LuckoraColors.TextSecondary,
                lineHeight = 16.sp
            )
            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = prize.displayValue,
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                color = LuckoraColors.GoldHighlight
            )
        }
    }
}
