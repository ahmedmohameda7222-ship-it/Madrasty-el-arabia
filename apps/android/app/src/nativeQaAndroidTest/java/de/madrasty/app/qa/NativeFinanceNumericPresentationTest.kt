package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.material3.Surface
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.sp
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

/** Two actual numeric consumers only. No acceptance or chart claim beyond these scopes. */
class NativeFinanceNumericPresentationTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun appOwnsActiveWindow():Boolean {
        var focused=false
        instrumentation.runOnMainSync{
            focused=android.view.inspector.WindowInspector.getGlobalWindowViews().any{it.hasWindowFocus()}
        }
        val owner=instrumentation.uiAutomation.rootInActiveWindow?.packageName?.toString()
        return focused&&owner==context.packageName
    }

    private fun capture(stage:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        compose.waitUntil(8_000){appOwnsActiveWindow()}
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        if(!appOwnsActiveWindow()){
            bitmap.recycle()
            error("Unexpected external window obscured Native Finance capture")
        }
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"finance-de-numeric-$stage.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT1213NativeSettledSummaryAndSignedCashbook(){
        val args=InstrumentationRegistry.getArguments()
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",args.getString("fixtureMode"))
        assertEquals("numeric-cold",args.getString("financeNumericGate"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val numeric=fixture.getJSONObject("numericFinance")
        val email=fixture.getJSONObject("emails").getString("finance")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.finance@madrasty\\.invalid")))
        val student=numeric.getString("studentId").also{check(it.matches(Regex("[a-f0-9-]{36}")))}
        val period=numeric.getString("period").also{check(it.matches(Regex("[0-9]{4}-[0-9]{2}")))}
        val invoice="/finance/invoices/"+numeric.getString("invoiceId")
        val summary="/finance/reports/summary?period=$period&studentId=$student"
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun marker(stage:String)=context.filesDir.resolve("native-qa-finance-numeric-$stage")
        fun mark(stage:String){check(marker(stage).createNewFile())}
        fun read(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).getJSONObject("data")}
        fun textNode(match:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            return compose.onNode(match).performScrollTo().assertIsDisplayed()
        }
        fun assertPrimaryMetric(node:SemanticsNodeInteraction,stage:String){
            val results=mutableListOf<TextLayoutResult>()
            node.performSemanticsAction(SemanticsActions.GetTextLayoutResult){get->assertTrue(get(results))}
            assertEquals(1,results.size)
            val rendered=results.single()
            assertEquals(36.sp,rendered.layoutInput.style.fontSize)
            assertEquals(44.sp,rendered.layoutInput.style.lineHeight)
            assertEquals("tnum",rendered.layoutInput.style.fontFeatureSettings)
            val input=rendered.layoutInput
            val nodeBounds=node.fetchSemanticsNode().boundsInRoot
            val visibleOffsets=input.text.text.indices.filter{offset->
                val char=input.text.text[offset]
                !char.isWhitespace()&&Character.getType(char)!=Character.FORMAT.toInt()
            }
            val visibleBoxes=visibleOffsets.map(rendered::getBoundingBox)
            // MultiParagraph.width may report the unused input width constraint.
            // Compare real line and visible-character cells to the measured AND
            // ancestor-clipped text node instead. The small tolerance is for
            // fractional layout coordinates only, not a whole clipped pixel.
            val width=minOf(rendered.size.width.toFloat(),nodeBounds.width)
            val height=minOf(rendered.size.height.toFloat(),nodeBounds.height)
            val epsilon=0.01f
            fun fits(left:Float,top:Float,right:Float,bottom:Float):Boolean=
                listOf(left,top,right,bottom).all{it.isFinite()}&&left>=-epsilon&&top>=-epsilon&&
                    right>=left&&bottom>=top&&right<=width+epsilon&&bottom<=height+epsilon
            val linesFit=rendered.lineCount>0&&(0 until rendered.lineCount).all{line->
                !rendered.isLineEllipsized(line)&&fits(
                    rendered.getLineLeft(line),rendered.getLineTop(line),rendered.getLineRight(line),rendered.getLineBottom(line))
            }
            val glyphsFit=visibleOffsets.isNotEmpty()&&visibleOffsets.zip(visibleBoxes).all{(offset,box)->
                val line=rendered.getLineForOffset(offset)
                offset in rendered.getLineStart(line) until rendered.getLineEnd(line,visibleEnd=true)&&
                    box.width>0f&&box.height>0f&&fits(box.left,box.top,box.right,box.bottom)
            }
            val layoutFits=width>0f&&height>0f&&!rendered.didOverflowHeight&&
                !rendered.multiParagraph.didExceedMaxLines&&linesFit&&glyphsFit
            if(!layoutFits){
                val lines=(0 until rendered.lineCount).map{line->JSONObject()
                    .put("left",rendered.getLineLeft(line).toDouble())
                    .put("right",rendered.getLineRight(line).toDouble())
                    .put("top",rendered.getLineTop(line).toDouble())
                    .put("bottom",rendered.getLineBottom(line).toDouble())
                    .put("ellipsized",rendered.isLineEllipsized(line))}
                val geometry=JSONObject().put("stage",stage).put("linesFit",linesFit).put("visibleCellsFit",glyphsFit)
                    .put("overflowWidth",rendered.didOverflowWidth).put("overflowHeight",rendered.didOverflowHeight)
                    .put("exceededMaxLines",rendered.multiParagraph.didExceedMaxLines)
                    .put("layoutWidth",rendered.size.width).put("layoutHeight",rendered.size.height)
                    .put("paragraphWidth",rendered.multiParagraph.width.toDouble())
                    .put("paragraphHeight",rendered.multiParagraph.height.toDouble())
                    .put("minWidth",input.constraints.minWidth).put("maxWidth",input.constraints.maxWidth)
                    .put("minHeight",input.constraints.minHeight).put("maxHeight",input.constraints.maxHeight)
                    .put("nodeWidth",nodeBounds.width.toDouble()).put("nodeHeight",nodeBounds.height.toDouble())
                    .put("density",input.density.density.toDouble()).put("fontScale",input.density.fontScale.toDouble())
                    .put("lineCount",rendered.lineCount).put("maxLines",input.maxLines)
                    .put("lines",org.json.JSONArray(lines))
                if(visibleBoxes.isNotEmpty())geometry.put("visibleCellBounds",org.json.JSONArray(listOf(
                    visibleBoxes.minOf{it.left}.toDouble(),visibleBoxes.minOf{it.top}.toDouble(),
                    visibleBoxes.maxOf{it.right}.toDouble(),visibleBoxes.maxOf{it.bottom}.toDouble()
                )))
                // No text, IDs, images or credentials in logs. These are
                // character layout cells, not a measured raster ink boundary.
                android.util.Log.e("MadrastyNativeQA","Native primary metric layout "+geometry)
                runCatching{capture(stage)}.onFailure{
                    android.util.Log.e("MadrastyNativeQA","Native metric diagnostic capture unavailable: "+it.javaClass.simpleName)
                }
            }
            assertTrue("Primary numeric lines or visible character cells do not fit the real text node",layoutFits)
        }
        // Strip Unicode directional formatting only, independently of the
        // production money formatter, so sign, decimal scale and unit are tested.
        fun amount(expected:String)=SemanticsMatcher("exact money $expected"){node->
            (if(SemanticsProperties.Text in node.config) node.config[SemanticsProperties.Text] else emptyList())
                .any{it.text.replace(Regex("[\u061c\u200e\u200f\u2066-\u2069]"),"")==expected}
        }
        val outstanding=hasText("Offene Summe",substring=false)
        val zero=amount("0.00 EUR") and hasAnySibling(outstanding)
        val cash=amount("37.66 EUR") and hasAnySibling(hasText("Kassenbestand",substring=false))
        val debitText=SemanticsMatcher("exact signed ledger suffix -12.34 EUR"){node->
            (if(SemanticsProperties.Text in node.config) node.config[SemanticsProperties.Text] else emptyList())
                .any{it.text.replace(Regex("[\u061c\u200e\u200f\u2066-\u2069]"),"").endsWith(" · -12.34 EUR")}
        }
        try{
            compose.setContent{
                InterfaceLanguageProvider("de",{}){
                    SchoolTheme(darkMode=false){Surface{model.session?.let{session->SchoolWorkspace(model,session,nav)}}}
                }
            }
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            val beforeInvoice=read(invoice)
            assertEquals(0L,beforeInvoice.getLong("balanceMinor"))
            assertEquals(1,beforeInvoice.getJSONArray("receiptIds").length())
            val before=read(summary)
            assertEquals("staff",before.getString("scope"))
            val rows=before.getJSONArray("totals")
            assertEquals(1,rows.length())
            val total=rows.getJSONObject(0)
            assertEquals("EUR",total.getString("currency"))
            assertEquals(1,total.getInt("invoiceCount"))
            assertEquals(4500L,total.getLong("collectibleMinor"))
            assertEquals(4500L,total.getLong("appliedMinor"))
            assertEquals(0L,total.getLong("outstandingMinor"))

            // Start the existing routed consumer without testing an entry/back
            // scenario. Host holds only the next real matching scoped read.
            mark("armed")
            compose.runOnIdle{nav.open(WorkspacePage.FinanceReport(student,period))}
            compose.waitUntil(20_000){marker("held").isFile}
            compose.waitUntil(8_000){
                compose.onAllNodesWithText("Wird geladen",substring=false).fetchSemanticsNodes().isNotEmpty()||
                    compose.onAllNodesWithText("Daten werden weiterhin geladen",substring=false).fetchSemanticsNodes().isNotEmpty()
            }
            compose.onAllNodes(outstanding).assertCountEquals(0)
            compose.onAllNodes(zero).assertCountEquals(0)
            mark("release")
            assertPrimaryMetric(textNode(zero),"confirmed-zero")
            compose.onAllNodesWithText("Daten konnten nicht geladen werden",substring=false).assertCountEquals(0)
            capture("confirmed-zero")

            compose.runOnIdle{nav.open(WorkspacePage.Receipts())}
            assertPrimaryMetric(textNode(cash),"signed-cashbook")
            textNode(hasText("QA numeric precision expense",substring=true))
            textNode(debitText)
            capture("signed-cashbook")
            val afterInvoice=read(invoice)
            assertEquals(beforeInvoice.getLong("revision"),afterInvoice.getLong("revision"))
            assertEquals(0L,afterInvoice.getLong("balanceMinor"))
            assertEquals(1,afterInvoice.getJSONArray("receiptIds").length())
            val verifiedBook=read("/finance/cashbook")
            assertEquals(3766L,verifiedBook.getLong("balanceMinor"))
            val recordedBank=verifiedBook.getJSONObject("recordedBank")
            assertEquals(4500L,recordedBank.getLong("inflowMinor"))
            assertEquals(0L,recordedBank.getLong("outflowMinor"))
            assertEquals(4500L,recordedBank.getLong("netMinor"))
            textNode(hasText("Erfasste Bankbewegungen",substring=false))
            textNode(hasText("Nur für den gewählten Monat; kein Bankkontostand und kein Bankauszug.",substring=false))
            textNode(hasText("Netto erfasst · ",substring=true) and hasText("45.00 EUR",substring=true))
            assertEquals(actor,model.session?.actor)
            mark("finished")
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
    @Test fun nativeW29BankDeclaration(){
        val args=InstrumentationRegistry.getArguments()
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",args.getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val period=fixture.getJSONObject("numericFinance").getString("period")
        val email=fixture.getJSONObject("emails").getString("finance")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.finance@madrasty\\.invalid")))
        val store=ViewModelStore(); val nav=SchoolNavigation()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun read(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).getJSONObject("data")}
        fun textNode(match:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            return compose.onNode(match).performScrollTo().assertIsDisplayed()
        }
        try{
            compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Surface{model.session?.let{SchoolWorkspace(model,it,nav)}}}}}
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            val verifiedBook=read("/finance/cashbook?month=$period")
            assertEquals(3766L,verifiedBook.getLong("balanceMinor"))
            assertTrue(verifiedBook.getJSONObject("bankReconciliation").isNull("latest"))
            compose.runOnIdle{nav.open(WorkspacePage.Receipts())}
            // Signed ledger is read independently; a statement declaration must
            // never create, reverse, or mutate any money movement or receipt.
            val ledgerPath="/finance/ledger?month=$period&limit=25"
            fun ledger()=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(ledgerPath)).getJSONArray("data").toString()}
            val originalLedger=ledger()
            val scope=verifiedBook.getJSONObject("bankReconciliation").getJSONObject("current")
            assertEquals(4500L,scope.getLong("recordedNetMinor"));assertTrue(scope.getBoolean("canDeclare"))
            val initialRevision=scope.getInt("revision")
            val originalBank=scope.getString("bankVersionId")
            fun statementField(label:String,value:String){
                textNode(hasSetTextAction() and hasText(label,substring=false)).performTextInput(value)
            }
            for((index,closing) in listOf("145.00","146.00").withIndex()){
                textNode(hasClickAction() and hasText("Neue Erklärung",substring=false)).performTouchInput{click()}
                statementField("Anfangsbestand laut Auszug","100.00")
                statementField("Endbestand laut Auszug",closing)
                val reference="QA Native statement ${index+1}"
                statementField("Auszugsreferenz",reference)
                val save=textNode(hasClickAction() and hasText("Speichern",substring=false))
                save.assertIsNotEnabled()
                textNode(hasClickAction() and hasText("Ich bestätige die Beträge für dieses Konto und diesen Zeitraum aus dem Originalauszug.",substring=false)).performTouchInput{click()}
                save.assertIsEnabled().performTouchInput{click()}
                val expectedStatus=if(index==0)"Laut Erklärung abgestimmt" else "Abweichung laut Erklärung"
                textNode(hasText(expectedStatus,substring=false))
                val refreshed=read("/finance/cashbook?month=$period")
                val latest=refreshed.getJSONObject("bankReconciliation").getJSONObject("latest")
                assertEquals(initialRevision+index+1,latest.getInt("revision"))
                assertEquals(originalBank,latest.getString("bankVersionId"))
                assertEquals(10000L,latest.getLong("openingMinor"))
                assertEquals(if(index==0)14500L else 14600L,latest.getLong("closingMinor"))
                assertEquals(if(index==0)0L else 100L,latest.getLong("varianceMinor"))
                assertEquals(reference,latest.getString("statementReference"))
                assertEquals(4500L,latest.getLong("recordedNetMinor"))
                assertEquals(originalLedger,ledger())
                assertEquals(3766L,refreshed.getLong("balanceMinor"))
                capture(if(index==0)"statement-matched" else "statement-variance")
            }
            assertEquals(actor,model.session?.actor)
        }finally{
            if(model.session!=null){instrumentation.runOnMainSync{model.signOut(false)};compose.waitUntil(45_000){!model.pending}}
            instrumentation.runOnMainSync{store.clear()}
        }
    }

}
