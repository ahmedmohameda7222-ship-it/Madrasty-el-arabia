package de.madrasty.app.school

import android.util.Log
import android.content.ContentValues
import android.graphics.Bitmap
import android.graphics.Paint
import android.graphics.Typeface
import android.os.Environment
import android.provider.MediaStore
import android.text.TextDirectionHeuristics
import android.text.TextPaint
import android.text.TextShaper
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFontFamilyResolver
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontSynthesis
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.PolishDetailHeader
import de.madrasty.app.ui.SchoolTheme
import java.util.Locale
import android.os.Build
import android.os.SystemClock
import android.view.InputDevice
import android.view.KeyEvent
import android.view.MotionEvent
import androidx.activity.compose.BackHandler
import androidx.activity.compose.PredictiveBackHandler
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.identity.SchoolNavigation
import de.madrasty.app.identity.WorkspacePage
import de.madrasty.app.ui.SchoolTab
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.collect
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationSpec
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

/**
 * B00 G3 compatibility spike only: no shipped motion primitive, private data,
 * navigation, or V3 scenario acceptance. The Compose test clock is controlled;
 * this is not physical frame-time / OS reduced-motion / input-latency evidence.
 */
class NativeV2ContractTest {
    @get:Rule val compose = createComposeRule()

    @Test
    fun b00G3FrozenMotionRetargetAndExplicitReducedPath() {
        val presets = listOf<Pair<String, AnimationSpec<Float>>>(
            "standard" to spring(dampingRatio = 1f, stiffness = 450f),
            "interactive" to spring(dampingRatio = 0.85f, stiffness = 550f),
            "emphasized" to spring(dampingRatio = 0.9f, stiffness = 300f),
            "tween" to tween(durationMillis = 220, easing = CubicBezierEasing(0.2f, 0f, 0f, 1f))
        )
        val animated = Animatable(0f)
        var spec by mutableStateOf(presets.first().second)
        var target by mutableStateOf(0f)
        var reduced by mutableStateOf(true)
        var inputs by mutableStateOf(0)
        // These observations are confined to the Compose UI thread.
        var retargetClickValue = Float.NaN
        var retargetStartValue = Float.NaN
        var retargetFirstFrame = Float.NaN
        var retargetClickTime = -1L
        var retargetStartTime = -1L
        var retargetFrameTime = -1L
        fun advance(ms: Long) = compose.mainClock.advanceTimeBy(ms)
        fun sample(preset: String, phase: String): Float {
            var value = 0f
            compose.runOnIdle {
                value = animated.value
                assertTrue(value.isFinite())
                Log.i("NativeV3G3", "$preset|$phase|${compose.mainClock.currentTime}|$value|$target|$inputs|$reduced")
            }
            return value
        }

        compose.setContent {
            LaunchedEffect(target, spec, reduced) {
                if (reduced) animated.snapTo(target)
                else if (target == -50f) {
                    retargetStartValue = animated.value
                    retargetStartTime = compose.mainClock.currentTime
                    animated.animateTo(target, animationSpec = spec) {
                        if (retargetFirstFrame.isNaN()) {
                            retargetFirstFrame = value
                            retargetFrameTime = compose.mainClock.currentTime
                        }
                    }
                } else animated.animateTo(target, animationSpec = spec)
            }
            Column {
                Text("Position: ${animated.value}")
                Text("Inputs: $inputs")
                Button(onClick = { target = 100f; inputs++ }) { Text("Start") }
                Button(onClick = {
                    retargetClickValue = animated.value
                    retargetClickTime = compose.mainClock.currentTime
                    target = -50f
                    inputs++
                }) { Text("Retarget") }
                Button(onClick = { reduced = true; target = 25f; inputs++ }) { Text("Reduce") }
            }
        }
        compose.mainClock.autoAdvance = false
        try {
            for ((name, preset) in presets) {
                compose.runOnIdle {
                    reduced = true; target = 0f; inputs = 0; spec = preset
                    retargetClickValue = Float.NaN
                    retargetStartValue = Float.NaN
                    retargetFirstFrame = Float.NaN
                    retargetClickTime = -1L
                    retargetStartTime = -1L
                    retargetFrameTime = -1L
                }
                advance(64)
                assertEquals(0f, sample(name, "reset"), 0.01f)
                compose.runOnIdle { reduced = false }
                advance(64)

                compose.onNodeWithText("Start").performClick()
                compose.runOnIdle { assertEquals(1, inputs) }
                advance(96)
                val mid = sample(name, "moving")
                assertTrue("$name must actually animate", mid > 0f && mid < 100f)

                compose.onNodeWithText("Retarget").performClick()
                compose.runOnIdle { assertEquals(2, inputs) }
                sample(name, "retarget-dispatch")
                // performClick itself can advance the virtual clock one frame.
                // Compare at the actual retarget boundaries, not at pre-click time.
                repeat(4) {
                    advance(16)
                    sample(name, "retarget-observation-" + it)
                }
                compose.runOnIdle {
                    Log.i("NativeV3G3", "$name|boundary|$retargetClickTime|$retargetClickValue|$retargetStartTime|$retargetStartValue|$retargetFrameTime|$retargetFirstFrame")
                    assertTrue("$name click occurred during forward motion", retargetClickValue >= mid && retargetClickValue < 100f)
                    assertTrue("$name new animation starts at the still-current forward position", retargetStartValue >= retargetClickValue && retargetStartValue < 100f)
                    assertTrue("$name actual retarget frame observed", retargetFrameTime >= retargetStartTime && retargetStartTime >= retargetClickTime)
                    assertEquals("$name first retarget frame must not reset or snap", retargetStartValue, retargetFirstFrame, 0.01f)
                }
                repeat(12) {
                    advance(16)
                    sample(name, "retarget-frame-" + it)
                }
                advance(2000)
                assertEquals("$name must finish at the latest target", -50f, sample(name, "settled"), 0.1f)

                compose.onNodeWithText("Start").performClick()
                compose.runOnIdle { assertEquals(3, inputs) }
                advance(96)
                val active = sample(name, "moving-before-reduce")
                assertTrue(active > -50f && active < 100f)
                compose.onNodeWithText("Reduce").performClick()
                compose.runOnIdle { assertEquals(4, inputs) }
                advance(64)
                assertEquals("explicit reduced path snaps to latest target", 25f, sample(name, "reduced"), 0.01f)
                advance(1000)
                assertEquals("old animation must not reappear", 25f, sample(name, "reduced-stable"), 0.01f)
            }
        } finally {
            compose.mainClock.autoAdvance = true
        }
    }

    /** Observe the existing real theme and platform fallback, not V3 typography acceptance. */
    @Test
    fun b00G4CurrentTypography() {
        assertEquals(35, Build.VERSION.SDK_INT)
        var language by mutableStateOf("de")
        var observedScale = 0f
        var localeObserved = ""
        val layouts = mutableSetOf<String>()
        val shaped = mutableSetOf<String>()
        val expected = listOf("current-title", "current-body", "fallback-title", "fallback-body")
        compose.setContent {
            key(language) {
                InterfaceLanguageProvider(language, {}) {
                    SchoolTheme(darkMode = language == "ar") {
                        val density = LocalDensity.current
                        val config = LocalConfiguration.current
                        val direction = LocalLayoutDirection.current
                        val resolver = LocalFontFamilyResolver.current
                        val locale = config.locales[0].language
                        val title = if (language == "de") "Regelmäßige Beurteilungen" else "التَّقْيِيمَاتُ الدَّوْرِيَّةُ"
                        val body = if (language == "de") "Johanna Marie Sophie von Hohenlohe-Langenburg – MA-000001"
                            else "مُحَمَّدٌ عَبْدُ الرَّحْمَنِ – QA MA-000001"
                        val type = MaterialTheme.typography
                        val samples = listOf(
                            Triple("current-title", title, type.titleLarge),
                            Triple("current-body", body, type.bodyLarge),
                            Triple("fallback-title", title, type.titleLarge.copy(fontFamily = FontFamily.Default)),
                            Triple("fallback-body", body, type.bodyLarge.copy(fontFamily = FontFamily.Default))
                        )
                        SideEffect {
                            assertEquals(config.fontScale, density.fontScale, 0.01f)
                            observedScale = density.fontScale
                            localeObserved = locale
                            Log.i("NativeV3G4", "config|$locale|$direction|fontScale=$observedScale|density=${density.density}")
                            for ((name, sample, style) in samples) {
                                val face = resolver.resolve(
                                    style.fontFamily, style.fontWeight ?: FontWeight.Normal,
                                    style.fontStyle ?: FontStyle.Normal, style.fontSynthesis ?: FontSynthesis.All
                                ).value as Typeface
                                val paint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
                                    typeface = face
                                    textSize = with(density) { style.fontSize.toPx() }
                                    textLocale = Locale.forLanguageTag(locale)
                                }
                                val glyphsSeen = mutableListOf<String>()
                                TextShaper.shapeText(sample, 0, sample.length,
                                    if (locale == "ar") TextDirectionHeuristics.RTL else TextDirectionHeuristics.LTR,
                                    paint) { _, _, glyphs, _ ->
                                    for (i in 0 until glyphs.glyphCount()) {
                                        val font = glyphs.getFont(i)
                                        glyphsSeen += "${font.file?.name ?: "memory-font"}:${font.ttcIndex}:${glyphs.getGlyphId(i)}"
                                    }
                                }
                                assertTrue(glyphsSeen.isNotEmpty())
                                shaped += "$locale/$name"
                                Log.i("NativeV3G4", "shape|$locale|$name|family=${style.fontFamily}|sizePx=${paint.textSize}|glyphs=${glyphsSeen.joinToString(",")}")
                            }
                        }
                        Surface(color = MaterialTheme.colorScheme.background) {
                            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(12.dp)) {
                                PolishDetailHeader(R.string.evaluation_title) {}
                                for ((name, sample, style) in samples) {
                                    if (name == "current-title") Text("QA current")
                                    if (name == "fallback-title") Text("QA fallback")
                                    Text(sample, style = style, onTextLayout = { result ->
                                        layouts += "$locale/$name"
                                        Log.i("NativeV3G4", "layout|$locale|$name|fontScale=${density.fontScale}|fontSize=${result.layoutInput.style.fontSize}|lineHeight=${result.layoutInput.style.lineHeight}|lines=${result.lineCount}|size=${result.size}|overflow=${result.hasVisualOverflow}")
                                    })
                                }
                            }
                        }
                    }
                }
            }
        }
        // A screenshot count and Compose semantics alone do not prove that the
        // display contains the app. The prior 200% de-top frame was completely
        // uniform inside the app ROI (system bars were still visible).
        // This is a negative blank-frame guard, not a visual golden or contrast test.
        fun hasDifferentPixels(bitmap: Bitmap, left: Int, top: Int, width: Int, height: Int): Boolean {
            val pixels = IntArray(width * height)
            bitmap.getPixels(pixels, 0, width, left, top, width, height)
            return pixels.any { it != pixels[0] }
        }
        fun capture(name: String, folder: String) {
            compose.waitForIdle()
            // The existing authenticated capture path uses a real Compose root
            // capture. Exercise that draw/capture boundary before full-display
            // sampling; this is a test of the presentation-timing hypothesis,
            // not a claim that the compositor root cause has been proven.
            val rootBitmap = compose.onRoot().captureToImage().asAndroidBitmap()
            val rootHasContent = try {
                hasDifferentPixels(rootBitmap, 0, 0, rootBitmap.width, rootBitmap.height)
            } finally { rootBitmap.recycle() }
            val instrumentation = InstrumentationRegistry.getInstrumentation()
            instrumentation.waitForIdleSync()
            val bitmap = requireNotNull(instrumentation.uiAutomation.takeScreenshot())
            val exactDisplay = bitmap.width == 780 && bitmap.height == 1688
            val displayHasContent = exactDisplay && hasDifferentPixels(bitmap, 20, 100, 740, 1400)
            Log.i("NativeV3G4", "capture|$folder|$name|rootHasContent=$rootHasContent|displayHasContent=$displayHasContent|size=${bitmap.width}x${bitmap.height}")
            val resolver = instrumentation.targetContext.contentResolver
            val uri = requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, "$name.png")
                put(MediaStore.MediaColumns.MIME_TYPE, "image/png")
                put(MediaStore.MediaColumns.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/$folder")
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }))
            try {
                requireNotNull(resolver.openOutputStream(uri)).use { assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)) }
                resolver.update(uri, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
            } finally { bitmap.recycle() }
            // Persist the rejected frame before failing so the workflow can
            // retain the actual evidence; no screenshot or test retries.
            assertTrue("Expected 780x1688 real emulator display for $name", exactDisplay)
            assertTrue("Blank Compose root capture for $name", rootHasContent)
            assertTrue("Blank app display region for $name", displayHasContent)
        }
        for (locale in listOf("de", "ar")) {
            compose.runOnIdle { language = locale }
            compose.waitForIdle()
            var folder = ""
            compose.runOnIdle {
                assertEquals(locale, localeObserved)
                assertTrue("Actual OS font scale required", observedScale == 1f || observedScale == 2f)
                assertTrue(expected.all { "$locale/$it" in layouts && "$locale/$it" in shaped })
                folder = if (observedScale == 1f) "madrasty-font-normal-qa" else "madrasty-font-large-qa"
            }
            compose.onNodeWithText("QA current").performScrollTo().assertIsDisplayed()
            capture("$locale-top", folder)
            compose.onNodeWithText("QA fallback").performScrollTo().assertIsDisplayed()
            capture("$locale-bottom", folder)
        }
    }

    /**
     * Isolated G1 API spike on the existing navigation stack. No product
     * handler replacement or V3 scenario credit. On API 34+ inject a real
     * system edge gesture, not a directly invoked dispatcher callback.
     */
    @Test
    fun b00G1SystemBackCompatibility() = exerciseSystemBack(predictive = Build.VERSION.SDK_INT >= 34)

    /** Approved ordinary-back fallback on the affected API, not predictive support. */
    @Test
    fun b00G1NormalBackFallback() {
        assertEquals(35, Build.VERSION.SDK_INT)
        exerciseSystemBack(predictive = false)
    }

    private fun exerciseSystemBack(predictive: Boolean) {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val navigation = SchoolNavigation()
        var dirty by mutableStateOf(false)
        val progressCount = AtomicInteger()
        val cancellations = AtomicInteger()
        val commits = AtomicInteger()
        val guards = AtomicInteger()
        val roots = AtomicInteger()
        val lastProgress = AtomicReference(0f)
        compose.runOnIdle {
            navigation.open(WorkspacePage.Account)
            navigation.open(WorkspacePage.Profile)
        }
        compose.setContent {
            val detail = navigation.page != WorkspacePage.Tabs
            BackHandler(enabled = detail && (!predictive || dirty)) {
                if (dirty) {
                    guards.incrementAndGet()
                    Log.i("NativeV3G1", "dirty-guard|${navigation.page}")
                } else {
                    navigation.back()
                    commits.incrementAndGet()
                    Log.i("NativeV3G1", "normal-back|${navigation.page}")
                }
            }
            BackHandler(enabled = !detail && navigation.tab != SchoolTab.Home) {
                navigation.choose(SchoolTab.Home)
                roots.incrementAndGet()
                Log.i("NativeV3G1", "root-back|${navigation.tab}")
            }
            if (predictive) {
                PredictiveBackHandler(enabled = detail && !dirty) { events ->
                    try {
                        events.collect { event ->
                            progressCount.incrementAndGet()
                            lastProgress.set(event.progress)
                            Log.i("NativeV3G1", "progress|${event.progress}|${navigation.page}|${commits.get()}")
                        }
                        navigation.back()
                        commits.incrementAndGet()
                        Log.i("NativeV3G1", "commit|${navigation.page}|${commits.get()}")
                    } catch (cancelled: CancellationException) {
                        cancellations.incrementAndGet()
                        Log.i("NativeV3G1", "cancel|${navigation.page}|${commits.get()}")
                        throw cancelled
                    }
                }
            }
            Column {
                Text("QA G1: ${navigation.page}")
                Text("QA tab: ${navigation.tab}")
                Text(if (dirty) "QA dirty" else "QA clean")
            }
        }
        compose.waitUntil(10_000) {
            compose.runOnIdle {
                android.view.inspector.WindowInspector.getGlobalWindowViews().any { it.hasWindowFocus() }
            }
        }
        fun keyBack() = instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
        fun edgeGesture(commit: Boolean) {
            val metrics = instrumentation.targetContext.resources.displayMetrics
            val downTime = SystemClock.uptimeMillis()
            val y = metrics.heightPixels * 0.5f
            var x = 1f
            fun inject(action: Int) {
                val event = MotionEvent.obtain(downTime, SystemClock.uptimeMillis(), action, x, y, 0)
                event.source = InputDevice.SOURCE_TOUCHSCREEN
                try {
                    assertTrue("Real system touch injection accepted: $action", instrumentation.uiAutomation.injectInputEvent(event, true))
                } finally { event.recycle() }
            }
            val oldProgress = progressCount.get()
            val oldCommits = commits.get()
            var ended = false
            inject(MotionEvent.ACTION_DOWN)
            try {
                for (i in 1..14) {
                    SystemClock.sleep(32)
                    x = 1f + metrics.widthPixels * 0.42f * i / 14f
                    inject(MotionEvent.ACTION_MOVE)
                }
                compose.waitUntil(8_000) { progressCount.get() > oldProgress && lastProgress.get() > 0f }
                compose.runOnIdle {
                    assertEquals("No pop while the system gesture is in progress", WorkspacePage.Profile, navigation.page)
                    assertEquals(oldCommits, commits.get())
                }
                Log.i("NativeV3G1", "held-progress|${lastProgress.get()}|commit=$commit")
                inject(if (commit) MotionEvent.ACTION_UP else MotionEvent.ACTION_CANCEL)
                ended = true
            } finally {
                if (!ended) inject(MotionEvent.ACTION_CANCEL)
            }
        }
        Log.i("NativeV3G1", "api|${Build.VERSION.SDK_INT}|predictive=$predictive")
        if (predictive) {
            edgeGesture(false)
            compose.waitUntil(8_000) { cancellations.get() == 1 }
            compose.runOnIdle {
                assertEquals(WorkspacePage.Profile, navigation.page)
                assertEquals(0, commits.get())
            }
            edgeGesture(true)
            compose.waitUntil(8_000) { commits.get() == 1 }
        } else {
            keyBack()
            compose.waitUntil(8_000) { commits.get() == 1 }
            assertEquals(0, progressCount.get())
        }
        compose.runOnIdle {
            assertEquals("Exactly one existing stack pop", WorkspacePage.Account, navigation.page)
            assertEquals(1, commits.get())
            navigation.open(WorkspacePage.Profile)
            dirty = true
        }
        keyBack()
        compose.waitUntil(8_000) { guards.get() == 1 }
        compose.runOnIdle {
            assertEquals("Dirty fixture remains on its detail", WorkspacePage.Profile, navigation.page)
            assertEquals(1, commits.get())
            dirty = false
        }
        keyBack()
        compose.waitUntil(8_000) { commits.get() == 2 }
        compose.runOnIdle { assertEquals(WorkspacePage.Account, navigation.page) }
        keyBack()
        compose.waitUntil(8_000) { commits.get() == 3 }
        compose.runOnIdle {
            assertEquals(WorkspacePage.Tabs, navigation.page)
            navigation.choose(SchoolTab.Children)
        }
        // runOnIdle waits before the mutation. Observe the recomposed root
        // and its enabled BackHandler before sending the real hardware key.
        compose.onNodeWithText("QA tab: Children").assertExists()
        compose.waitForIdle()
        keyBack()
        compose.waitUntil(8_000) { roots.get() == 1 }
        compose.runOnIdle {
            assertEquals(WorkspacePage.Tabs, navigation.page)
            assertEquals(SchoolTab.Home, navigation.tab)
            assertEquals(3, commits.get())
            assertEquals(1, guards.get())
            assertEquals(1, roots.get())
            Log.i("NativeV3G1", "complete|progress=${progressCount.get()}|cancel=${cancellations.get()}|commits=${commits.get()}|guards=${guards.get()}|roots=${roots.get()}")
        }
    }
}
