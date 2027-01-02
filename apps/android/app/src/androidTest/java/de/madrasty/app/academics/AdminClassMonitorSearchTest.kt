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
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.SchoolTheme
import org.json.JSONObject
import org.junit.Rule
import org.junit.Test

/** The old duplicate Monitor search component was owner-retired. This is a new,
 * explicitly component-only witness of the class row used by canonical Klassen. */
class AdminClassMonitorSearchTest {
    @get:Rule val compose=createComposeRule()
    @Test fun actualCanonicalClassRowOpensExactIdentity(){
        val language=mutableStateOf("de")
        val classes=listOf(
            JSONObject().put("id","a").put("code","QA_A").put("nameDe","Klasse Apfel").put("nameAr","فصل التفاح"),
            JSONObject().put("id","b").put("code","QA_B").put("nameDe","Klasse Beere").put("nameAr","فصل التوت"),
        )
        compose.setContent {
            var selected by remember{mutableStateOf("")}
            InterfaceLanguageProvider(language.value,{}) {
                SchoolTheme(darkMode=false){Column{
                    classes.forEach{item->
                        PolishRow(title=classLabel(item,language.value),selected=selected==item.getString("id")){
                            selected=item.getString("id")
                        }
                    }
                    Text("selected:"+selected)
                }}
            }
        }
        for(lang in listOf("de","ar")){
            compose.runOnIdle{language.value=lang}
            val first=compose.onNode(hasText("QA_A",substring=true) and hasClickAction())
            val second=compose.onNode(hasText("QA_B",substring=true) and hasClickAction())
            first.assertIsDisplayed().assertHeightIsAtLeast(48.dp).performTouchInput{click()}
            compose.onNodeWithText("selected:a").assertIsDisplayed()
            first.assertIsSelected();second.assertIsNotSelected()
            second.assertIsDisplayed().assertHeightIsAtLeast(48.dp).performTouchInput{click()}
            compose.onNodeWithText("selected:b").assertIsDisplayed()
            second.assertIsSelected();first.assertIsNotSelected()
        }
    }
}
