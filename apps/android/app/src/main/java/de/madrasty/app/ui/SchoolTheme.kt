package de.madrasty.app.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

private val light = lightColorScheme(
    primary = Color(0xFF076E61), onPrimary = Color.White,
    primaryContainer = Color(0xFFDEEEE9), onPrimaryContainer = Color(0xFF076E61),
    secondaryContainer = Color(0xFFDEEEE9), onSecondaryContainer = Color(0xFF076E61),
    background = Color(0xFFF7F8FA), onBackground = Color(0xFF151619),
    surface = Color.White, onSurface = Color(0xFF151619),
    surfaceVariant = Color(0xFFEDF2EF), onSurfaceVariant = Color(0xFF505C57),
    outline = Color(0xFF79827F), outlineVariant = Color(0xFFC9D3CD),
    error = Color(0xFFA4262C),
    errorContainer = Color(0xFFFDE8E7), onErrorContainer = Color(0xFFA4262C),
)

private val dark = darkColorScheme(
    primary = Color(0xFF8BDEC0), onPrimary = Color(0xFF07382E),
    primaryContainer = Color(0xFF243B32), onPrimaryContainer = Color(0xFF8BDEC0),
    secondaryContainer = Color(0xFF243B32), onSecondaryContainer = Color(0xFF8BDEC0),
    background = Color(0xFF121212), onBackground = Color(0xFFF4F4F7),
    surface = Color(0xFF1C1C1C), onSurface = Color(0xFFF4F4F7),
    surfaceVariant = Color(0xFF282828), onSurfaceVariant = Color(0xFFB8C6BF),
    outline = Color(0xFF84848C), outlineVariant = Color(0xFF3B3B3B),
    error = Color(0xFFFFB4AB),
    errorContainer = Color(0xFF481E22), onErrorContainer = Color(0xFFFFB4AB),
)

private val schoolTypography = Typography().let { base ->
    base.copy(
        headlineMedium = base.headlineMedium.copy(fontSize = 28.sp, fontWeight = FontWeight.Bold),
        titleLarge = base.titleLarge.copy(fontSize = 20.sp, fontWeight = FontWeight.SemiBold),
        bodyLarge = base.bodyLarge.copy(fontSize = 16.sp, lineHeight = 25.sp),
        bodySmall = base.bodySmall.copy(fontSize = 14.sp, lineHeight = 20.sp),
    )
}

@Composable
fun SchoolTheme(darkMode: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = if (darkMode) dark else light,
        typography = schoolTypography,
        content = content,
    )
}

@Composable
internal fun SchoolWorkspaceTheme(content: @Composable () -> Unit) {
    val colors = MaterialTheme.colorScheme
    val shapes = MaterialTheme.shapes
    val scoped = when {
        colors.background == dark.background -> colors.copy(
            background = Color(0xFF121212), surface = Color(0xFF1C1C1C),
            surfaceVariant = Color(0xFF282828), outlineVariant = Color(0xFF3B3B3B),
        )
        else -> colors.copy(
            background = Color(0xFFF7F8FA), surfaceVariant = Color(0xFFEDF2EF),
            outlineVariant = Color(0xFFC9D3CD),
        )
    }
    MaterialTheme(colorScheme = scoped, shapes = shapes.copy(extraSmall = shapes.medium), content = content)
}
