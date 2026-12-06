package de.madrasty.app.qa

import android.os.Build
import android.os.ParcelFileDescriptor
import android.util.Log
import android.view.inspector.WindowInspector
import androidx.test.platform.app.InstrumentationRegistry

/** Capture actual system window/input ownership before the test activity tears down. */
internal fun <T> withWindowDiagnostics(label: String, block: () -> T): T {
    try {
        return block()
    } catch (failure: Throwable) {
        runCatching {
            val instrumentation = InstrumentationRegistry.getInstrumentation()
            if (Build.VERSION.SDK_INT >= 29) {
                instrumentation.runOnMainSync {
                    WindowInspector.getGlobalWindowViews().forEach { view ->
                        Log.e("QAWindowFocus", "$label root=${view.javaClass.simpleName} attached=${view.isAttachedToWindow} shown=${view.isShown} focus=${view.hasWindowFocus()}")
                    }
                }
            }
            val commands = listOf(
                "dumpsys window" to listOf("mCurrentFocus", "mFocusedApp", "mTopFocusedDisplayId", "mShowingLockscreen"),
                "dumpsys input" to listOf("FocusedApplications", "FocusedWindows", "FocusedDisplayId"),
                "dumpsys power" to listOf("mWakefulness=", "Display Power: state="),
                "dumpsys window policy" to listOf("isKeyguardShowing", "mKeyguardShowing", "mScreenOnFully")
            )
            for ((command, keys) in commands) {
                val descriptor = instrumentation.uiAutomation.executeShellCommand(command)
                val lines = ParcelFileDescriptor.AutoCloseInputStream(descriptor).bufferedReader().use { it.readLines() }
                val matching = lines.indices.filter { index -> keys.any { lines[index].contains(it) } }
                val evidence = matching.flatMap { index -> (index..minOf(index + 2, lines.lastIndex)).toList() }.distinct().take(40)
                Log.e("QAWindowFocus", "$label $command matched=${matching.size}")
                evidence.forEach { index -> Log.e("QAWindowFocus", lines[index].trim().take(500)) }
            }
        }.onFailure { Log.w("QAWindowFocus", "Diagnostic capture failed: ${it.javaClass.simpleName}") }
        throw failure
    }
}
