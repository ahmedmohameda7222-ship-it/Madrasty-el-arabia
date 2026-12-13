package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.material3.Surface
import androidx.compose.ui.graphics.asAndroidBitmap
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

class NativeReceiptPartialRefundTest {
    @get:Rule val compose=createComposeRule()
    @Test fun uiT0610_nativeReceiptPartialRefundCancelThenConfirm(){
        val i=InstrumentationRegistry.getInstrumentation()
        val context=i.targetContext
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        assertEquals("receipt-partial-refund",InstrumentationRegistry.getArguments().getString("receiptRefundGate"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val scope=fixture.getJSONObject("receiptPartialRefund")
        val email=fixture.getJSONObject("emails").getString("admin")
        assertTrue(email.matches(Regex("qa-[a-f0-9]{32}\\.admin@madrasty\\.invalid")))
        val receiptId=scope.getString("receiptId")
        val invoiceId=scope.getString("invoiceId")
        val allocationId=scope.getString("allocationId")
        val today=scope.getString("date")
        val navigation=SchoolNavigation().apply{open(WorkspacePage.Receipts(receiptId))}
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        i.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun signal(stage:String)=context.filesDir.resolve("native-qa-receipt-refund-"+stage)
        fun mark(stage:String){ assertTrue(signal(stage).createNewFile()) }
        fun read(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).getJSONObject("data")}
        val rpath="/finance/receipts/$receiptId"
        val ipath="/finance/invoices/$invoiceId"
        fun node(match:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            return compose.onNode(match)
        }
        fun visible(match:SemanticsMatcher):SemanticsNodeInteraction{
            val found=node(match)
            if(!found.isDisplayed())found.performScrollTo()
            return found.assertIsDisplayed()
        }
        fun text(value:String)=hasText(value,substring=false)
        fun action(value:String)=hasClickAction() and text(value)
        fun tap(value:String)=visible(action(value)).assertIsEnabled().performTouchInput{click()}
        fun capture(stage:String,match:SemanticsMatcher){
            val bitmap=visible(match).captureToImage().asAndroidBitmap()
            val resolver=context.contentResolver
            val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
                put(MediaStore.MediaColumns.DISPLAY_NAME,"admin-de-receipt-partial-refund-"+stage+".png")
                put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
                put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
                put(MediaStore.MediaColumns.IS_PENDING,1)
            }))
            try{
                requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
                resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
            }finally{bitmap.recycle()}
        }
        var phase="setup"
        try{
            compose.setContent{InterfaceLanguageProvider("de",{}){
                SchoolTheme(darkMode=false){Surface{model.session?.let{SchoolWorkspace(model,it,navigation)}}}
            }}
            i.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            val original=read(rpath)
            val initialInvoice=read(ipath)
            assertEquals("staff",original.getString("scope"))
            assertTrue(original.getBoolean("canPost"))
            assertEquals(4500,original.getInt("activeMinor"))
            assertEquals(0,original.optJSONArray("refunds")?.length()?:0)
            val allocation=original.getJSONArray("allocations").getJSONObject(0)
            assertEquals(allocationId,allocation.getString("id"))
            assertEquals(invoiceId,allocation.getString("invoiceId"))
            assertEquals(0,initialInvoice.getInt("balanceMinor"))
            val open="Erstattung erfassen"
            val confirm="Erstattung bestätigen"
            val success="Erstattung erfasst"
            val reason="Synthetische Teilrückzahlung"
            fun field(label:String)=hasSetTextAction() and text(label)
            fun stage(attempt:String){
                phase="$attempt-open"
                tap(open)
                // Wait for this newly mounted real form, including its
                // current provider date/options; success still cannot exist.
                val submit=visible(text(confirm))
                phase="$attempt-before-input"
                submit.assertIsNotEnabled()
                phase="$attempt-stage-amount"
                visible(field("Betrag")).performTextReplacement("1.00")
                phase="$attempt-stage-reason"
                visible(field("Begründung")).performTextReplacement(reason)
                phase="$attempt-staged-assertions"
                // performTextReplacement invokes actual field semantics and doesn't require
                // focusing an IME; use exact staged fields before a real control touch.
                node(field("Betrag")).assertTextContains("1.00")
                node(field("Begründung")).assertTextContains(reason)
                visible(action(confirm)).assertIsEnabled()
                compose.onAllNodes(text(success)).assertCountEquals(0)
            }
            stage("first")
            phase="actual-disclosure-cancel"
            // The currently approved UI cancels by folding the same actual
            // refund disclosure; there is no separate Cancel dialog/action.
            tap(open)
            compose.onAllNodes(action(confirm)).assertCountEquals(0)
            assertEquals(original.toString(),read(rpath).toString())
            assertEquals(initialInvoice.toString(),read(ipath).toString())
            capture("cancelled",action(open))
            stage("second")
            phase="arm-and-touch-confirm"
            mark("armed")
            tap(confirm)
            phase="await-real-provider-held"
            compose.waitUntil(20_000){signal("held").isFile}
            phase="real-accepted-response-held"
            val busy=visible(text(confirm))
            busy.assertIsNotEnabled()
            compose.onAllNodes(text(success)).assertCountEquals(0)
            busy.performTouchInput{click()}
            compose.onAllNodes(text(success)).assertCountEquals(0)
            capture("held",text(confirm))
            mark("release")
            capture("confirmed",text(success))
            val finalReceipt=read(rpath)
            val refunds=finalReceipt.getJSONArray("refunds")
            assertEquals(1,refunds.length())
            val refund=refunds.getJSONObject(0)
            assertEquals(100,refund.getInt("amountMinor"))
            assertEquals(today,refund.getString("refundedDate"))
            // One application command adds exactly three ledger postings:
            // unapply original, reallocate retained balance, then refund.
            val start=original.getInt("revision")
            assertEquals(start+3,finalReceipt.getInt("revision"))
            val appended=finalReceipt.getJSONArray("history").let{a->
                (0 until a.length()).map(a::getJSONObject).filter{it.getInt("revision")>start}.sortedBy{it.getInt("revision")}
            }
            assertEquals(listOf(start+1,start+2,start+3),appended.map{it.getInt("revision")})
            assertEquals(listOf("unapply","allocate","refund"),appended.map{it.getString("kind")})
            val corrected=finalReceipt.getJSONArray("allocations").let{a->(0 until a.length()).map(a::getJSONObject)}
            assertEquals(2,corrected.size)
            val former=corrected.single{it.getString("id")==allocationId}
            assertEquals(invoiceId,former.getString("invoiceId"))
            assertEquals(4500,former.getInt("amountMinor"))
            assertFalse(former.isNull("reversedAt"))
            val replacement=corrected.single{it.isNull("reversedAt")}
            assertEquals(invoiceId,replacement.getString("invoiceId"))
            assertEquals(4400,replacement.getInt("amountMinor"))
            assertEquals(4400,finalReceipt.getInt("activeMinor"))
            assertEquals(4400,finalReceipt.getInt("appliedMinor"))
            assertEquals(0,finalReceipt.getInt("remainderMinor"))
            val reopened=read(ipath)
            assertEquals(initialInvoice.getString("studentId"),reopened.getString("studentId"))
            assertEquals(initialInvoice.getString("period"),reopened.getString("period"))
            assertEquals(100,reopened.getInt("balanceMinor"))
            assertEquals(4400,reopened.getInt("allocatedMinor"))
            assertEquals("partial",reopened.getString("state"))
            assertEquals(initialInvoice.getJSONArray("receiptIds").toString(),reopened.getJSONArray("receiptIds").toString())
            compose.runOnIdle{assertEquals(actor,model.session?.actor);assertEquals(WorkspacePage.Receipts(receiptId),navigation.page)}
            mark("verified")
        }catch(failure:Throwable){
            val line=failure.stackTrace.firstOrNull{it.className.startsWith(NativeReceiptPartialRefundTest::class.java.name)}?.lineNumber?:-1
            android.util.Log.e("MadrastyNativeQA","Native refund stage=$phase sourceLine=$line type=${failure.javaClass.simpleName}")
            throw failure
        }finally{store.clear()}
    }
}
