package de.madrasty.app.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Shapes
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import androidx.compose.ui.unit.dp

private val light = lightColorScheme(
    primary = Color(0xFF365D91), onPrimary = Color.White,
    primaryContainer = Color(0xFFDCE7F5), onPrimaryContainer = Color(0xFF203C62),
    secondary = Color(0xFF52657F), onSecondary = Color.White,
    secondaryContainer = Color(0xFFDCE7F5), onSecondaryContainer = Color(0xFF203C62),
    tertiary = Color(0xFF52657F), onTertiary = Color.White,
    tertiaryContainer = Color(0xFFE0E7EE), onTertiaryContainer = Color(0xFF26384D),
    background = Color(0xFFF7F5EF), onBackground = Color(0xFF202521),
    surface = Color(0xFFFCFBF7), onSurface = Color(0xFF202521),
    surfaceVariant = Color(0xFFEDEEEA), onSurfaceVariant = Color(0xFF626864),
    outline = Color(0xFF747975), outlineVariant = Color(0xFFD8DAD5),
    error = Color(0xFFA43138), onError = Color.White,
    errorContainer = Color(0xFFF9E4E4), onErrorContainer = Color(0xFFA43138),
)

private val dark = darkColorScheme(
    primary = Color(0xFFAEC7F0), onPrimary = Color(0xFF142B4A),
    primaryContainer = Color(0xFF293D59), onPrimaryContainer = Color(0xFFDCE7F5),
    secondary = Color(0xFFB8C6DC), onSecondary = Color(0xFF25364D),
    secondaryContainer = Color(0xFF293D59), onSecondaryContainer = Color(0xFFDCE7F5),
    tertiary = Color(0xFFB8C6DC), onTertiary = Color(0xFF25364D),
    tertiaryContainer = Color(0xFF303D4C), onTertiaryContainer = Color(0xFFDCE7F5),
    background = Color(0xFF121212), onBackground = Color(0xFFF2F1ED),
    surface = Color(0xFF1C1C1C), onSurface = Color(0xFFF2F1ED),
    surfaceVariant = Color(0xFF303030), onSurfaceVariant = Color(0xFFB1B1B1),
    outline = Color(0xFF929292), outlineVariant = Color(0xFF444444),
    error = Color(0xFFFFB4B7), onError = Color(0xFF48292C),
    errorContainer = Color(0xFF48292C), onErrorContainer = Color(0xFFFFB4B7),
)

private val schoolShapes = Shapes(
    extraSmall = RoundedCornerShape(8.dp),
    small = RoundedCornerShape(14.dp),
    medium = RoundedCornerShape(20.dp),
    large = RoundedCornerShape(24.dp),
    extraLarge = RoundedCornerShape(28.dp),
)

private val schoolTypography = Typography().let { base ->
    base.copy(
        headlineMedium = base.headlineMedium.copy(fontSize = 32.sp, lineHeight = 40.sp, fontWeight = FontWeight.SemiBold),
        titleLarge = base.titleLarge.copy(fontSize = 22.sp, lineHeight = 28.sp, fontWeight = FontWeight.SemiBold),
        bodyLarge = base.bodyLarge.copy(fontSize = 16.sp, lineHeight = 25.sp),
        bodySmall = base.bodySmall.copy(fontSize = 14.sp, lineHeight = 20.sp),
    )
}

@Composable
fun SchoolTheme(darkMode: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = if (darkMode) dark else light,
        typography = schoolTypography,
        shapes = schoolShapes,
        content = content,
    )
}

@Composable
internal fun MobileRoleTheme(persona: Persona, content: @Composable () -> Unit) {
    if (persona == Persona.Admin) {
        content()
        return
    }
    val colors = MaterialTheme.colorScheme
    val shapes = MaterialTheme.shapes
    val scoped = when {
        colors.background == dark.background -> colors.copy(
            background = Color(0xFF121212), surface = Color(0xFF1C1C1C),
            surfaceVariant = Color(0xFF282828), outlineVariant = Color(0xFF3B3B3B),
        )
        else -> colors.copy(
            background = Color(0xFFF7F8FA), surfaceVariant = Color(0xFFF0F2F4),
            outlineVariant = Color(0xFFE1E4E8),
        )
    }
    MaterialTheme(colorScheme = scoped, shapes = shapes.copy(extraSmall = shapes.medium), content = content)
}
