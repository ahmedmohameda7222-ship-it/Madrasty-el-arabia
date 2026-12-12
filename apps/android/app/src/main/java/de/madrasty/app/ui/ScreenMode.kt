package de.madrasty.app.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.mutableIntStateOf

internal class ScreenMode {
    private val editors = mutableIntStateOf(0)
    val editing get() = editors.intValue > 0

    fun enter() { editors.intValue++ }
    fun leave() { editors.intValue-- }
}

internal val LocalScreenMode = compositionLocalOf<ScreenMode?> { null }

@Composable
internal fun ActiveTask() {
    val mode = LocalScreenMode.current ?: return
    DisposableEffect(mode) {
        mode.enter()
        onDispose { mode.leave() }
    }
}
