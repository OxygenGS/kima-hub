package io.github.oxygengs.kimahub.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import io.github.oxygengs.kimahub.R
import io.github.oxygengs.kimahub.core.theme.KimaTokens

/** Montserrat, as on the web. The files are part of the app: nothing is fetched to draw text. */
val Montserrat = FontFamily(
    Font(R.font.montserrat_regular, FontWeight.Normal),
    Font(R.font.montserrat_medium, FontWeight.Medium),
    Font(R.font.montserrat_semibold, FontWeight.SemiBold),
    Font(R.font.montserrat_bold, FontWeight.Bold),
)

/** Kima is dark, always: the web app has no light theme, and neither has this one. */
private val KimaColors = darkColorScheme(
    primary = KimaTokens.Brand,
    onPrimary = KimaTokens.OnBrand,
    primaryContainer = KimaTokens.Surface3,
    onPrimaryContainer = KimaTokens.BrandText,
    inversePrimary = KimaTokens.BrandDark,
    secondary = KimaTokens.BrandLight,
    onSecondary = KimaTokens.OnBrand,
    secondaryContainer = KimaTokens.Surface3,
    onSecondaryContainer = KimaTokens.TextPrimary,
    tertiary = KimaTokens.Ambient,
    onTertiary = Color.White,
    tertiaryContainer = KimaTokens.Surface3,
    onTertiaryContainer = KimaTokens.TextPrimary,
    background = KimaTokens.Background,
    onBackground = KimaTokens.TextPrimary,
    surface = KimaTokens.Background,
    onSurface = KimaTokens.TextPrimary,
    surfaceVariant = KimaTokens.Surface2,
    onSurfaceVariant = KimaTokens.TextSecondary,
    surfaceTint = Color.Transparent,
    inverseSurface = KimaTokens.TextPrimary,
    inverseOnSurface = KimaTokens.Background,
    error = KimaTokens.DangerLight,
    onError = Color.Black,
    errorContainer = Color(0xFF3B1212),
    onErrorContainer = KimaTokens.DangerLight,
    outline = KimaTokens.BorderFocus,
    outlineVariant = KimaTokens.BorderInteractive,
    scrim = Color.Black,
    surfaceBright = KimaTokens.Surface3,
    surfaceDim = KimaTokens.Background,
    surfaceContainerLowest = KimaTokens.Background,
    surfaceContainerLow = KimaTokens.Surface1,
    surfaceContainer = KimaTokens.Surface2,
    surfaceContainerHigh = KimaTokens.Surface3,
    surfaceContainerHighest = Color(0xFF202020),
)

private val KimaShapes = Shapes(
    extraSmall = RoundedCornerShape(8),
    small = RoundedCornerShape(KimaTokens.RadiusControl),
    medium = RoundedCornerShape(KimaTokens.RadiusControl),
    large = RoundedCornerShape(KimaTokens.RadiusCard),
    extraLarge = RoundedCornerShape(KimaTokens.RadiusTile),
)

private fun TextStyle.kima(weight: FontWeight? = null) = copy(fontFamily = Montserrat, fontWeight = weight ?: fontWeight)

private val KimaTypography = Typography().run {
    copy(
        displayLarge = displayLarge.kima(FontWeight.Bold),
        displayMedium = displayMedium.kima(FontWeight.Bold),
        displaySmall = displaySmall.kima(FontWeight.Bold),
        headlineLarge = headlineLarge.kima(FontWeight.Bold),
        headlineMedium = headlineMedium.kima(FontWeight.Bold),
        headlineSmall = headlineSmall.kima(FontWeight.SemiBold),
        titleLarge = titleLarge.kima(FontWeight.SemiBold),
        titleMedium = titleMedium.kima(FontWeight.SemiBold),
        titleSmall = titleSmall.kima(FontWeight.SemiBold),
        bodyLarge = bodyLarge.kima(),
        bodyMedium = bodyMedium.kima(),
        bodySmall = bodySmall.kima(),
        labelLarge = labelLarge.kima(FontWeight.SemiBold),
        labelMedium = labelMedium.kima(),
        labelSmall = labelSmall.kima(),
    )
}

@Composable
fun KimaTheme(content: @Composable () -> Unit) {
    MaterialTheme(colorScheme = KimaColors, typography = KimaTypography, shapes = KimaShapes) {
        // Without this, text that names no colour is drawn black: the screens are not inside a Surface.
        CompositionLocalProvider(LocalContentColor provides KimaColors.onBackground, content = content)
    }
}
