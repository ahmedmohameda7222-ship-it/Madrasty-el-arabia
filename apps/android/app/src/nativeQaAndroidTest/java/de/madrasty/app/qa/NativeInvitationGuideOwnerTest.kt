package de.madrasty.app.qa

import android.content.ContentValues
import android.content.Intent
import android.graphics.Bitmap
import android.net.Uri
import android.os.Environment
import android.provider.MediaStore
import android.view.WindowInsets
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.MainActivity
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.Persona
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

/** Actual installed MainActivity with explicit local HTTPS intents. This does
 * not assert external domain association or email delivery. */
class NativeInvitationGuideOwnerTest {
    @get:Rule val compose=createAndroidComposeRule<MainActivity>()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext
    private val scenario get()=compose.activityRule.scenario
    private fun model():IdentityViewModel{
        val owner=AtomicReference<IdentityViewModel>();scenario.onActivity{owner.set(ViewModelProvider(it)[IdentityViewModel::class.java])};return requireNotNull(owner.get())
    }
    private fun text(label:String)=hasText(label,substring=false)
    private fun button(label:String)=text(label) and hasClickAction()
    private fun shown(match:SemanticsMatcher):SemanticsNodeInteraction{
        compose.waitUntil(25_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
        val node=compose.onNode(match);if(!node.isDisplayed())node.performScrollTo();return node.assertIsDisplayed()
    }
    private fun touch(match:SemanticsMatcher){shown(match and hasClickAction()).assertIsEnabled().performTouchInput{click()}}
    private fun fill(label:String,value:String){shown(text(label) and hasSetTextAction()).assertIsEnabled().performTextReplacement(value)}
    private fun hideIme(){
        scenario.onActivity{it.window.insetsController?.hide(WindowInsets.Type.ime())}
        compose.waitUntil(10_000){var hidden=false;scenario.onActivity{a->hidden=a.window.decorView.rootWindowInsets?.isVisible(WindowInsets.Type.ime())==false};hidden}
    }
    private fun openInvite(token:String){
        // Do not shell/echo the token, and never write it to evidence or saved state.
        val uri=Uri.parse(BuildConfig.API_ORIGIN+"/de/invite").buildUpon().encodedFragment("token="+Uri.encode(token)).build()
        scenario.onActivity{activity->activity.startActivity(Intent(Intent.ACTION_VIEW,uri,activity,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP))}
        shown(text("Einladung zu Madrasty El Arabia") and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading))
        compose.onAllNodes(hasTestTag("workspace-account-menu")).assertCountEquals(0)
    }
    private fun openClaim(token:String){
        openInvite(token);val email=shown(text("E-Mail-Adresse") and hasSetTextAction());compose.onAllNodes(button("Einladung öffnen")).assertCountEquals(0)
        assertTrue(email.fetchSemanticsNode().config[SemanticsProperties.EditableText].text.isEmpty())
        val password=shown(text("Passwort") and hasSetTextAction());assertTrue(password.fetchSemanticsNode().config[SemanticsProperties.EditableText].text.isEmpty())
    }
    private fun login(email:String,password:String,persona:Persona){
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.[a-z-]+@madrasty\\.invalid")))
        fill("E-Mail-Adresse",email);fill("Passwort",password);hideIme();touch(button("Anmelden"))
        compose.waitUntil(45_000){val model=model();!model.pending&&model.session?.actor?.persona==persona};assertNull(model().failure)
        shown(hasTestTag("workspace-account-menu"))
    }
    private fun signOut(){scenario.onActivity{ViewModelProvider(it)[IdentityViewModel::class.java].signOut(false)};compose.waitUntil(45_000){val m=model();!m.pending&&m.session==null};assertNull(model().failure)}
    private fun screenshot(stage:String){
        hideIme();compose.waitForIdle();instrumentation.waitForIdleSync();val pixels=captureStableAppOwnedRaster(instrumentation,context.packageName,stage)
        val resolver=context.contentResolver;val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{put(MediaStore.MediaColumns.DISPLAY_NAME,"native-owner-w31-$stage.png");put(MediaStore.MediaColumns.MIME_TYPE,"image/png");put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa");put(MediaStore.MediaColumns.IS_PENDING,1)}))
        try{requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(pixels.compress(Bitmap.CompressFormat.PNG,100,it))};resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)}finally{pixels.recycle()}
    }
    @Test fun w31NativeInvitationHandoffAndFirstUseGuide(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN);assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText());val invites=fixture.getJSONObject("invitationGuide")
        val expired=invites.getJSONObject("expired");val valid=invites.getJSONObject("valid");val password=fixture.getString("password")
        fun principal(name:String)=fixture.getJSONObject("emails").getString(name)
        val error="Die Einladung ist nicht verfügbar. Bitten Sie die Schule um einen neuen Link."
        val success="Die Einladung wurde aktiviert. Melden Sie sich an."
        val guideSteps=mapOf(Persona.Guardian to "Wählen Sie das Kind aus, das Sie auf der Startseite begleiten möchten.",Persona.Teacher to "Prüfen Sie auf der Startseite Ihre Klassen und die laufende oder nächste Stunde.",Persona.Admin to "Beginnen Sie mit Schule, Schuljahr und Klassen in den für Sie freigegebenen Verwaltungsbereichen.")
        fun guide(persona:Persona){
            val step=guideSteps.getValue(persona)
            if(persona!=Persona.Teacher){
                // Approved Parent and Admin Home have no duplicated first-use
                // guide; Teacher retains the actual role-specific guide.
                fun assertNoGuide(){
                    for(retired in guideSteps.values)compose.onAllNodes(text(retired)).assertCountEquals(0)
                    compose.onAllNodes(button("Erste Schritte anzeigen")).assertCountEquals(0)
                    compose.onAllNodes(button("Anleitung ausblenden")).assertCountEquals(0)
                }
                compose.waitForIdle();assertNoGuide()
                scenario.recreate();shown(hasTestTag("workspace-account-menu"));assertEquals(persona,model().session?.actor?.persona)
                assertNoGuide();screenshot("guide-${persona.name.lowercase()}");return
            }
            shown(text(step));for(other in guideSteps.values.filter{it!=step})compose.onAllNodes(text(other)).assertCountEquals(0)
            touch(button("Anleitung ausblenden"));shown(button("Erste Schritte anzeigen"));compose.onAllNodes(text(step)).assertCountEquals(0)
            scenario.recreate();shown(button("Erste Schritte anzeigen"));compose.onAllNodes(text(step)).assertCountEquals(0);assertEquals(persona,model().session?.actor?.persona)
            touch(button("Erste Schritte anzeigen"));shown(text(step));screenshot("guide-${persona.name.lowercase()}");touch(button("Anleitung ausblenden"))
        }
        var stage="signed-out-entry"
        try{
            compose.waitUntil(30_000){!model().pending};assertNull(model().session)
            // Select actual app locale on the existing public settings control.
            touch(hasContentDescription("App-Einstellungen") or hasContentDescription("إعدادات التطبيق"))
            touch(button("Deutsch"));touch(button("Schließen"));shown(text("Zum ersten Mal hier? Öffnen Sie den Einladungslink Ihrer Schule, um Ihr Konto einzurichten."))
            openInvite("not-a-token");shown(text(error));compose.onAllNodes(button("Einladung öffnen")).assertCountEquals(0);assertNull(model().session);screenshot("malformed-signed-out");touch(button("Schließen"))
            login(principal("guardian-de"),password,Persona.Guardian);val guardian=requireNotNull(model().session).actor
            stage="signed-in-expired-isolated";openClaim(expired.getString("token"));fill("E-Mail-Adresse",expired.getString("email"));fill("Passwort",password);hideIme();touch(button("Einladung bestätigen"));shown(text(error));compose.onAllNodes(text(success)).assertCountEquals(0);assertEquals(guardian,model().session?.actor)
            screenshot("expired-signed-in");touch(button("Schließen"));shown(hasTestTag("workspace-account-menu"));assertEquals(guardian,model().session?.actor)
            guide(Persona.Guardian);signOut()
            stage="expired-signed-out";openClaim(expired.getString("token"));fill("E-Mail-Adresse",expired.getString("email"));fill("Passwort",password);hideIme();touch(button("Einladung bestätigen"));shown(text(error));assertNull(model().session)
            stage="valid-replaces-expired";openClaim(valid.getString("token"));compose.onAllNodes(text(error)).assertCountEquals(0);assertNull(model().session)
            fill("E-Mail-Adresse",valid.getString("email"));fill("Passwort",password);hideIme();touch(button("Einladung bestätigen"));shown(text(success));assertNull(model().session);compose.onAllNodes(hasTestTag("workspace-account-menu")).assertCountEquals(0);screenshot("activated-no-session")
            touch(button("Weiter zur Anmeldung"));login(valid.getString("email"),password,Persona.Teacher)
            val teacher=requireNotNull(model().session).actor;assertNotEquals(guardian.accountId,teacher.accountId)
            // Actual new grant allows teacher workspace, not guardian children.
            val teacherModel=model()
            try{runBlocking(Dispatchers.Main.immediate){teacherModel.schoolRequest("/me/children?limit=100")};fail("Teacher gained Guardian child scope")}
            catch(error:HttpFailure){assertEquals(403,error.status)}
            guide(Persona.Teacher);signOut();stage="admin-guide";login(principal("admin"),password,Persona.Admin);guide(Persona.Admin);signOut()
            // Guardian Home remains guide-free after independent role activation/sign-outs.
            login(principal("guardian-de"),password,Persona.Guardian);assertEquals(guardian.accountId,model().session?.actor?.accountId);compose.waitForIdle();compose.onAllNodes(button("Erste Schritte anzeigen")).assertCountEquals(0);compose.onAllNodes(text(guideSteps.getValue(Persona.Guardian))).assertCountEquals(0)
        }catch(error:Throwable){android.util.Log.e("MadrastyNativeQA","W31 fixed invitation handoff stage=$stage");throw error}
        finally{if(model().session!=null)signOut()}
    }
}
