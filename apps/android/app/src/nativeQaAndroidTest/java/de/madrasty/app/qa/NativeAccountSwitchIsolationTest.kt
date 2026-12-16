package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import android.view.WindowInsets
import android.view.inspector.WindowInspector
import androidx.compose.material3.Surface
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.identity.IdentityScreen
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeAccountSwitchIsolationTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(stage:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"guardian-de-distinct-account-$stage.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT0407_nativeDistinctGuardianSwitchDoesNotRestorePreviousPrivateScope(){
        val args=InstrumentationRegistry.getArguments()
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",args.getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val ids=fixture.getJSONObject("ids")
        val emails=fixture.getJSONObject("emails")
        val password=fixture.getString("password")
        val firstMail=emails.getString("guardian-de")
        val nextMail=emails.getString("guardian-other")
        check(firstMail.matches(Regex("qa-[a-f0-9]{32}\\.guardian-de@madrasty\\.invalid")))
        check(nextMail.matches(Regex("qa-[a-f0-9]{32}\\.guardian-other@madrasty\\.invalid")))
        val stores=mutableListOf<ViewModelStore>()
        fun newOwner():IdentityViewModel{
            val store=ViewModelStore().also{stores.add(it)}
            lateinit var model:IdentityViewModel
            instrumentation.runOnMainSync{
                val app=context.applicationContext as Application
                model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
            }
            return model
        }
        val owner=mutableStateOf(newOwner())
        fun rebootstrap(){
            // Create a fresh repository through the app ViewModel. The real
            // IdentityScreen restore path is the storage oracle; no file,
            // SharedPreferences, secure record or token is opened by the test.
            val fresh=newOwner()
            compose.runOnIdle{owner.value=fresh}
            compose.waitUntil(45_000){!fresh.pending}
        }
        fun exact(matcher:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(25_000){compose.onAllNodes(matcher).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher)
        }
        fun tap(node:SemanticsNodeInteraction){
            if(!node.isDisplayed())node.performScrollTo()
            node.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
        }
        fun tag(name:String)=exact(hasTestTag(name))
        fun button(label:String)=hasText(label,substring=false) and hasClickAction()
        val emailField=hasSetTextAction() and hasText("E-Mail-Adresse",substring=false)
        val passwordField=hasSetTextAction() and hasText("Passwort",substring=false)
        val oldDenied=mutableListOf<String>()
        var samples=0
        fun noOldScopeSample(){
            // Read only app semantics for synthetic markers. Do not retain
            // screen trees or report text/IDs in test errors.
            for(marker in oldDenied){
                val exposed=compose.onAllNodesWithText(marker,substring=true,useUnmergedTree=true)
                    .fetchSemanticsNodes().any{it.boundsInRoot.width>0f&&it.boundsInRoot.height>0f}
                assertFalse("Previous private marker is visible after the account boundary",exposed)
            }
            samples++
        }
        fun sampleWhile(done:()->Boolean){
            val min=samples+15
            compose.waitUntil(45_000){
                noOldScopeSample()
                done()&&samples>=min
            }
        }
        fun hideIme(){
            if(android.os.Build.VERSION.SDK_INT<30)return
            compose.waitUntil(15_000){
                var ready=false
                instrumentation.runOnMainSync{
                    val windows=WindowInspector.getGlobalWindowViews().filter{it.hasWindowFocus()&&it.rootWindowInsets!=null}
                    ready=windows.isNotEmpty()&&windows.none{it.rootWindowInsets?.isVisible(WindowInsets.Type.ime())==true}
                    if(!ready)windows.forEach{it.windowInsetsController?.hide(WindowInsets.Type.ime())}
                }
                ready
            }
        }
        fun enter(mail:String){
            val email=exact(emailField)
            tap(email)
            email.performTextReplacement(mail)
            val secret=exact(passwordField)
            tap(secret)
            secret.performTextReplacement(password)
            hideIme()
            tap(exact(button("Anmelden") and isEnabled()))
        }
        fun children():Map<String,String>{
            val result=runBlocking(Dispatchers.Main.immediate){
                JSONObject(owner.value.schoolRequest("/me/children?limit=100")).getJSONArray("data")
            }
            return (0 until result.length()).map(result::getJSONObject).associate{it.getString("id") to it.getString("displayName")}
        }
        fun selectChildren(){
            val link=exact(button("Kinder") and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected))
            tap(link)
            link.assertIsSelected()
        }
        fun visible(name:String)=compose.onAllNodesWithText(name,substring=true,useUnmergedTree=true)
            .fetchSemanticsNodes().any{it.boundsInRoot.width>0f&&it.boundsInRoot.height>0f}
        fun logout(){
            tap(tag("workspace-account-menu"))
            tap(tag("workspace-settings-open"))
            tap(tag("settings-sign-out"))
            tap(tag("settings-sign-out-confirm").assertTextContains("Abmelden",substring=false))
        }
        try{
            compose.setContent{
                val model=owner.value
                key(model){
                    InterfaceLanguageProvider("de",{}){
                        SchoolTheme(darkMode=false){Surface{IdentityScreen(model,callback=null,consumed={})}}
                    }
                }
            }
            compose.waitUntil(45_000){!owner.value.pending}
            assertNull(owner.value.session)
            enter(firstMail)
            compose.waitUntil(45_000){!owner.value.pending&&owner.value.session!=null}
            val first=requireNotNull(owner.value.session).actor
            assertEquals(Persona.Guardian,first.persona)
            val before=children()
            assertTrue(before.keys==setOf(ids.getString("ahmed")))
            val firstName=before.values.single()
            assertTrue(firstName.isNotBlank())
            oldDenied.add(firstName)
            selectChildren()
            compose.waitUntil(20_000){visible(firstName)}
            capture("first")
            logout()
            // The authorized previous layout may exist until sign-out is
            // accepted. Begin checking immediately after the app clears A.
            compose.waitUntil(45_000){owner.value.session==null}
            sampleWhile{!owner.value.pending}
            assertNull(owner.value.failure)
            rebootstrap()
            assertNull("A must not restore from the app's local session store",owner.value.session)
            val signedOutEmail=exact(emailField).assertIsDisplayed().fetchSemanticsNode()
            assertTrue("Previous sign-in address is absent from the freshly restored form",
                signedOutEmail.config[SemanticsProperties.EditableText].text.isEmpty())
            sampleWhile{true}
            capture("signed-out")

            enter(nextMail)
            sampleWhile{!owner.value.pending&&owner.value.session!=null}
            val second=requireNotNull(owner.value.session).actor
            assertEquals(Persona.Guardian,second.persona)
            assertTrue(first.accountId!=second.accountId)
            val after=children()
            assertTrue(ids.getString("other") in after.keys)
            assertTrue(before.keys.intersect(after.keys).isEmpty())
            selectChildren()
            sampleWhile{after.values.any(::visible)}
            capture("second")

            rebootstrap()
            sampleWhile{owner.value.session!=null}
            val restored=requireNotNull(owner.value.session).actor
            assertTrue(restored.accountId==second.accountId)
            assertTrue(children().keys==after.keys)
            selectChildren()
            sampleWhile{after.values.any(::visible)}
            assertTrue(samples>=90)
            capture("restored-second")
            logout()
            compose.waitUntil(45_000){!owner.value.pending&&owner.value.session==null}
        }finally{
            if(owner.value.session!=null){
                instrumentation.runOnMainSync{owner.value.signOut(false)}
                compose.waitUntil(45_000){!owner.value.pending}
            }
            instrumentation.runOnMainSync{stores.forEach{it.clear()}}
        }
    }
}
