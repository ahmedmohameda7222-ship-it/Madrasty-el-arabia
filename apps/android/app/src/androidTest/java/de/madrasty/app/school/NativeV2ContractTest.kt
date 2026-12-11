package de.madrasty.app.school

import android.util.Log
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
}
