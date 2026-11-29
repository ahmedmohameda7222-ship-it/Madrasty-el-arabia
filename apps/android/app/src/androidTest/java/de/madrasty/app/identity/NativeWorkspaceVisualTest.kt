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
class NativeWorkspaceVisualTest {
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
        val prefix=principal+"-"+language+"-"+(if(dark)"dark" else "light")+(if(smoke)"-smoke" else "")
        val folder=Environment.DIRECTORY_DOWNLOADS+"/madrasty-native-workspace"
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
            val targets=mutableListOf(
                Target("messages-chat",tab=SchoolTab.Messages),Target("messages-feed",tab=SchoolTab.Messages,feed=true),
                Target("calendar-tab",tab=SchoolTab.Calendar),Target("more",tab=SchoolTab.More),
                Target("profile",WorkspacePage.Profile),Target("account-settings",WorkspacePage.Account),
                Target("security",WorkspacePage.Security),Target("directory",WorkspacePage.Directory),
                Target("notifications",WorkspacePage.Notifications()),Target("broadcasts",WorkspacePage.Broadcasts()),
                Target("news",WorkspacePage.Publication(PublicationSection.News)),
                Target("event-detail",WorkspacePage.Publication(PublicationSection.Events,fixture.getString("event"))),
                Target("news-detail",WorkspacePage.Publication(PublicationSection.News,fixture.getString("news"))),
                Target("offline-drafts",WorkspacePage.OfflineAttendance),
                Target("forbidden-state",WorkspacePage.ResourceUnavailable(),required=false)
            )
            if(!fixture.isNull("thread"))targets.add(Target("thread",WorkspacePage.Thread(fixture.getString("thread"))))
            if(isAdmin){
                targets.add(Target("admin-tasks",WorkspacePage.AdminTasks))
                if(students){
                    targets.add(Target("students",tab=SchoolTab.Students))
                    targets.add(Target("family-new-wizard",WorkspacePage.Family(addGuardian=true)))
                    targets.add(Target("family-import",WorkspacePage.Import()))
                }
                if(school||students)targets.add(Target("enrollment",WorkspacePage.Enrollment()))
                if(school)targets.add(Target("school-calendar",WorkspacePage.Calendar))
                if(school||academic)targets.add(Target("assignments",WorkspacePage.Assignments()))
                if(students||"staff.invite" in caps)targets.add(Target("invitations",WorkspacePage.Invitations()))
                if(attendance){targets.add(Target("attendance-review",WorkspacePage.AttendanceReview(date=fixture.getString("day"))));targets.add(Target("attendance-history",WorkspacePage.AttendanceHistory()))}
                if("access.manage" in caps)targets.add(Target("staff-access",WorkspacePage.Access))
                if(bank)targets.add(Target("bank",WorkspacePage.Bank))
                if(billing){targets.add(Target("fee-settings",WorkspacePage.FeeSettings()));targets.add(Target("issue-invoices",WorkspacePage.IssueInvoices()))}
                if(posting)targets.add(Target("record-payment",WorkspacePage.Payment()))
                if(receipts){targets.add(Target("finance-reports",WorkspacePage.FinanceReport()));targets.add(Target("receipts",WorkspacePage.Receipts()));targets.add(Target("stop-review",WorkspacePage.StopReviews()))}
                if(receipts||billing)targets.add(Target("invoices",WorkspacePage.Invoices()))
                targets.add(Target("stop-queue",WorkspacePage.Stops(),required=false))
                targets.add(Target("moderation",WorkspacePage.MessageReports,required=false))
            }
            if(teacher){
                targets.add(Target("teacher-attendance",tab=SchoolTab.Attendance,required=principal=="teacher"||principal=="teacher-other"))
                targets.add(Target("attendance-history",WorkspacePage.AttendanceHistory()))
            }
            if(teacher||academic)targets.add(Target("gradebook",WorkspacePage.Gradebook()))
            if(!isAdmin||academic){
                targets.addAll(listOf(Target("homework",WorkspacePage.Homework()),Target("report",WorkspacePage.Report()),Target("exams",WorkspacePage.Exams()),Target("evaluations",WorkspacePage.Evaluations()),Target("teaching-activity",WorkspacePage.AcademicWork()),Target("curriculum",WorkspacePage.Curriculum())))
            }
            if(!isAdmin||school||academic)targets.add(Target("timetable",WorkspacePage.Timetable()))
            if(isAdmin||teacher){
                targets.add(Target("news-create",WorkspacePage.Publication(PublicationSection.News,create=true),required=false))
                targets.add(Target("event-create",WorkspacePage.Publication(PublicationSection.Events,create=true),required=false))
                targets.add(Target("news-managed",WorkspacePage.Publication(PublicationSection.News,managed=true),required=false))
            }
            if(guardian){
                targets.addAll(listOf(Target("children",tab=SchoolTab.Children),Target("my-payments",WorkspacePage.FinanceReport()),Target("my-invoices",WorkspacePage.Invoices()),Target("my-stops",WorkspacePage.Stops())))
                val children=fixture.getJSONArray("children")
                for(i in 0 until children.length()){
                    val child=children.getString(i)
                    val name="child-"+(i+1)
                    targets.addAll(listOf(Target(name+"-profile",tab=SchoolTab.Children,child=child),Target(name+"-attendance",WorkspacePage.AttendanceHistory(child=child)),Target(name+"-excuse",WorkspacePage.Excuse(child)),Target(name+"-timetable",WorkspacePage.Timetable(child)),Target(name+"-homework",WorkspacePage.Homework(child)),Target(name+"-curriculum",WorkspacePage.Curriculum(child)),Target(name+"-exams",WorkspacePage.Exams(child)),Target(name+"-evaluations",WorkspacePage.Evaluations(child)),Target(name+"-activity",WorkspacePage.AcademicWork(child)),Target(name+"-report",WorkspacePage.Report(child)),Target(name+"-invoices",WorkspacePage.Invoices(student=child))))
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
            assertTrue("Required native scenes with gaps: "+issues.joinToString(", "),issues.isEmpty())
        }finally{
            // Metadata only; fixture credentials and tokens are never exported.
            save(prefix+"-manifest.json","application/json",JSONObject().put("principal",principal).put("locale",language).put("theme",if(dark)"dark" else "light").put("realLocalAuth",model.session!=null).put("navigationMode","production-workspace-controller").put("records",records).put("issues",JSONArray(issues)).toString(2).toByteArray())
            if(model.session!=null)runCatching{compose.runOnIdle{model.signOut(false)};compose.waitUntil(timeoutMillis=20000){!model.pending}}
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
