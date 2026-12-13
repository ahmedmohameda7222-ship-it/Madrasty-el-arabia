package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.material3.Surface
import androidx.compose.ui.semantics.Role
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
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeAdminCredentialSecurityTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(stage:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        compose.waitUntil(8_000){
            val root=instrumentation.uiAutomation.rootInActiveWindow
            try{root?.packageName?.toString()==context.packageName}finally{root?.recycle()}
        }
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"admin-de-credential-security-"+stage+".png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT0609_nativeAdminUsesActualPasswordLoginAndSecurityWithoutMfa(){
        val width=context.resources.configuration.screenWidthDp
        assertTrue(width in setOf(320,390))
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val address=fixture.getJSONObject("emails").getString("admin")
        assertTrue(address.matches(Regex("qa-[a-f0-9]{32}\\.admin@madrasty\\.invalid")))
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun label(value:String)=hasText(value,substring=false)
        fun input(value:String)=label(value) and hasSetTextAction()
        val button=SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button)
        val protected=SemanticsMatcher.keyIsDefined(SemanticsProperties.Password)
        fun exact(m:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(m).fetchSemanticsNodes().size==1}
            return compose.onNode(m)
        }
        fun shown(m:SemanticsMatcher,scroll:Boolean=true):SemanticsNodeInteraction{
            val node=exact(m)
            if(scroll&&!node.isDisplayed())node.performScrollTo()
            return node.assertIsDisplayed()
        }
        fun tap(m:SemanticsMatcher,scroll:Boolean=true)=shown(m,scroll).assertIsEnabled().performTouchInput{click()}
        fun assertNoSecondFactor(){
            for(term in listOf("Authenticator","QR-Code","Passkey","Einmalcode","Wiederherstellungscode","2FA","Multi-Faktor","MFA")){
                compose.onAllNodes(hasText(term,substring=true,ignoreCase=true) or hasContentDescription(term,substring=true,ignoreCase=true))
                    .assertCountEquals(0)
            }
        }
        fun allInputsBlank(expected:Int){
            val inputs=compose.onAllNodes(hasSetTextAction()).fetchSemanticsNodes()
            assertEquals(expected,inputs.size)
            assertTrue(inputs.all{it.config[SemanticsProperties.EditableText].text.isEmpty()})
        }
        var stage="identity-content"
        try{
            compose.setContent{
                InterfaceLanguageProvider("de",{}){
                    SchoolTheme(darkMode=false){Surface{IdentityScreen(model,null){}}}
                }
            }
            compose.waitUntil(30_000){!model.pending}
            stage="signed-out-session"
            assertNull(model.session)
            val submit=label("Anmelden") and button
            stage="email-field"
            shown(input("E-Mail-Adresse"))
            stage="protected-password-field"
            shown(input("Passwort") and protected)
            stage="empty-submit-inert"
            shown(submit).assertIsNotEnabled()
            stage="signed-out-no-second-factor"
            assertNoSecondFactor()
            stage="login-fields-blank"
            allInputsBlank(2)
            stage="empty-login-capture"
            capture("empty-login")
            // No dumps/screenshot while credentials are in the live fields.
            // Compare only public state and perform the actual visible action.
            stage="credentials-and-real-submit"
            shown(input("E-Mail-Adresse")).performTextReplacement(address)
            shown(input("Passwort") and protected).performTextReplacement(fixture.getString("password"))
            tap(submit)
            stage="signed-admin-session"
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            val session=requireNotNull(model.session)
            assertNull(model.failure)
            assertEquals(Persona.Admin,session.actor.persona)
            assertEquals("aal1",session.assurance)
            compose.onAllNodes(input("Passwort")).assertCountEquals(0)
            assertNoSecondFactor()
            stage="account-menu"
            tap(hasTestTag("workspace-account-menu"),scroll=false)
            stage="settings-menu"
            tap(hasTestTag("workspace-settings-open") and hasAnyAncestor(isPopup()),scroll=false)
            stage="security-entry"
            tap(label("Kontosicherheit") and hasClickAction())
            stage="security-fields"
            shown(label("Kontosicherheit"),scroll=false)
            shown(input("Neue E-Mail-Adresse"))
            compose.onAllNodes(input("Aktuelles Passwort") and protected).assertCountEquals(2)
            shown(input("Neues Passwort") and protected)
            shown(input("Neues Passwort bestätigen") and protected)
            shown(label("Passwort ändern") and button).assertIsNotEnabled()
            assertNoSecondFactor()
            stage="security-fields-blank"
            allInputsBlank(5)
            stage="empty-security-capture"
            capture("empty-security")
            stage="return-settings"
            tap(label("Zurück") and hasClickAction(),scroll=false)
            shown(label("Kontosicherheit") and hasClickAction())
            assertEquals(session.actor,model.session?.actor)
            assertEquals("aal1",model.session?.assurance)
        }catch(failure:Throwable){
            val line=failure.stackTrace.firstOrNull{it.className.startsWith(NativeAdminCredentialSecurityTest::class.java.name)}?.lineNumber?:-1
            android.util.Log.e("MadrastyNativeQA","Native credential UI stage=$stage sourceLine=$line type=${failure.javaClass.simpleName}")
            throw failure
        }finally{instrumentation.runOnMainSync{store.clear()}}
    }
}
