package de.madrasty.app.identity

import android.app.Application
import android.content.ContentValues
import android.content.res.Configuration
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.*
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.R
import de.madrasty.app.comms.PublicationSection
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTab
import de.madrasty.app.ui.SchoolTheme
import de.madrasty.app.school.WorkQueueSelection
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.ByteBuffer
import java.util.Locale
import javax.crypto.Mac
import javax.crypto.spec.SecretKeySpec
import kotlinx.coroutines.runBlocking

/** Real native workspace, real local Auth and API. No production transport or app-code changes.
 * Navigation controller drives the actual screen tree. This is a read-only visual inventory,
 * not proof of every write interaction or actual launcher/deep-link flow. */
class NativePopulatedVisualTest {
    @get:Rule val compose=createComposeRule()
    @Test fun authSmoke()=captureScenario("de",false,true)
    @Test fun germanLight()=captureScenario("de",false,false)
    @Test fun germanDark()=captureScenario("de",true,false)
    @Test fun arabicLight()=captureScenario("ar",false,false)
    @Test fun arabicDark()=captureScenario("ar",true,false)

    private fun totp(secret:String):String {
        val alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
        val bits=secret.map{alphabet.indexOf(it).also{n->require(n>=0)}.toString(2).padStart(5,'0')}.joinToString("")
        val key=bits.chunked(8).filter{it.length==8}.map{it.toInt(2).toByte()}.toByteArray()
        val hmac=Mac.getInstance("HmacSHA1")
        hmac.init(SecretKeySpec(key,"HmacSHA1"))
        val hash=hmac.doFinal(ByteBuffer.allocate(8).putLong(System.currentTimeMillis()/30000L).array())
        val offset=hash.last().toInt() and 15
        val value=(ByteBuffer.wrap(hash,offset,4).int and Int.MAX_VALUE)%1000000
        return value.toString().padStart(6,'0')
    }
    private data class Target(val name:String,val page:WorkspacePage?=null,val tab:SchoolTab?=null,val feed:Boolean=false,val child:String?=null,val required:Boolean=true)

    @OptIn(ExperimentalTestApi::class)
    private fun captureScenario(language:String,dark:Boolean,smoke:Boolean){
        check(BuildConfig.DEBUG && BuildConfig.API_ORIGIN=="https://localhost:8443"){"Native inventory only supports the disposable loopback test build"}
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val context=instrumentation.targetContext
        val app=context.applicationContext as Application
        val fixture=JSONObject(File(context.filesDir,"native-baseline-fixture.json").readText())
        val principal=fixture.getString("principal")
        val expectedPersona=Persona.entries.single{it.name.equals(fixture.getString("persona"),true)}
        val resources=context.createConfigurationContext(Configuration(context.resources.configuration).apply{setLocale(Locale.forLanguageTag(language))}).resources
        val prefix=principal+"-populated-"+language+"-"+(if(dark)"dark" else "light")+(if(smoke)"-smoke" else "")
        val folder=Environment.DIRECTORY_DOWNLOADS+"/madrasty-native-populated"
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        val navigation=SchoolNavigation()
        val issues=mutableListOf<String>()
        val records=JSONArray()
        fun save(name:String,mime:String,bytes:ByteArray){
            val resolver=context.contentResolver
            val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
                put(MediaStore.MediaColumns.DISPLAY_NAME,name)
                put(MediaStore.MediaColumns.MIME_TYPE,mime)
                put(MediaStore.MediaColumns.RELATIVE_PATH,folder)
                put(MediaStore.MediaColumns.IS_PENDING,1)
            }))
            requireNotNull(resolver.openOutputStream(uri)).use{it.write(bytes)}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }
        fun has(id:Int):Boolean {
            val label=resources.getString(id)
            return compose.onAllNodes(hasText(label) or hasContentDescription(label),useUnmergedTree=true).fetchSemanticsNodes().isNotEmpty()
        }
        fun loading()=has(R.string.loading)||has(R.string.still_loading)
        fun terminal():String {
            return when{
                loading()->"loading"
                has(R.string.forbidden)->"forbidden"
                has(R.string.offline)->"offline"
                has(R.string.generic_error)||has(R.string.retry)->"error-or-retry"
                has(R.string.empty)||has(R.string.filtered_empty)->"empty"
                else->"rendered-unclassified"
            }
        }
        fun screenshot(name:String):String{
            compose.waitForIdle()
            instrumentation.waitForIdleSync()
            val image=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
            val bytes=ByteArrayOutputStream()
            try{
                assertTrue("Unexpected screenshot dimensions",image.width>=640&&image.height>=1000)
                assertTrue(image.compress(Bitmap.CompressFormat.PNG,100,bytes))
            }finally{image.recycle()}
            val filename=prefix+"-"+name+".png"
            save(filename,"image/png",bytes.toByteArray())
            return filename
        }
        fun capture(target:Target,scroll:Boolean=true){
            val record=JSONObject().put("principal",principal).put("persona",expectedPersona.name.lowercase()).put("locale",language).put("theme",if(dark)"dark" else "light").put("screen",target.name).put("required",target.required)
            val files=JSONArray()
            try{
                compose.waitForIdle()
                // Initial loading is exposed via the production AsyncSurface semantics.
                // A timed-out state is preserved as loading evidence, not marked ready.
                runCatching{compose.waitUntil(timeoutMillis=22000){!loading()}}
                val state=terminal()
                record.put("state",state)
                files.put(screenshot(target.name+"-00"))
                if(scroll&&state!="forbidden"){
                    val matcher=SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange) and SemanticsMatcher.keyIsDefined(SemanticsActions.ScrollBy)
                    for(i in 1..8){
                        val nodes=compose.onAllNodes(matcher,useUnmergedTree=true)
                        val values=nodes.fetchSemanticsNodes()
                        val index=values.indexOfFirst{node->val range=node.config[SemanticsProperties.VerticalScrollAxisRange];range.maxValue()-range.value()>2f}
                        if(index<0)break
                        val before=values[index].config[SemanticsProperties.VerticalScrollAxisRange].value()
                        val moved=runCatching{nodes[index].performSemanticsAction(SemanticsActions.ScrollBy){action->action(0f,800f)}}.isSuccess
                        if(!moved)break
                        compose.waitForIdle()
                        val after=nodes.fetchSemanticsNodes().getOrNull(index)?.config?.get(SemanticsProperties.VerticalScrollAxisRange)?.value()?:before
                        if(after<=before+1f)break
                        files.put(screenshot(target.name+"-"+i.toString().padStart(2,'0')))
                        if(i==8)record.put("scrollCapReached",true)
                    }
                }
                if(target.required&&state in listOf("forbidden","loading","offline","error-or-retry"))issues.add(target.name+": "+state)
            }catch(e:Throwable){
                record.put("state","capture-failed").put("failureType",e.javaClass.simpleName)
                issues.add(target.name+": capture-failed")
            }finally{
                record.put("files",files)
                records.put(record)
                save(prefix+"-"+target.name+".json","application/json",record.toString(2).toByteArray())
                println("native visual "+prefix+" "+target.name+" "+record.optString("state")+" files="+files.length())
            }
        }
        fun go(target:Target){
            compose.runOnIdle{
                while(navigation.page!=WorkspacePage.Tabs)navigation.back()
                target.tab?.let{navigation.choose(it)}
                target.child?.let{navigation.child=it}
                if(target.tab==SchoolTab.Attendance){
                    navigation.attendanceClass=fixture.getString("classId")
                    navigation.attendanceDate=fixture.getString("day")
                }
                navigation.communicationSection=if(target.feed)"feed" else "chat"
                target.page?.let(navigation::open)
            }
            capture(target)
        }
        instrumentation.runOnMainSync{
            val sessionStore=SessionStore(context)
            listOf("refresh","logout_ticket","pending_logout","pkce","attendance_identity").forEach(sessionStore::remove)
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        try{
            compose.setContent{
                InterfaceLanguageProvider(language,{},
                    notificationSettings={val active=model.session;if(active!=null&&!active.offlineOnly&&(active.actor.persona!=Persona.Admin||active.assurance=="aal2"))AppDeviceNotificationPreferences(model,language)}){
                    SchoolTheme(darkMode=dark){
                        Surface(color=MaterialTheme.colorScheme.background){
                            val session=model.session
                            if(session==null||session.actor.persona==Persona.Admin&&session.assurance!="aal2")IdentityScreen(model,null){}
                            else SchoolWorkspace(model,session,navigation)
                        }
                    }
                }
            }
            compose.waitUntil(timeoutMillis=30000){!model.pending}
            assertNull(model.session)
            capture(Target("sign-in"),false)
            compose.runOnIdle{model.signIn(fixture.getString("email"),fixture.getString("password"))}
            compose.waitUntil(timeoutMillis=45000){!model.pending}
            assertNotNull("Real local Auth did not create an app session",model.session)
            assertEquals(fixture.getString("accountId"),model.session?.actor?.accountId)
            if(model.session?.actor?.persona!=expectedPersona){
                compose.runOnIdle{model.switch(expectedPersona)}
                compose.waitUntil(timeoutMillis=30000){!model.pending}
            }
            assertEquals(expectedPersona,model.session?.actor?.persona)
            if(expectedPersona==Persona.Admin&&model.session?.assurance!="aal2"){
                val factor=fixture.getJSONObject("mfa")
                val id=factor.getString("id")
                // SecurityScreen starts a separate loadFactors operation on composition.
                // Wait for that operation before verifying so its pending flag cannot race verification.
                compose.waitUntil(timeoutMillis=30000){model.factorsLoaded&&!model.pending}
                assertEquals("Fixture factor must match the verified factor displayed by SecurityScreen",id,model.verifiedFactor)
                capture(Target("mfa-challenge"),false)
                // Avoid the last seconds of a TOTP window.
                val remaining=30000L-System.currentTimeMillis()%30000L
                if(remaining<5000)Thread.sleep(remaining+300)
                compose.runOnIdle{model.verifyFactor(id,totp(factor.getString("secret")))}
                compose.waitUntil(timeoutMillis=45000){model.session?.assurance=="aal2"||(!model.pending&&model.failure!=null)}
                assertEquals("Real MFA did not reach AAL2","aal2",model.session?.assurance)
                compose.waitUntil(timeoutMillis=15000){!model.pending}
            }
            // A real authenticated API request proves the local server accepted the native session.
            val confirmed=JSONObject(runBlocking{model.schoolRequest("/auth/session")}).getJSONObject("data")
            assertEquals(fixture.getString("accountId"),confirmed.getString("accountId"))
            assertEquals(expectedPersona.name.lowercase(),confirmed.getString("activePersona"))
            val caps=if(expectedPersona==Persona.Admin)runBlocking{model.capabilities()} else emptySet()
            val isAdmin=expectedPersona==Persona.Admin
            val teacher=expectedPersona==Persona.Teacher
            val guardian=expectedPersona==Persona.Guardian
            val school="school.manage" in caps
            val students="students.manage" in caps
            val academic="academics.supervise" in caps
            val attendance="attendance.supervise" in caps
            val billing="finance.issue" in caps
            val posting="finance.post" in caps
            val receipts=posting||"finance.read" in caps
            val bank="bank.configure" in caps
            if(isAdmin&&caps.isNotEmpty()){
                // SchoolWorkspace resolves its own rights from real API, independently of the test.
                compose.runOnIdle{navigation.choose(SchoolTab.More)}
                val group=if(school||students||academic||attendance||"staff.invite" in caps)R.string.settings_group_school else if(billing||receipts||bank)R.string.settings_group_finance else R.string.settings_group_account
                compose.waitUntil(timeoutMillis=35000){has(group)}
            }
            go(Target("home",tab=SchoolTab.Home))
            if(smoke){assertTrue("Smoke did not capture a usable home",issues.isEmpty());return}
            val populated=fixture.getJSONObject("populated")
            val targets=mutableListOf(
                Target("messages-chat-populated",tab=SchoolTab.Messages),
                Target("calendar-populated",tab=SchoolTab.Calendar),
                Target("news-detail-populated",WorkspacePage.Publication(PublicationSection.News,fixture.getString("news"))),
                Target("event-detail-populated",WorkspacePage.Publication(PublicationSection.Events,fixture.getString("event")))
            )
            if(!fixture.isNull("thread"))targets.add(Target("thread-populated",WorkspacePage.Thread(fixture.getString("thread"))))
            if(isAdmin){
                if(students){
                    targets.add(Target("student-directory-populated",tab=SchoolTab.Students))
                    targets.add(Target("family-student-profile",WorkspacePage.Family(student=populated.getString("familyStudent"))))
                    targets.add(Target("family-guardian-profile",WorkspacePage.Family(guardian=populated.getString("familyGuardian"))))
                }
                val queues=populated.getJSONArray("queues")
                for(i in 0 until queues.length()){
                    val q=queues.getJSONObject(i)
                    targets.add(Target("queue-"+q.getString("key"),WorkspacePage.Queue(WorkQueueSelection(q.getString("key"),q.getString("asOf")))))
                }
                if(attendance)targets.add(Target("approved-attendance-history",WorkspacePage.AttendanceHistory(classId=fixture.getString("classId"),rowId=populated.getString("attendanceRow"))))
            }
            if(teacher){
                targets.add(Target("approved-teacher-roster",tab=SchoolTab.Attendance))
                targets.add(Target("attendance-row-detail",WorkspacePage.AttendanceHistory(classId=fixture.getString("classId"),rowId=populated.getString("attendanceRow"))))
                targets.add(Target("gradebook-populated",WorkspacePage.Gradebook()))
                targets.add(Target("homework-populated",WorkspacePage.Homework()))
                targets.add(Target("exams-populated",WorkspacePage.Exams()))
                targets.add(Target("evaluations-populated",WorkspacePage.Evaluations()))
                targets.add(Target("curriculum-populated",WorkspacePage.Curriculum()))
            }
            if(isAdmin||guardian){
                targets.add(Target("finance-populated",WorkspacePage.FinanceReport()))
                targets.add(Target("invoices-populated",WorkspacePage.Invoices()))
                val invoices=populated.getJSONArray("visibleInvoices")
                for(i in 0 until invoices.length()){
                    val invoice=invoices.getJSONObject(i)
                    val key="invoice-"+invoice.getString("state")+"-"+(i+1)
                    targets.add(Target(key,WorkspacePage.Invoices(id=invoice.getString("id"))))
                    if(!invoice.isNull("receipt"))targets.add(Target(key+"-receipt",WorkspacePage.Receipts(id=invoice.getString("receipt"))))
                    if(posting&&invoice.getString("state")!="paid")targets.add(Target(key+"-record-payment",WorkspacePage.Payment(invoice.getString("id"))))
                }
            }
            if(guardian)targets.add(Target("children-populated",tab=SchoolTab.Children))
            val academics=populated.getJSONArray("visibleAcademics")
            for(i in 0 until academics.length()){
                val item=academics.getJSONObject(i)
                val child=if(guardian)item.getString("child") else null
                val prefix=if(guardian)"child-"+(i+1)+"-" else ""
                if(item.has("lessons"))targets.add(Target(prefix+"published-lesson",WorkspacePage.Curriculum(child,item.getString("lessons"))))
                if(item.has("homework")){
                    targets.add(Target(prefix+"marked-homework",WorkspacePage.Homework(child,item.getString("homework"))))
                    if(teacher)targets.add(Target("gradebook-roster",WorkspacePage.Gradebook(item.getString("homework"))))
                }
                if(item.has("exams"))targets.add(Target(prefix+"published-exam",WorkspacePage.Exams(child,item.getString("exams"))))
                if(item.has("evaluations"))targets.add(Target(prefix+"published-evaluation",WorkspacePage.Evaluations(child,item.getString("evaluations"))))
                if(guardian){
                    targets.add(Target(prefix+"academic-report",WorkspacePage.Report(child)))
                    targets.add(Target(prefix+"approved-attendance-history",WorkspacePage.AttendanceHistory(child=child)))
                }
            }
            for(target in targets)go(target)
            // Expose the actual collapsible More groups, not a reconstruction.
            compose.runOnIdle{while(navigation.page!=WorkspacePage.Tabs)navigation.back();navigation.choose(SchoolTab.More)}
            for(group in listOf(R.string.settings_group_account,R.string.settings_group_school,R.string.settings_group_finance,R.string.settings_group_access)){
                val label=resources.getString(group)
                val nodes=compose.onAllNodes(hasText(label),useUnmergedTree=false)
                if(nodes.fetchSemanticsNodes().isNotEmpty()){
                    runCatching{nodes.onFirst().performScrollTo().performClick()}
                }
            }
            capture(Target("more-expanded"))
            // Exercise actual native interface settings and logout confirmation; never submit logout here.
            val settings=compose.onAllNodes(hasContentDescription(resources.getString(R.string.app_settings)),useUnmergedTree=true)
            if(settings.fetchSemanticsNodes().isNotEmpty()){
                settings.onFirst().performClick()
                compose.waitForIdle()
                capture(Target("interface-settings-sheet"),false)
                val close=compose.onAllNodes(hasText(resources.getString(R.string.close)))
                if(close.fetchSemanticsNodes().isNotEmpty())close.onFirst().performClick()
            }
            val signOut=compose.onAllNodes(hasText(resources.getString(R.string.sign_out)))
            if(signOut.fetchSemanticsNodes().isNotEmpty()){
                signOut.onFirst().performScrollTo().performClick()
                compose.waitForIdle()
                capture(Target("sign-out-confirmation"),false)
                val cancel=compose.onAllNodes(hasText(resources.getString(R.string.cancel)))
                if(cancel.fetchSemanticsNodes().isNotEmpty())cancel.onFirst().performClick()
            }
            assertTrue("Required native scenes with gaps: "+issues.joinToString(", "),issues.isEmpty())
        }finally{
            // Metadata only; fixture credentials and tokens are never exported.
            save(prefix+"-manifest.json","application/json",JSONObject().put("principal",principal).put("locale",language).put("theme",if(dark)"dark" else "light").put("realLocalAuth",model.session!=null).put("navigationMode","production-workspace-controller").put("records",records).put("issues",JSONArray(issues)).toString(2).toByteArray())
            if(model.session!=null)runCatching{compose.runOnIdle{model.signOut(false)};compose.waitUntil(timeoutMillis=20000){!model.pending}}
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
