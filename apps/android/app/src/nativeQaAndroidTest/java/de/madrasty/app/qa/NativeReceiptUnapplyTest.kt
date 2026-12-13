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

class NativeReceiptUnapplyTest {
    @get:Rule val compose=createComposeRule()
    @Test fun uiT0610NativeReceiptUnapplyReturnsFromReviewThenCommitsOnce(){
        val i=InstrumentationRegistry.getInstrumentation()
        val context=i.targetContext
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        assertEquals("receipt-unapply",InstrumentationRegistry.getArguments().getString("receiptRefundGate"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val scope=fixture.getJSONObject("receiptUnapply")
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
        fun signal(stage:String)=context.filesDir.resolve("native-qa-receipt-unapply-"+stage)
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
        fun text(value:String)=hasText(value,substring=false)
        fun action(value:String)=hasClickAction() and text(value)
        fun tap(value:String)=visible(action(value)).assertIsEnabled().performTouchInput{click()}
        fun capture(stage:String,target:SemanticsNodeInteraction){
            val bitmap=target.assertIsDisplayed().captureToImage().asAndroidBitmap()
            val resolver=context.contentResolver
            val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
                put(MediaStore.MediaColumns.DISPLAY_NAME,"admin-de-receipt-unapply-"+stage+".png")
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
            assertEquals("staff",original.getString("scope"))
            assertTrue(original.getBoolean("canPost"))
            assertEquals(4500,original.getInt("activeMinor"))
            assertEquals(0,original.optJSONArray("refunds")?.length()?:0)
            val allocation=original.getJSONArray("allocations").getJSONObject(0)
            assertEquals(allocationId,allocation.getString("id"))
            assertEquals(invoiceId,allocation.getString("invoiceId"))
            assertEquals(0,initialInvoice.getInt("balanceMinor"))

            val unapply="Zuordnung aufheben"
            val edit="Bearbeitung fortsetzen"
            val confirm="Bestätigen"
            val success="Zuordnung korrigiert"
            val resultNotice=hasTestTag("receipt-operation-result") and text(success)
            val expectedReason="Synthetische Buchungskorrektur im isolierten Test"
            val namedAllocation=hasText(initialInvoice.getString("invoiceNumber"),substring=true) and hasClickAction() and
                SemanticsMatcher.keyIsDefined(androidx.compose.ui.semantics.SemanticsProperties.Selected)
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
                visible(amount("Verfügbar für Zuordnung · 45.00 EUR"))
                phase="$run-no-payout"
                visible(refundNotice)
                phase="$run-exact-reason"
                visible(text(de.madrasty.app.ui.isolate(expectedReason)))
                phase="$run-confirm-available"
                visible(text(confirm)).assertIsEnabled()
                compose.onAllNodes(resultNotice).assertCountEquals(0)
            }
            phase="actual-unapply-editor"
            tap(unapply)
            visible(namedAllocation).assertIsNotSelected().performTouchInput{click()}
            visible(namedAllocation).assertIsSelected()
            visible(reason).performTextReplacement(expectedReason)
            visible(reason).assertTextContains(expectedReason)
            realReview("first")
            phase="return-from-preview"
            tap(edit)
            phase="returned-retains-reason"
            // The keyed editor is inserted while the prior (shorter) review's
            // scroll offset is still settling. Prove the exact draft matched,
            // then positively reveal that same field, never an alternate node.
            val retainedReason=node(reason).assertTextContains(expectedReason)
            repeat(3){
                if(!retainedReason.isDisplayed())retainedReason.performScrollTo()
                compose.waitForIdle()
            }
            try{
                compose.waitUntil(4_000){retainedReason.isDisplayed()}
                retainedReason.assertIsDisplayed().assertTextContains(expectedReason)
            }catch(failure:Throwable){
                val mounted=compose.onAllNodes(reason).fetchSemanticsNodes().size
                val frame=if(mounted==1)retainedReason.fetchSemanticsNode().boundsInWindow else null
                android.util.Log.e("MadrastyNativeQA","Unapply return field mounted=$mounted bounds=$frame")
                throw failure
            }
            phase="returned-retains-allocation"
            visible(namedAllocation).assertIsSelected()
            compose.onAllNodes(text(confirm)).assertCountEquals(0)
            assertTrue(original.toString()==read(rpath).toString())
            assertTrue(initialInvoice.toString()==read(ipath).toString())
            phase="returned-capture"
            capture("returned",reason)
            realReview("second")
            phase="real-confirm-and-held-result"
            mark("armed")
            tap(confirm)
            compose.waitUntil(20_000){signal("held").isFile}
            val busy=visible(text(confirm)).assertIsNotEnabled()
            busy.performTouchInput{click()}
            compose.onAllNodes(resultNotice).assertCountEquals(0)
            capture("held",text(confirm))
            // The held POST owns this app repository's mutex. The host
            // independently verified the signed ledger before posting held.
            compose.onAllNodes(resultNotice).assertCountEquals(0)
            mark("release")
            phase="corrected-after-real-delivery"
            val completion=visible(resultNotice)
            capture("confirmed",completion)
            phase="signed-app-readback-after-real-delivery"
            val finalReceipt=read(rpath)
            val finalInvoice=read(ipath)
            assertEquals(original.getInt("revision")+1,finalReceipt.getInt("revision"))
            assertEquals(4500,finalReceipt.getInt("activeMinor"))
            assertEquals(0,finalReceipt.getInt("appliedMinor"))
            assertEquals(4500,finalReceipt.getInt("remainderMinor"))
            assertEquals("needs_matching",finalReceipt.getString("state"))
            assertEquals(0,finalReceipt.optJSONArray("refunds")?.length()?:0)
            val history=finalReceipt.getJSONArray("history").let{a->(0 until a.length()).map(a::getJSONObject)}
            assertEquals(1,history.count{it.getInt("revision")>original.getInt("revision")})
            val posting=history.single{it.getInt("revision")==finalReceipt.getInt("revision")}
            assertEquals("unapply",posting.getString("kind"))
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
            phase="rendered-authoritative-matching-state"
            visible(hasText("Abgleich erforderlich",substring=true))
            visible(amount("Verfügbar für Zuordnung · 45.00 EUR"))
            compose.onAllNodes(text(confirm)).assertCountEquals(0)
            compose.runOnIdle{assertEquals(actor,model.session?.actor);assertEquals(WorkspacePage.Receipts(receiptId),navigation.page)}
            mark("verified")
        }catch(failure:Throwable){
            val line=failure.stackTrace.firstOrNull{it.className.startsWith(NativeReceiptUnapplyTest::class.java.name)}?.lineNumber?:-1
            android.util.Log.e("MadrastyNativeQA","Native receipt unapply stage=$phase sourceLine=$line type=${failure.javaClass.simpleName}")
            throw failure
        }finally{store.clear()}
    }
}
