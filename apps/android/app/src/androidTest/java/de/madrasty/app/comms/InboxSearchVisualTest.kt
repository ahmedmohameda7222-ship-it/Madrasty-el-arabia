package de.madrasty.app.comms

import androidx.compose.material3.Surface
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.SchoolTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

class InboxSearchVisualTest {
    @get:Rule val compose=createComposeRule()

    @Test fun inboxClearRetainsLocalizedFieldFocusAndAllowsNewInput(){
        val language=mutableStateOf("de")
        val changes=mutableListOf<String>()
        compose.setContent {
            var value by remember{mutableStateOf("")}
            InterfaceLanguageProvider(language.value,{}) {
                SchoolTheme(darkMode=false){
                    Surface {
                        InboxSearchField(value){next->value=next;changes.add(next)}
                    }
                }
            }
        }
        val directions=listOf(
            listOf("de","Nachrichten durchsuchen","Suche zurücksetzen","QA Nachricht"),
            listOf("ar","ابحث في الرسائل","مسح البحث","رسالة اختبار"),
        )
        for(labels in directions){
            compose.runOnIdle{language.value=labels[0];changes.clear()}
            val field=compose.onNode(hasSetTextAction(),useUnmergedTree=true)
            val clear=compose.onNodeWithContentDescription(labels[2],useUnmergedTree=true)
            field.assertIsDisplayed().assertHeightIsAtLeast(56.dp)
            compose.onNodeWithText(labels[1],substring=false).assertIsDisplayed()
            clear.assertDoesNotExist()
            field.performClick().performTextInput(labels[3])
            field.assertIsFocused().assertTextContains(labels[3],substring=false)
            clear.assertIsDisplayed().assertIsEnabled().assertHeightIsAtLeast(48.dp).assertWidthIsAtLeast(48.dp)
            clear.performTouchInput{click()}
            clear.assertDoesNotExist()
            field.assertIsFocused()
            compose.runOnIdle{
                assertEquals("",changes.last())
                assertEquals(1,changes.count{it.isEmpty()})
            }
            field.performTextInput("QA2")
            field.assertIsFocused().assertTextContains("QA2",substring=false)
            clear.performTouchInput{click()}
            clear.assertDoesNotExist()
        }
    }
}
