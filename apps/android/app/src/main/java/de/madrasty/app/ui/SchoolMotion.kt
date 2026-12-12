package de.madrasty.app.ui

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.FiniteAnimationSpec
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween

/** Frozen D09 targets. Material still owns built-in ripple and accessibility settings. */
internal enum class SchoolMotion(val milliseconds: Int) {
    Selection(180), Content(220), Disclosure(240), Push(320), Pop(280),
    SheetOpen(320), SheetClose(240), SafeFade(150), Settle(250), NearEndpoint(180),
}

internal fun <T> SchoolMotion.spec(reducedMotion: Boolean): FiniteAnimationSpec<T> =
    if (reducedMotion) snap() else tween(milliseconds, easing = CubicBezierEasing(.2f, 0f, 0f, 1f))

internal fun releaseSchoolDrag(deltaPx: Float, targetPx: Float, minFlingPx: Float, velocityPx: Float, flingPx: Float): Boolean =
    kotlin.math.abs(deltaPx) >= targetPx ||
        (kotlin.math.abs(deltaPx) >= minFlingPx && kotlin.math.abs(velocityPx) >= flingPx &&
            (deltaPx > 0) == (velocityPx > 0))

internal fun schoolInboxReveal(distancePx: Float, actionWidthPx: Float, extraCapPx: Float): Float {
    val distance = distancePx.coerceAtLeast(0f)
    return distance.coerceAtMost(actionWidthPx) + ((distance - actionWidthPx).coerceAtLeast(0f) * .2f).coerceAtMost(extraCapPx)
}
