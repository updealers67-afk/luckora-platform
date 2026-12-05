package lk.luckora.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

object LuckoraColors {
    val BgPrimary = Color(0xFF0B0C10)
    val BgSecondary = Color(0xFF15161B)
    val CardBg = Color(0xFF1D1E24)
    val GoldPrimary = Color(0xFFD8B66D)
    val GoldHighlight = Color(0xFFF2D99B)
    val TextPrimary = Color(0xFFF5F2EA)
    val TextSecondary = Color(0xFFA6A39B)
    val Success = Color(0xFF35B879)
    val Silver = Color(0xFFD1D5DB)
    val Bronze = Color(0xFFCD8C52)
    val Error = Color(0xFFEF4444)
}

private val LuckoraColorScheme = darkColorScheme(
    primary = LuckoraColors.GoldPrimary,
    onPrimary = LuckoraColors.BgPrimary,
    secondary = LuckoraColors.GoldHighlight,
    background = LuckoraColors.BgPrimary,
    onBackground = LuckoraColors.TextPrimary,
    surface = LuckoraColors.BgSecondary,
    onSurface = LuckoraColors.TextPrimary,
    surfaceVariant = LuckoraColors.CardBg,
    onSurfaceVariant = LuckoraColors.TextSecondary,
    error = LuckoraColors.Error
)

private val LuckoraTypography = Typography(
    headlineLarge = TextStyle(
        fontFamily = FontFamily.Serif,
        fontWeight = FontWeight.Bold,
        fontSize = 28.sp,
        letterSpacing = 1.2.sp,
        color = LuckoraColors.TextPrimary
    ),
    headlineMedium = TextStyle(
        fontFamily = FontFamily.Serif,
        fontWeight = FontWeight.Bold,
        fontSize = 22.sp,
        letterSpacing = 0.8.sp,
        color = LuckoraColors.TextPrimary
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        color = LuckoraColors.TextPrimary
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 14.sp,
        color = LuckoraColors.TextPrimary
    ),
    labelSmall = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 11.sp,
        letterSpacing = 1.1.sp,
        color = LuckoraColors.TextSecondary
    )
)

@Composable
fun LuckoraTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = LuckoraColorScheme,
        typography = LuckoraTypography,
        content = content
    )
}
