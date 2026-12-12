package de.madrasty.app.qa

import android.app.Application
import android.view.KeyEvent
import androidx.compose.material3.Surface
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.R
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.SchoolNavigation
import de.madrasty.app.identity.SchoolWorkspace
import de.madrasty.app.identity.WorkspacePage
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import java.util.Locale

class NativeInvoiceHistoryDisclosureTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    @Test fun uiT0203NativeInvoiceHistoryDisclosureUsesOneRealAction(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("guardian-ar")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.guardian-ar@madrasty\\.invalid")))
        val invoice="/finance/invoices/"+fixture.getJSONObject("finance").getString("invoiceId")
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun authority()=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(invoice)).getJSONObject("data")}
        fun unique(matcher:SemanticsMatcher,unmerged:Boolean=false):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(matcher,useUnmergedTree=unmerged).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher,useUnmergedTree=unmerged)
        }
        val locale=context.createConfigurationContext(android.content.res.Configuration(context.resources.configuration).apply{
            setLocale(Locale.GERMAN)
        })
        val label=locale.getString(R.string.finance_invoice_history)
        val button=hasText(label,substring=false) and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button) and hasClickAction()
        val collapsed=locale.getString(R.string.school_section_collapsed)
        val expanded=locale.getString(R.string.school_section_expanded)
        val line=SemanticsMatcher("exact invoice history amount row"){node->
            if(SemanticsProperties.Text !in node.config)false else node.config[SemanticsProperties.Text].any{
                it.text.replace(Regex("[\\u061c\\u200e\\u200f\\u2066-\\u2069]"),"")=="Rechnung · 45.00 EUR"
            }
        }
        var stage="mount"
        try{
            compose.setContent {
                InterfaceLanguageProvider("de",{}) {
                    SchoolTheme(darkMode=false){Surface{model.session?.let{session->SchoolWorkspace(model,session,nav)}}}
                }
            }
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            val original=authority()
            val student=original.getString("studentId")
            val period=original.getString("period")
            assertEquals(4500L,original.getLong("totalMinor"))
            assertEquals(4500L,original.getLong("balanceMinor"))
            val owner=WorkspacePage.FinanceReport(student,period)
            compose.runOnIdle{nav.open(owner)}
            val states=mutableListOf<Pair<String?,String?>>()
            for(action in listOf("label","center","keyboard")){
                stage="$action-collapsed"
                val row=unique(button).performScrollTo().assertIsDisplayed().assertIsEnabled()
                val base=row.fetchSemanticsNode()
                val closedState=if(SemanticsProperties.StateDescription in base.config)
                    base.config[SemanticsProperties.StateDescription] else null
                val bounds=base.boundsInWindow
                row.assertHeightIsAtLeast(56.dp).assertWidthIsAtLeast(56.dp)
                compose.onAllNodes(line).assertCountEquals(0)
                stage="$action-activation"
                when(action){
                    "label"->{
                        val text=unique(hasText(label,substring=false),unmerged=true).fetchSemanticsNode().boundsInWindow
                        val local=text.center-bounds.topLeft
                        assertTrue(local.x in 0f..bounds.width&&local.y in 0f..bounds.height)
                        row.performTouchInput{click(local)}
                    }
                    "center"->row.performTouchInput{click(center)}
                    "keyboard"->{
                        var tabs=0
                        while(compose.onAllNodes(button and isFocused()).fetchSemanticsNodes().isEmpty()&&tabs<48){
                            instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_TAB)
                            compose.waitForIdle()
                            tabs++
                        }
                        row.assertIsFocused()
                        instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_ENTER)
                    }
                }
                stage="$action-statement"
                val opened=unique(button)
                val body=unique(line)
                if(!body.isDisplayed())body.performScrollTo()
                body.assertIsDisplayed()
                val current=opened.fetchSemanticsNode()
                assertEquals(base.id,current.id)
                val openState=if(SemanticsProperties.StateDescription in current.config)
                    current.config[SemanticsProperties.StateDescription] else null
                states+=closedState to openState
                if(action=="keyboard")opened.assertIsFocused()
                assertEquals(owner,nav.page)
                assertEquals(actor,model.session?.actor)
                stage="$action-reset"
                opened.performScrollTo().assertIsDisplayed().performTouchInput{click()}
                compose.waitUntil(20_000){compose.onAllNodes(line).fetchSemanticsNodes().isEmpty()}
                assertEquals(base.id,unique(button).fetchSemanticsNode().id)
            }
            stage="authority"
            val after=authority()
            assertEquals(original.getInt("revision"),after.getInt("revision"))
            assertEquals(4500L,after.getLong("balanceMinor"))
            stage="disclosure-semantics"
            assertEquals("Each real toggle must expose localized collapsed/expanded state",List(3){collapsed to expanded},states)
        }catch(error:Throwable){
            android.util.Log.e("MadrastyNativeQA","Native invoice history stage="+stage+" failure="+error.javaClass.simpleName)
            throw error
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
