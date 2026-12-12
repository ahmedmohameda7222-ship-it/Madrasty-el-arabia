package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.os.SystemClock
import android.provider.MediaStore
import android.provider.Settings
import android.view.InputDevice
import android.view.MotionEvent
import android.view.inspector.WindowInspector
import android.view.accessibility.AccessibilityNodeInfo
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.test.core.app.ActivityScenario
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import java.util.concurrent.ConcurrentLinkedQueue
import java.util.concurrent.atomic.AtomicReference
import androidx.compose.ui.geometry.Rect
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
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class NativeGuardianNavigationRippleTest {
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun save(bitmap:Bitmap,phase:String){
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"guardian-de-material-nav-ripple-$phase.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
        resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
    }

    private fun frame()=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
    private fun milliseconds()=SystemClock.elapsedRealtimeNanos()/1_000_000L
    private fun stage(phase:String,vararg fields:Pair<String,Number>){
        context.filesDir.resolve("native-qa-material-ripple-stage").writeText(
            (listOf(phase)+fields.map{(name,value)->"$name=$value"}).joinToString(" ")
        )
    }

    private fun awaitWall(timeoutMs:Long,predicate:()->Boolean){
        val deadline=milliseconds()+timeoutMs
        while(!predicate()){
            check(milliseconds()<deadline){"Real Activity did not reach the expected probe phase"}
            SystemClock.sleep(24)
        }
    }

    private fun liveTab(label:String,selected:Boolean):android.graphics.Rect?{
        val bottom=context.resources.displayMetrics.heightPixels*.77
        val root=instrumentation.uiAutomation.rootInActiveWindow ?: return null
        // A selected Compose Role.Tab is exported as selected, but AndroidX
        // deliberately suppresses isClickable/ACTION_CLICK for that node.
        // Use the real selected or available destination's geometry; actual
        // physical DOWN/UP below, not ACTION_CLICK, exercises reselection.
        val tabs=root.findAccessibilityNodeInfosByText(label).mapNotNull{leaf->
            if(leaf.text?.toString()!=label&&leaf.contentDescription?.toString()!=label)return@mapNotNull null
            var target:AccessibilityNodeInfo?=leaf
            repeat(3){
                val candidate=target ?: return@mapNotNull null
                val expectedTabState=if(selected)candidate.isSelected&&!candidate.isClickable
                    else !candidate.isSelected&&candidate.isClickable
                if(expectedTabState&&candidate.isVisibleToUser){
                    val bounds=android.graphics.Rect()
                    candidate.getBoundsInScreen(bounds)
                    if(bounds.top>=bottom&&bounds.width()>0&&bounds.height()>0)return@mapNotNull bounds
                }
                target=candidate.parent
            }
            null
        }.distinct()
        return tabs.singleOrNull()
    }

    @Test fun uiT0803GuardianActualMaterialTabPaintsRippleAndReturnsToSelectedBaseline(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val widthDp=context.resources.configuration.screenWidthDp
        stage("display-profile","widthDp" to widthDp)
        assertEquals("The isolated ripple profile is A390 only",390,widthDp)
        listOf(Settings.Global.WINDOW_ANIMATION_SCALE,Settings.Global.TRANSITION_ANIMATION_SCALE,Settings.Global.ANIMATOR_DURATION_SCALE)
            .forEachIndexed{index,key->
                val scale=Settings.Global.getFloat(context.contentResolver,key,1f)
                stage("animation-profile","settingIndex" to index,"scale" to scale)
                assertEquals("Animation must remain enabled for $key",1f,scale,.01f)
            }
        stage("fixture-auth")
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("guardian-de")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.guardian-de@madrasty\\.invalid")))
        val expectedChild=fixture.getJSONObject("ids").getString("ahmed")
        val store=ViewModelStore()
        val navigation=SchoolNavigation()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }

        val schoolAuthority={runBlocking(Dispatchers.Main.immediate){
            val rows=JSONObject(model.schoolRequest("/me/children?limit=100")).getJSONArray("data")
            (0 until rows.length()).map{rows.getJSONObject(it).getString("id")}.toSet()
        }}

        data class DeliveredSample(val pointer:Long,val window:Offset,val at:Long)
        val downs=ConcurrentLinkedQueue<DeliveredSample>()
        val ups=ConcurrentLinkedQueue<DeliveredSample>()
        val coordinates=AtomicReference<LayoutCoordinates?>(null)
        fun windowOffset():Pair<Int,Int>{
            val position=IntArray(2)
            val local=IntArray(2)
            instrumentation.runOnMainSync{
                val focused=WindowInspector.getGlobalWindowViews().filter{it.hasWindowFocus()&&it.isShown}
                stage("window-origin","focusedWindows" to focused.size)
                focused.single().getLocationOnScreen(position)
                focused.single().getLocationInWindow(local)
            }
            return position[0]-local[0] to position[1]-local[1]
        }
        fun pixels(image:Bitmap,area:Rect,origin:Pair<Int,Int>):IntArray{
            val x=(area.left+origin.first).roundToInt()
            val y=(area.top+origin.second).roundToInt()
            val width=area.width.roundToInt()
            val height=area.height.roundToInt()
            assertTrue(width>0&&height>0&&x>=0&&y>=0&&x+width<=image.width&&y+height<=image.height)
            return IntArray(width*height).also{image.getPixels(it,0,width,x,y,width,height)}
        }
        fun difference(baseline:IntArray,current:IntArray):Double{
            assertEquals(baseline.size,current.size)
            return baseline.indices.count{i->
                val a=baseline[i]
                val b=current[i]
                abs((a and 255)-(b and 255))>=5||
                    abs(((a ushr 8) and 255)-((b ushr 8) and 255))>=5||
                    abs(((a ushr 16) and 255)-((b ushr 16) and 255))>=5
            }.toDouble()/baseline.size
        }
        fun finger(action:Int,time:Long,x:Float,y:Float){
            val property=MotionEvent.PointerProperties().apply{id=0;toolType=MotionEvent.TOOL_TYPE_FINGER}
            val hit=MotionEvent.PointerCoords().apply{this.x=x;this.y=y;pressure=if(action==MotionEvent.ACTION_UP)0f else 1f;size=1f}
            val event=MotionEvent.obtain(time,SystemClock.uptimeMillis(),action,1,arrayOf(property),arrayOf(hit),
                0,0,1f,1f,0,0,InputDevice.SOURCE_TOUCHSCREEN,0)
            try{assertTrue("Actual Android finger injection was rejected",instrumentation.uiAutomation.injectInputEvent(event,true))}
            finally{event.recycle()}
        }

        var activity:ActivityScenario<ComponentActivity>?=null
        var before:Bitmap?=null
        var pressed:Bitmap?=null
        var strongestPressDiagnostic:Bitmap?=null
        var strongestPressDelta=-1.0
        var released:Bitmap?=null
        try{
            // This single animation probe intentionally does not use a
            // ComposeTestRule: v2's StandardTestDispatcher/test clock is not
            // the device frame clock when the test only sleeps and captures.
            val scenario=ActivityScenario.launch(ComponentActivity::class.java)
            activity=scenario
            scenario.onActivity{host->host.setContent{
                InterfaceLanguageProvider("de",{}){
                    SchoolTheme(darkMode=false){
                        Surface {
                            Box(Modifier.fillMaxSize().onGloballyPositioned{coordinates.set(it)}.pointerInput(Unit){
                                // Test-only observer at the real outer Compose hit path.
                                // Never consume an event or supply a fake interaction source.
                                awaitPointerEventScope {
                                    while(true){
                                        val event=awaitPointerEvent(PointerEventPass.Initial)
                                        val root=coordinates.get()?.takeIf{it.isAttached}?:continue
                                        event.changes.forEach{touch->
                                            if(touch.previousPressed!=touch.pressed){
                                                val sample=DeliveredSample(touch.id.value,root.localToWindow(touch.position),touch.uptimeMillis)
                                                (if(touch.pressed)downs else ups).add(sample)
                                            }
                                        }
                                    }
                                }
                            }){
                                model.session?.let{session->SchoolWorkspace(model,session,navigation)}
                            }
                        }
                    }
                }
            }}
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            awaitWall(45_000){
                var ready=false
                instrumentation.runOnMainSync{ready=!model.pending}
                ready
            }
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            assertEquals(setOf(expectedChild),schoolAuthority())
            stage("signed-tab-semantics")
            awaitWall(20_000){liveTab("Start",true)!=null&&liveTab("Kontakt",false)!=null}
            stage("settled-before")
            val initial=frame()
            before=initial
            // Preserve a bounded, already-authenticated lower viewport even
            // if window coordinates or the raster baseline assertion fail.
            val startY=(initial.height*.78f).roundToInt()
            val lower=Bitmap.createBitmap(initial,0,startY,initial.width,initial.height-startY)
            try{save(lower,"diagnostic-before")}finally{lower.recycle()}
            val origin=windowOffset()
            fun asWindowRect(bounds:android.graphics.Rect)=Rect(
                (bounds.left-origin.first).toFloat(),(bounds.top-origin.second).toFloat(),
                (bounds.right-origin.first).toFloat(),(bounds.bottom-origin.second).toFloat(),
            )
            val startArea=asWindowRect(requireNotNull(liveTab("Start",true)))
            val neighbourArea=asWindowRect(requireNotNull(liveTab("Kontakt",false)))
            stage("measure-baseline","frameWidth" to initial.width,"frameHeight" to initial.height,
                "originX" to origin.first,"originY" to origin.second,"tabWidth" to startArea.width.roundToInt(),
                "tabHeight" to startArea.height.roundToInt())
            save(initial,"before")
            val startPixels=pixels(initial,startArea,origin)
            val neighbourPixels=pixels(initial,neighbourArea,origin)
            val tabRasterWidth=startArea.width.roundToInt()
            val pill=startPixels.indices.filter{(startPixels[it] and 0xffffff)==0xdeeee9}
            stage("material-fill","selectedPixels" to pill.size)
            assertTrue("Real Material selected fill missing before press",pill.size>160)

            // Choose the observed center of the actual Material indicator,
            // not a guessed relative y or simulated press on its semantics.
            val fromX=startArea.left.roundToInt()+origin.first
            val fromY=startArea.top.roundToInt()+origin.second
            val x=fromX+pill.map{it%tabRasterWidth}.average().roundToInt().toFloat()
            val y=fromY+pill.map{it/tabRasterWidth}.average().roundToInt().toFloat()
            val intended=Offset(x-origin.first,y-origin.second)
            assertTrue("Raster hit must remain within the actual selected Start tab",startArea.contains(intended))
            assertEquals(0xdeeee9,initial.getPixel(x.toInt(),y.toInt()) and 0xffffff)
            downs.clear();ups.clear()
            stage("trusted-down","pressX" to x.roundToInt(),"pressY" to y.roundToInt())
            val downTime=SystemClock.uptimeMillis()
            val downWall=milliseconds()
            var pressedAt=-1L
            var startChange=0.0
            var neighbourChange=0.0
            finger(MotionEvent.ACTION_DOWN,downTime,x,y)
            try{
                while(milliseconds()-downWall<950L&&pressed==null){
                    val candidate=frame()
                    startChange=difference(startPixels,pixels(candidate,startArea,origin))
                    neighbourChange=difference(neighbourPixels,pixels(candidate,neighbourArea,origin))
                    if(startChange>=.012){
                        pressed=candidate
                        pressedAt=milliseconds()-downWall
                    }else{
                        if(startChange>strongestPressDelta){
                            strongestPressDiagnostic?.recycle()
                            strongestPressDiagnostic=candidate
                            strongestPressDelta=startChange
                        }else candidate.recycle()
                        SystemClock.sleep(24)
                    }
                }
            }finally{
                finger(MotionEvent.ACTION_UP,downTime,x,y)
                stage("released-pointer","pressedAtMs" to pressedAt,
                    "maxBelowThresholdPer10000" to (strongestPressDelta*10_000).roundToInt())
            }
            val upWall=milliseconds()
            var settledAt=-1L
            while(milliseconds()-upWall<1_500L&&released==null){
                val candidate=frame()
                if(difference(startPixels,pixels(candidate,startArea,origin))<=.002&&
                    difference(neighbourPixels,pixels(candidate,neighbourArea,origin))<=.002){
                    released=candidate
                    settledAt=milliseconds()-upWall
                }else{
                    candidate.recycle()
                    SystemClock.sleep(24)
                }
            }
            pressed?.let{save(it,"pressed")}
            if(pressed==null)strongestPressDiagnostic?.let{
                val top=(it.height*.78f).roundToInt()
                val lower=Bitmap.createBitmap(it,0,top,it.width,it.height-top)
                try{save(lower,"diagnostic-pressed")}finally{lower.recycle()}
            }
            released?.let{save(it,"released")}
            val downSamples=downs.toList()
            val upSamples=ups.toList()
            val down=downSamples.singleOrNull()
            val up=upSamples.singleOrNull()
            val delivered=down!=null&&up!=null&&down.pointer==up.pointer&&down.at<up.at&&
                listOf(down,up).all{abs(it.window.x-intended.x)<=1f&&abs(it.window.y-intended.y)<=1f}
            stage("raster-outcome","pressedAtMs" to pressedAt,"settledAfterUpMs" to settledAt,
                "selectedPer10000" to (startChange*10_000).roundToInt(),
                "maxBelowThresholdPer10000" to (strongestPressDelta*10_000).roundToInt(),
                "neighbourPer10000" to (neighbourChange*10_000).roundToInt(),
                "pressX" to x.roundToInt(),"pressY" to y.roundToInt(),"delivered" to (if(delivered)1 else 0))
            assertTrue("Expected one real holder finger down/up on the measured Material pill",delivered)
            assertNotNull("No visible raster change was sampled while actual touch remained down",pressed)
            assertTrue("The nonpressed Material tab must not be painted by the Start ripple",neighbourChange<=.002)
            assertNotNull("Material tab did not settle to its selected baseline after release",released)
            assertNotNull(liveTab("Start",true))
            assertNotNull(liveTab("Kontakt",false))
            instrumentation.runOnMainSync{
                assertEquals(WorkspacePage.Tabs,navigation.page)
                assertEquals(SchoolTab.Home,navigation.tab)
                assertEquals(actor,model.session?.actor)
            }
            assertEquals(setOf(expectedChild),schoolAuthority())
        }finally{
            before?.recycle();pressed?.recycle();released?.recycle();strongestPressDiagnostic?.recycle()
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                awaitWall(45_000){
                    var ready=false
                    instrumentation.runOnMainSync{ready=!model.pending}
                    ready
                }
            }
            activity?.close()
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
