package de.madrasty.app.qa

import android.app.Application
import android.content.ClipboardManager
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

class NativePayerScopeClipboardTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(stage:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val root=instrumentation.uiAutomation.rootInActiveWindow
        assertEquals(context.packageName,root?.packageName?.toString())
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.Downloads.DISPLAY_NAME,"guardian-w07-payer-$stage.png")
            put(MediaStore.Downloads.MIME_TYPE,"image/png")
            put(MediaStore.Downloads.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.Downloads.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.Downloads.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun nativeW07PayerSiblingScopeClipboard(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val binding=fixture.getJSONObject("payerScope")
        val own=binding.getJSONObject("own")
        val sibling=binding.getJSONObject("sibling")
        val receipt=binding.getJSONObject("ownReceipt")
        val ownId=own.getString("id")
        val siblingId=sibling.getString("id")
        val ownStudent=own.getString("studentId")
        val siblingStudent=sibling.getString("studentId")
        val ownStudentName=own.getString("studentName")
        val siblingStudentName=sibling.getString("studentName")
        val reference=own.getJSONObject("paymentInstructions").getString("reference")
        val period=binding.getString("period")
        val ownPath="/finance/invoices/"+ownId
        val siblingPath="/finance/invoices/"+siblingId
        val receiptPath="/finance/receipts/"+receipt.getString("id")
        val clipboard=requireNotNull(context.getSystemService(ClipboardManager::class.java))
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
        fun signIn(principal:String){
            compose.runOnIdle{nav.value=SchoolNavigation();model.signIn(account(principal),fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            assertNull(model.failure);assertEquals(Persona.Guardian,model.session?.actor?.persona)
        }
        fun signOut(){
            compose.runOnIdle{model.signOut(false)}
            compose.waitUntil(45_000){!model.pending&&model.session==null}
            assertNull(model.failure)
        }
        fun request(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path))}
        fun read(path:String)=request(path).getJSONObject("data")
        fun rows(path:String)=request(path).getJSONArray("data").let{array->(0 until array.length()).map(array::getJSONObject)}
        fun denied(path:String){
            try{request(path);fail("Unexpected unauthorized financial document")}
            catch(problem:HttpFailure){assertEquals(404,problem.status)}
        }
        fun verifyUnchanged(expected:JSONObject,actual:JSONObject){
            for(field in listOf("id","studentId","period","state","invoiceNumber","dueDate"))assertEquals(expected.getString(field),actual.getString(field))
            for(field in listOf("revision","totalMinor","balanceMinor","allocatedMinor"))assertEquals(expected.getLong(field),actual.getLong(field))
            assertEquals(expected.getJSONArray("receiptIds").toString(),actual.getJSONArray("receiptIds").toString())
            assertEquals(expected.getJSONObject("paymentInstructions").getString("reference"),actual.getJSONObject("paymentInstructions").getString("reference"))
        }
        fun shown(match:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(30_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            val node=compose.onNode(match)
            if(!node.isDisplayed())node.performScrollTo()
            return node.assertIsDisplayed()
        }
        fun tap(match:SemanticsMatcher)=shown(match).assertIsEnabled().performTouchInput{click()}
        fun action(text:String)=hasText(text,substring=false) and hasClickAction()
        fun back()=instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
        val ownRow=hasClickAction() and hasText(own.getString("invoiceNumber"),substring=true)
        val siblingRow=hasClickAction() and hasText(sibling.getString("invoiceNumber"),substring=true)
        var stage="w07-setup"
        try{
            compose.setContent{
                InterfaceLanguageProvider("de",{}){
                    SchoolTheme(darkMode=false){Surface{
                        model.session?.let{session->key(session.actor,nav.value){SchoolWorkspace(model,session,nav.value)}}
                    }}
                }
            }
            stage="w07-payer-authority"
            signIn("guardian-ar")
            val actor=requireNotNull(model.session).actor
            assertEquals(setOf(ownStudent,siblingStudent),rows("/me/children?limit=100").map{it.getString("id")}.toSet())
            verifyUnchanged(own,read(ownPath));denied(siblingPath)
            assertEquals(listOf(ownId),rows("/finance/invoices?limit=100&period="+period).map{it.getString("id")})
            stage="w07-select-payer-child"
            tap(action("Kinder") and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab))
            compose.waitUntil(25_000){nav.value.tab==SchoolTab.Children&&nav.value.child in setOf(ownStudent,siblingStudent)}
            if(nav.value.child!=ownStudent){
                tap(hasClickAction() and hasText(siblingStudentName,substring=true))
                tap(SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.RadioButton) and hasText(ownStudentName,substring=true))
                compose.waitUntil(25_000){nav.value.child==ownStudent}
            }
            stage="w07-family-approved-scope"
            tap(action("Finanzen"))
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.FinanceReport(student=ownStudent)}
            shown(ownRow);compose.onNode(siblingRow).assertDoesNotExist()
            shown(hasTestTag("finance-outstanding") and hasText("20,00",substring=true))
            tap(action("Geltungsbereich"))
            val ownOption=hasClickAction() and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected) and hasText(ownStudentName,substring=true)
            shown(ownOption).assertIsSelected()
            compose.onNode(hasClickAction() and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected) and hasText(siblingStudentName,substring=true)).assertDoesNotExist()
            tap(action("Alle meine Kinder"))
            shown(ownRow);compose.onNode(siblingRow).assertDoesNotExist()
            shown(hasTestTag("finance-outstanding") and hasText("20,00",substring=true))
            capture("family-scope")
            stage="w07-exact-invoice-clipboard"
            tap(ownRow)
            compose.waitUntil(30_000){nav.value.page==WorkspacePage.Invoices(id=ownId)}
            shown(hasText("Teilbezahlt",substring=false))
            val copy=hasContentDescription("Kopieren Verwendungszweck",substring=false) and hasClickAction()
            tap(copy)
            var copied:String?=null
            instrumentation.runOnMainSync{
                copied=clipboard.primaryClip?.getItemAt(0)?.coerceToText(context)?.toString()
            }
            assertEquals(reference,copied)
            verifyUnchanged(own,read(ownPath));denied(siblingPath)
            assertEquals(receipt.getString("id"),read(receiptPath).getString("id"))
            shown(hasText("Rechnungsinformationen",substring=false))
            capture("invoice-after-copy")
            stage="w07-authorized-receipt"
            tap(action("Beleg öffnen 1"))
            compose.waitUntil(30_000){nav.value.page==WorkspacePage.Receipts(id=receipt.getString("id"))}
            shown(hasText(receipt.getString("receiptNumber"),substring=true))
            assertEquals(1200L,read(receiptPath).getLong("appliedMinor"))
            capture("receipt")
            stage="w07-back-to-own-scope"
            back()
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.Invoices(id=ownId)}
            back()
            compose.waitUntil(25_000){nav.value.page is WorkspacePage.FinanceReport}
            shown(ownRow);compose.onNode(siblingRow).assertDoesNotExist()
            back()
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.Tabs&&nav.value.tab==SchoolTab.Children&&nav.value.child==ownStudent}
            assertEquals(actor,model.session?.actor)
            verifyUnchanged(own,read(ownPath));denied(siblingPath)
            // Independently verify the existing unscoped family destination,
            // not a fabricated second Finance entry in the protected UI.
            compose.runOnIdle{nav.value.open(WorkspacePage.FinanceReport())}
            shown(ownRow);compose.onNode(siblingRow).assertDoesNotExist()
            shown(hasTestTag("finance-outstanding") and hasText("20,00",substring=true))
            back()
            compose.waitUntil(25_000){nav.value.page==WorkspacePage.Tabs&&nav.value.child==ownStudent}
            signOut()
            stage="w07-sibling-payer-denial"
            signIn("guardian-de")
            verifyUnchanged(sibling,read(siblingPath));denied(ownPath);denied(receiptPath)
        }catch(failure:Throwable){
            val line=failure.stackTrace.firstOrNull{it.className.startsWith(NativePayerScopeClipboardTest::class.java.name)}?.lineNumber?:-1
            android.util.Log.e("MadrastyNativeQA","Native W07 stage="+stage+" sourceLine="+line+" type="+failure.javaClass.simpleName)
            throw failure
        }finally{
            instrumentation.runOnMainSync{
                if(clipboard.primaryClip?.getItemAt(0)?.coerceToText(context)?.toString()==reference)clipboard.clearPrimaryClip()
            }
            if(model.session!=null)signOut()
            compose.waitForIdle()
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
