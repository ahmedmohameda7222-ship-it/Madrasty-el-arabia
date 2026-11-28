package de.madrasty.app.attendance

import androidx.activity.ComponentActivity
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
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
        compose.onNode(hasText(activity.getString(R.string.back)) and hasClickAction())
            .assertHeightIsAtLeast(48.dp)
            .performClick()
        compose.runOnIdle { assertTrue(closed) }
    }
}
