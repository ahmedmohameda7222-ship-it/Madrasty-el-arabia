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
import android.view.View
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.test.core.app.ActivityScenario
import androidx.compose.foundation.interaction.Interaction
import androidx.compose.foundation.interaction.PressInteraction
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import java.util.concurrent.ConcurrentHashMap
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
import de.madrasty.app.ui.LocalNavigationBarInteractionObserver
import de.madrasty.app.ui.LocalNavigationBarLayoutObserver
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTab
import de.madrasty.app.ui.SchoolTheme
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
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

    private fun captureLowerDiagnostic(image:Bitmap){
        val startY=(image.height*.78f).roundToInt()
        val lower=Bitmap.createBitmap(image,0,startY,image.width,image.height-startY)
        try{save(lower,"diagnostic-before")}finally{lower.recycle()}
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
        val activityDecor=AtomicReference<View?>(null)
        fun focusedActivityOrigin():Pair<Int,Int>?{
            var result:Pair<Int,Int>?=null
            instrumentation.runOnMainSync{
                val decor=activityDecor.get()
                if(decor!=null&&decor.isAttachedToWindow&&decor.isShown&&decor.hasWindowFocus()&&
                    decor.windowToken!=null&&coordinates.get()?.isAttached==true){
                    val screen=IntArray(2)
                    val local=IntArray(2)
                    decor.getLocationOnScreen(screen)
                    decor.getLocationInWindow(local)
                    result=(screen[0]-local[0]) to (screen[1]-local[1])
                }
            }
            return result
        }
        fun activeWindowCategory():Int{
            val owner=runCatching{instrumentation.uiAutomation.rootInActiveWindow?.packageName?.toString()}.getOrNull()
            return when(owner){
                null -> 0
                context.packageName -> 1
                "com.android.permissioncontroller","com.google.android.permissioncontroller" -> 2
                "com.android.systemui" -> 3
                "com.android.launcher3","com.google.android.apps.nexuslauncher" -> 4
                "android" -> 5
                else -> 6 // Never emit an unexpected package name or a tree.
            }
        }
        fun awaitFocusedActivityOrigin():Pair<Int,Int>{
            var origin:Pair<Int,Int>?=null
            try{
                awaitWall(15_000){focusedActivityOrigin().also{origin=it}!=null}
                return requireNotNull(origin)
            }catch(problem:Throwable){
                stage("window-origin","focusedWindows" to 0,"activeOwnerCategory" to activeWindowCategory())
                runCatching{
                    val image=frame()
                    try{
                        captureLowerDiagnostic(image)
                        // A bounded center frame can distinguish a modal from
                        // the navigation-only dim crop without exporting a tree.
                        val top=(image.height*.27f).roundToInt()
                        val bottom=(image.height*.70f).roundToInt()
                        val center=Bitmap.createBitmap(image,0,top,image.width,bottom-top)
                        try{save(center,"diagnostic-window-blocker")}finally{center.recycle()}
                    }finally{image.recycle()}
                }
                throw problem
            }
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

        data class ActualItem(val selected:Boolean,val bounds:Rect)
        val items=ConcurrentHashMap<SchoolTab,ActualItem>()
        val layoutObserver:(SchoolTab,Boolean,Rect)->Unit={tab,selected,bounds->
            items[tab]=ActualItem(selected,bounds)
        }
        data class ObservedPress(val tab:SchoolTab,val interaction:PressInteraction,val timestamp:Long)
        val pressEvents=ConcurrentLinkedQueue<ObservedPress>()
        val interactionObserver:(SchoolTab,Interaction)->Unit={tab,event->
            if(event is PressInteraction)pressEvents.add(ObservedPress(tab,event,SystemClock.uptimeMillis()))
        }
        fun liveTab(tab:SchoolTab,selected:Boolean):Rect?=items[tab]
            ?.takeIf{it.selected==selected&&it.bounds.width>0f&&it.bounds.height>0f}
            ?.bounds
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
            scenario.onActivity{host->
                activityDecor.set(host.window.decorView)
                host.setContent{
                InterfaceLanguageProvider("de",{}){
                    SchoolTheme(darkMode=false){
                        Surface {
                            Box(Modifier.fillMaxSize().onGloballyPositioned{coordinates.set(it)}.pointerInput(Unit){
                                // Test-only observer at the real outer Compose hit path.
                                // Never consume an event or emit one into the Material source.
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
                                CompositionLocalProvider(
                                    LocalNavigationBarLayoutObserver provides layoutObserver,
                                    LocalNavigationBarInteractionObserver provides interactionObserver,
                                ){
                                    model.session?.let{session->SchoolWorkspace(model,session,navigation)}
                                }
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
            try{
                awaitWall(20_000){
                    items.size==4&&liveTab(SchoolTab.Home,true)!=null&&liveTab(SchoolTab.Messages,false)!=null
                }
            }catch(problem:Throwable){
                stage("signed-tab-semantics","realItems" to items.size,"selectedItems" to items.values.count{it.selected})
                runCatching{
                    val image=frame()
                    try{captureLowerDiagnostic(image)}finally{image.recycle()}
                }
                throw problem
            }
            stage("window-origin")
            val origin=awaitFocusedActivityOrigin()
            stage("settled-before")
            val initial=frame()
            before=initial
            // Preserve a bounded, already-authenticated lower viewport even
            // if window coordinates or the raster baseline assertion fail.
            captureLowerDiagnostic(initial)
            val ordered=listOf(SchoolTab.Home,SchoolTab.Children,SchoolTab.Messages,SchoolTab.Calendar)
            val actualBounds=ordered.map{tab->requireNotNull(liveTab(tab,tab==SchoolTab.Home))}
            fun screenPixels(rect:Rect):List<Int>{
                val l=(rect.left+origin.first).roundToInt()
                val t=(rect.top+origin.second).roundToInt()
                return listOf(l,t,l+rect.width.roundToInt(),t+rect.height.roundToInt())
            }
            val startArea=requireNotNull(liveTab(SchoolTab.Home,true))
            val targetArea=requireNotNull(liveTab(SchoolTab.Messages,false))
            assertEquals(1,items.values.count{it.selected})
            assertTrue("Real Material bar must occupy the lower Android window",
                startArea.top+origin.second>=initial.height*.77f&&targetArea.top+origin.second>=initial.height*.77f)
            assertTrue("Selected and neighboring Material tab rasters may not overlap",startArea.right<=targetArea.left)
            stage("measure-baseline","frameWidth" to initial.width,"frameHeight" to initial.height,
                "originX" to origin.first,"originY" to origin.second,"tabWidth" to startArea.width.roundToInt(),
                "tabHeight" to startArea.height.roundToInt())
            save(initial,"before")
            val startPixels=pixels(initial,startArea,origin)
            val targetPixels=pixels(initial,targetArea,origin)
            val tabRasterWidth=startArea.width.roundToInt()
            val pill=startPixels.indices.filter{(startPixels[it] and 0xffffff)==0xdeeee9}
            stage("material-fill","selectedPixels" to pill.size)
            assertTrue("Real Material selected fill missing before press",pill.size>160)

            // Derive the bar's indicator row from the actual selected fill,
            // then use that row on the exact alternate authorized Material item.
            val fromY=startArea.top.roundToInt()+origin.second
            val x=(targetArea.center.x+origin.first).roundToInt().toFloat()
            val y=fromY+pill.map{it/tabRasterWidth}.average().roundToInt().toFloat()
            val intended=Offset(x-origin.first,y-origin.second)
            assertTrue("Real touch must remain within the unselected Messages item",targetArea.contains(intended))
            assertTrue("Unselected Messages must not start with the selected indicator fill",
                targetPixels.count{(it and 0xffffff)==0xdeeee9}<pill.size/10)
            assertEquals("Android input ownership and origin changed before actual touch",origin,awaitFocusedActivityOrigin())
            downs.clear();ups.clear();pressEvents.clear()
            stage("trusted-down","pressX" to x.roundToInt(),"pressY" to y.roundToInt())
            val downTime=SystemClock.uptimeMillis()
            val downWall=milliseconds()
            var pressedAt=-1L
            var heldFrameMs=-1L
            var selectedDuring=-1
            var targetChange=0.0
            var untouchedChange=0.0
            finger(MotionEvent.ACTION_DOWN,downTime,x,y)
            try{
                while(milliseconds()-downWall<950L&&pressed==null){
                    val candidate=frame()
                    val capturedMs=SystemClock.uptimeMillis()
                    targetChange=difference(targetPixels,pixels(candidate,targetArea,origin))
                    untouchedChange=difference(startPixels,pixels(candidate,startArea,origin))
                    if(targetChange>=.012){
                        pressed=candidate
                        heldFrameMs=capturedMs
                        selectedDuring=ordered.indexOfFirst{items[it]?.selected==true}
                        pressedAt=milliseconds()-downWall
                    }else{
                        if(targetChange>strongestPressDelta){
                            strongestPressDiagnostic?.recycle()
                            strongestPressDiagnostic=candidate
                            strongestPressDelta=targetChange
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
            var settledFrameMs=-1L
            var previousTarget:IntArray?=null
            var previousStart:IntArray?=null
            // The new tab is expected to select on up. Do not compare it
            // against its old unselected pixels as a supposed settling check.
            while(milliseconds()-upWall<1_500L&&released==null){
                val candidate=frame()
                val capturedMs=SystemClock.uptimeMillis()
                val currentTarget=pixels(candidate,targetArea,origin)
                val currentStart=pixels(candidate,startArea,origin)
                var selectedNow=false
                instrumentation.runOnMainSync{
                    selectedNow=navigation.page==WorkspacePage.Tabs&&navigation.tab==SchoolTab.Messages
                }
                if(selectedNow&&currentTarget.count{(it and 0xffffff)==0xdeeee9}>160&&
                    currentStart.count{(it and 0xffffff)==0xdeeee9}<pill.size/10&&
                    previousTarget?.let{difference(it,currentTarget)<=.002}==true&&
                    previousStart?.let{difference(it,currentStart)<=.002}==true){
                    released=candidate
                    settledFrameMs=capturedMs
                    settledAt=milliseconds()-upWall
                }else{
                    candidate.recycle()
                    previousTarget=currentTarget
                    previousStart=currentStart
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
            val observed=pressEvents.toList()
            val targetPresses=observed.filter{it.tab==SchoolTab.Messages&&it.interaction is PressInteraction.Press}
            val targetReleases=observed.filter{it.tab==SchoolTab.Messages&&it.interaction is PressInteraction.Release}
            val targetPress=targetPresses.singleOrNull()
            val targetRelease=targetReleases.singleOrNull()
            val paired=targetPress!=null&&targetRelease!=null&&up!=null&&
                (targetRelease.interaction as PressInteraction.Release).press===targetPress.interaction&&
                targetPress.timestamp>=downTime&&targetPress.timestamp<up.at&&targetRelease.timestamp>=up.at
            stage("raster-outcome","pressedAtMs" to pressedAt,"settledAfterUpMs" to settledAt,
                "targetPer10000" to (targetChange*10_000).roundToInt(),
                "maxBelowThresholdPer10000" to (strongestPressDelta*10_000).roundToInt(),
                "untouchedPer10000" to (untouchedChange*10_000).roundToInt(),
                "pressX" to x.roundToInt(),"pressY" to y.roundToInt(),"delivered" to (if(delivered)1 else 0),
                "targetPresses" to targetPresses.size,"targetReleases" to targetReleases.size,
                "targetCancels" to observed.count{it.tab==SchoolTab.Messages&&it.interaction is PressInteraction.Cancel},
                "otherInteractions" to observed.count{it.tab!=SchoolTab.Messages},"paired" to (if(paired)1 else 0))
            assertTrue("Expected one real holder finger down/up on the measured alternate Material item",delivered)
            assertTrue("Real Material source must emit one matching Press and Release on Messages",paired&&observed.size==2)
            assertNotNull("No visible raster change was sampled while actual touch remained down",pressed)
            assertTrue("The nonpressed Material Start tab must not be painted by the Messages ripple",untouchedChange<=.002)
            assertNotNull("Alternate Material item did not settle to its newly selected indicator after release",released)
            instrumentation.runOnMainSync{
                assertEquals(WorkspacePage.Tabs,navigation.page)
                assertEquals(SchoolTab.Messages,navigation.tab)
                assertEquals(actor,model.session?.actor)
            }
            assertEquals(setOf(expectedChild),schoolAuthority())
            val witness=JSONObject().put("version",1).put("fixture","isolated-guardian-de").put("widthDp",widthDp)
                .put("trace",JSONObject()
                    .put("downMs",requireNotNull(down).at).put("frameMs",heldFrameMs)
                    .put("upMs",requireNotNull(up).at).put("settledMs",settledFrameMs)
                    .put("hit",JSONArray(listOf(x.roundToInt(),y.roundToInt())))
                    .put("tabs",JSONArray(actualBounds.map{JSONArray(screenPixels(it))}))
                    .put("selectedBefore",0).put("selectedDuring",selectedDuring).put("selectedAfter",2)
                    .put("deliveredDown",downSamples.size).put("deliveredUp",upSamples.size)
                    .put("targetPresses",targetPresses.size).put("targetReleases",targetReleases.size)
                    .put("targetCancels",observed.count{it.tab==SchoolTab.Messages&&it.interaction is PressInteraction.Cancel})
                    .put("otherPressEvents",observed.count{it.tab!=SchoolTab.Messages}).put("paired",paired)
                    .put("pressedChange10k",(targetChange*10_000).roundToInt())
                    .put("untouchedChange10k",(untouchedChange*10_000).roundToInt()))
            context.filesDir.resolve("guardian-de-material-nav-ripple.json").writeText(witness.toString())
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
