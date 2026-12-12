package de.madrasty.app.academics

import androidx.compose.foundation.layout.Column
import androidx.compose.material3.Text
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import de.madrasty.app.school.classLabel
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.SchoolTheme
import org.json.JSONObject
import org.junit.Rule
import org.junit.Test

class AdminClassMonitorSearchTest {
    @get:Rule val compose=createComposeRule()

    @Test fun adminClassMonitorClearsExistingLocalClassFilterAndRetainsFocus(){
        val language=mutableStateOf("de")
        val classes=listOf(
            JSONObject().put("code","QA_A").put("nameDe","Klasse Apfel").put("nameAr","فصل التفاح"),
            JSONObject().put("code","QA_B").put("nameDe","Klasse Beere").put("nameAr","فصل التوت"),
        )
        compose.setContent {
            var query by remember{mutableStateOf("")}
            InterfaceLanguageProvider(language.value,{}) {
                SchoolTheme(darkMode=false){
                    Column {
                        MonitorClassSearch(query){query=it}
                        monitorVisibleClasses(classes,language.value,query).forEach{
                            Text(classLabel(it,language.value))
                        }
                    }
                }
            }
        }
        for((lang,label,clearLabel) in listOf(
            Triple("de","Klasse suchen","Suche zurücksetzen"),
            Triple("ar","ابحث عن فصل","مسح البحث"),
        )){
            compose.runOnIdle{language.value=lang}
            val field=compose.onNode(hasSetTextAction(),useUnmergedTree=true)
            val clear=compose.onNodeWithContentDescription(clearLabel,useUnmergedTree=true)
            val first=compose.onNodeWithText("QA_A",substring=true)
            val second=compose.onNodeWithText("QA_B",substring=true)
            compose.onNodeWithText(label,substring=false).assertIsDisplayed()
            field.assertIsDisplayed().assertHeightIsAtLeast(56.dp)
            first.assertIsDisplayed()
            second.assertIsDisplayed()
            clear.assertDoesNotExist()
            field.performClick().performTextInput(" qa_a ")
            first.assertIsDisplayed()
            second.assertDoesNotExist()
            clear.assertIsDisplayed().assertIsEnabled().assertHeightIsAtLeast(48.dp).assertWidthIsAtLeast(48.dp)
            clear.performTouchInput{click()}
            field.assertIsFocused()
            clear.assertDoesNotExist()
            first.assertIsDisplayed()
            second.assertIsDisplayed()
        }
    }
}
