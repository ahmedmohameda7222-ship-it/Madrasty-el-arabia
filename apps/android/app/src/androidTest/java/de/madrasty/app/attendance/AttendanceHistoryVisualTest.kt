package de.madrasty.app.attendance

import androidx.activity.ComponentActivity
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertWidthIsAtLeast
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.performSemanticsAction
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.ui.saveVisualEvidence
import org.junit.Assert.assertEquals
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModelProvider
import de.madrasty.app.R
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.SchoolTheme
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

class AttendanceHistoryVisualTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    @Test
    fun historyTitleIsAnAccessibleHeadingAndBackRemainsReachable() {
        val activity = compose.activity
        val model = ViewModelProvider(activity)[IdentityViewModel::class.java]
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        InstrumentationRegistry.getArguments().getString("visualPolishFontScale")?.toFloat()?.let { expected ->
            assertEquals(expected, activity.resources.configuration.fontScale, 0.05f)
        }
        var closed = false

        compose.setContent {
            SchoolTheme(darkMode = true) {
                AttendanceHistoryScreen(
                    model = model,
                    initialChild = null,
                    classId = null,
                    initialRow = null,
                    openExcuse = { _, _ -> },
                    openThread = {},
                    close = { closed = true },
                )
            }
        }

        compose.onNodeWithText(activity.getString(R.string.history_title))
            .assert(SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading))
        val back = compose.onNode(hasText(activity.getString(R.string.back)) and hasClickAction())
        compose.waitForIdle()
        val bounds = back.fetchSemanticsNode().boundsInRoot
        val root = compose.onRoot().fetchSemanticsNode().boundsInRoot
        fun capture(name: String) {
            instrumentation.waitForIdleSync()
            val bitmap = requireNotNull(instrumentation.uiAutomation.takeScreenshot())
            try {
                saveVisualEvidence(activity, bitmap, name, "after", "madrasty-attendance-history-qa")
            } finally { bitmap.recycle() }
        }
        capture("attendance-history-before-click.png")
        println("P06 attendance back initial geometry: font=${activity.resources.configuration.fontScale}, back=$bounds, root=$root")
        back.assertIsDisplayed().assertHeightIsAtLeast(48.dp).assertWidthIsAtLeast(48.dp)
        back.performClick()
        val pointerClosed = compose.runOnIdle { closed }
        if (!pointerClosed) {
            capture("attendance-history-pointer-failure.png")
            // Diagnostic only: a semantic click must never make the pointer assertion pass.
            back.performSemanticsAction(SemanticsActions.OnClick)
            val semanticClosed = compose.runOnIdle { closed }
            assertTrue("Actual pointer click failed: font=${activity.resources.configuration.fontScale}, back=$bounds, root=$root, semanticClosed=$semanticClosed", pointerClosed)
        }
        compose.runOnIdle { assertTrue(closed) }
    }
}
