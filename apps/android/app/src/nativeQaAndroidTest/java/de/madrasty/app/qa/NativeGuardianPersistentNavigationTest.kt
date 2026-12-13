package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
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
import de.madrasty.app.ui.SchoolTab
import de.madrasty.app.ui.SchoolTheme
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeGuardianPersistentNavigationTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(phase:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"guardian-de-material-nav-$phase.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT0803GuardianMaterialNavigationStaysVisibleDuringActualScroll(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("guardian-de")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.guardian-de@madrasty\\.invalid")))
        val expectedChild=fixture.getJSONObject("ids").getString("ahmed")
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }

        val labels=linkedMapOf(SchoolTab.Home to "Start",SchoolTab.Children to "Kinder",
            SchoolTab.Messages to "Kontakt",SchoolTab.Calendar to "Kalender")
        val materialTab=hasClickAction() and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab) and
            SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)
        fun tab(id:SchoolTab)=materialTab and hasText(labels.getValue(id),substring=false)
        fun resolve(matcher:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(matcher).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher)
        }
        fun authority()=runBlocking(Dispatchers.Main.immediate){
            val rows=JSONObject(model.schoolRequest("/me/children?limit=100")).getJSONArray("data")
            (0 until rows.length()).map{rows.getJSONObject(it).getString("id")}.toSet()
        }
        fun verifyTabs(selected:SchoolTab):Map<SchoolTab,Rect>{
            compose.onAllNodes(materialTab).assertCountEquals(labels.size)
            return labels.keys.associateWith{id->
                val node=resolve(tab(id)).assertIsDisplayed().assertIsEnabled()
                if(id==selected)node.assertIsSelected() else node.assertIsNotSelected()
                node.fetchSemanticsNode().boundsInRoot
            }
        }
        fun go(id:SchoolTab){
            resolve(tab(id)).assertIsDisplayed().performTouchInput{click()}
            compose.waitUntil(20_000){nav.page==WorkspacePage.Tabs&&nav.tab==id}
            verifyTabs(id)
        }

        // Match the exact light Material selected-indicator fill (secondary
        // container) rather than inferring a visible indicator from semantics.
        fun indicatorPixels(id:SchoolTab):Int{
            val bitmap=resolve(tab(id)).captureToImage().asAndroidBitmap()
            try{
                val pixels=IntArray(bitmap.width*bitmap.height)
                bitmap.getPixels(pixels,0,bitmap.width,0,0,bitmap.width,bitmap.height)
                return pixels.count{colour->
                    fun channel(shift:Int)=colour ushr shift and 0xff
                    abs(channel(16)-0xde)<=2&&abs(channel(8)-0xee)<=2&&abs(channel(0)-0xe9)<=2
                }
            }finally{bitmap.recycle()}
        }
        fun verifyIndicator(selected:SchoolTab){
            val fills=labels.keys.associateWith(::indicatorPixels)
            assertTrue("Expected one painted Material indicator: $fills",
                fills.getValue(selected)>160&&fills.filterKeys{it!=selected}.values.all{it<24})
        }
        val anchor=hasClickAction() and hasText("Veranstaltungskalender",substring=false)
        val viewport=SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange) and hasAnyDescendant(anchor)
        fun offset()=resolve(viewport).fetchSemanticsNode().config[SemanticsProperties.VerticalScrollAxisRange].value()

        data class ActualTouch(val kind:Int,val at:Long)
        val touches=ConcurrentLinkedQueue<ActualTouch>()
        val layout=AtomicReference<LayoutCoordinates?>(null)
        val origin=AtomicReference(Offset.Unspecified)
        fun screenTabs(bounds:Map<SchoolTab,Rect>):JSONArray{
            val start=origin.get()
            require(start.x.isFinite()&&start.y.isFinite())
            return JSONArray(labels.keys.map{tab->
                val rect=bounds.getValue(tab)
                val l=(rect.left+start.x).roundToInt()
                val t=(rect.top+start.y).roundToInt()
                JSONArray(listOf(l,t,l+rect.width.roundToInt(),t+rect.height.roundToInt()))
            })
        }
        try{
            compose.setContent{
                InterfaceLanguageProvider("de",{}){
                    SchoolTheme(darkMode=false){
                        Surface{
                            Box(Modifier.fillMaxSize().onGloballyPositioned{layout.set(it)}.pointerInput(Unit){
                                // Passive observation of the original injected gesture; nothing consumed.
                                awaitPointerEventScope{
                                    while(true){
                                        val event=awaitPointerEvent(PointerEventPass.Initial)
                                        event.changes.forEach{touch->
                                            val kind=when{
                                                touch.pressed&&!touch.previousPressed->1
                                                touch.pressed&&touch.position!=touch.previousPosition->2
                                                !touch.pressed&&touch.previousPressed->3
                                                else->0
                                            }
                                            if(kind!=0)touches.add(ActualTouch(kind,touch.uptimeMillis))
                                        }
                                    }
                                }
                            }){
                                model.session?.let{session->SchoolWorkspace(model,session,nav)}
                            }
                        }
                    }
                }
            }
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            assertEquals(setOf(expectedChild),authority())
            verifyTabs(SchoolTab.Home)
            verifyIndicator(SchoolTab.Home)

            go(SchoolTab.Children)
            compose.waitUntil(20_000){nav.child==expectedChild}
            val scroller=resolve(viewport)
            val before=verifyTabs(SchoolTab.Children)
            instrumentation.runOnMainSync{
                val coordinates=requireNotNull(layout.get())
                val screen=coordinates.localToScreen(Offset.Zero)
                val root=coordinates.localToRoot(Offset.Zero)
                origin.set(screen-root)
            }
            verifyIndicator(SchoolTab.Children)
            val oldOffset=offset()
            touches.clear()
            scroller.performTouchInput{
                down(Offset(center.x,height*.86f))
                moveTo(pointerId=0,position=Offset(center.x,height*.26f),delayMillis=450)
            }
            val duringOffset:Float
            val whileDragging:Map<SchoolTab,Rect>
            try{
                duringOffset=offset()
                val moved=duringOffset-oldOffset
                assertTrue("A real vertical drag must scroll Kinder before this assertion; delta=$moved",moved>144f)
                whileDragging=verifyTabs(SchoolTab.Children)
                assertEquals("Material tab bounds must not move or minimize mid-drag",before,whileDragging)
            }finally{
                scroller.performTouchInput{up()}
            }
            compose.waitForIdle()
            val after=verifyTabs(SchoolTab.Children)
            assertEquals("Material tab bounds must not move or minimize after drag",before,after)
            val swipe=touches.toList()
            val down=swipe.single{it.kind==1}
            val move=swipe.first{it.kind==2}
            val up=swipe.single{it.kind==3}
            assertTrue(down.at<move.at&&move.at<=up.at)
            verifyIndicator(SchoolTab.Children)
            capture("kinder-scrolled")

            touches.clear()
            go(SchoolTab.Messages)
            resolve(hasSetTextAction() and hasText("Nachrichten durchsuchen",substring=false)).assertIsDisplayed()
            verifyIndicator(SchoolTab.Messages)
            capture("kontakt-selected")
            val tap=touches.toList()
            val selectDown=tap.single{it.kind==1}
            val selectUp=tap.single{it.kind==3}
            assertTrue(up.at<selectDown.at&&selectDown.at<selectUp.at)
            go(SchoolTab.Calendar)
            resolve(hasClickAction() and hasContentDescription("Nächster Monat",substring=false)).assertIsDisplayed()
            verifyIndicator(SchoolTab.Calendar)
            go(SchoolTab.Home)
            verifyIndicator(SchoolTab.Home)
            assertEquals(setOf(expectedChild),authority())
            compose.runOnIdle{assertEquals(actor,model.session?.actor);assertEquals(expectedChild,nav.child)}
            val witness=JSONObject().put("version",1).put("fixture","isolated-guardian-de")
                .put("widthDp",context.resources.configuration.screenWidthDp)
                .put("trace",JSONObject()
                    .put("downMs",down.at).put("moveMs",move.at).put("upMs",up.at)
                    .put("selectDownMs",selectDown.at).put("selectUpMs",selectUp.at)
                    .put("beforeOffsetPx",oldOffset.toDouble()).put("duringOffsetPx",duringOffset.toDouble())
                    .put("beforeTabs",screenTabs(before)).put("duringTabs",screenTabs(whileDragging)).put("afterTabs",screenTabs(after))
                    .put("selectedBefore",1).put("selectedAfter",2).put("openedKontakt",true))
            context.filesDir.resolve("guardian-de-material-nav-scroll.json").writeText(witness.toString())
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
