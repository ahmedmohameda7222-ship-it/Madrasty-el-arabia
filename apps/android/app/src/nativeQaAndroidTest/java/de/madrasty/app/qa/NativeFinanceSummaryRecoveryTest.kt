package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.material3.Surface
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.finance.financeMoney
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.SchoolNavigation
import de.madrasty.app.identity.SchoolWorkspace
import de.madrasty.app.identity.WorkspacePage
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.isolate
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeFinanceSummaryRecoveryTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    @Test fun uiT0909_nativeFinanceSummaryColdFailureOffersOneRetry()=recovery("cold")
    @Test fun uiT0909_nativeFinanceSummaryStaleFailureRetainsConfirmedData()=recovery("stale")

    private fun capture(mode:String,stage:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"finance-de-summary-$mode-$stage.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    private fun recovery(mode:String){
        val args=InstrumentationRegistry.getArguments()
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",args.getString("fixtureMode"))
        assertEquals(mode,args.getString("financeSummaryRecoveryGate"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("finance")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.finance@madrasty\\.invalid")))
        val store=ViewModelStore()
        val navigation=SchoolNavigation()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun marker(stage:String)=context.filesDir.resolve("native-qa-finance-summary-$stage")
        fun mark(stage:String){check(marker(stage).createNewFile())}
        fun read(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).getJSONObject("data")}
        fun exact(match:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            return compose.onNode(match)
        }
        fun clickable(label:String)=hasText(label,substring=false) and hasClickAction()
        fun tap(node:SemanticsNodeInteraction){
            if(!node.isDisplayed())node.performScrollTo()
            node.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
        }
        try{
            compose.setContent{
                InterfaceLanguageProvider("de",{}){
                    SchoolTheme(darkMode=false){Surface{model.session?.let{session->SchoolWorkspace(model,session,navigation)}}}
                }
            }
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            val invoicePath="/finance/invoices/"+fixture.getJSONObject("finance").getString("invoiceId")
            val baseline=read(invoicePath)
            assertTrue(baseline.getLong("balanceMinor")>0)
            assertEquals(0,baseline.getJSONArray("receiptIds").length())
            // Tight pre-arm read: independent real source of the expected
            // amount for the actual unfiltered, same-actor Finance Summary.
            val month=read("/finance/overview").getString("schoolMonth")
            val summary=read("/finance/reports/summary?period=$month")
            assertEquals("staff",summary.getString("scope"))
            val totals=summary.getJSONArray("totals")
            val currency=baseline.getString("currency")
            val total=(0 until totals.length()).map(totals::getJSONObject).single{it.getString("currency")==currency}
            assertTrue(total.getLong("outstandingMinor")>=baseline.getLong("balanceMinor"))
            // Match the exact production balance card, which isolates an
            // already bidi-safe formatted amount.
            val amount=hasTestTag("finance-overview-metric-outstandingMinor") and hasText(isolate(de.madrasty.app.ui.formatMoney(total.getLong("outstandingMinor"),currency,java.util.Locale.GERMAN)),substring=false)
            val confirmed=hasText("Zuletzt bestätigt",substring=true)
            val options=clickable("Weitere Optionen")
            val retry=clickable("Erneut versuchen")
            val error=hasText("Daten konnten nicht geladen werden",substring=false)
            val summaryTitle=clickable("Finanzübersicht")
            tap(exact(clickable("Admin")))
            val entry=exact(summaryTitle)
            mark("armed")
            tap(entry)
            compose.waitUntil(20_000){navigation.page==WorkspacePage.FinanceReport()}
            fun assertAuthority(){
                val current=read(invoicePath)
                assertEquals(baseline.getInt("revision"),current.getInt("revision"))
                assertEquals(baseline.getLong("balanceMinor"),current.getLong("balanceMinor"))
                assertEquals(0,current.getJSONArray("receiptIds").length())
                compose.runOnIdle{
                    assertEquals(WorkspacePage.FinanceReport(),navigation.page)
                    assertEquals(actor,model.session?.actor)
                }
            }
            fun ready(){
                exact(options).assertExists()
                compose.waitUntil(20_000){compose.onAllNodes(amount).fetchSemanticsNodes().isNotEmpty()}
                compose.onAllNodes(amount).onFirst().performScrollTo().assertIsDisplayed()
                compose.onAllNodes(error).assertCountEquals(0)
                compose.onAllNodes(retry).assertCountEquals(0)
            }
            if(mode=="stale"){
                ready()
                capture(mode,"ready")
                tap(exact(options))
                tap(exact(clickable("Aktualisieren"))) // Same confirmed month and actor.
            }
            compose.waitUntil(20_000){marker("held").isFile}
            if(mode=="stale")compose.onAllNodes(amount).onFirst().assertExists()
            else{
                compose.onAllNodes(amount).assertCountEquals(0)
                compose.onAllNodes(confirmed).assertCountEquals(0)
            }
            compose.onAllNodes(error).assertCountEquals(0)
            mark("reject")
            val failure=exact(error)
            failure.performScrollTo().assertIsDisplayed()
            val retryAction=exact(retry)
            retryAction.assertIsEnabled()
            capture(mode,"failed")
            compose.onAllNodes(hasText("Daten werden weiterhin geladen",substring=false)).assertCountEquals(0)
            if(mode=="stale"){
                // This is the independent RED predicate: the exact prior
                // trusted total survives alongside a warning and confirmation.
                compose.onAllNodes(amount).onFirst().assertExists()
                assertTrue(compose.onAllNodes(confirmed).fetchSemanticsNodes().isNotEmpty())
            }else{
                compose.onAllNodes(amount).assertCountEquals(0)
                compose.onAllNodes(confirmed).assertCountEquals(0)
            }
            assertAuthority()
            tap(retryAction)
            ready()
            assertAuthority()
            capture(mode,"recovered")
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
