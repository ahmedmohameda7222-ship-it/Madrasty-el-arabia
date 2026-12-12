package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.material3.Surface
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.SchoolNavigation
import de.madrasty.app.identity.SchoolWorkspace
import de.madrasty.app.identity.WorkspacePage
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTab
import de.madrasty.app.ui.SchoolTheme
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeGuardianBrowseRevocationTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(phase:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"guardian-de-browse-revocation-$phase.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT0402GuardianCannotRestoreRevokedChildAttendanceAcrossTabs(){
        val origin="https://127.0.0.1:4301"
        assertEquals(origin,BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val emails=fixture.getJSONObject("emails")
        val password=fixture.getString("password")
        fun email(principal:String)=emails.getString(principal).also{
            check(it.matches(Regex("qa-[a-f0-9]{32}\\.$principal@madrasty\\.invalid")))
        }
        val allowed=fixture.getJSONObject("ids").getString("ahmed")
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }

        // Separate real, memory-only Admin client so provisioning a disposable
        // link or revoking it cannot replace the Guardian's app SessionStore.
        val http=OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
            .connectTimeout(8,TimeUnit.SECONDS).callTimeout(15,TimeUnit.SECONDS).build()
        fun request(url:String,status:Int,body:JSONObject?=null,headers:Map<String,String> = emptyMap()):JSONObject{
            check(url.startsWith("$origin/api/v1/")||url=="https://127.0.0.1:55425/auth/v1/token?grant_type=password")
            val builder=Request.Builder().url(url).header("Accept","application/json")
            headers.forEach{(key,value)->builder.header(key,value)}
            if(body!=null)builder.post(body.toString().toRequestBody("application/json".toMediaType()))
            return http.newCall(builder.build()).execute().use{response->
                assertEquals("Synthetic Admin HTTP operation failed",status,response.code)
                JSONObject(response.body.string())
            }
        }
        val provider=request("$origin/api/v1/auth/config",200).getJSONObject("data")
        assertEquals("https://127.0.0.1:55425",provider.getString("origin"))
        val providerKey=provider.getString("publishableKey")
        check(providerKey.startsWith("sb_publishable_"))
        val admin=request("https://127.0.0.1:55425/auth/v1/token?grant_type=password",200,
            JSONObject().put("email",email("admin")).put("password",password),mapOf("apikey" to providerKey))
            .getString("access_token")
        // The provider token must first initialize its own signed school
        // session, just as the real repository and hosted fixture do.
        val adminSession=request("$origin/api/v1/auth/session",200,headers=mapOf("Authorization" to "Bearer $admin"))
            .getJSONObject("data")
        assertEquals("admin",adminSession.getString("activePersona"))
        fun adminApi(path:String,status:Int=200,body:JSONObject?=null):JSONObject=request(
            "$origin/api/v1$path",status,body,buildMap{
                put("Authorization","Bearer $admin");put("X-School-Persona","admin")
                if(body!=null)put("Idempotency-Key",UUID.randomUUID().toString())
            },
        )
        fun rows(array:JSONArray)=(0 until array.length()).map(array::getJSONObject)
        fun guardianApi(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path))}
        fun children()=rows(guardianApi("/me/children?limit=100").getJSONArray("data")).associateBy{it.getString("id")}
        fun requiresDenial(path:String){
            try{guardianApi(path);fail("The real Guardian read unexpectedly succeeded")}
            catch(error:HttpFailure){assertEquals(404,error.status)}
        }
        fun match(label:String,substring:Boolean=false)=hasClickAction() and hasText(label,substring=substring)
        fun tab(label:String)=match(label) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)
        fun resolve(matcher:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(matcher).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher)
        }
        fun click(matcher:SemanticsMatcher,scroll:Boolean=false){
            val node=resolve(matcher)
            if(scroll)node.performScrollTo()
            node.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
        }
        val kinder=tab("Kinder")
        val kontakt=tab("Kontakt")
        val attendance=match("Anwesenheitsverlauf")
        fun parkChild(child:String){
            click(attendance,scroll=true)
            compose.waitUntil(20_000){nav.page==WorkspacePage.AttendanceHistory(child=child)}
            resolve(match("Dieser Monat ⌄")).assertIsDisplayed()
            resolve(kinder).assertIsSelected()
        }

        try{
            compose.setContent{
                InterfaceLanguageProvider("de",{}){
                    SchoolTheme(darkMode=false){
                        Surface{model.session?.let{session->SchoolWorkspace(model,session,nav)}}
                    }
                }
            }
            instrumentation.runOnMainSync{model.signIn(email("guardian-de"),password)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            val baseline=children()
            assertEquals(setOf(allowed),baseline.keys)
            val allowedName=baseline.getValue(allowed).getString("displayName")
            val ownerName=guardianApi("/account/profile").getJSONObject("data").getString("displayName")
            val guardians=adminApi("/school/guardians?query="+android.net.Uri.encode(ownerName)).getJSONArray("data")
            val guardian=rows(guardians).single{it.optBoolean("linkedAccount")&&it.optString("contactEmail")==email("guardian-de")}.getString("id")
            val suffix=UUID.randomUUID().toString().take(8)
            val childName="QA Browse Child $suffix"
            val newFamily=JSONObject().put("displayName","QA Browse Family $suffix").put("situation","unknown")
                .put("guardians",JSONArray().put(JSONObject().put("displayName","QA Browse Adult")
                    .put("contactEmail",JSONObject.NULL).put("contactPhone",JSONObject.NULL).put("correspondenceLocale","de")))
                .put("children",JSONArray().put(JSONObject().put("displayName",childName)
                    .put("guardianLinks",JSONArray().put(JSONObject().put("guardianIndex",0)
                        .put("relationship","legal").put("approved",true)))))
            val child=adminApi("/school/families",201,newFamily).getJSONObject("data").getJSONArray("children")
                .getJSONObject(0).getString("id")
            require(child!=allowed&&child.matches(Regex("[a-f0-9-]{36}")))
            requiresDenial("/me/children/$child")
            val pending=adminApi("/school/guardian-links",201,JSONObject().put("guardianId",guardian).put("studentId",child)).getJSONObject("data")
            assertEquals("pending",pending.getString("state"))
            val link=pending.getString("id")
            val approved=adminApi("/school/guardian-links/$link/approve",body=JSONObject()
                .put("revision",pending.getInt("revision")).put("reason","Isolated synthetic browse scope approval")).getJSONObject("data")
            assertEquals("approved",approved.getString("state"))
            assertEquals(pending.getInt("revision")+1,approved.getInt("revision"))
            assertEquals(setOf(allowed,child),children().keys)

            click(kinder)
            compose.waitUntil(20_000){nav.tab==SchoolTab.Children&&nav.child in setOf(allowed,child)}
            if(nav.child!=child){
                click(match(allowedName,substring=true),scroll=true)
                click(match(childName,substring=true))
            }
            compose.waitUntil(20_000){nav.child==child}
            parkChild(child)
            capture("authorized")
            click(kontakt)
            compose.waitUntil(20_000){nav.tab==SchoolTab.Messages&&nav.page==WorkspacePage.Tabs}
            resolve(kontakt).assertIsSelected()
            val revoked=adminApi("/school/guardian-links/$link/revoke",body=JSONObject()
                .put("revision",approved.getInt("revision")).put("reason","Isolated synthetic browse scope revocation")).getJSONObject("data")
            assertEquals("revoked",revoked.getString("state"))
            assertEquals(approved.getInt("revision")+1,revoked.getInt("revision"))
            assertEquals(setOf(allowed),children().keys)
            requiresDenial("/me/children/$child")
            requiresDenial("/children/$child/attendance?period=current_month")

            click(kinder)
            // App reconciliation may return Kinder root or an authorized
            // Attendance fallback. Neither may retain the revoked route ID.
            resolve(hasText(allowedName,substring=true))
            compose.onAllNodesWithText(childName,substring=true).assertCountEquals(0)
            capture("returned")
            compose.runOnIdle{
                assertEquals(actor,model.session?.actor)
                assertEquals(allowed,nav.child)
                assertTrue("The tab returned to a stale or unrelated child route",
                    nav.page==WorkspacePage.Tabs || nav.page==WorkspacePage.AttendanceHistory(child=allowed))
            }
            if(nav.page==WorkspacePage.Tabs)parkChild(allowed)
            else resolve(match("Dieser Monat ⌄")).assertIsDisplayed()
            assertEquals(setOf(allowed),children().keys)
            capture("allowed-sibling")
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
