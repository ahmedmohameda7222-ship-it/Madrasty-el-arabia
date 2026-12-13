package de.madrasty.app.qa

import android.animation.ValueAnimator
import android.app.Activity
import android.app.Application
import android.graphics.Bitmap
import android.graphics.Rect
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.provider.Settings
import android.view.PixelCopy
import androidx.compose.material3.Surface
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.AndroidComposeTestRule
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.text.TextLayoutResult
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.ext.junit.rules.ActivityScenarioRule
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.SchoolNavigation
import de.madrasty.app.identity.SchoolWorkspace
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTheme
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.roundToInt

class NativeAdminPositiveKpiRasterTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext
    private data class Frame(val t:Long,val ink:BooleanArray)
    private fun now()=SystemClock.elapsedRealtime()

    private fun distance(a:BooleanArray,b:BooleanArray):Double{
        assertEquals(a.size,b.size)
        val union=a.indices.count{a[it]||b[it]}
        return if(union==0)1.0 else a.indices.count{a[it]!=b[it]}.toDouble()/union
    }

    @Test fun uiT0806NativeAdminPositiveTotalsHaveDecorativeRasterAndExactSemantics(){
        val args=InstrumentationRegistry.getArguments()
        assertEquals("private-file",args.getString("fixtureMode"))
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals(390,context.resources.configuration.screenWidthDp)
        assertEquals(1f,Settings.Global.getFloat(context.contentResolver,Settings.Global.ANIMATOR_DURATION_SCALE,-1f),0f)
        assertTrue(ValueAnimator.areAnimatorsEnabled())
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("admin")
        assertTrue(email.matches(Regex("qa-[a-f0-9]{32}\\.admin@madrasty\\.invalid")))
        val hostRule=(compose as? AndroidComposeTestRule<*,*>)?.activityRule as? ActivityScenarioRule<*>
            ?: error("Need the real Compose ActivityScenario")
        val scenario=hostRule.scenario
        lateinit var activity:Activity
        scenario.onActivity{activity=it}
        val nav=SchoolNavigation()
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun marker(stage:String)=context.filesDir.resolve("native-qa-positive-kpi-"+stage)
        val oldLabel="1 offene Aufgaben"
        val newLabel="2 offene Aufgaben"
        val layoutAction=SemanticsMatcher.keyIsDefined(SemanticsActions.GetTextLayoutResult)
        fun glyphRect(literal:String):Rect{
            val node=compose.onNode(layoutAction and hasText(literal,substring=false),useUnmergedTree=true).assertIsDisplayed()
            val out=mutableListOf<TextLayoutResult>()
            node.performSemanticsAction(SemanticsActions.GetTextLayoutResult){get->assertTrue(get(out))}
            val layout=out.single()
            assertEquals(literal,layout.layoutInput.text.text)
            val bounds=node.fetchSemanticsNode().boundsInWindow
            val digit=layout.getBoundingBox(0)
            val left=floor(bounds.left+digit.left).toInt()
            val right=ceil(bounds.left+digit.right).toInt()
            val top=floor(bounds.top+layout.getLineTop(0)).toInt()-4
            val bot=ceil(bounds.top+layout.getLineBottom(0)).toInt()+4
            val result=Rect(left,top,right,bot)
            require(result.width() in 8..60&&result.height() in 18..110&&left>=0&&top>=0)
            return result
        }
        val worker=HandlerThread("qa-native-kpi-pixelcopy").apply{start()}
        val handler=Handler(worker.looper)
        val lock=Any()
        val samples=ArrayDeque<Frame>()
        var captureFailures=0
        val stopped=java.util.concurrent.atomic.AtomicBoolean(false)
        var bitmap:Bitmap?=null
        var acquire="inconclusive"
        var sampleCount=0
        var intermediate=0
        var elapsed:Int?=null
        var gap:Int?=null
        try{
            compose.runOnIdle{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(30_000){!model.pending&&model.session!=null}
            val session=requireNotNull(model.session)
            assertEquals(Persona.Admin,session.actor.persona)
            compose.setContent{
                InterfaceLanguageProvider("de",{}){
                    SchoolTheme(darkMode=false){Surface{model.session?.let{SchoolWorkspace(model,it,nav)}}}
                }
            }
            val old=compose.onNodeWithText(oldLabel,substring=false)
            val newer=compose.onNodeWithText(newLabel,substring=false)
            compose.waitUntil(30_000){compose.onAllNodesWithText(oldLabel,substring=false).fetchSemanticsNodes().size==1}
            old.assertIsDisplayed()
            val roi=glyphRect(oldLabel)
            scenario.onActivity{assertTrue(it.hasWindowFocus())}
            val pixels=Bitmap.createBitmap(roi.width(),roi.height(),Bitmap.Config.ARGB_8888)
            bitmap=pixels
            val buffer=IntArray(roi.width()*roi.height())
            fun snapshot():List<Frame> = synchronized(lock){samples.toList()}
            lateinit var tick:Runnable
            tick=Runnable{
                if(!stopped.get()){
                    val before=now()
                    try{
                        PixelCopy.request(activity.window,roi,pixels,{status->
                            val completed=now()
                            synchronized(lock){
                                if(status==PixelCopy.SUCCESS&&completed-before<=40){
                                    pixels.getPixels(buffer,0,roi.width(),0,0,roi.width(),roi.height())
                                    val mask=BooleanArray(buffer.size){i ->
                                        val c=buffer[i]
                                        android.graphics.Color.red(c)>=225&&android.graphics.Color.green(c)>=225&&android.graphics.Color.blue(c)>=225
                                    }
                                    if(samples.size>=180)samples.removeFirst()
                                    samples.addLast(Frame(completed,mask))
                                }else captureFailures++
                            }
                            if(!stopped.get())handler.postDelayed(tick,12)
                        },handler)
                    }catch(_:RuntimeException){synchronized(lock){captureFailures++}}
                }
            }
            handler.post(tick)
            compose.waitUntil(2_500){snapshot().takeLast(3).count{it.ink.count{b->b}>=12}==3}
            val a=snapshot().last().ink
            assertTrue(snapshot().takeLast(3).all{distance(a,it.ink)<=0.08})
            assertTrue(marker("sampler-ready").createNewFile())
            compose.waitUntil(55_000){marker("draft-ready").isFile}
            old.assertIsDisplayed()
            scenario.moveToState(Lifecycle.State.STARTED)
            assertEquals(Lifecycle.State.STARTED,scenario.state)
            scenario.onActivity{assertSame(activity,it)}
            val resumeStart=now()
            scenario.moveToState(Lifecycle.State.RESUMED)
            assertEquals(Lifecycle.State.RESUMED,scenario.state)
            scenario.onActivity{assertSame(activity,it)}
            val authorityDeadline=now()+25_000
            var exactAt:Long?=null
            while(now()<authorityDeadline&&exactAt==null){
                val present=compose.onAllNodesWithText(newLabel,substring=false).fetchSemanticsNodes()
                assertTrue(present.size<=1)
                if(present.size==1){newer.assertIsDisplayed();exactAt=now();}
                else SystemClock.sleep(10)
            }
            val finalAt=requireNotNull(exactAt)
            while(now()<finalAt+600){
                newer.assertIsDisplayed()
                old.assertDoesNotExist()
                SystemClock.sleep(12)
            }
            val end=now()
            stopped.set(true)
            scenario.onActivity{assertSame(activity,it);assertTrue(it.hasWindowFocus())}
            assertEquals(session.actor,model.session?.actor)
            val settledRect=glyphRect(newLabel)
            assertTrue(listOf(roi.left-settledRect.left,roi.top-settledRect.top,roi.right-settledRect.right,roi.bottom-settledRect.bottom).all{kotlin.math.abs(it)<=1})
            val captured=snapshot()
            val last=captured.filter{it.t in finalAt+525..end}.takeLast(3)
            assertEquals(3,last.size)
            val b=last.last().ink
            assertTrue(b.count{it}>=12&&distance(a,b)>=0.23&&last.all{distance(it.ink,b)<=0.08})
            val seen=captured.filter{it.t in resumeStart..end}
            val firstFinal=seen.indexOfFirst{distance(it.ink,b)<=0.12}
            val prior=captured.lastOrNull{it.t<=resumeStart}
            val sampledFailures=synchronized(lock){captureFailures}
            if(sampledFailures>0)android.util.Log.i("MadrastyNativeQA","Positive KPI PixelCopy dropped="+sampledFailures)
            // Reject sparse acquisition, unsettled/occluded crop or incomplete
            // interval. No elapsed claim can be made from an unobserved frame.
            if(firstFinal>=1&&prior!=null&&resumeStart-prior.t<=50&&seen.last().t>=finalAt+525){
                val relevant=listOf(prior)+seen
                gap=relevant.zipWithNext{l,r->(r.t-l.t).toInt()}.maxOrNull()
                sampleCount=relevant.size
                if(gap!=null&&gap<=50&&seen.drop(firstFinal).size>=12){
                    fun candidate(f:Frame):Boolean{
                        val density=f.ink.count{it}
                        return density>=maxOf(12,(minOf(a.count{it},b.count{it})*0.25).roundToInt())&&
                            density<=maxOf(a.count{it},b.count{it})*2&&distance(f.ink,a)>0.12&&distance(f.ink,b)>0.12
                    }
                    val decorated=seen.take(firstFinal).filter(::candidate)
                    intermediate=decorated.size
                    if(intermediate==0&&seen.drop(firstFinal).all{distance(it.ink,b)<=0.12})acquire="red-no-decoration"
                    else if(intermediate>=2){
                        val firstDecor=seen.indexOf(decorated.first())
                        val upper=seen[firstFinal].t-(if(firstDecor>0)seen[firstDecor-1].t else prior.t)
                        // Timestamp comparison is conservative: earlier changed
                        // ink than observed exact semantics cannot qualify.
                        if(decorated.first().t<finalAt||upper !in 1L..500L)acquire="red-cadence-or-authority"
                        else{elapsed=upper.toInt();acquire="observed-decoration"}
                    }
                }
            }
        }finally{
            stopped.set(true)
            worker.quitSafely()
            worker.join(2_000)
            if(!worker.isAlive)bitmap?.recycle()
            val receipt=JSONObject().put("outcome",acquire).put("acquisition","pixelcopy-window-digit")
                .put("activeSamples",sampleCount).put("intermediate",intermediate)
                .put("elapsedMs",elapsed?:JSONObject.NULL).put("maxGapMs",gap?:JSONObject.NULL)
            val temporary=marker("finished").resolveSibling("native-qa-positive-kpi-receipt.tmp")
            temporary.writeText(receipt.toString())
            assertTrue(temporary.renameTo(marker("finished")))
            instrumentation.runOnMainSync{store.clear()}
        }
        assertEquals("Real positive Native Home decoration must be measured, not inferred","observed-decoration",acquire)
    }
}
