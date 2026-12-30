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
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.R
import de.madrasty.app.attendance.AttendanceConfirmationDialog
import de.madrasty.app.identity.SignOutRows
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.InterfaceSettingsAction
import de.madrasty.app.ui.InterfaceLanguageProvider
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
                    AttendanceConfirmationDialog(approval.value,busy.value,{dismissed++},{
                        confirmed++
                        if(language.value=="ar")busy.value=true
                    })
                }
            }
        }
        fun action(label:String)=compose.onNode(hasText(label,substring=false) and hasClickAction() and hasAnyAncestor(isDialog()))
        action("Sammelerfassung bestätigen").assertIsDisplayed().assertIsEnabled()
        action("Abbrechen").performClick()
        compose.runOnIdle{org.junit.Assert.assertEquals(1,dismissed);org.junit.Assert.assertEquals(0,confirmed);approval.value=true}
        action("Endgültige Anwesenheit bestätigen").performClick()
        compose.runOnIdle{org.junit.Assert.assertEquals(1,confirmed);language.value="ar";approval.value=false}
        val arabicConfirm=action("تأكيد التسجيل الجماعي").assertIsDisplayed().assertIsEnabled()
        val readyBounds=arabicConfirm.fetchSemanticsNode().boundsInRoot
        arabicConfirm.performTouchInput{click()}
        compose.runOnIdle{org.junit.Assert.assertEquals(2,confirmed)}
        val pending=action("تأكيد التسجيل الجماعي").assertIsDisplayed().assertIsNotEnabled()
            .assert(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription,"جارٍ الحفظ"))
        org.junit.Assert.assertEquals("Busy confirmation must keep its full action bounds",readyBounds,pending.fetchSemanticsNode().boundsInRoot)
        pending.performTouchInput{click()}
        action("إلغاء").assertIsDisplayed().assertIsNotEnabled().performTouchInput{click()}
        pending.assertIsDisplayed().assertIsNotEnabled()
        compose.runOnIdle{org.junit.Assert.assertEquals(1,dismissed);org.junit.Assert.assertEquals(2,confirmed)}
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
        try {
            compose.setContent {
                InterfaceLanguageProvider("de", {}) {
                    SchoolTheme(darkMode = false) {
                        Surface { Column { SignOutRows(model) } }
                    }
                }
            }

            compose.waitUntil(5_000) { !model.pending }
            compose.onNodeWithText("Abmelden", substring = false).assertIsEnabled().performClick()
            val message = compose.onNodeWithText("Ungesendete Entwürfe können verloren gehen. Möchten Sie sich abmelden?")
            message.assertIsDisplayed()
            val destructive = compose.onNodeWithTag("settings-sign-out-confirm")
            val cancel = compose.onNodeWithTag("settings-sign-out-cancel")
            destructive.assertIsDisplayed().assertIsEnabled().assertTextContains("Abmelden", substring = false)
            cancel.assertIsDisplayed().assertTextContains("Abbrechen", substring = false).performClick()
            message.assertDoesNotExist()
            destructive.assertDoesNotExist()
            compose.onNodeWithTag("settings-sign-out-all").performClick()
            compose.onNodeWithText("Ungesendete Entwürfe können verloren gehen. Möchten Sie sich von allen Geräten abmelden?").assertIsDisplayed()
            destructive.assertIsDisplayed().assertIsEnabled().assertTextContains("Von allen Geräten abmelden", substring = false)
            cancel.assertIsDisplayed().assertTextContains("Abbrechen", substring = false).performClick()
            destructive.assertDoesNotExist()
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
                                    FamilyWizard(model,false,remember{mutableMapOf<String,Pair<String,String>>()},gate=remember{NativeStudentEditGate()}){error("Do not submit")}
                                }
                            }
                        }
                    }
                }
            }
            val names=compose.onAllNodes(hasSetTextAction() and hasText("Name",substring=false))
            names.assertCountEquals(3)
            names[0].performScrollTo().performTextInput("QA Family Draft")
            names[1].performScrollTo().performTextInput("QA Parent Draft")
            names[2].performScrollTo().performTextInput("QA Child Draft")
            compose.onNodeWithText("Weiter").performScrollTo().performClick()
            compose.onNodeWithText("Verknüpfung · Nicht neu verknüpfen").performScrollTo().performClick()
            compose.onNodeWithText("Bestätigt",substring=false).performClick()
            compose.onNodeWithText("Beziehung · Nicht angegeben").performScrollTo().performClick()
            compose.onNodeWithText("Mutter",substring=false).performClick()
            compose.onNodeWithContentDescription("App-Einstellungen").performClick()
            compose.onNodeWithText("العربية",substring=false).performClick()
            compose.onNodeWithText("العربية",substring=false).assertIsSelected()
            compose.onNodeWithText("إغلاق",substring=false).performScrollTo().performClick()
            compose.onNodeWithText("الروابط والمراجعة · 2 / 2",substring=false).performScrollTo().assertIsDisplayed()
            compose.onNodeWithText("الربط · معتمد",substring=false).performScrollTo().assertIsDisplayed()
            compose.onNodeWithContentDescription("إعدادات التطبيق").performClick()
            compose.onNodeWithText("Deutsch",substring=false).performClick()
            compose.onNodeWithText("Deutsch",substring=false).assertIsSelected()
            compose.onNodeWithText("Schließen",substring=false).performScrollTo().performClick()
            compose.onNodeWithText("Zuordnung und Prüfung · 2 / 2",substring=false).performScrollTo().assertIsDisplayed()
            compose.onNodeWithText("Verknüpfung · Bestätigt",substring=false).performScrollTo().assertIsDisplayed()
            compose.onNodeWithText("Beziehung · Mutter",substring=false).performScrollTo().assertIsDisplayed()
            compose.onNodeWithTag("native-family-wizard-save").performScrollTo().assertIsNotEnabled()
            compose.onNodeWithTag("family-wizard-previous").performScrollTo().performClick()
            names[0].performScrollTo().assertTextContains("QA Family Draft")
            names[1].performScrollTo().assertTextContains("QA Parent Draft")
            names[2].performScrollTo().assertTextContains("QA Child Draft")
        }finally{instrumentation.runOnMainSync{store.clear()}}
    }
}
