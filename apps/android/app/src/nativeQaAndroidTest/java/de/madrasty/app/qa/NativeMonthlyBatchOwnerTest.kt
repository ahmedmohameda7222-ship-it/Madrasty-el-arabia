package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.content.res.Configuration
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.material3.Surface
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.R
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.SchoolNavigation
import de.madrasty.app.identity.SchoolWorkspace
import de.madrasty.app.identity.WorkspacePage
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTheme
import de.madrasty.app.ui.isolate
import java.time.YearMonth
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

/** W16 actual owner workflow, bound to the private four-state synthetic fixture. */
class NativeMonthlyBatchOwnerTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext
    private fun JSONArray.rows()=(0 until length()).map(::getJSONObject)
    private val nav=mutableStateOf(SchoolNavigation())
    private lateinit var model:IdentityViewModel
    private lateinit var store:ViewModelStore
    private lateinit var fixture:JSONObject
    private fun g(id:Int,vararg args:Any):String=context.createConfigurationContext(Configuration(context.resources.configuration).apply{setLocale(Locale.GERMAN)}).getString(id,*args)
    private fun text(label:String)=hasText(label,substring=false)
    private fun exact(match:SemanticsMatcher):SemanticsNodeInteraction{
        compose.waitUntil(25_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
        return compose.onNode(match)
    }
    private fun shown(match:SemanticsMatcher)=exact(match).let{if(!it.isDisplayed())it.performScrollTo();it.assertIsDisplayed()}
    private fun touch(match:SemanticsMatcher){shown(match and hasClickAction()).assertIsEnabled().performTouchInput{click()}}
    private fun api(path:String,body:JSONObject?=null,method:String=if(body==null)"GET" else "POST"):Any=runBlocking(Dispatchers.Main.immediate){
        JSONObject(model.schoolRequest(path,body,method,if(method=="GET")null else UUID.randomUUID().toString())).get("data")
    }
    private fun obj(path:String)=api(path) as JSONObject
    private fun list(path:String)=(api(path) as JSONArray).rows()
    private fun signIn(principal:String,persona:Persona){
        val email=fixture.getJSONObject("emails").getString(principal)
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.[a-z-]+@madrasty\\.invalid")))
        compose.runOnIdle{nav.value=SchoolNavigation();model.signIn(email,fixture.getString("password"))}
        compose.waitUntil(45_000){!model.pending&&model.session!=null}
        assertNull(model.failure);assertEquals(persona,model.session?.actor?.persona)
    }
    private fun signOut(){compose.runOnIdle{model.signOut(false)};compose.waitUntil(45_000){!model.pending&&model.session==null};assertNull(model.failure)}
    private fun capture(stage:String){
        compose.waitForIdle();instrumentation.waitForIdleSync()
        val root=instrumentation.uiAutomation.rootInActiveWindow
        try{assertEquals("Raster must belong to actual fixture app",context.packageName,root?.packageName?.toString())}finally{root?.recycle()}
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot());val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"native-w16-$stage.png");put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa");put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))};resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)}finally{bitmap.recycle()}
    }

    @Test fun nativeW16MonthlyBatchFourStatusesAndInlinePayerRetry(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN);assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText());store=ViewModelStore()
        instrumentation.runOnMainSync{model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]}
        compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Surface{model.session?.let{SchoolWorkspace(model,it,nav.value)}}}}}
        val binding=fixture.getJSONObject("monthlyBatchAcceptance")
        val period=YearMonth.parse(binding.getString("period"));val currentMonth=YearMonth.parse(binding.getString("currentMonth"))
        assertEquals(currentMonth.plusMonths(1),period)
        val ready=binding.getString("ready");val missing=binding.getString("missing");val stopped=binding.getString("stopped");val existing=binding.getString("existing")
        val priorId=binding.getString("priorId");val guardianId=binding.getString("guardianId");val guardianName=binding.getString("guardianName")
        val payerPath="/finance/children/$missing/payer"
        fun invoices()=list("/finance/invoices?limit=100&period=$period")
        fun invoiceIds(rows:List<JSONObject>)=rows.map{it.getString("id")}.toSet()
        fun pupil(id:String):SemanticsMatcher{val person=binding.getJSONObject("names").getJSONObject(id);return hasText(person.getString("name"),substring=true) and hasText(person.getString("number"),substring=true)}
        val preview=text(g(R.string.fee_preview)) and hasClickAction()
        val confirm=text(g(R.string.fee_confirm)) and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button)
        val summaryTotal=hasTestTag("finance-preview-summary-total-EUR")
        fun summary(label:String,n:Int){shown(text(label+" · "+isolate(n.toString())))}
        fun counts(readyCount:Int,missingCount:Int,stoppedCount:Int,existingCount:Int){
            summary(g(R.string.fee_ready),readyCount)
            summary(g(R.string.fee_payer_missing)+" / "+g(R.string.fee_payer_inactive),missingCount)
            summary(g(R.string.fee_stopped),stoppedCount);summary(g(R.string.fee_existing),existingCount)
        }
        fun total(value:String){shown(summaryTotal).assertTextContains(g(R.string.fee_total)+" · "+isolate(value+" EUR"),substring=false)}
        fun amount(id:String){shown(hasTestTag("finance-preview-pupil-total-$id")).assertTextContains(g(R.string.fee_total)+" · "+isolate("34.00 EUR"),substring=false)}
        fun schoolPreview(){
            val classMode=text(g(R.string.fee_classes)) and hasClickAction() and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)
            touch(classMode);shown(classMode).assertIsSelected()
            val all=text(g(R.string.fee_all_classes)) and hasClickAction() and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)
            shown(all).assertIsSelected();touch(preview)
            shown(text(g(R.string.fee_preview)+" · "+isolate(period.toString())))
        }
        var phase="setup"
        try{
            signIn("finance",Persona.Admin);val actor=requireNotNull(model.session).actor
            val prior=obj("/finance/invoices/$priorId");assertEquals(existing,prior.getString("studentId"));assertEquals(3400,prior.getInt("totalMinor"));assertEquals(period.toString(),prior.getString("period"))
            assertEquals(setOf(priorId),invoiceIds(invoices()))
            val payerBefore=obj(payerPath);assertEquals(binding.getInt("missingRevision"),payerBefore.getInt("revision"));assertEquals(0,payerBefore.getJSONArray("designations").length())
            assertTrue(payerBefore.getJSONArray("choices").rows().any{it.getString("id")==guardianId&&it.getBoolean("activeAccount")})
            phase="open-monthly-period"
            touch(text(g(R.string.admin_start_invoice)))
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.IssueInvoices()}
            val monthOpen=hasTestTag("finance-month-open") and hasClickAction()
            val format=DateTimeFormatter.ofPattern("LLLL yyyy",Locale.GERMAN)
            shown(monthOpen).assertTextContains(currentMonth.format(format),substring=true)
            touch(monthOpen)
            if(period.year!=currentMonth.year){assertEquals(currentMonth.year+1,period.year);touch(text("+"))}
            touch(hasTestTag("finance-month-choice-${period.monthValue}"))
            shown(monthOpen).assertTextContains(period.format(format),substring=true)
            assertTrue(shown(text(g(R.string.fee_monthly)) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)).assertIsSelected().isDisplayed())
            phase="four-statuses"
            schoolPreview();counts(1,1,1,1);total("34.00")
            for(id in listOf(ready,missing,stopped,existing))shown(pupil(id))
            for(label in listOf(R.string.fee_ready,R.string.fee_payer_missing,R.string.fee_stopped,R.string.fee_existing))shown(text(g(label)))
            amount(ready);shown(confirm).assertIsEnabled();assertEquals(setOf(priorId),invoiceIds(invoices()))
            capture("four-states")
            phase="repair-missing-payer"
            touch(text(g(R.string.fee_payer)))
            val guardian=hasText(guardianName,substring=true) and hasClickAction() and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)
            touch(guardian);shown(guardian).assertIsSelected()
            shown(confirm).assertIsNotEnabled()
            touch(text(g(R.string.school_save)))
            shown(hasText("Zahler gespeichert.",substring=true))
            val payerAfter=obj(payerPath);assertEquals(payerBefore.getInt("revision")+1,payerAfter.getInt("revision"))
            assertTrue(payerAfter.getJSONArray("designations").rows().any{it.getString("guardianId")==guardianId&&it.getString("effectiveFromMonth")==period.toString()})
            shown(monthOpen).assertTextContains(period.format(format),substring=true)
            compose.onAllNodes(confirm).assertCountEquals(0)
            assertEquals(setOf(priorId),invoiceIds(invoices()))
            phase="re-preview-exact-period"
            touch(preview);shown(text(g(R.string.fee_preview)+" · "+isolate(period.toString())))
            counts(2,0,1,1);total("68.00");amount(ready);amount(missing)
            shown(pupil(stopped));shown(pupil(existing));shown(confirm).assertIsEnabled()
            assertEquals(setOf(priorId),invoiceIds(invoices()));capture("repaired-review")
            phase="confirmed-exact-batch"
            touch(confirm)
            shown(text(g(R.string.fee_batch_result,2,1,1)))
            val after=invoices();assertEquals(3,after.size);assertEquals(setOf(ready,missing,existing),after.map{it.getString("studentId")}.toSet())
            assertTrue(after.all{it.getInt("totalMinor")==3400&&it.getString("period")==period.toString()&&it.getString("currency")=="EUR"})
            assertEquals(prior.toString(),obj("/finance/invoices/$priorId").toString())
            capture("batch-confirmed")
            phase="repeat-preview-no-duplicate"
            touch(text(g(R.string.fee_issue)))
            shown(monthOpen).assertTextContains(period.format(format),substring=true)
            schoolPreview();counts(0,0,1,3)
            shown(confirm).assertIsNotEnabled().performTouchInput{click()}
            shown(confirm).assertIsNotEnabled();assertEquals(invoiceIds(after),invoiceIds(invoices()))
            assertEquals(prior.toString(),obj("/finance/invoices/$priorId").toString())
            assertEquals(actor,model.session?.actor);capture("repeat-no-duplicate")
            phase="unauthorized-guardian"
            signOut();signIn("guardian-other",Persona.Guardian)
            try{api("/finance/invoice-previews",JSONObject().put("kind","monthly").put("period",period.toString()));fail("Guardian cannot issue a monthly school batch")}
            catch(error:HttpFailure){assertEquals(403,error.status)}
        }catch(error:Throwable){android.util.Log.e("MadrastyNativeQA","W16 monthly batch phase=$phase failure=${error.javaClass.simpleName}");throw error}
        finally{if(model.session!=null)signOut();instrumentation.runOnMainSync{store.clear()}}
    }
}
