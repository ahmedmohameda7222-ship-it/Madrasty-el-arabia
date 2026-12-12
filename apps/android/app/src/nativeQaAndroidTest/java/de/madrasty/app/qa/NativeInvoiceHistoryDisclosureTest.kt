package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import android.view.KeyEvent
import androidx.compose.material3.Surface
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.R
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
import java.util.Locale

class NativeInvoiceHistoryDisclosureTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun appOwnsActiveWindow():Boolean {
        var focused=false
        instrumentation.runOnMainSync{
            focused=android.view.inspector.WindowInspector.getGlobalWindowViews().any{it.hasWindowFocus()}
        }
        return focused&&instrumentation.uiAutomation.rootInActiveWindow?.packageName?.toString()==context.packageName
    }

    private fun capture(stage:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        compose.waitUntil(8_000){appOwnsActiveWindow()}
        val image=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        try{
            check(appOwnsActiveWindow()){ "Unexpected external window obscured Native invoice History" }
            val resolver=context.contentResolver
            val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
                put(MediaStore.MediaColumns.DISPLAY_NAME,"guardian-de-invoice-history-$stage.png")
                put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
                put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
                put(MediaStore.MediaColumns.IS_PENDING,1)
            }))
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(image.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{image.recycle()}
    }

    @Test fun uiT0203NativeInvoiceHistoryDisclosureUsesOneRealAction(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("guardian-ar")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.guardian-ar@madrasty\\.invalid")))
        val invoice="/finance/invoices/"+fixture.getJSONObject("finance").getString("invoiceId")
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun authority()=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(invoice)).getJSONObject("data")}
        fun unique(matcher:SemanticsMatcher,unmerged:Boolean=false):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(matcher,useUnmergedTree=unmerged).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher,useUnmergedTree=unmerged)
        }
        val locale=context.createConfigurationContext(android.content.res.Configuration(context.resources.configuration).apply{
            setLocale(Locale.GERMAN)
        })
        val label=locale.getString(R.string.finance_invoice_history)
        val button=hasText(label,substring=false) and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button) and hasClickAction()
        val collapsed=locale.getString(R.string.school_section_collapsed)
        val expanded=locale.getString(R.string.school_section_expanded)
        val closed=button and SemanticsMatcher.expectValue(SemanticsProperties.StateDescription,collapsed)
        val openedButton=button and SemanticsMatcher.expectValue(SemanticsProperties.StateDescription,expanded)
        fun normalize(text:String)=text.replace(Regex("[\\u061c\\u200e\\u200f\\u2066-\\u2069]"),"")
        fun contained(rect:Rect,point:Offset)=point.x>rect.left&&point.x<rect.right&&point.y>rect.top&&point.y<rect.bottom
        var stage="mount"
        var widthPx=0
        var heightPx=0
        var touchX=-1
        var touchY=-1
        var expandedObserved=false
        try{
            compose.setContent {
                InterfaceLanguageProvider("de",{}) {
                    SchoolTheme(darkMode=false){Surface{model.session?.let{session->SchoolWorkspace(model,session,nav)}}}
                }
            }
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            val original=authority()
            val student=original.getString("studentId")
            val period=original.getString("period")
            assertEquals(4500L,original.getLong("totalMinor"))
            assertEquals(4500L,original.getLong("balanceMinor"))
            assertEquals("EUR",original.getString("currency"))
            val invoiceKind=locale.getString(R.string.finance_report_invoice)
            val amount="45.00 EUR" // independent literal from 4500 minor-unit fixture
            val line=SemanticsMatcher("exact localized authorized invoice history amount"){node->
                if(SemanticsProperties.Text !in node.config)false else node.config[SemanticsProperties.Text].any{
                    normalize(it.text)=="$invoiceKind · $amount"
                }
            }
            val owner=WorkspacePage.FinanceReport(student,period)
            compose.runOnIdle{nav.open(owner)}
            for(action in listOf("label","center","keyboard")){
                stage="$action-collapsed"
                expandedObserved=false
                touchX=-1
                touchY=-1
                val row=unique(closed).performScrollTo()
                // At 320dp the scroll can still be settling when the node is
                // already composed. A zero clipped rect is not a tap target.
                val labelNode=unique(hasText(label,substring=false),unmerged=true)
                stage="$action-visible-geometry"
                var previous:Pair<Rect,Rect>?=null
                compose.waitUntil(8000){
                    val candidate=row.fetchSemanticsNode()
                    val b=candidate.boundsInRoot
                    val text=labelNode.fetchSemanticsNode().boundsInRoot
                    val full=b.width>=candidate.size.width-1&&b.height>=candidate.size.height-1
                    val valid=b.width>0&&b.height>0&&text.width>0&&text.height>0&&full&&contained(b,text.center)
                    val current=if(valid&&appOwnsActiveWindow())b to text else null
                    val stable=current!=null&&previous==current
                    previous=current
                    stable
                }
                row.assertIsDisplayed().assertIsEnabled()
                val base=row.fetchSemanticsNode()
                val (bounds,textBounds)=checkNotNull(previous)
                assertEquals(bounds,base.boundsInRoot)
                assertEquals(textBounds,labelNode.fetchSemanticsNode().boundsInRoot)
                widthPx=bounds.width.toInt()
                heightPx=bounds.height.toInt()
                assertTrue("The focused app window owns the actual disclosure",appOwnsActiveWindow())
                row.assertHeightIsAtLeast(56.dp).assertWidthIsAtLeast(56.dp)
                compose.onAllNodes(line).assertCountEquals(0)
                if(action=="keyboard")capture("collapsed")
                stage="$action-activation"
                when(action){
                    "label"->{
                        val local=textBounds.center-bounds.topLeft
                        touchX=local.x.toInt()
                        touchY=local.y.toInt()
                        row.performTouchInput{
                            assertTrue("Localized label center must lie strictly inside the measured row",
                                local.x>0f&&local.x<width.toFloat()&&local.y>0f&&local.y<height.toFloat())
                            click(local)
                        }
                    }
                    "center"->row.performTouchInput{
                        touchX=center.x.toInt()
                        touchY=center.y.toInt()
                        click(center)
                    }
                    "keyboard"->{
                        var tabs=0
                        while(compose.onAllNodes(button and isFocused()).fetchSemanticsNodes().isEmpty()&&tabs<48){
                            instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_TAB)
                            compose.waitForIdle()
                            tabs++
                        }
                        row.assertIsFocused()
                        instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_ENTER)
                    }
                }
                stage="$action-expanded"
                val opened=unique(openedButton)
                assertEquals(base.id,opened.fetchSemanticsNode().id)
                expandedObserved=true
                stage="$action-statement"
                val body=unique(line)
                if(!body.isDisplayed())body.performScrollTo()
                body.assertIsDisplayed()
                if(action=="keyboard"){opened.assertIsFocused();capture("expanded")}
                assertEquals(owner,nav.page)
                assertEquals(actor,model.session?.actor)
                stage="$action-reset"
                opened.performScrollTo().assertIsDisplayed().performTouchInput{click()}
                compose.waitUntil(20_000){compose.onAllNodes(line).fetchSemanticsNodes().isEmpty()}
                assertEquals(base.id,unique(closed).fetchSemanticsNode().id)
            }
            stage="authority"
            val after=authority()
            assertEquals(original.getInt("revision"),after.getInt("revision"))
            assertEquals(4500L,after.getLong("balanceMinor"))
        }catch(error:Throwable){
            android.util.Log.e("MadrastyNativeQA",
                "Native invoice history stage=$stage failure=${error.javaClass.simpleName} expanded=$expandedObserved rowWidth=$widthPx rowHeight=$heightPx touchX=$touchX touchY=$touchY")
            throw error
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
