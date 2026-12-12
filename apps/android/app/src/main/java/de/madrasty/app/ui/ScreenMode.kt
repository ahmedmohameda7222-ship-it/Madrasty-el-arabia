package de.madrasty.app.ui

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.mutableIntStateOf

internal enum class ScreenKind { Root, Browse, Account, Task, Thread, Media, Public, Offline }

internal class ScreenMode(private val kind: ScreenKind) {
    private val editors = mutableIntStateOf(0)
    private val backBarriers = mutableIntStateOf(0)
    val blocksSystemBack get() = backBarriers.intValue > 0
    val editing get() = editors.intValue > 0
    val current get() = if (editing && (kind == ScreenKind.Root || kind == ScreenKind.Browse || kind == ScreenKind.Account)) ScreenKind.Task else kind
    val showsNavigation get() = current == ScreenKind.Root || current == ScreenKind.Browse

    fun enter(preventBack:Boolean) { editors.intValue++; if(preventBack)backBarriers.intValue++ }
    fun leave(preventBack:Boolean) { editors.intValue--; if(preventBack)backBarriers.intValue-- }
}

internal val LocalScreenMode = compositionLocalOf<ScreenMode?> { null }

@Composable
internal fun ActiveTask(preventBack:Boolean=false) {
    val mode = LocalScreenMode.current ?: return
    DisposableEffect(mode,preventBack) {
        mode.enter(preventBack)
        onDispose { mode.leave(preventBack) }
    }
}
