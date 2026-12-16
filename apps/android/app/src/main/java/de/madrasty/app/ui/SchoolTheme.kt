package de.madrasty.app.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.Typography
import androidx.compose.material3.Shapes
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.unit.dp
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

private val light = lightColorScheme(
    primary = Color(0xFF076E61), onPrimary = Color.White,
    secondary = Color(0xFF076E61), onSecondary = Color.White,
    tertiary = Color(0xFF1458A0), onTertiary = Color.White,
    tertiaryContainer = Color(0xFFE6F0FC), onTertiaryContainer = Color(0xFF1458A0),
    primaryContainer = Color(0xFFDEEEE9), onPrimaryContainer = Color(0xFF076E61),
    secondaryContainer = Color(0xFFDEEEE9), onSecondaryContainer = Color(0xFF076E61),
    background = Color(0xFFF7F8FA), onBackground = Color(0xFF151619),
    surface = Color.White, onSurface = Color(0xFF151619),
    surfaceContainerLowest = Color.White, surfaceContainerLow = Color.White,
    surfaceContainer = Color(0xFFE8EEEB), surfaceContainerHigh = Color(0xFFEDF2EF), surfaceContainerHighest = Color(0xFFEDF2EF),
    inverseSurface = Color(0xFF1C1C1C), inverseOnSurface = Color(0xFFF4F4F7), inversePrimary = Color(0xFF8BDEC0),
    surfaceVariant = Color(0xFFEDF2EF), onSurfaceVariant = Color(0xFF505C57),
    outline = Color(0xFF79827F), outlineVariant = Color(0xFFC9D3CD),
    error = Color(0xFFA4262C), onError = Color.White,
    errorContainer = Color(0xFFFDE8E7), onErrorContainer = Color(0xFFA4262C),
)

private val dark = darkColorScheme(
    primary = Color(0xFF8BDEC0), onPrimary = Color(0xFF07382E),
    secondary = Color(0xFF8BDEC0), onSecondary = Color(0xFF07382E),
    tertiary = Color(0xFFB5D6FF), onTertiary = Color(0xFF17334F),
    tertiaryContainer = Color(0xFF17334F), onTertiaryContainer = Color(0xFFB5D6FF),
    primaryContainer = Color(0xFF243B32), onPrimaryContainer = Color(0xFF8BDEC0),
    secondaryContainer = Color(0xFF243B32), onSecondaryContainer = Color(0xFF8BDEC0),
    background = Color(0xFF121212), onBackground = Color(0xFFF4F4F7),
    surface = Color(0xFF1C1C1C), onSurface = Color(0xFFF4F4F7),
    surfaceContainerLowest = Color(0xFF121212), surfaceContainerLow = Color(0xFF1C1C1C),
    surfaceContainer = Color(0xFF26312C), surfaceContainerHigh = Color(0xFF282828), surfaceContainerHighest = Color(0xFF282828),
    inverseSurface = Color.White, inverseOnSurface = Color(0xFF151619), inversePrimary = Color(0xFF076E61),
    surfaceVariant = Color(0xFF282828), onSurfaceVariant = Color(0xFFB8C6BF),
    outline = Color(0xFF84848C), outlineVariant = Color(0xFF3B3B3B),
    error = Color(0xFFFFB4AB), onError = Color(0xFF481E22),
    errorContainer = Color(0xFF481E22), onErrorContainer = Color(0xFFFFB4AB),
)

/** Frozen semantic disabled roles are not exposed by Material ColorScheme. */
internal val ColorScheme.schoolDisabledContainer: Color
    get() = if (background == dark.background) Color(0xFF303033) else Color(0xFFE2E4E6)

internal val ColorScheme.schoolOnDisabled: Color
    get() = if (background == dark.background) Color(0xFFA1A1AA) else Color(0xFF62636C)

/** Frozen conversation canvas distinct from regular grouped surfaces. */
internal val ColorScheme.schoolChatCanvas: Color
    get() = if (background == dark.background) Color(0xFF111B18) else Color(0xFFF2F2F7)

/** Loading silhouettes use their own frozen semantic pair, not inset controls. */
internal val ColorScheme.schoolSkeletonBase: Color
    get() = if (background == dark.background) Color(0xFF2C2C2E) else Color(0xFFE9E9EE)

private fun schoolTypography(arabic: Boolean) = Typography().let { base ->
    base.copy(
        displaySmall = base.displaySmall.copy(fontSize = 36.sp, lineHeight = 44.sp, fontWeight = FontWeight.SemiBold),
        headlineLarge = base.headlineLarge.copy(fontSize = 32.sp, lineHeight = 40.sp, fontWeight = FontWeight.Bold),
        headlineMedium = base.headlineMedium.copy(fontSize = 28.sp, lineHeight = 36.sp, fontWeight = FontWeight.Bold),
        headlineSmall = base.headlineSmall.copy(fontSize = 24.sp, lineHeight = 32.sp, fontWeight = FontWeight.SemiBold),
        titleLarge = base.titleLarge.copy(fontSize = 22.sp, lineHeight = 28.sp, fontWeight = FontWeight.SemiBold),
        titleMedium = base.titleMedium.copy(fontSize = 16.sp, lineHeight = 24.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.sp),
        titleSmall = base.titleSmall.copy(fontSize = 16.sp, lineHeight = 24.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.sp),
        bodyLarge = base.bodyLarge.copy(fontSize = 16.sp, lineHeight = 24.sp, letterSpacing = 0.sp),
        bodyMedium = base.bodyMedium.copy(fontSize = 14.sp, lineHeight = if (arabic) 21.sp else 20.sp, letterSpacing = 0.sp),
        bodySmall = base.bodySmall.copy(fontSize = 12.sp, lineHeight = 16.sp, letterSpacing = 0.sp),
        labelLarge = base.labelLarge.copy(fontSize = 14.sp, lineHeight = 20.sp, fontWeight = FontWeight.Medium, letterSpacing = 0.sp),
        labelMedium = base.labelMedium.copy(fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.Medium, letterSpacing = 0.sp),
        labelSmall = base.labelSmall.copy(fontSize = 12.sp, lineHeight = 16.sp, fontWeight = FontWeight.Normal, letterSpacing = 0.sp),
    )
}

private val defaultType = schoolTypography(false)
private val arabicType = schoolTypography(true)
private val schoolShapes=Shapes(
    extraSmall=RoundedCornerShape(8.dp),small=RoundedCornerShape(12.dp),medium=RoundedCornerShape(16.dp),
    large=RoundedCornerShape(24.dp),extraLarge=RoundedCornerShape(28.dp),
)

/** App form outline, separate from Material's generic extra-small token and grouped-card shape. */
@Composable
internal fun SchoolInputShape() = MaterialTheme.shapes.small

/** Preserve native Material interactions and use the frozen inactive roles. */
@Composable
internal fun SchoolInputColors() = MaterialTheme.colorScheme.let { palette ->
    OutlinedTextFieldDefaults.colors(
        disabledTextColor=palette.schoolOnDisabled,
        disabledContainerColor=palette.schoolDisabledContainer,
        disabledBorderColor=palette.schoolOnDisabled,
        disabledLabelColor=palette.schoolOnDisabled,
        disabledLeadingIconColor=palette.schoolOnDisabled,
        disabledTrailingIconColor=palette.schoolOnDisabled,
        disabledSupportingTextColor=palette.schoolOnDisabled,
        disabledPlaceholderColor=palette.schoolOnDisabled,
    )
}

@Composable
fun SchoolTheme(darkMode: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = if (darkMode) dark else light,
        typography = if (LocalConfiguration.current.locales[0].language == "ar") arabicType else defaultType,
        shapes = schoolShapes,
        content = content,
    )
}

@Composable
internal fun SchoolWorkspaceTheme(content: @Composable () -> Unit) {
    MaterialTheme(shapes = schoolShapes, content = content)
}
