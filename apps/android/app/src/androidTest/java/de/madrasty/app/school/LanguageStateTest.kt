package de.madrasty.app.school

import android.app.Application
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.R
import de.madrasty.app.attendance.AttendanceConfirmationDialog
import de.madrasty.app.identity.AccountActions
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.SchoolSession
import de.madrasty.app.ui.InterfaceSettingsAction
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolPartition
import de.madrasty.app.ui.SchoolTheme
import org.junit.Rule
import org.junit.Test

class LanguageStateTest {
    @get:Rule val compose=createComposeRule()

    @Test
    fun attendanceConfirmationUsesInterfaceLanguageAndPreservesCancelAndConfirm(){
        var confirmed=0
        var dismissed=0
        val language=mutableStateOf("de")
        val approval=mutableStateOf(false)
        val busy=mutableStateOf(false)
        compose.setContent {
            InterfaceLanguageProvider(language.value,{language.value=it}){
                SchoolTheme(darkMode=false){
                    AttendanceConfirmationDialog(approval.value,busy.value,{dismissed++},{confirmed++})
                }
            }
        }
        fun action(label:String)=compose.onNode(hasText(label,substring=false) and hasClickAction() and hasAnyAncestor(isDialog()))
        action("Sammelerfassung bestätigen").assertIsDisplayed().assertIsEnabled()
        action("Abbrechen").performClick()
        compose.runOnIdle{org.junit.Assert.assertEquals(1,dismissed);org.junit.Assert.assertEquals(0,confirmed);approval.value=true}
        action("Endgültige Anwesenheit bestätigen").performClick()
        compose.runOnIdle{org.junit.Assert.assertEquals(1,confirmed);language.value="ar";approval.value=false}
        action("تأكيد التسجيل الجماعي").assertIsDisplayed().assertIsEnabled()
        compose.runOnIdle{busy.value=true}
        compose.onNode(hasClickAction() and hasAnyAncestor(isDialog()) and hasText("تأكيد التسجيل الجماعي")).assertDoesNotExist()
        compose.runOnIdle{org.junit.Assert.assertEquals(1,confirmed)}
    }

    @Test
    fun notificationSettingsUseTheSelectedLanguageWhileTheSheetIsOpen() {
        compose.setContent {
            var language by remember { mutableStateOf("de") }
            InterfaceLanguageProvider(language, { language = it }, notificationSettings = {
                Text(stringResource(R.string.notices_device))
            }) {
                SchoolTheme(darkMode = false) { Surface { InterfaceSettingsAction() } }
            }
        }

        compose.onNodeWithContentDescription("App-Einstellungen").performClick()
        compose.onNodeWithText("Gerätebenachrichtigungen").assertIsDisplayed()
        compose.onNodeWithText("العربية", substring = false).performClick()
        compose.onNodeWithText("إشعارات الجهاز").assertIsDisplayed()
    }

    @Test
    fun signOutConfirmationUsesTheSelectedGermanInterfaceAndCanBeCancelled() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val app = instrumentation.targetContext.applicationContext as Application
        val store = ViewModelStore()
        lateinit var model: IdentityViewModel
        instrumentation.runOnMainSync {
            model = ViewModelProvider(store, ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
            model.open(null)
        }
        val session = SchoolSession(SchoolPartition("qa", "language", Persona.Guardian), listOf(Persona.Guardian), "aal1", "")
        try {
            compose.setContent {
                InterfaceLanguageProvider("de", {}) {
                    SchoolTheme(darkMode = false) {
                        Surface { Column { AccountActions(model, session) } }
                    }
                }
            }

            compose.waitUntil(5_000) { !model.pending }
            compose.onNodeWithText("Abmelden", substring = false).assertIsEnabled().performClick()
            val message = compose.onNodeWithText("Ungesendete Entwürfe können verloren gehen. Möchten Sie sich abmelden?")
            message.assertIsDisplayed()
            compose.onNodeWithText("Fortfahren").assertIsDisplayed()
            compose.onNodeWithText("Abbrechen").performClick()
            message.assertDoesNotExist()
            compose.onNodeWithText("Von allen Geräten abmelden", substring = false).performClick()
            message.assertIsDisplayed()
        } finally {
            instrumentation.runOnMainSync { store.clear() }
        }
    }

    @Test fun changingLanguagePreservesWizardStepAndEnteredData(){
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val app=instrumentation.targetContext.applicationContext as Application
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]}
        try{
            compose.setContent{
                var language by remember{mutableStateOf("de")}
                InterfaceLanguageProvider(language,{language=it}){
                    SchoolTheme(darkMode=false){
                        Surface{
                            Column(Modifier.fillMaxSize()){
                                InterfaceSettingsAction()
                                Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()).padding(12.dp)){
                                    FamilyWizard(model,false,remember{mutableMapOf<String,Pair<String,String>>()}){error("Do not submit")}
                                }
                            }
                        }
                    }
                }
            }
            compose.onAllNodes(hasSetTextAction()).onFirst().performTextInput("QA Family Draft")
            compose.onNodeWithText("Weiter").performScrollTo().performClick()
            compose.onAllNodes(hasSetTextAction()).onFirst().performScrollTo().performTextInput("QA Parent Draft")
            compose.onNodeWithContentDescription("App-Einstellungen").performClick()
            compose.onNodeWithText("العربية",substring=false).performClick()
            compose.onNodeWithText("العربية",substring=false).assertIsSelected()
            compose.onNodeWithText("إغلاق",substring=false).performScrollTo().performClick()
            compose.onNodeWithText("أولياء الأمور · 2/5").performScrollTo().assertIsDisplayed()
            compose.onAllNodes(hasSetTextAction()).onFirst().assertTextContains("QA Parent Draft")
            compose.onNodeWithContentDescription("إعدادات التطبيق").performClick()
            compose.onNodeWithText("Deutsch",substring=false).performClick()
            compose.onNodeWithText("Deutsch",substring=false).assertIsSelected()
            compose.onNodeWithText("Schließen",substring=false).performScrollTo().performClick()
            compose.onNodeWithText("Sorgeberechtigte · 2/5").performScrollTo().assertIsDisplayed()
            compose.onAllNodes(hasSetTextAction()).onFirst().assertTextContains("QA Parent Draft")
            compose.onNodeWithText("Zurück",substring=false).performScrollTo().performClick()
            compose.onAllNodes(hasSetTextAction()).onFirst().assertTextContains("QA Family Draft")
        }finally{instrumentation.runOnMainSync{store.clear()}}
    }
}
