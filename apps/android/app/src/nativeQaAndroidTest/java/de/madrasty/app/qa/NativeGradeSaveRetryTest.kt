package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.os.SystemClock
import android.provider.MediaStore
import android.util.Log
import android.view.KeyEvent
import android.view.WindowInsets
import android.view.inspector.WindowInspector
import androidx.compose.material3.Surface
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
import de.madrasty.app.ui.SchoolTheme
import de.madrasty.app.ui.isolate
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeGradeSaveRetryTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(stage:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"teacher-de-grade-save-retry-$stage.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT0503_nativeIndividualGradeSaveRejectsThenRetriesOnce(){
        val arguments=InstrumentationRegistry.getArguments()
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",arguments.getString("fixtureMode"))
        assertEquals("grade-save-retry",arguments.getString("gradeSaveRetryGate"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("teacher")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.teacher@madrasty\\.invalid")))
        val store=ViewModelStore()
        val navigation=SchoolNavigation()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun marker(stage:String)=context.filesDir.resolve("native-qa-grade-save-retry-$stage")
        fun mark(stage:String){check(marker(stage).createNewFile())}
        fun waitMark(stage:String){compose.waitUntil(20_000){marker(stage).isFile}}
        data class ImeWitness(val shownRoots:Int,val focusedRoots:Int,val insetOwners:Int,val visible:Boolean?,val bottomPx:Int)
        fun imeWitness():ImeWitness{
            // A missing active owner is diagnostic information, never hidden IME.
            var result=ImeWitness(0,0,0,null,0)
            instrumentation.runOnMainSync{
                val shown=WindowInspector.getGlobalWindowViews().filter{it.isAttachedToWindow&&it.isShown}
                val focused=shown.filter{it.hasWindowFocus()}
                val owners=focused.mapNotNull{it.rootWindowInsets}
                result=ImeWitness(shown.size,focused.size,owners.size,
                    if(owners.isEmpty())null else owners.any{it.isVisible(WindowInsets.Type.ime())},
                    owners.maxOfOrNull{it.getInsets(WindowInsets.Type.ime()).bottom}?:0)
            }
            return result
        }
        fun rows(path:String):List<JSONObject>{
            val data=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).getJSONArray("data")}
            return (0 until data.length()).map(data::getJSONObject)
        }
        fun exact(match:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            return compose.onNode(match)
        }
        fun clickable(label:String)=hasText(label,substring=false) and hasClickAction()
        fun tap(node:SemanticsNodeInteraction,scroll:Boolean=false){
            if(scroll)node.performScrollTo()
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
            assertEquals(Persona.Teacher,actor.persona)
            val attendance=fixture.getJSONObject("attendance")
            val date=attendance.getString("date")
            val offering=rows("/academics/offerings").first{
                it.getString("classId")==attendance.getString("classId")&&it.optBoolean("canGrade")
            }
            val title="Native QA exact grade save retry"
            val work=runBlocking(Dispatchers.Main.immediate){
                JSONObject(model.schoolRequest("/academics/homework",
                    JSONObject().put("offeringId",offering.getString("id")).put("title",title)
                        .put("instructions","Synthetic local grade retry").put("lessonId",JSONObject.NULL)
                        .put("issuedOn",date).put("dueOn",date),"POST",UUID.randomUUID().toString()))
                    .getJSONObject("data").getString("id")
            }
            val path="/academics/homework/$work/grades"
            fun authority()=rows(path).associateBy{it.getString("studentId")}
            val baseline=authority()
            assertEquals(2,baseline.size)
            assertTrue(baseline.values.all{it.isNull("feedback")&&it.isNull("score")&&it.getBoolean("canEdit")})
            val pupil=fixture.getJSONObject("ids").getString("ahmed")
            val target=baseline.getValue(pupil)
            val number=target.getString("studentNumber")
            val orderedRoster=rows("$path?limit=35")
            assertEquals(baseline.keys,orderedRoster.map{it.getString("studentId")}.toSet())
            val position=orderedRoster.indexOfFirst{it.getString("studentId")==pupil}
            assertTrue(position in 0..1)
            val targetScore=hasSetTextAction() and hasContentDescription(isolate(number),substring=false)
            val feedbackField=hasSetTextAction() and hasText("Rückmeldung",substring=false)
            fun rosterStage(name:String,opener:SemanticsMatcher){
                android.util.Log.i("NativeGradeRetryQa",
                    "stage=$name openers="+compose.onAllNodes(opener).fetchSemanticsNodes().size+
                        " targetScores="+compose.onAllNodes(targetScore).fetchSemanticsNodes().size+
                        " feedback="+compose.onAllNodes(feedbackField).fetchSemanticsNodes().size)
            }
            fun unchanged(){
                val actual=authority()
                assertEquals(baseline.keys,actual.keys)
                for((id,old) in baseline){
                    val next=actual.getValue(id)
                    assertEquals(old.getInt("revision"),next.getInt("revision"))
                    assertEquals(old.isNull("feedback"),next.isNull("feedback"))
                    assertEquals(old.isNull("score"),next.isNull("score"))
                }
            }
            tap(exact(clickable("Mehr")))
            tap(exact(clickable("Hausaufgaben korrigieren")),scroll=true)
            tap(exact(hasClickAction() and hasText(title,substring=true)),scroll=true)
            // The authorized More caller is Gradebook(null). The production
            // Gradebook owns its selected work locally; below we require the
            // actual roster fields and exact provider work in the write gate.
            compose.runOnIdle{assertEquals(WorkspacePage.Gradebook(),navigation.page)}
            val opener=clickable("Einzelbewertung")
            var stage="roster-openers"
            val editedScore:SemanticsNodeInteraction
            val feedback:SemanticsNodeInteraction
            try{
                compose.waitUntil(20_000){compose.onAllNodes(opener).fetchSemanticsNodes().size==2}
                stage="target-roster-score"
                val rosterScore=exact(targetScore).fetchSemanticsNode().id
                stage="individual-touch"
                tap(compose.onAllNodes(opener)[position],scroll=true)
                stage="individual-feedback"
                feedback=exact(feedbackField)
                stage="individual-target-score"
                // The targeted score is the distinct newly rendered editable
                // node for the same provider-confirmed pupil, never the bulk row.
                val individualScore=targetScore and SemanticsMatcher("distinct inline score"){it.id!=rosterScore}
                editedScore=exact(individualScore)
                rosterStage("target-editor-ready",opener)
            }catch(problem:Throwable){
                rosterStage(stage,opener)
                runCatching{capture("blocked-"+stage)}
                throw problem
            }
            val staged="Synthetische Rückmeldung für Wiederholung"
            tap(editedScore,scroll=true)
            editedScore.performTextInput("7")
            editedScore.assertTextContains("7")
            tap(feedback,scroll=true)
            feedback.performTextInput(staged)
            feedback.assert(SemanticsMatcher.expectValue(SemanticsProperties.EditableText,
                androidx.compose.ui.text.AnnotatedString(staged))).assertIsFocused()
            val save=clickable("Speichern")
            val focusedEditable=hasSetTextAction() and isFocused()
            fun focusWitness(stage:String,ime:ImeWitness){
                val editable=compose.onAllNodes(focusedEditable).fetchSemanticsNodes().size
                val saveFocused=compose.onAllNodes(save and isFocused()).fetchSemanticsNodes().size
                Log.e("MadrastyNativeQA","grade-retry stage=$stage roots=${ime.shownRoots} "+
                    "focused=${ime.focusedRoots} insetOwners=${ime.insetOwners} ime=${ime.visible} "+
                    "editableFocus=$editable saveFocus=$saveFocused")
            }
            fun awaitStableIme(stage:String,expected:Boolean?=null):ImeWitness{
                var candidate:ImeWitness?=null
                var since=0L
                compose.waitUntil(7_500){
                    val witness=imeWitness()
                    val now=SystemClock.elapsedRealtime()
                    val valid=witness.focusedRoots==1&&witness.insetOwners==1&&
                        (if(expected==null)witness.visible!=null else witness.visible==expected)
                    val heightReady=(witness.visible==true&&witness.bottomPx>0)||
                        (witness.visible==false&&witness.bottomPx==0)
                    if(!valid||!heightReady){
                        candidate=null
                        false
                    }else{
                        if(candidate!=witness){candidate=witness;since=now}
                        now-since>=180L
                    }
                }
                val accepted=requireNotNull(candidate)
                Log.e("MadrastyNativeQA","grade-retry IME settled stage=$stage visible=${accepted.visible} bottomPx=${accepted.bottomPx}")
                return accepted
            }
            fun exactDraft(){
                editedScore.assert(SemanticsMatcher.expectValue(SemanticsProperties.EditableText,
                    androidx.compose.ui.text.AnnotatedString("7")))
                feedback.assert(SemanticsMatcher.expectValue(SemanticsProperties.EditableText,
                    androidx.compose.ui.text.AnnotatedString(staged)))
            }
            fun ensureImeHidden(stage:String,prepareTouch:Boolean){
                try{
                    if(prepareTouch){
                        // Mobile keyboard Back is not a request to move edit focus.
                        // A focused multiline editor can consume hardware Tab and
                        // reopen the IME or insert a tab into the signed draft.
                        if(context.resources.configuration.screenWidthDp==390){
                            // The foreground editor may be replacing the numeric IME
                            // with the multiline IME. Neither an owned inset nor a
                            // transient hidden gap authorizes skipping real Back.
                            if(stage=="before-first-touch")feedback.assertIsFocused()
                            exact(save).performScrollTo()
                            val settled=awaitStableIme("$stage-before-back",
                                expected=if(stage=="before-first-touch")true else null)
                            if(settled.visible==true){
                                Log.e("MadrastyNativeQA","grade-retry dispatching one real IME Back stage=$stage")
                                instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
                            }
                            awaitStableIme("$stage-after-alignment",expected=false)
                        }else{
                            // Keep the already-qualified narrow emulator path unchanged.
                            compose.waitUntil(10_000){imeWitness().visible!=null}
                            exact(save).performScrollTo()
                            compose.waitUntil(5_000){imeWitness().visible!=null}
                            if(imeWitness().visible==true){
                                instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
                                compose.waitUntil(10_000){imeWitness().visible==false}
                            }
                        }
                        exact(save).assertIsDisplayed().assertIsEnabled()
                        compose.onAllNodes(isDialog()).assertCountEquals(0)
                        compose.runOnIdle{assertEquals(WorkspacePage.Gradebook(),navigation.page);assertEquals(actor,model.session?.actor)}
                        exactDraft()
                    }
                    val witness=imeWitness()
                    assertEquals("The focused Gradebook window IME must be hidden at $stage ($witness)",false,witness.visible)
                }catch(problem:Throwable){
                    runCatching{focusWitness(stage,imeWitness())}
                    runCatching{capture("blocked-"+stage)}
                    throw problem
                }
            }
            fun touchSaveAfterSettledIme(stage:String){
                var stable=0
                var previous:Pair<Int,androidx.compose.ui.geometry.Rect>?=null
                var boundary="prepare"
                try{
                    ensureImeHidden(stage,prepareTouch=true)
                    boundary="scroll"
                    // Re-align against the expanded viewport after the real IME Back.
                    exact(save).performScrollTo()
                    boundary="settle"
                    compose.waitUntil(5_000){
                        val node=compose.onAllNodes(save and isEnabled()).fetchSemanticsNodes().singleOrNull()
                        val bounds=node?.boundsInWindow
                        val current=if(node!=null&&bounds!=null&&bounds.width>0f&&bounds.height>0f&&
                            compose.onNode(save).isDisplayed()&&imeWitness().visible==false) node.id to bounds else null
                        stable=if(current!=null&&current==previous)stable+1 else 0
                        previous=current
                        stable>=2
                    }
                    boundary="draft"
                    exactDraft()
                    if(context.resources.configuration.screenWidthDp==390){
                        boundary="ime-after-draft"
                        awaitStableIme("$stage-before-save",expected=false)
                    }
                    boundary="displayed"
                    val action=exact(save).assertIsDisplayed()
                    boundary="enabled"
                    action.assertIsEnabled()
                    boundary="inject"
                    action.performTouchInput{click()}
                }catch(problem:Throwable){
                    Log.e("MadrastyNativeQA","grade-retry save-touch stage=$stage boundary=$boundary stable=$stable")
                    runCatching{focusWitness(stage,imeWitness())}
                    runCatching{capture("blocked-"+stage)}
                    throw problem
                }
            }
            val saved=hasText("Gespeichert",substring=false)
            val rejected=hasText("Daten konnten nicht geladen werden",substring=false)
            val cancel=clickable("Abbrechen")
            marker("armed").writeText("$work/$pupil")
            fun pending(stage:String){
                ensureImeHidden(stage,prepareTouch=false)
                val action=exact(hasText("Speichern",substring=false))
                action.assertIsDisplayed().assertIsNotEnabled()
                exact(hasText("Abbrechen",substring=false)).assertIsNotEnabled()
                action.assert(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription,"Wird gespeichert"))
                compose.onAllNodes(saved).assertCountEquals(0)
                compose.runOnIdle{assertEquals(actor,model.session?.actor)}
            }
            touchSaveAfterSettledIme("before-first-touch")
            focusWitness("immediately-after-first-touch",imeWitness())
            waitMark("held")
            assertFalse(marker("reject").exists())
            pending("first-held")
            exact(hasText("Speichern",substring=false)).performTouchInput{click()}
            // The outside signed Teacher already verified provider rows before the held marker.
            pending("after-duplicate-touch")
            capture("held")
            pending("after-held-raster")
            mark("held-frame")
            mark("reject")
            // Rejection text can mount outside the viewport. Bring the real
            // mounted error into view before requiring its rendered state.
            exact(rejected).performScrollTo().assertIsDisplayed()
            compose.onAllNodes(saved).assertCountEquals(0)
            feedback.performScrollTo().assertIsDisplayed()
            editedScore.performScrollTo().assertIsDisplayed()
            exactDraft()
            unchanged()
            ensureImeHidden("rejected",prepareTouch=false)
            exact(rejected).performScrollTo().assertIsDisplayed()
            capture("rejected")
            exact(rejected).assertIsDisplayed()
            compose.onAllNodes(saved).assertCountEquals(0)
            mark("rejected-frame")
            touchSaveAfterSettledIme("before-retry-touch")
            focusWitness("immediately-after-retry-touch",imeWitness())
            waitMark("retry-held")
            pending("retry-held")
            // The second held marker follows a fresh independent provider read.
            // The runner verifies the committed grade before allowing the real 200 through.
            mark("submit")
            exact(saved).performScrollTo().assertIsDisplayed()
            compose.onAllNodes(cancel).assertCountEquals(0)
            val actual=authority()
            assertEquals(baseline.keys,actual.keys)
            val confirmed=actual.getValue(pupil)
            assertEquals(target.getInt("revision")+1,confirmed.getInt("revision"))
            assertEquals(7.0,confirmed.getDouble("score"),0.0)
            assertTrue(confirmed.getString("feedback")==staged)
            val other=baseline.keys.single{it!=pupil}
            assertEquals(baseline.getValue(other).getInt("revision"),actual.getValue(other).getInt("revision"))
            assertTrue(actual.getValue(other).isNull("score")&&actual.getValue(other).isNull("feedback"))
            compose.runOnIdle{assertEquals(actor,model.session?.actor)}
            capture("confirmed")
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
