package de.madrasty.app.school

import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import android.view.KeyEvent
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertWidthIsAtLeast
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.unit.dp
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolPartition
import de.madrasty.app.ui.SchoolShell
import de.madrasty.app.ui.SchoolTab
import de.madrasty.app.ui.SchoolTheme
import de.madrasty.app.ui.ScopeOption
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

class NativePolishShellTest {
    @get:Rule val compose = createComposeRule()

    @Test
    fun guardianScopeRowsFillTheSheetAndBackDismissesItBeforeLeavingChildren() {
        compose.setContent {
            var tab by remember { mutableStateOf(SchoolTab.Children) }
            val options = listOf(ScopeOption("one", "QA Child One"), ScopeOption("two", "QA Child Two"))
            var selected by remember { mutableStateOf(options.first()) }
            InterfaceLanguageProvider("de", {}) {
                SchoolTheme(darkMode = false) {
                    SchoolShell(
                        actor = SchoolPartition("qa", "shell", Persona.Guardian),
                        selected = tab,
                        changeTab = { tab = it },
                        selectedScope = selected,
                        choices = options,
                        selectScope = { id -> selected = options.first { it.id == id } },
                    ) { Text("QA ${it.name}") }
                }
            }
        }

        compose.onNodeWithText("Kinder").assertHeightIsAtLeast(48.dp)
        capture("children")
        val trigger = compose.onNodeWithText("Auswahl ändern")
        trigger.performClick()
        val secondOption = compose.onNodeWithText("QA Child Two", substring = true)
        secondOption.assertIsDisplayed()
        capture("scope-sheet")

        InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
        secondOption.assertDoesNotExist()
        compose.onNodeWithText("QA Children").assertIsDisplayed()
        trigger.performClick()
        secondOption.assertHeightIsAtLeast(48.dp)
        secondOption.assertWidthIsAtLeast(240.dp)
        compose.onNodeWithText("Auswählen").assertIsDisplayed()
        compose.onNodeWithText("Schließen").assertIsDisplayed()
        secondOption.performClick()
        secondOption.assertIsDisplayed()
        compose.onNodeWithText("QA Child One", substring = true).assertDoesNotExist()
    }

    private fun capture(state: String) {
        val stage = InstrumentationRegistry.getArguments().getString("polishCaptureStage")
        if (stage != "before" && stage != "after") return
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val bitmap = requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver = instrumentation.targetContext.contentResolver
        val image = requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, "$state-$stage.png")
            put(MediaStore.MediaColumns.MIME_TYPE, "image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/madrasty-polish/guardian/android/de/light")
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        }))
        requireNotNull(resolver.openOutputStream(image)).use { assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)) }
        resolver.update(image, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
        bitmap.recycle()
    }
}
