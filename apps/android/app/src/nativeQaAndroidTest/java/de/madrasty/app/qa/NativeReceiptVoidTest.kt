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

class NativeReceiptVoidTest {
    @get:Rule val compose=createComposeRule()
    @Test fun uiT0610NativeReceiptVoidReturnsFromReviewThenCommitsOnce(){
        val i=InstrumentationRegistry.getInstrumentation()
        val context=i.targetContext
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        assertEquals("receipt-void",InstrumentationRegistry.getArguments().getString("receiptRefundGate"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val scope=fixture.getJSONObject("receiptVoid")
        val email=fixture.getJSONObject("emails").getString("admin")
        assertTrue(email.matches(Regex("qa-[a-f0-9]{32}\\.admin@madrasty\\.invalid")))
        val receiptId=scope.getString("receiptId")
        val invoiceId=scope.getString("invoiceId")
        val allocationId=scope.getString("allocationId")
        val navigation=SchoolNavigation().apply{open(WorkspacePage.Receipts(receiptId))}
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        i.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun signal(stage:String)=context.filesDir.resolve("native-qa-receipt-void-"+stage)
        fun mark(stage:String){ assertTrue(signal(stage).createNewFile()) }
        fun read(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).getJSONObject("data")}
        val rpath="/finance/receipts/$receiptId"
        val ipath="/finance/invoices/$invoiceId"
        fun node(match:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            return compose.onNode(match)
        }
        fun show(found:SemanticsNodeInteraction):SemanticsNodeInteraction{
            if(!found.isDisplayed()){
                // The same vertical Receipt owner replaces editor content
                // with a shorter local review at the moment of this scroll.
                // Recheck the exact mounted target against the settled layout.
                found.performScrollTo()
                compose.waitForIdle()
                if(!found.isDisplayed())found.performScrollTo()
                compose.waitUntil(4_000){found.isDisplayed()}
            }
            return found.assertIsDisplayed()
        }
        fun visible(match:SemanticsMatcher)=show(node(match))
        fun text(value:String)=hasText(value,substring=false)
        fun action(value:String)=hasClickAction() and text(value)
        fun tap(value:String)=visible(action(value)).assertIsEnabled().performTouchInput{click()}
        fun capture(stage:String,target:SemanticsNodeInteraction){
            val bitmap=target.assertIsDisplayed().captureToImage().asAndroidBitmap()
            val resolver=context.contentResolver
            val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
                put(MediaStore.MediaColumns.DISPLAY_NAME,"admin-de-receipt-void-"+stage+".png")
                put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
                put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
                put(MediaStore.MediaColumns.IS_PENDING,1)
            }))
            try{
                requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
                resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
            }finally{bitmap.recycle()}
        }
        fun capture(stage:String,match:SemanticsMatcher)=capture(stage,visible(match))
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
            fun cash()=read("/finance/cashbook").getInt("balanceMinor")
            val originalCash=cash()
            assertEquals("staff",original.getString("scope"))
            assertTrue(original.getBoolean("canPost"))
            assertEquals(4500,original.getInt("activeMinor"))
            assertEquals(0,original.optJSONArray("refunds")?.length()?:0)
            val allocation=original.getJSONArray("allocations").getJSONObject(0)
            assertEquals(allocationId,allocation.getString("id"))
            assertEquals(invoiceId,allocation.getString("invoiceId"))
            assertEquals("cash",original.getString("method"))
            assertEquals(4500,original.getInt("appliedMinor"))
            assertEquals(0,original.getInt("remainderMinor"))
            assertEquals(0,initialInvoice.getInt("balanceMinor"))
            assertEquals("paid",initialInvoice.getString("state"))
            assertTrue(allocation.isNull("reversedAt"))

            val voidAction="Beleg stornieren"
            val edit="Bearbeitung fortsetzen"
            val confirm="Bestätigen"
            val success=hasTestTag("receipt-operation-result") and text("Zuordnung korrigiert")
            val expectedReason="Synthetische Buchungskorrektur im isolierten Test"
            val reason=hasSetTextAction() and text("Begründung")
            val refundNotice=text("Die Buchungskorrektur löst keine Rückzahlung aus.")
            fun amount(line:String):SemanticsMatcher=SemanticsMatcher("exact rendered synthetic preview amount"){node->
                androidx.compose.ui.semantics.SemanticsProperties.Text in node.config&&
                node.config[androidx.compose.ui.semantics.SemanticsProperties.Text].any{
                    it.text.replace(Regex("[\u061c\u200e\u200f\u2066-\u2069]"),"")==line
                }
            }
            fun realReview(run:String){
                phase="$run-open-preview"
                tap("Vorschau")
                phase="$run-prior-balance"
                visible(amount("Offen vorher · 0.00 EUR"))
                phase="$run-reopened-balance"
                visible(amount("Offen nachher · 45.00 EUR"))
                phase="$run-remaining-allocation"
                // The original receipt and the local Void review legitimately
                // both show zero remainder. ReceiptDetails renders the original
                // ReceiptDocument first, then the review's own exact total.
                val remainder=compose.onAllNodes(amount("Verfügbar für Zuordnung · 0.00 EUR"))
                compose.waitUntil(20_000){remainder.fetchSemanticsNodes().size==2}
                show(remainder.onLast())
                phase="$run-no-payout"
                visible(refundNotice)
                phase="$run-exact-reason"
                visible(text(de.madrasty.app.ui.isolate(expectedReason)))
                phase="$run-confirm-available"
                visible(text(confirm)).assertIsEnabled()
                compose.onAllNodes(success).assertCountEquals(0)
            }
            phase="actual-unapply-editor"
            tap(voidAction)
            visible(reason).performTextReplacement(expectedReason)
            visible(reason).assertTextContains(expectedReason)
            assertEquals(0,compose.onAllNodes(hasText(initialInvoice.getString("invoiceNumber"),substring=true) and hasClickAction() and
                SemanticsMatcher.keyIsDefined(androidx.compose.ui.semantics.SemanticsProperties.Selected)).fetchSemanticsNodes().size)
            realReview("first")
            phase="return-from-preview"
            tap(edit)
            phase="returned-retains-reason"
            visible(reason).assertTextContains(expectedReason)
            compose.onAllNodes(text(confirm)).assertCountEquals(0)
            assertTrue(original.toString()==read(rpath).toString())
            assertTrue(initialInvoice.toString()==read(ipath).toString())
            assertEquals(originalCash,cash())
            phase="returned-capture"
            capture("returned",reason)
            realReview("second")
            phase="real-confirm-and-held-result"
            mark("armed")
            tap(confirm)
            compose.waitUntil(20_000){signal("held").isFile}
            val busy=visible(text(confirm)).assertIsNotEnabled()
            busy.performTouchInput{click()}
            compose.onAllNodes(success).assertCountEquals(0)
            capture("held",text(confirm))
            // The held POST owns this app repository mutex. The host already
            // verified signed authority before publishing the held marker.
            compose.onAllNodes(success).assertCountEquals(0)
            mark("release")
            phase="signed-app-readback-after-delivery"
            val finalReceipt=read(rpath)
            val finalInvoice=read(ipath)
            assertEquals(original.getInt("revision")+1,finalReceipt.getInt("revision"))
            assertEquals(4500,finalReceipt.getInt("amountMinor"))
            assertEquals(0,finalReceipt.getInt("activeMinor"))
            assertEquals(0,finalReceipt.getInt("appliedMinor"))
            assertEquals(0,finalReceipt.getInt("remainderMinor"))
            assertEquals("voided",finalReceipt.getString("state"))
            assertEquals(0,finalReceipt.optJSONArray("refunds")?.length()?:0)
            val history=finalReceipt.getJSONArray("history").let{a->(0 until a.length()).map(a::getJSONObject)}
            assertEquals(1,history.count{it.getInt("revision")>original.getInt("revision")})
            val posting=history.single{it.getInt("revision")==finalReceipt.getInt("revision")}
            assertEquals("void_receipt",posting.getString("kind"))
            val priorHistory=original.getJSONArray("history").let{a->(0 until a.length()).map{a.getJSONObject(it).toString()}}
            assertEquals(priorHistory,history.filter{it.getInt("revision")<=original.getInt("revision")}.map{it.toString()})
            val settledCash=cash()
            assertEquals(originalCash-4500,settledCash)
            assertEquals(expectedReason,posting.getString("reason"))
            val after=finalReceipt.getJSONArray("allocations")
            assertEquals(1,after.length())
            val former=after.getJSONObject(0)
            assertEquals(allocationId,former.getString("id"))
            assertEquals(invoiceId,former.getString("invoiceId"))
            assertEquals(4500,former.getInt("amountMinor"))
            assertFalse(former.isNull("reversedAt"))
            assertEquals(initialInvoice.getString("studentId"),finalInvoice.getString("studentId"))
            assertEquals(initialInvoice.getString("period"),finalInvoice.getString("period"))
            assertEquals(initialInvoice.getInt("revision")+1,finalInvoice.getInt("revision"))
            assertEquals(4500,finalInvoice.getInt("balanceMinor"))
            assertEquals(0,finalInvoice.getInt("allocatedMinor"))
            assertEquals("unpaid",finalInvoice.getString("state"))
            assertEquals(initialInvoice.getJSONArray("receiptIds").toString(),finalInvoice.getJSONArray("receiptIds").toString())
            phase="voided-after-real-delivery"
            // The app notice and receipt history are independent owners.
            visible(success)
            val voidedState=hasText("Buchhalterisch storniert ·",substring=true)
            visible(voidedState)
            // Confirm the terminal event from the refreshed document, not
            // merely the success notice or the signed HTTP response.
            compose.runOnIdle{assertEquals(actor,model.session?.actor)}
            tap("Buchungsverlauf")
            capture("confirmed",text("Buchhalterisch storniert"))
            compose.onAllNodes(text(confirm)).assertCountEquals(0)
            compose.runOnIdle{assertEquals(actor,model.session?.actor);assertEquals(WorkspacePage.Receipts(receiptId),navigation.page)}
            mark("verified")
        }catch(failure:Throwable){
            val line=failure.stackTrace.firstOrNull{it.className.startsWith(NativeReceiptVoidTest::class.java.name)}?.lineNumber?:-1
            android.util.Log.e("MadrastyNativeQA","Native receipt void stage=$phase sourceLine=$line type=${failure.javaClass.simpleName}")
            throw failure
        }finally{store.clear()}
    }
}
