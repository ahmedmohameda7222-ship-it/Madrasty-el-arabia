package de.madrasty.app.qa

import android.Manifest
import android.accessibilityservice.AccessibilityServiceInfo
import android.app.Application
import android.content.ContentValues
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.os.Environment
import android.os.SystemClock
import android.provider.MediaStore
import android.view.accessibility.AccessibilityNodeInfo
import androidx.compose.material3.Surface
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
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

class NativeMicrophonePermissionDenialTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    // Actual system-owned accessible control; do not resolve app lookalikes,
    // inject a callback, grant/revoke permissions or traverse device settings.
    private val controllers=setOf("com.android.permissioncontroller","com.google.android.permissioncontroller")
    private fun findDeny(root:AccessibilityNodeInfo,owner:String):AccessibilityNodeInfo?{
        if(root.packageName?.toString()==owner&&
            controllers.any{root.viewIdResourceName=="$it:id/permission_deny_button"}&&root.isVisibleToUser&&root.isEnabled&&root.isClickable)return root
        return (0 until root.childCount).firstNotNullOfOrNull{index->root.getChild(index)?.let{findDeny(it,owner)}}
    }
    private fun denyControl():AccessibilityNodeInfo?{
        val root=instrumentation.uiAutomation.rootInActiveWindow?:return null
        val owner=root.packageName?.toString()?.takeIf{it in controllers}?:return null
        return findDeny(root,owner)
    }
    private fun capture(stage:String){
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"guardian-de-mic-denial-$stage.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT1109NativeOsDeniesMicrophoneWithoutVoiceDraft(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        // Request resource IDs from this ephemeral instrumentation service;
        // this does not change application or device permission decisions.
        val automation=instrumentation.uiAutomation
        automation.serviceInfo=automation.serviceInfo.apply{
            flags=flags or AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS
        }
        fun ungranted()=assertEquals(PackageManager.PERMISSION_DENIED,context.checkSelfPermission(Manifest.permission.RECORD_AUDIO))
        ungranted()
        assertNull("No pre-existing OS consent prompt",denyControl())
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val chat=fixture.getJSONObject("chat")
        val email=fixture.getJSONObject("emails").getString("guardian-ar")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.guardian-ar@madrasty\\.invalid")))
        val thread=chat.getString("thread").also{check(it.matches(Regex("[a-f0-9-]{36}")))}
        val nav=SchoolNavigation()
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun tap(node:SemanticsNodeInteraction){
            if(!node.isDisplayed())node.performScrollTo()
            node.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
        }
        fun unique(match:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            return compose.onNode(match)
        }
        fun messageIds(query:String)=runBlocking(Dispatchers.Main.immediate){
            val list=JSONObject(model.schoolRequest("/threads/$thread/messages?$query")).getJSONArray("data")
            (0 until list.length()).map{list.getJSONObject(it).getString("id")}.toSet()
        }
        try {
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
            tap(unique(hasText("Kontakt",substring=false) and hasClickAction()))
            tap(unique(hasText(chat.getString("greeting"),substring=true) and hasClickAction()))
            compose.waitUntil(20_000){nav.page==WorkspacePage.Thread(thread)}
            compose.waitUntil(20_000){compose.onAllNodesWithTag("chat-voice-action").fetchSemanticsNodes().size==1}
            val mic=compose.onNodeWithTag("chat-voice-action")
            mic.assertContentDescriptionEquals("Sprachnachricht aufnehmen").assertIsEnabled()
            val oldMessages=messageIds("limit=100")
            assertEquals(2,oldMessages.size)
            assertTrue(messageIds("mediaOnly=true&limit=100").isEmpty())
            ungranted()

            tap(mic)
            val deadline=SystemClock.elapsedRealtime()+10_000
            var deny:AccessibilityNodeInfo?=null
            while(deny==null&&SystemClock.elapsedRealtime()<deadline){
                deny=denyControl()
                if(deny==null)SystemClock.sleep(100)
            }
            assertNotNull("Real system PermissionController Deny was not displayed",deny)
            ungranted()
            capture("system")
            // Re-resolve the current real system window after capture.
            val action=requireNotNull(denyControl())
            assertTrue("Android PermissionController did not activate its Deny button",
                action.performAction(AccessibilityNodeInfo.ACTION_CLICK))
            compose.waitUntil(20_000){
                compose.onAllNodesWithText("Erlaube den Mikrofonzugriff in den Geräteeinstellungen.",substring=false)
                    .fetchSemanticsNodes().size==1
            }
            assertNull("System permission prompt remains open",denyControl())
            ungranted()
            val error=compose.onNodeWithText("Erlaube den Mikrofonzugriff in den Geräteeinstellungen.",substring=false)
            if(!error.isDisplayed())error.performScrollTo()
            error.assertIsDisplayed()
            mic.assertIsDisplayed().assertIsEnabled()
            for(text in listOf("Aufnahme läuft","Aufnahme beenden","Anhang ist sendebereit")){
                compose.onAllNodesWithText(text,substring=true).assertCountEquals(0)
            }
            compose.onAllNodesWithTag("chat-send-action").assertCountEquals(0)
            assertEquals(WorkspacePage.Thread(thread),nav.page)
            assertEquals(actor,model.session?.actor)
            assertEquals(oldMessages,messageIds("limit=100"))
            assertTrue(messageIds("mediaOnly=true&limit=100").isEmpty())
            capture("recovered")
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
