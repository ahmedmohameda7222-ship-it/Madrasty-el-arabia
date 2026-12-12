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

    private fun capture(stage:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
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
            if(rendered.hasVisualOverflow){
                val input=rendered.layoutInput
                val nodeBounds=node.fetchSemanticsNode().boundsInRoot
                val visibleBoxes=input.text.text.indices.filter{offset->
                    val char=input.text.text[offset]
                    !char.isWhitespace()&&Character.getType(char)!=Character.FORMAT.toInt()
                }.map(rendered::getBoundingBox)
                val lines=(0 until rendered.lineCount).map{line->JSONObject()
                    .put("left",rendered.getLineLeft(line).toDouble())
                    .put("right",rendered.getLineRight(line).toDouble())
                    .put("top",rendered.getLineTop(line).toDouble())
                    .put("bottom",rendered.getLineBottom(line).toDouble())
                    .put("ellipsized",rendered.isLineEllipsized(line))}
                val geometry=JSONObject().put("stage",stage)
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
            assertFalse("primary number is clipped",rendered.hasVisualOverflow)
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
            assertEquals(3766L,read("/finance/cashbook").getLong("balanceMinor"))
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
}
