package de.madrasty.app.qa

import android.app.Application
import androidx.compose.material3.Surface
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.R
import de.madrasty.app.attendance.AttendanceDraftStore
import de.madrasty.app.identity.AuthRepository
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityScreen
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.decodeSchoolCapabilityAccess
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTheme
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import java.nio.ByteBuffer
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec

// This source is compiled only for the isolated native QA build. These journeys
// exercise actual production Compose components, AuthRepository, provider MFA,
// encrypted SessionStore and real authorization; no response or account is mocked.
class AuthenticatedJourneyTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext
    private val fixture by lazy {
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        JSONObject(instrumentation.context.assets.open("native-fixture.json").bufferedReader().use{it.readText()})
    }
    private fun email(principal:String)=fixture.getJSONObject("emails").getString(principal).also {
        check(it.matches(Regex("qa-[a-f0-9]{32}\\.[a-z-]+@madrasty\\.invalid")))
    }
    private val password get()=fixture.getString("password")
    private fun id(name:String)=fixture.getJSONObject("ids").getString(name)
    private fun array(raw:String)=JSONObject(raw).getJSONArray("data")
    private fun childIds(raw:String)=array(raw).let { rows ->
        (0 until rows.length()).map { rows.getJSONObject(it).getString("id") }.toSet()
    }
    private suspend fun denied(status:Int,work:suspend ()->Unit){
        try{work();fail("Protected request unexpectedly succeeded")}
        catch(error:HttpFailure){assertEquals(status,error.status)}
    }
    private fun waitForText(label:String){
        compose.waitUntil(30_000){compose.onAllNodesWithText(label,substring=false).fetchSemanticsNodes().isNotEmpty()}
    }

    @Test fun germanLoginChildReportBackAndLogoutUseRealApis(){
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync {
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        try{
            compose.setContent {
                InterfaceLanguageProvider("de",{}) {
                    SchoolTheme(darkMode=false) { Surface { IdentityScreen(model,null){} } }
                }
            }
            compose.waitUntil(30_000){!model.pending}
            compose.onNodeWithText("Passwort zurücksetzen").performScrollTo().assertIsDisplayed()
            val fields=compose.onAllNodes(hasSetTextAction())
            fields[0].performTextInput(email("guardian-de"))
            fields[1].performTextInput("incorrect-qa-password")
            compose.onNode(hasClickAction() and hasText("Anmelden",substring=false)).performScrollTo().performClick()
            compose.waitUntil(30_000){!model.pending&&model.failure!=null}
            assertEquals(R.string.sign_in_failed,model.failure)
            assertNull(model.session)
            compose.onNodeWithText("Die Anmeldung ist fehlgeschlagen. Prüfen Sie E-Mail-Adresse und Passwort.").performScrollTo().assertIsDisplayed()
            fields[1].performTextInput(password)
            compose.onNode(hasClickAction() and hasText("Anmelden",substring=false)).performScrollTo().performClick()
            compose.waitUntil(30_000){!model.pending&&model.session!=null}
            assertEquals(Persona.Guardian,model.session?.actor?.persona)
            val actual=runBlocking { model.schoolRequest("/me/children?limit=100") }
            assertEquals(setOf(id("ahmed")),childIds(actual))
            val child=array(actual).getJSONObject(0).getString("displayName")
            compose.onNode(hasClickAction() and hasText("Kinder",substring=false)).performClick()
            waitForText("Lernbericht")
            compose.onNodeWithText("Lernbericht",substring=false).performScrollTo().assertIsDisplayed().performClick()
            waitForText("Zurück")
            compose.waitUntil(30_000){compose.onAllNodesWithText(child,substring=true).fetchSemanticsNodes().isNotEmpty()}
            compose.onNodeWithText("Zurück",substring=false).performClick()
            waitForText("Lernbericht")
            compose.onNodeWithText("Lernbericht",substring=false).performScrollTo().assertIsDisplayed()
            compose.onNode(hasClickAction() and hasText("Mehr",substring=false)).performClick()
            waitForText("Konto und Gerät")
            compose.onNodeWithText("Abmelden",substring=false).assertDoesNotExist()
            compose.onNodeWithText("Konto und Gerät",substring=false).performScrollTo().assertIsDisplayed().performClick()
            waitForText("Abmelden")
            compose.onNodeWithText("Abmelden",substring=false).performScrollTo().performClick()
            compose.onNodeWithText("Fortfahren",substring=false).performClick()
            compose.waitUntil(30_000){model.session==null&&!model.pending}
            assertNull(model.failure)
            waitForText("Passwort zurücksetzen")
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(30_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun encryptedRestoreAndConcealedChildScope():Unit=runBlocking{
        val drafts=AttendanceDraftStore(context)
        var repository=AuthRepository(context,drafts)
        try{
            val initial=repository.signIn(email("guardian-ar"),password)
            assertEquals(Persona.Guardian,initial.actor.persona)
            assertEquals(setOf(id("ahmed"),id("omar")),childIds(repository.request("/me/children?limit=100")))
            for(name in listOf("other","revoked"))denied(404){repository.request("/me/children/"+id(name))}
            repository=AuthRepository(context,drafts)
            val restored=checkNotNull(repository.restore(allowOffline=false))
            assertEquals(initial.actor,restored.actor)
            assertFalse(restored.offlineOnly)
            assertEquals(setOf(id("ahmed"),id("omar")),childIds(repository.request("/me/children?limit=100")))
            repository.signOut(false)
            assertNull(AuthRepository(context,drafts).restore(allowOffline=false))
            denied(401){repository.request("/me/children")}
        }finally{
            try{repository.signOut(false)}finally{drafts.close()}
        }
    }

    @Test fun teacherAndDualPersonaUseActualScopedSessions():Unit=runBlocking{
        val drafts=AttendanceDraftStore(context)
        val repository=AuthRepository(context,drafts)
        try{
            val teacher=repository.signIn(email("teacher"),password)
            assertEquals(Persona.Teacher,teacher.actor.persona)
            array(repository.request("/me/teaching"))
            denied(403){repository.request("/me/children/"+id("ahmed"))}
            repository.signOut(false)
            val dual=repository.signIn(email("dual-role"),password)
            assertEquals(setOf(Persona.Teacher,Persona.Guardian),dual.personas.toSet())
            val guardian=repository.switchPersona(Persona.Guardian)
            assertEquals(Persona.Guardian,guardian.actor.persona)
            assertEquals(dual.actor.accountId,guardian.actor.accountId)
            assertEquals(dual.actor.sessionId,guardian.actor.sessionId)
            assertEquals(setOf(id("ahmed")),childIds(repository.request("/me/children?limit=100")))
            val switched=repository.switchPersona(Persona.Teacher)
            assertEquals(Persona.Teacher,switched.actor.persona)
            array(repository.request("/me/teaching"))
        }finally{
            try{repository.signOut(false)}finally{drafts.close()}
        }
    }

    @Test fun rootAndDelegatedAdminRequireRealMfaAndDifferentManagementAuthority():Unit=runBlocking{
        val drafts=AttendanceDraftStore(context)
        val repository=AuthRepository(context,drafts)
        try{
            for(principal in listOf("admin","admin-two")){
                val first=repository.signIn(email(principal),password)
                assertEquals(Persona.Admin,first.actor.persona)
                assertEquals("aal1",first.assurance)
                val before=decodeSchoolCapabilityAccess(repository.request("/auth/capabilities"))
                assertFalse(before.mayManageStaffAccess)
                assertTrue(before.keys.isEmpty())
                val enrollment=repository.enrollFactor()
                val assured=repository.verifyFactor(enrollment.id,totp(enrollment.secret))
                assertEquals("aal2",assured.assurance)
                val access=decodeSchoolCapabilityAccess(repository.request("/auth/capabilities"))
                assertTrue(access.keys.contains("access.manage"))
                assertEquals(principal=="admin",access.mayManageStaffAccess)
                repository.signOut(false)
            }
        }finally{
            try{repository.signOut(false)}finally{drafts.close()}
        }
    }

    private fun totp(secret:String):String{
        val alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
        val bytes=secret.trimEnd('=').map{letter ->
            alphabet.indexOf(letter).also{check(it>=0)}.toString(2).padStart(5,'0')
        }.joinToString("").chunked(8).filter{it.length==8}.map{it.toInt(2).toByte()}.toByteArray()
        val key=SecretKeySpec(bytes,"HmacSHA1")
        val hash=Mac.getInstance("HmacSHA1").apply{init(key)}.doFinal(ByteBuffer.allocate(8).putLong(System.currentTimeMillis()/30_000L).array())
        val offset=hash.last().toInt() and 15
        val code=ByteBuffer.wrap(hash,offset,4).int and 0x7fffffff
        return (code%1_000_000).toString().padStart(6,'0')
    }
}
