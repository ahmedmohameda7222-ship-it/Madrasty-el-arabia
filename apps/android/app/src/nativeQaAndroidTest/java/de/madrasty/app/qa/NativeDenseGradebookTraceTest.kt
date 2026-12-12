package de.madrasty.app.qa

import android.app.Application
import android.content.res.Configuration
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.view.FrameMetrics
import android.view.KeyEvent
import android.view.WindowInsets
import android.view.inspector.WindowInspector
import android.view.Window
import androidx.activity.ComponentActivity
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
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
import java.util.Locale
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

/** Canonical workload and raw Window metrics only; this does not assert CR-10 timing. */
class NativeDenseGradebookTraceTest {
    @get:Rule val compose=createAndroidComposeRule<ComponentActivity>()

    @Test fun nativeDenseGradebookTrace() {
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val args=InstrumentationRegistry.getArguments()
        val context=instrumentation.targetContext
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",args.getString("fixtureMode"))
        val source=checkNotNull(args.getString("observedSourceSha")).also{require(it.matches(Regex("[a-f0-9]{40}")))}
        val trial=checkNotNull(args.getString("observedTrial")).also{require(it in setOf("b1","c1","b2","c2"))}
        val probe=args.getString("observedProbeOnly")=="true"
        val expectedWidth=checkNotNull(args.getString("observedWidthDp")).toInt().also{require(it==320||it==390)}
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val roster=fixture.getJSONObject("denseGradebook")
        val email=fixture.getJSONObject("emails").getString("teacher")
        require(email.matches(Regex("qa-[a-f0-9]{32}\\.teacher@madrasty\\.invalid")))
        val names=roster.getJSONArray("pupilNames").let{a->(0 until a.length()).map(a::getString)}
        assertEquals(140,names.toSet().size)
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        val nav=SchoolNavigation().apply{open(WorkspacePage.Gradebook(roster.getString("work")))}
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        try {
            compose.runOnIdle{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(30_000){!model.pending && model.session!=null}
            assertEquals(Persona.Teacher,model.session?.actor?.persona)
            compose.setContent{
                InterfaceLanguageProvider("de",{}){
                    SchoolTheme(darkMode=false){model.session?.let{SchoolWorkspace(model,it,nav)}}
                }
            }
            val row=hasText("QA Roster ",substring=true)
            fun count()=compose.onAllNodes(row).fetchSemanticsNodes().size
            fun waitCount(expected:Int)=compose.waitUntil(35_000){count()==expected}
            waitCount(35)
            // The product localizes only the composition, not the underlying Activity.
            val deConfig=Configuration(compose.activity.resources.configuration).apply{
                setLocale(Locale.forLanguageTag("de"))
            }
            val moreLabel=compose.activity.createConfigurationContext(deConfig).getString(R.string.staff_more)
            val more=hasClickAction() and hasText(moreLabel)
            for(expected in listOf(70,105,140)){
                val present=compose.onAllNodes(more).fetchSemanticsNodes().size
                assertEquals("G5_PAGINATION_CONTROL_"+expected,1,present)
                compose.onNode(more).performScrollTo().performClick()
                waitCount(expected)
            }
            names.forEach{compose.onNodeWithText(it,substring=true).assertExists()}
            compose.onNode(more).assertDoesNotExist()
            val anchorName=roster.getString("anchorName")
            val anchorNumber=roster.getString("anchorNumber")
            val namedAnchor=SemanticsMatcher("exact real Gradebook roster pupil"){node->
                SemanticsProperties.Text in node.config&&node.config[SemanticsProperties.Text].any{
                    it.text.replace(Regex("[\u061c\u200e\u200f\u2066-\u2069]"),"")==anchorName
                }
            }
            val anchor=compose.onNode(namedAnchor)
            anchor.performScrollTo().assertIsDisplayed()
            // Both frozen product trees expose the real ScoreField's pupil
            // number as its contentDescription. Use independent provider
            // identity rather than guessing by physical position in a row.
            val scoreForAnchor=SemanticsMatcher("real numbered Gradebook ScoreField"){node->
                SemanticsActions.SetText in node.config&&SemanticsProperties.ContentDescription in node.config&&
                    node.config[SemanticsProperties.ContentDescription].map{
                        it.replace(Regex("[\u061c\u200e\u200f\u2066-\u2069]"),"")
                    }==listOf(anchorNumber)
            }
            val edit=compose.onNode(scoreForAnchor)
            edit.performScrollTo().performClick().performTextReplacement("4")
            // The input remains real and focused. Stabilize the active Android
            // window outside every performance sample; Espresso's independent
            // idling keyboard helper stopped before measurement on both widths.
            val gradeWindow=compose.activity.window
            fun stableKeyboard(expected:Boolean?=null):Boolean{
                var last:Pair<Boolean,Int>?=null
                var since=0L
                val scoped=expectedWidth==320&&!probe
                var diagnostic="G5_IME_DIAGNOSTIC attached=0 focused=0 inset=0 visible=-1 bottom=0 roots=0"
                try{
                    compose.waitUntil(7_500){
                        var current:Pair<Boolean,Int>?=null
                        instrumentation.runOnMainSync{
                            val shown=WindowInspector.getGlobalWindowViews().filter{it.isAttachedToWindow&&it.isShown&&it.hasWindowFocus()}
                            // The TestRule's exact Gradebook Activity, not an
                            // independent popup or another concurrently focused root.
                            val decor=gradeWindow.decorView
                            val attached=decor.isAttachedToWindow&&decor.isShown
                            val focused=attached&&decor.hasWindowFocus()
                            val owner=if(scoped)decor.takeIf{focused} else shown.singleOrNull()
                            current=owner?.rootWindowInsets?.let{it.isVisible(WindowInsets.Type.ime()) to it.getInsets(WindowInsets.Type.ime()).bottom}
                            if(scoped){
                                val visible=when(current?.first){true->1;false->0;null->-1}
                                diagnostic="G5_IME_DIAGNOSTIC attached=${if(attached)1 else 0} focused=${if(focused)1 else 0} "+
                                    "inset=${if(current==null)0 else 1} visible=$visible bottom=${current?.second?:0} roots=${shown.size}"
                            }
                        }
                        val state=current
                        val valid=state!=null&&(expected==null||state.first==expected)&&
                            (if(state.first)state.second>0 else state.second==0)
                        if(!valid){last=null;false}else{
                            val now=SystemClock.elapsedRealtime()
                            if(last!=state){last=state;since=now}
                            now-since>=180L
                        }
                    }
                }catch(problem:Throwable){
                    if(scoped)throw AssertionError(diagnostic,problem)
                    throw problem
                }
                return checkNotNull(last).first
            }
            if(stableKeyboard())instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
            stableKeyboard(expected=false)
            edit.assertIsFocused().assertTextContains("4")
            val scroller=compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange))
            val window=compose.activity.window
            val worker=HandlerThread("native-g5-frame-metrics").apply{start()}
            val frames=mutableListOf<List<Long>>()
            val callback=Window.OnFrameMetricsAvailableListener{_, metrics, dropped->
                val total=metrics.getMetric(FrameMetrics.TOTAL_DURATION)
                if(total>0)synchronized(frames){
                    val timing=listOf(metrics.getMetric(FrameMetrics.INTENDED_VSYNC_TIMESTAMP),total,dropped.toLong())
                    frames+=if(probe)timing else timing+metrics.getMetric(FrameMetrics.DEADLINE)
                }
            }
            compose.runOnIdle{window.addOnFrameMetricsAvailableListener(callback,Handler(worker.looper))}
            val runs=JSONArray()
            // Outside the timed action, restore the same actual scroll state
            // rather than accumulating 23 swipes down the same list.
            fun scrollOffset()=scroller.fetchSemanticsNode().config[SemanticsProperties.VerticalScrollAxisRange].value()
            if(!probe)assertTrue(scrollOffset().isFinite())
            val homeOffset=if(probe)0f else scrollOffset()
            var restoredY:Float?=null
            try {
                for(index in 0 until (if(probe)1 else 23)){
                    // Force a real reposition outside the sample; choose a fresh
                    // measured anchor position, never a hidden fixture view.
                    if(!probe){
                        val rewind=homeOffset-scrollOffset()
                        if(kotlin.math.abs(rewind)>1f){
                            scroller.performSemanticsAction(SemanticsActions.ScrollBy){move->assertTrue(move(0f,rewind))}
                            compose.waitUntil(7_500){kotlin.math.abs(scrollOffset()-homeOffset)<=1f}
                        }
                    }
                    anchor.performScrollTo().assertIsDisplayed()
                    edit.assertIsFocused().assertTextContains("4")
                    val before=anchor.fetchSemanticsNode().positionInRoot.y
                    if(!probe){
                        val expected=restoredY
                        if(expected==null)restoredY=before
                        else assertTrue("Pre-action Gradebook anchor did not reset",kotlin.math.abs(before-expected)<=1f)
                    }
                    val start=System.nanoTime()
                    scroller.performTouchInput{
                        swipe(Offset(width*0.50f,height*0.70f),Offset(width*0.50f,height*0.42f),durationMillis=400)
                    }
                    val after=anchor.fetchSemanticsNode().positionInRoot.y
                    val end=System.nanoTime()
                    assertTrue("Real roster moved in the measured direction",after<before)
                    edit.assertIsFocused().assertTextContains("4")
                    assertEquals(140,count())
                    // The callback may lag the main thread. Timestamp filter
                    // excludes setup, settling outside this interval and reads.
                    if(!probe){
                        // Drain callbacks that were already posted after this
                        // real completed Compose action, outside its time window.
                        val drained=java.util.concurrent.CountDownLatch(1)
                        assertTrue(Handler(worker.looper).post{drained.countDown()})
                        assertTrue(drained.await(3,java.util.concurrent.TimeUnit.SECONDS))
                    }
                    compose.waitUntil(3_000){synchronized(frames){frames.count{it[0] in start..end}>=(if(probe)1 else 2)}}
                    val own=synchronized(frames){frames.filter{it[0] in start..end}}
                    assertTrue("Window supplied raw frame metrics",own.isNotEmpty())
                    assertTrue("Frame listener reported dropped callbacks",own.none{it[2]>0})
                    if(!probe)assertTrue("Frame metrics deadline unavailable",own.all{it[3]>0})
                    runs.put(JSONObject().put("warmup",index<3).put("beforeY",before.toDouble())
                        .put("afterY",after.toDouble()).put("frames",JSONArray(own.map{JSONArray(it)}))
                        .put("observedWindowStartNs",start).put("observedWindowEndNs",end)
                        .put("editFocusRetained",true).put("loaded",140))
                }
            }finally{
                compose.runOnIdle{window.removeOnFrameMetricsAvailableListener(callback)}
                worker.quitSafely()
            }
            val config=compose.activity.resources.configuration
            assertEquals(expectedWidth,config.screenWidthDp)
            val output=JSONObject().put("kind","trace-only-not-qualified").put("source",source).put("trial",trial)
                .put("mode",if(probe)"one-action-preflight" else "raw-workload")
                .put("densityDpi",config.densityDpi).put("orientation",config.orientation)
                .put("locale","de").put("theme","light").put("fixture","g5-v1:140 pupils via authorized native Gradebook")
                .put("sdk",android.os.Build.VERSION.SDK_INT).put("fingerprint",android.os.Build.FINGERPRINT)
                .put("widthDp",config.screenWidthDp).put("heightDp",config.screenHeightDp)
                .put("fontScale",config.fontScale.toDouble())
                .put("refreshHz",compose.activity.display!!.refreshRate.toDouble()).put("samples",runs)
            context.filesDir.resolve("native-g5-trace.json").writeText(output.toString()+"\n")
        }finally{
            if(model.session!=null){
                compose.runOnIdle{model.signOut(false)}
                compose.waitUntil(30_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
