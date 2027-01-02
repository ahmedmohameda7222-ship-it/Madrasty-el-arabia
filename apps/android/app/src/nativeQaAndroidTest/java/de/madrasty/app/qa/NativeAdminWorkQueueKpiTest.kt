package de.madrasty.app.qa

import android.animation.ValueAnimator
import android.app.Activity
import android.app.Application
import android.os.SystemClock
import android.provider.Settings
import android.view.Choreographer
import androidx.compose.material3.Surface
import androidx.compose.ui.test.*
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.junit4.AndroidComposeTestRule
import androidx.compose.ui.test.junit4.v2.createComposeRule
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
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** Scoped semantic characterization of the actual AdminHome, not a compositor trace. */
class NativeAdminWorkQueueKpiTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    @Test fun uiT0806NativeAdminWorkQueueConfirmedTotalChangesOnResume(){
        val args=InstrumentationRegistry.getArguments()
        assertEquals("private-file",args.getString("fixtureMode"))
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        val width=context.resources.configuration.screenWidthDp
        assertTrue(width in setOf(320,390))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val motion=fixture.getJSONObject("workQueueKpi").getString("motion").also{require(it in setOf("standard","reduce"))}
        val scale=if(motion=="reduce")0f else 1f
        fun verifyAnimatorSetting(){
            assertEquals(scale,Settings.Global.getFloat(context.contentResolver,Settings.Global.ANIMATOR_DURATION_SCALE,-1f),0f)
            assertEquals(motion=="standard",ValueAnimator.areAnimatorsEnabled())
        }
        verifyAnimatorSetting()
        val stages=listOf("old-ready","draft-ready","refresh-again","refresh-authorized","unchanged-read","finished")
        fun marker(stage:String)=context.filesDir.resolve("native-qa-workqueue-kpi-"+stage)
        stages.forEach{assertFalse(marker(it).exists())}
        val email=fixture.getJSONObject("emails").getString("admin")
        assertTrue(email.matches(Regex("qa-[a-f0-9]{32}\\.admin@madrasty\\.invalid")))
        val hostRule=(compose as? AndroidComposeTestRule<*,*>)?.activityRule as? ActivityScenarioRule<*>
            ?: error("Expected existing Android Compose ActivityScenario host")
        val scenario=hostRule.scenario
        lateinit var activity:Activity
        scenario.onActivity{activity=it}
        fun resumeSameActivity(){
            scenario.moveToState(Lifecycle.State.STARTED)
            assertEquals(Lifecycle.State.STARTED,scenario.state)
            scenario.onActivity{assertSame(activity,it)}
            scenario.moveToState(Lifecycle.State.RESUMED)
            assertEquals(Lifecycle.State.RESUMED,scenario.state)
            scenario.onActivity{assertSame(activity,it)}
        }
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        val nav=SchoolNavigation()
        val allClear="Alles erledigt"
        val finalDetail="1 offene Aufgaben"
        val initial=hasText(allClear,substring=false)
        val final=hasText(finalDetail,substring=false)
        // Entire literal numeric detail (other normal dashboard numbers are
        // unrelated). No hidden semantics or intermediate value substituted.
        val numericDetail=Regex("[0-9]+(?:[.\\u00a0\\u202f][0-9]{3})* offene Aufgaben")
        val detail=initial or SemanticsMatcher("Complete numeric WorkQueue task value"){node->
            node.config.getOrNull(SemanticsProperties.Text).orEmpty().any{numericDetail.matches(it.text)}
        }
        fun current(requireDisplayed:Boolean=true):String?{
            val nodes=compose.onAllNodes(detail).fetchSemanticsNodes()
            assertTrue(nodes.size<=1)
            if(nodes.isEmpty())return null
            val found=compose.onNode(detail)
            val node=(if(requireDisplayed)found.assertIsDisplayed()else found).fetchSemanticsNode()
            val texts=node.config[androidx.compose.ui.semantics.SemanticsProperties.Text]
            assertEquals(1,texts.size)
            return texts.single().text
        }
        fun wallFrame(){
            val tick=CountDownLatch(1)
            instrumentation.runOnMainSync{Choreographer.getInstance().postFrameCallback{tick.countDown()}}
            assertTrue(tick.await(2,TimeUnit.SECONDS))
        }
        fun stableFrames(durationMs:Long):Int{
            val stop=SystemClock.uptimeMillis()+durationMs
            var observations=0
            do{
                wallFrame()
                assertEquals(finalDetail,current())
                observations++
            }while(SystemClock.uptimeMillis()<stop)
            assertTrue(observations>=2)
            return observations
        }
        var stage="real-admin-session"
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
            stage="signed-zero-visible"
            compose.waitUntil(30_000){compose.onAllNodes(initial).fetchSemanticsNodes().size==1}
            compose.onNode(initial).performScrollTo().assertIsDisplayed()
            assertEquals(allClear,current())
            assertTrue(marker("old-ready").createNewFile())
            stage="one-host-authorized-draft"
            compose.waitUntil(55_000){marker("draft-ready").isFile}
            assertEquals(allClear,current())
            stage="same-activity-resume"
            resumeSameActivity()
            // Sample actual semantic frames, not forced recomposition or a
            // model read issued by the test. Allow old exact value until new.
            val wait=SystemClock.uptimeMillis()+25_000
            var observed=current(requireDisplayed=false)
            // The product's actual scheduleRead resets to InitialLoading on
            // refresh; the same Activity remains, but the task summary may unmount.
            while((observed==null||observed==allClear)&&SystemClock.uptimeMillis()<wait){
                wallFrame()
                observed=current(requireDisplayed=false)
            }
            assertEquals(finalDetail,observed)
            compose.onNode(final).performScrollTo().assertIsDisplayed()
            val changedFrames=stableFrames(550)
            stage="unchanged-resume"
            assertTrue(marker("refresh-again").createNewFile())
            compose.waitUntil(25_000){marker("refresh-authorized").isFile}
            resumeSameActivity()
            compose.waitUntil(25_000){marker("unchanged-read").isFile}
            compose.waitUntil(20_000){compose.onAllNodes(final).fetchSemanticsNodes().size==1}
            compose.onNode(final).performScrollTo().assertIsDisplayed()
            val unchangedFrames=stableFrames(550)
            verifyAnimatorSetting()
            assertEquals(session.actor,model.session?.actor)
            marker("finished").writeText(JSONObject().put("widthDp",width).put("motion",motion)
                .put("changedSemanticFrames",changedFrames).put("unchangedSemanticFrames",unchangedFrames)
                .put("physicalDevice",false).put("pixelOrCompositorMotionMeasured",false).toString())
        }catch(failure:Throwable){
            val line=failure.stackTrace.firstOrNull{it.className.startsWith(NativeAdminWorkQueueKpiTest::class.java.name)}?.lineNumber?:-1
            android.util.Log.e("MadrastyNativeQA","Native WorkQueue KPI stage="+stage+" line="+line+" type="+failure.javaClass.simpleName)
            throw failure
        }finally{instrumentation.runOnMainSync{store.clear()}}
    }
}
