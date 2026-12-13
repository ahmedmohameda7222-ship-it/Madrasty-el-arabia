package de.madrasty.app.qa

import android.app.Application
import android.os.ParcelFileDescriptor
import android.os.SystemClock
import android.text.InputType
import android.view.WindowInsets
import android.view.inspector.WindowInspector
import androidx.compose.material3.Surface
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.espresso.Espresso
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.SchoolNavigation
import de.madrasty.app.identity.SchoolWorkspace
import de.madrasty.app.identity.WorkspacePage
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTheme
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeStaffFieldPurposeTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext
    private data class Editor(val seq:Long,val timestamp:Long,val type:Int)
    private data class Probe(val label:String,val policy:Int,val actual:Int)

    // The pinned API 35 IMMS expresses the platform-bound EditorInfo of the
    // real client in StartInputHistory. Critical dump excludes remote clients.
    // No contents, raw dump, app account, window ID or credentials are output.
    private fun currentEditor():Editor? {
        val fd=instrumentation.uiAutomation.executeShellCommand("dumpsys -t 2 input_method --dump-priority CRITICAL")
        val bytes=ParcelFileDescriptor.AutoCloseInputStream(fd).use{it.readNBytes(192*1024+1)}
        check(bytes.size<=192*1024){"Input method observation exceeded its bound"}
        val text=bytes.toString(Charsets.UTF_8)
        val start="mStartInputHistory:"
        val end="mSoftInputShowHideHistory:"
        if(text.indexOf(start)<0||text.indexOf(end)<=text.indexOf(start))return null
        val bounded=text.substringAfter(start).substringBefore(end)
        val found=Regex("(?m)^\\s*StartInput #(\\d+):\\s*$").findAll(bounded).toList()
        val last=found.lastOrNull()?:return null
        val row=bounded.substring(last.range.last+1)
        val owner=Regex("(?m)^\\s*targetWin=[^\\r\\n]+?\\[([a-zA-Z0-9._]+)]\\s+targetUserId=").find(row)?.groupValues?.get(1)
        if(owner!=context.packageName)return null
        val t=Regex("\\(timestamp=(\\d+)\\)").find(row)?.groupValues?.get(1)?.toLongOrNull()?:return null
        val type=Regex("(?m)^\\s*inputType=0x([0-9a-fA-F]+)\\s+imeOptions=").find(row)?.groupValues?.get(1)?.toIntOrNull(16)?:return null
        return Editor(last.groupValues[1].toLong(),t,type)
    }
    private fun ownWindowIme():Boolean? {
        var value:Boolean?=null
        instrumentation.runOnMainSync{
            val focus=WindowInspector.getGlobalWindowViews().filter{it.isAttachedToWindow&&it.hasWindowFocus()}
            if(focus.size==1)value=focus.single().rootWindowInsets?.isVisible(WindowInsets.Type.ime())
        }
        return value
    }

    @Test fun uiT0609_nativeStaffEditorPublishesActualFieldPurposeAndKeepsInvalidDraft(){
        val width=context.resources.configuration.screenWidthDp
        assertTrue(width in setOf(320,390))
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("admin")
        assertTrue(email.matches(Regex("qa-[a-f0-9]{32}\\.admin@madrasty\\.invalid")))
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun authority():Map<String,String> =runBlocking(Dispatchers.Main.immediate){
            val list=JSONObject(model.schoolRequest("/school/staff?limit=100")).getJSONArray("data")
            (0 until list.length()).associate{val s=list.getJSONObject(it);s.getString("id") to s.toString()}
        }
        fun exact(m:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(m).fetchSemanticsNodes().size==1}
            return compose.onNode(m)
        }
        fun button(label:String)=hasText(label,substring=false) and hasClickAction()
        fun field(label:String)=hasText(label,substring=false) and hasSetTextAction()
        fun show(node:SemanticsNodeInteraction):SemanticsNodeInteraction{
            if(!node.isDisplayed())node.performScrollTo()
            return node.assertIsDisplayed()
        }
        fun tap(node:SemanticsNodeInteraction)=show(node).assertIsEnabled().performTouchInput{click()}
        fun edit(label:String,value:String)=show(exact(field(label))).performTextReplacement(value)
        fun textOf(label:String)=exact(field(label)).fetchSemanticsNode().config[SemanticsProperties.EditableText].text
        fun observe(label:String,condition:Int,name:String):Probe{
            val node=show(exact(field(label)))
            val previous=currentEditor()?.seq?:-1L
            val tapTime=SystemClock.uptimeMillis()
            tap(node)
            node.assertIsFocused()
            var result:Editor?=null
            val deadline=tapTime+7_000
            while(SystemClock.uptimeMillis()<deadline&&result==null){
                if(ownWindowIme()==true&&compose.onAllNodes(field(label) and isFocused()).fetchSemanticsNodes().size==1){
                    result=currentEditor()?.takeIf{it.seq>previous&&it.timestamp>=tapTime&&it.timestamp<=SystemClock.uptimeMillis()}
                }
                if(result==null)SystemClock.sleep(120)
            }
            val actual=requireNotNull(result){"Unverified real staff field IME connection for ${name}; focusedIme=${ownWindowIme()}"}
            node.assertIsFocused()
            assertTrue(ownWindowIme()==true)
            return Probe(name,condition,actual.type and (InputType.TYPE_MASK_CLASS or InputType.TYPE_MASK_VARIATION))
        }
        try{
            compose.setContent{
                InterfaceLanguageProvider("de",{}){
                    SchoolTheme(darkMode=false){Surface{model.session?.takeIf{it.actor.persona==Persona.Admin}?.let{SchoolWorkspace(model,it,nav)}}}
                }
            }
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            val before=authority()
            assertTrue(before.isNotEmpty())
            tap(exact(button("Admin") and isEnabled() and !hasTestTag("workspace-role-switch")))
            tap(exact(button("Lehrkräfte und Verwaltung")))
            compose.waitUntil(25_000){nav.page==WorkspacePage.Assignments()}
            val add=button("Lehrkraft hinzufügen")
            exact(hasText("Mitarbeitende",substring=false)).assertIsSelected()
            tap(exact(add))

            val name="QA Native Staff Input"
            val invalidEmail="not-an-email"
            val phone="+491700000071"
            val syntheticPassword="NotAnActualCredential7!"
            val wrongConfirmation="DifferentUnsubmittedOnly9!"
            val unique="qa-staff-input-"+UUID.randomUUID().toString().take(8)+"@madrasty.invalid"
            val nameLabel="Dienstlicher Name"
            val emailLabel="Dienstliche E-Mail"
            val phoneLabel="Diensttelefon"
            val submit=compose.onNodeWithTag("staff-create-submit")
            edit(nameLabel,name)
            val probes=mutableListOf<Probe>()
            probes+=observe(emailLabel,InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS,"email")
            edit(emailLabel,invalidEmail)
            probes+=observe(phoneLabel,InputType.TYPE_CLASS_PHONE,"phone")
            edit(phoneLabel,phone)
            probes+=observe("Passwort",InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD,"password")
            edit("Passwort",syntheticPassword)
            edit("Neues Passwort bestätigen",syntheticPassword)
            if(ownWindowIme()==true){
                Espresso.pressBack()
                compose.waitUntil(8_000){ownWindowIme()==false}
            }
            show(submit).assertIsNotEnabled().performTouchInput{click()}
            assertEquals(name,textOf(nameLabel))
            assertEquals(invalidEmail,textOf(emailLabel))
            assertEquals(phone,textOf(phoneLabel))
            show(submit).assertIsNotEnabled()
            edit("Neues Passwort bestätigen",wrongConfirmation)
            edit(emailLabel,unique)
            if(ownWindowIme()==true){
                Espresso.pressBack()
                compose.waitUntil(8_000){ownWindowIme()==false}
            }
            show(submit).assertIsNotEnabled().performTouchInput{click()}
            assertEquals(name,textOf(nameLabel))
            assertEquals(unique,textOf(emailLabel))
            assertEquals(phone,textOf(phoneLabel))
            show(submit).assertIsNotEnabled()
            tap(exact(button("Abbrechen")))
            compose.waitUntil(20_000){compose.onAllNodesWithTag("staff-create-submit").fetchSemanticsNodes().isEmpty()}
            show(exact(add))
            assertEquals(WorkspacePage.Assignments(),nav.page)
            assertEquals(actor,model.session?.actor)
            assertTrue("Validation and explicit Cancel changed the authorized original Staff rows",before==authority())

            // Report all actual fields even when the first known wrong keyboard
            // is red; source/validation/provider checks have already happened.
            val measured=probes.map{it.actual}
            val expected=probes.map{it.policy}
            val report="Staff field purpose ${width}dp "+probes.joinToString(" "){
                "${it.label}=${it.actual.toString(16)}(want=${it.policy.toString(16)})"
            }+" invalidEmailAndConfirmationRetained=true"
            if(expected==measured)android.util.Log.i("MadrastyNativeQA",report)
            else android.util.Log.e("MadrastyNativeQA",report)
            assertEquals("Focused API35 EditorInfo class/variation",expected,measured)
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending&&model.session==null}
            }
            compose.waitForIdle()
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
