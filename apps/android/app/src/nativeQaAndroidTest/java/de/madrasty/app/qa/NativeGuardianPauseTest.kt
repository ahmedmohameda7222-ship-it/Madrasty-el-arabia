package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.material3.Surface
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.semantics.Role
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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

/** Only the isolated, signed disposable Native QA fixture can run this real mutation journey. */
class NativeGuardianPauseTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(stage:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val bitmap=captureStableAppOwnedRaster(instrumentation,context.packageName,stage)
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.Downloads.DISPLAY_NAME,"guardian-w28-pause-$stage.png")
            put(MediaStore.Downloads.MIME_TYPE,"image/png")
            put(MediaStore.Downloads.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.Downloads.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.Downloads.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun nativeW28HistoricalStopStates(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val history=fixture.getJSONObject("historicalStops")
        val pending=history.getJSONObject("pending");val rejected=history.getJSONObject("rejected")
        val originals=listOf(pending,rejected)
        val nav=mutableStateOf(SchoolNavigation())
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun signIn(principal:String,persona:Persona){
            val email=fixture.getJSONObject("emails").getString(principal)
            check(email.matches(Regex("qa-[a-f0-9]{32}\\.[a-z-]+@madrasty\\.invalid")))
            compose.runOnIdle{nav.value=SchoolNavigation();model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            assertNull(model.failure);assertEquals(persona,model.session?.actor?.persona)
        }
        fun signOut(){
            compose.runOnIdle{model.signOut(false)}
            compose.waitUntil(45_000){!model.pending&&model.session==null}
            assertNull(model.failure)
        }
        fun request(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path,null,"GET",null))}
        fun read(path:String)=request(path).getJSONObject("data")
        fun rows(path:String)=request(path).getJSONArray("data").let{array->(0 until array.length()).map(array::getJSONObject)}
        fun clean(value:String)=value.replace(Regex("[\\u061c\\u200e\\u200f\\u2066-\\u2069]"),"")
        fun logical(value:String,exact:Boolean=true)=SemanticsMatcher("logical historical pause text"){node->
            SemanticsProperties.Text in node.config&&node.config[SemanticsProperties.Text].any{
                if(exact)clean(it.text)==value else clean(it.text).contains(value)
            }
        }
        fun shown(match:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(30_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            val node=compose.onNode(match)
            if(!node.isDisplayed())node.performScrollTo()
            return node.assertIsDisplayed()
        }
        fun action(value:String)=logical(value) and hasClickAction()
        fun tap(match:SemanticsMatcher)=shown(match).assertIsEnabled().performTouchInput{click()}
        fun checkSigned(record:JSONObject,staff:Boolean){
            val id=record.getString("id");val student=record.getString("studentId");val state=record.getString("state")
            val actual=read("/enrollment-stops/$id")
            val expected=JSONObject(record.toString()).put("canWithdraw",!staff&&state=="pending").put("canDecide",staff&&state=="pending")
            assertEquals(expected.toString(),actual.toString())
            assertEquals(listOf(id),rows("/enrollment-stops?limit=25&studentId=$student&status=$state").map{it.getString("id")})
            val other=if(state=="pending")"rejected" else "pending"
            assertTrue(rows("/enrollment-stops?limit=25&studentId=$student&status=$other").isEmpty())
        }
        var stage="w28-historical-setup"
        try{
            compose.setContent{
                InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Surface{
                    model.session?.let{session->key(session.actor,nav.value){SchoolWorkspace(model,session,nav.value)}}
                }}}
            }
            for((principal,persona) in listOf("guardian-ar" to Persona.Guardian,"admin" to Persona.Admin)){
                stage="w28-historical-list";signIn(principal,persona)
                val staff=persona==Persona.Admin
                originals.forEach{checkSigned(it,staff)}
                val labels=listOf("Entscheidung ausstehend","Abgelehnt")
                val selectedKey=SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)
                fun filter(text:String)=action(text) and selectedKey
                val childNames=if(staff)emptyMap()else rows("/me/children?limit=100").associate{it.getString("id") to it.getString("displayName")}
                if(staff){
                    tap(action("Admin") and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab))
                    compose.waitUntil(25_000){nav.value.tab==SchoolTab.More}
                    tap(action("Teilnahmepause"));compose.waitUntil(25_000){nav.value.page==WorkspacePage.Stops()}
                    tap(filter("Verlauf"));shown(filter("Verlauf")).assertIsSelected()
                }else{
                    assertEquals(originals.map{it.getString("studentId")}.toSet(),childNames.keys)
                    tap(action("Kinder") and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab))
                    compose.waitUntil(25_000){nav.value.tab==SchoolTab.Children&&nav.value.child in childNames.keys}
                }
                for((index,record) in originals.withIndex()){
                    val id=record.getString("id");val child=record.getString("studentId");val name=record.getString("studentName");val label=labels[index]
                    val listOwner=WorkspacePage.Stops(student=if(staff)null else child)
                    val row=hasClickAction() and logical(name,false) and logical(label,false)
                    stage="w28-historical-detail"
                    val other=originals[1-index]
                    val otherChild=other.getString("studentId")
                    val otherRow=hasClickAction() and logical(other.getString("studentName"),false) and logical(labels[1-index],false)
                    if(!staff){
                        val active=requireNotNull(nav.value.child)
                        if(active!=child){
                            tap(hasClickAction() and hasText(childNames.getValue(active),substring=true))
                            tap(SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.RadioButton) and hasText(childNames.getValue(child),substring=true))
                            compose.waitUntil(25_000){nav.value.child==child}
                        }
                        tap(action("Teilnahmepause"));compose.waitUntil(25_000){nav.value.page==listOwner}
                        val historyAction=action("Bisherige Teilnahmepausen")
                        val exactChild=hasText(childNames.getValue(child),substring=true) and selectedKey
                        val exactSibling=hasText(childNames.getValue(otherChild),substring=true) and selectedKey
                        shown(exactChild).assertIsSelected()
                        shown(action("Pause mitteilen")).assertIsEnabled()
                        if(index==0){
                            // A dirty sibling edit may not silently change the original route,
                            // and staying on the form must preserve it until explicit discard.
                            tap(exactSibling and hasClickAction());shown(exactSibling).assertIsSelected()
                            tap(historyAction)
                            tap(action("Weiter bearbeiten") and hasAnyAncestor(isDialog()))
                            shown(exactSibling).assertIsSelected();shown(action("Pause mitteilen")).assertIsEnabled()
                            tap(historyAction)
                            tap(action("Änderungen verwerfen") and hasAnyAncestor(isDialog()))
                        }else tap(historyAction)
                        compose.waitUntil(25_000){compose.onAllNodes(action("Pause mitteilen")).fetchSemanticsNodes().isEmpty()}
                        shown(filter("Alle Status")).assertIsSelected()
                        shown(row).assertIsEnabled()
                        compose.onAllNodes(otherRow).assertCountEquals(0)
                        tap(filter(labels[1-index]))
                        shown(logical("Keine Treffer für diese Suche"))
                        compose.onAllNodes(row).assertCountEquals(0)
                        compose.onAllNodes(otherRow).assertCountEquals(0)
                        tap(filter("Alle Status"));shown(row).assertIsEnabled()
                    }else{shown(row);shown(otherRow)}
                    tap(filter(label));shown(filter(label)).assertIsSelected()
                    shown(row).assertIsEnabled();compose.waitUntil(25_000){compose.onAllNodes(otherRow).fetchSemanticsNodes().isEmpty()}
                    tap(row);compose.waitUntil(25_000){nav.value.page==WorkspacePage.Stops(id=id)}
                    shown(logical(label));shown(logical(name,false) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading))
                    shown(logical("Unbefristet",false));shown(logical(record.getString("reason"),false))
                    if(index==0)shown(action(if(staff)"Antrag ablehnen" else "Antrag zurückziehen")).assertIsEnabled()
                    else{
                        shown(logical("QA historical refusal",false))
                        for(button in listOf("Antrag genehmigen","Antrag ablehnen","Antrag zurückziehen"))compose.onAllNodes(action(button)).assertCountEquals(0)
                    }
                    capture("historical-$principal-${record.getString("state")}")
                    tap(action("Zurück"));compose.waitUntil(25_000){nav.value.page==listOwner}
                    shown(filter(label)).assertIsSelected();shown(row).assertIsEnabled()
                    tap(filter("Alle Status"));shown(row).assertIsEnabled()
                    if(staff)shown(otherRow).assertIsEnabled()
                    else{
                        compose.onAllNodes(otherRow).assertCountEquals(0)
                        tap(action("Zurück"));compose.waitUntil(25_000){nav.value.page==WorkspacePage.Tabs&&nav.value.tab==SchoolTab.Children&&nav.value.child==child}
                    }
                }
                originals.forEach{checkSigned(it,staff)}
                if(staff){
                    val before=history.getJSONArray("before")
                    for(i in 0 until before.length()){
                        val invoice=before.getJSONObject(i);val actual=read("/finance/invoices/"+invoice.getString("id"))
                        for(field in listOf("id","studentId","period","state"))assertEquals(invoice.getString(field),actual.getString(field))
                        for(field in listOf("revision","totalMinor","balanceMinor","allocatedMinor"))assertEquals(invoice.getLong(field),actual.getLong(field))
                    }
                    for(record in originals){
                        val child=record.getString("studentId");val expected=history.getJSONObject("placements").getJSONArray(child)
                        assertEquals((0 until expected.length()).map{expected.getJSONObject(it).toString()}.sorted(),rows("/school/students/$child/enrollments").map{it.toString()}.sorted())
                    }
                }
                signOut()
            }
            for(principal in listOf("guardian-de","guardian-other")){
                stage="w28-historical-denied";signIn(principal,Persona.Guardian)
                for(record in originals){
                    try{read("/enrollment-stops/"+record.getString("id"));fail("Foreign historical stop was readable")}
                    catch(error:HttpFailure){assertEquals(404,error.status)}
                    assertTrue(rows("/enrollment-stops?limit=25&studentId="+record.getString("studentId")).isEmpty())
                }
                signOut()
            }
        }catch(failure:Throwable){
            val line=failure.stackTrace.firstOrNull{it.className.endsWith("NativeGuardianPauseTest")&&it.lineNumber>0}?.lineNumber?:0
            android.util.Log.e("MadrastyNativeQA","W28 historical phase="+stage+" sourceLine="+line+" type="+failure.javaClass.simpleName)
            throw failure
        }
        finally{instrumentation.runOnMainSync{store.clear()}}
    }

    @Test fun nativeW28GuardianSelectedChildPause(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val binding=fixture.getJSONObject("pauseAcceptance")
        val ids=fixture.getJSONObject("ids")
        val current=binding.getJSONObject("current")
        val sibling=binding.getJSONObject("sibling")
        val future=binding.getJSONObject("future")
        val omar=ids.getString("omar")
        val ahmed=ids.getString("ahmed")
        val other=ids.getString("other")
        val months=listOf(binding.getString("dayMonth"),binding.getString("nextMonth"),binding.getString("resumeMonth"))
        val children=binding.getJSONArray("children")
        val names=(0 until children.length()).map(children::getJSONObject).associate{it.getString("id") to it.getString("displayName")}
        assertEquals(setOf(omar,ahmed),names.keys)
        val omarName=names.getValue(omar)
        val ahmedName=names.getValue(ahmed)
        val otherChild=binding.getJSONArray("otherChildren").getJSONObject(0)
        assertEquals(other,otherChild.getString("id"))
        val otherName=otherChild.getString("displayName")
        val language=mutableStateOf("de")
        val nav=mutableStateOf(SchoolNavigation())
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun account(principal:String)=fixture.getJSONObject("emails").getString(principal).also{
            check(it.matches(Regex("qa-[a-f0-9]{32}\\.[a-z-]+@madrasty\\.invalid")))
        }
        fun signIn(principal:String,persona:Persona){
            compose.runOnIdle{nav.value=SchoolNavigation();model.signIn(account(principal),fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            assertNull(model.failure);assertEquals(persona,model.session?.actor?.persona)
        }
        fun signOut(){
            compose.runOnIdle{model.signOut(false)}
            compose.waitUntil(45_000){!model.pending&&model.session==null}
            assertNull(model.failure)
        }
        fun request(path:String,body:JSONObject?=null,method:String="GET")=runBlocking(Dispatchers.Main.immediate){
            JSONObject(model.schoolRequest(path,body,method,if(method=="GET")null else java.util.UUID.randomUUID().toString()))
        }
        fun read(path:String)=request(path).getJSONObject("data")
        fun rows(path:String)=request(path).getJSONArray("data").let{array->(0 until array.length()).map(array::getJSONObject)}
        fun denied404(path:String,body:JSONObject?=null,method:String="GET"){
            try{request(path,body,method);fail("Unauthorized child scope unexpectedly returned content")}
            catch(problem:HttpFailure){assertEquals(404,problem.status)}
        }
        fun invoice(id:String)=read("/finance/invoices/"+id)
        fun unchanged(expected:JSONObject){
            val actual=invoice(expected.getString("id"))
            for(field in listOf("id","studentId","period","state"))assertEquals(expected.getString(field),actual.getString(field))
            for(field in listOf("revision","totalMinor","balanceMinor"))assertEquals(expected.getLong(field),actual.getLong(field))
        }
        fun clean(value:String)=value.replace(Regex("[\\u061c\\u200e\\u200f\\u2066-\\u2069]"),"")
        fun label(value:String)=SemanticsMatcher("exact logical pause text"){node->
            SemanticsProperties.Text in node.config&&node.config[SemanticsProperties.Text].any{clean(it.text)==value}
        }
        fun shown(match:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(30_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            val node=compose.onNode(match)
            if(!node.isDisplayed())node.performScrollTo()
            return node.assertIsDisplayed()
        }
        fun tap(match:SemanticsMatcher)=shown(match).assertIsEnabled().performTouchInput{click()}
        fun action(text:String)=hasText(text,substring=false) and hasClickAction()
        fun childrenTab()=action("Kinder") and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab)
        fun showMonths(){
            fun month(index:Int):String=java.time.YearMonth.parse(months[index]).format(java.time.format.DateTimeFormatter.ofPattern("LLLL yyyy",java.util.Locale.GERMAN))
            shown(label("Letzter Teilnahmemonat · "+month(0)))
            shown(label("Beginn der Pause · "+month(1)))
            shown(label("Wiederaufnahme ab · "+month(2)))
        }
        val warningDe="Die Teilnahmepause wird ohne Genehmigung erfasst und gilt verbindlich für den nächsten Kalendermonat. Die Teilnahme wird im darauffolgenden Monat fortgesetzt. Der Beitrag für den laufenden Monat bleibt unverändert. Für den Pausenmonat fällt kein regulärer Monatsbeitrag an. Bereits gezahlte Beiträge für den Pausenmonat klärt die Schule."
        val warningAr="يُسجَّل التوقف دون موافقة، ويسري خلال الشهر التقويمي القادم. وتُستأنف الدراسة في الشهر الذي يليه. رسوم الشهر الحالي لا تتغير. لا تُستحق رسوم المشاركة الشهرية خلال شهر التوقف، وإذا سبق دفعها تتولى المدرسة تسويتها."
        var stage="w28-setup"
        try{
            compose.setContent {
                InterfaceLanguageProvider(language.value,{language.value=it}) {
                    SchoolTheme(darkMode=false) {
                        Surface {
                            model.session?.let{session->key(session.actor,nav.value){SchoolWorkspace(model,session,nav.value)}}
                        }
                    }
                }
            }
            stage="w28-guardian-authority"
            signIn("guardian-ar",Persona.Guardian)
            val actor=requireNotNull(model.session).actor
            assertEquals(setOf(omar,ahmed),rows("/me/children?limit=100").map{it.getString("id")}.toSet())
            unchanged(current);unchanged(sibling);unchanged(future)
            assertTrue(rows("/enrollment-stops?limit=25&studentId="+omar).isEmpty())
            stage="w28-unsupported-period-refusal"
            for((duration,lastMonth) in listOf("indefinite" to months[0],"one_month" to months[1])){
                val body=JSONObject().put("studentId",omar).put("lastAttendanceMonth",lastMonth).put("duration",duration).put("reason","Synthetic unsupported pause")
                try{request("/enrollment-stops",body,"POST");fail("Unsupported pause was accepted")}catch(error:HttpFailure){assertEquals(422,error.status)}
                assertTrue(rows("/enrollment-stops?limit=25&studentId="+omar).isEmpty());assertTrue(rows("/enrollment-stops?limit=25&studentId="+ahmed).isEmpty())
                unchanged(current);unchanged(sibling);unchanged(future)
            }
            signOut();signIn("admin",Persona.Admin)
            val enrollmentBefore=binding.getJSONObject("enrollmentBefore")
            for(student in listOf(omar,ahmed)){
                assertTrue(rows("/enrollment-stops?limit=25&studentId="+student).isEmpty())
                val expected=enrollmentBefore.getJSONArray(student)
                assertEquals((0 until expected.length()).map(expected::getJSONObject).map{it.toString()}.sorted(),rows("/school/students/$student/enrollments").map{it.toString()}.sorted())
            }
            signOut();signIn("guardian-ar",Persona.Guardian);assertEquals(actor.accountId,model.session?.actor?.accountId)
            stage="w28-select-target-child"
            tap(childrenTab())
            compose.waitUntil(25_000){nav.value.tab==SchoolTab.Children&&nav.value.child in names.keys}
            if(nav.value.child!=omar){
                tap(hasClickAction() and hasText(ahmedName,substring=true))
                tap(SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.RadioButton) and hasText(omarName,substring=true))
                compose.waitUntil(25_000){nav.value.child==omar}
            }
            stage="w28-selected-child-pause-form"
            tap(action("Teilnahmepause"))
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.Stops(student=omar)}
            shown(hasText(omarName,substring=true) and isSelected()).assertIsSelected()
            shown(hasText(ahmedName,substring=true) and isNotSelected()).assertIsNotSelected()
            compose.onAllNodesWithText(otherName,substring=true).assertCountEquals(0)
            showMonths()
            shown(label(warningDe))
            shown(action("Pause mitteilen")).assertIsEnabled()
            stage="w28-german-form-raster"
            capture("de-form")
            // Recompose real selection and warning in Arabic, then return to
            // German; the actual guarded child proposal must remain selected.
            stage="w28-arabic-form"
            compose.runOnIdle{language.value="ar"}
            shown(label(warningAr))
            shown(hasText(omarName,substring=true) and isSelected()).assertIsSelected()
            capture("ar-form")
            compose.runOnIdle{language.value="de"}
            shown(label(warningDe))
            showMonths()
            shown(hasText(omarName,substring=true) and isSelected()).assertIsSelected()
            stage="w28-authorized-submit"
            tap(action("Pause mitteilen"))
            shown(label("Teilnahmepause erfasst"))
            val stopRows=rows("/enrollment-stops?limit=25&studentId="+omar)
            assertEquals(1,stopRows.size)
            val receipt=stopRows.single()
            val stopId=receipt.getString("id")
            assertEquals(omar,receipt.getString("studentId"))
            assertEquals(actor.accountId,receipt.getString("requesterId"))
            assertEquals("approved",receipt.getString("state"))
            assertEquals("one_month",receipt.getString("duration"))
            assertEquals(months[0],receipt.getString("lastAttendanceMonth"))
            assertEquals(months[1],receipt.getString("startMonth"))
            assertEquals(months[2],receipt.getString("endMonthExclusive"))
            assertFalse(receipt.getBoolean("canDecide"));assertFalse(receipt.getBoolean("canWithdraw"))
            assertEquals(receipt.toString(),read("/enrollment-stops/"+stopId).toString())
            assertTrue(rows("/enrollment-stops?limit=25&studentId="+ahmed).isEmpty())
            unchanged(current);unchanged(sibling)
            capture("approved-receipt")
            stage="w28-confirmed-detail"
            tap(action("Mitteilung öffnen"))
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.Stops(id=stopId)}
            shown(label("Pause erfasst"));showMonths()
            shown(hasText(omarName,substring=true) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading))
            for(action in listOf("Antrag genehmigen","Antrag ablehnen","Antrag zurückziehen"))
                compose.onAllNodesWithText(action,substring=false).assertCountEquals(0)
            capture("authorized-detail")
            signOut()

            // Another signed Guardian must not see the selected pupil, stop or
            // invoice, or be able to submit a pause on that child's behalf.
            stage="w28-other-guardian-denial"
            signIn("guardian-other",Persona.Guardian)
            assertEquals(setOf(other),rows("/me/children?limit=100").map{it.getString("id")}.toSet())
            denied404("/enrollment-stops/"+stopId)
            denied404("/finance/invoices/"+current.getString("id"))
            denied404("/enrollment-stops",JSONObject().put("studentId",omar).put("lastAttendanceMonth",months[0])
                .put("duration","one_month").put("reason","Unauthorized synthetic pause"),"POST")
            tap(childrenTab())
            compose.waitUntil(25_000){nav.value.child==other}
            tap(action("Teilnahmepause"))
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.Stops(student=other)}
            shown(hasText(otherName,substring=true) and isSelected()).assertIsSelected()
            compose.onAllNodesWithText(omarName,substring=true).assertCountEquals(0)
            capture("other-child-scope")
            signOut()

            // The authorized finance persona proves the actual ledger effect;
            // subsequent-month unpaid charge is canceled, not the current month.
            stage="w28-finance-effect"
            signIn("finance",Persona.Admin)
            unchanged(current);unchanged(sibling)
            val cancelled=invoice(future.getString("id"))
            assertEquals(omar,cancelled.getString("studentId"))
            assertEquals(months[1],cancelled.getString("period"))
            assertEquals("cancelled",cancelled.getString("state"))
            assertEquals(0L,cancelled.getLong("balanceMinor"))
            assertEquals(future.getLong("totalMinor"),cancelled.getLong("totalMinor"))
            assertTrue(cancelled.getInt("revision")>future.getInt("revision"))
            signOut()
            stage="w28-admin-upcoming-notice"
            signIn("admin",Persona.Admin)
            assertTrue(rows("/enrollment-stops?limit=25&status=approved&pauseMonth="+months[1]).any{it.getString("id")==stopId})
            assertFalse(rows("/enrollment-stops?limit=25&status=approved&pauseMonth="+months[0]).any{it.getString("id")==stopId})
            val options=read("/enrollment-stops/options")
            assertEquals(months[0],options.getString("schoolMonth"))
            val count=options.getLong("upcomingPauseCount")
            assertTrue(count>=1)
            val dateLabel=java.time.YearMonth.parse(months[1]).format(java.time.format.DateTimeFormatter.ofPattern("LLLL yyyy",java.util.Locale.GERMAN))
            val countLabel=java.text.NumberFormat.getIntegerInstance(java.util.Locale.GERMAN).format(count)
            val badge=hasClickAction() and label("Teilnahmepausen im "+dateLabel) and label(countLabel)
            shown(badge).assertIsEnabled()
            capture("admin-home-count")
            tap(badge);compose.waitUntil(25_000){nav.value.page==WorkspacePage.Stops()}
            shown(action("Nächster Monat") and isSelected())
            val upcomingRow=hasClickAction() and hasText(omarName,substring=true) and hasText("Pause erfasst",substring=true)
            tap(upcomingRow);compose.waitUntil(25_000){nav.value.page==WorkspacePage.Stops(id=stopId)}
            shown(label("Pause erfasst"))
            for(action in listOf("Antrag genehmigen","Antrag ablehnen","Antrag zurückziehen"))
                compose.onAllNodesWithText(action,substring=false).assertCountEquals(0)
            capture("admin-upcoming-notice")
            signOut()
            stage="w28-final-guardian-reread"
            signIn("guardian-ar",Persona.Guardian)
            val finalRows=rows("/enrollment-stops?limit=25&studentId="+omar)
            assertEquals(1,finalRows.size);assertEquals(stopId,finalRows.single().getString("id"))
            assertEquals("approved",finalRows.single().getString("state"))
            unchanged(current);unchanged(sibling)
        }catch(failure:Throwable){
            val line=failure.stackTrace.firstOrNull{it.className.startsWith(NativeGuardianPauseTest::class.java.name)}?.lineNumber?:-1
            android.util.Log.e("MadrastyNativeQA","Native W28 stage="+stage+" sourceLine="+line+" type="+failure.javaClass.simpleName)
            throw failure
        }finally{
            if(model.session!=null)signOut()
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
