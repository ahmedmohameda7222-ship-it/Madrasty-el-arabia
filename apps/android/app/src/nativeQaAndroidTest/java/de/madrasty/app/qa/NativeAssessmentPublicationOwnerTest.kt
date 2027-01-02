package de.madrasty.app.qa

import android.app.Application
import android.net.Uri
import android.content.ContentValues
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.material3.Surface
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.R
import de.madrasty.app.navigation.schoolResourceFromUri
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
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

/** Actual native UI exercises existing signed APIs in the private disposable fixture only. */
class NativeAssessmentPublicationOwnerTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext
    private val nav=mutableStateOf(SchoolNavigation())
    private lateinit var fixture:JSONObject
    private lateinit var store:ViewModelStore
    private lateinit var model:IdentityViewModel
    private fun JSONArray.rows()=(0 until length()).map(::getJSONObject)
    private fun init(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText());store=ViewModelStore()
        instrumentation.runOnMainSync{model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]}
        compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Surface{model.session?.let{SchoolWorkspace(model,it,nav.value)}}}}}
    }
    private fun signIn(principal:String,persona:Persona){
        val email=fixture.getJSONObject("emails").getString(principal)
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.[a-z-]+@madrasty\\.invalid")))
        compose.runOnIdle{nav.value=SchoolNavigation();model.signIn(email,fixture.getString("password"))}
        compose.waitUntil(45_000){!model.pending&&model.session!=null}
        assertNull(model.failure);assertEquals(persona,model.session?.actor?.persona)
    }
    private fun signOut(){compose.runOnIdle{model.signOut(false)};compose.waitUntil(45_000){!model.pending&&model.session==null};assertNull(model.failure)}
    private fun cleanup(){
        if(::model.isInitialized&&model.session!=null)signOut()
        if(::store.isInitialized)instrumentation.runOnMainSync{store.clear()}
    }
    private fun api(path:String):Any=runBlocking(Dispatchers.Main.immediate){
        JSONObject(model.schoolRequest(path)).get("data")
    }
    private fun obj(path:String)=api(path) as JSONObject
    private fun list(path:String)=(api(path) as JSONArray).rows()
    private fun denied(path:String){try{api(path);fail("Unauthorized native scope unexpectedly returned content")}catch(error:HttpFailure){assertEquals(404,error.status)}}
    private fun exact(match:SemanticsMatcher):SemanticsNodeInteraction{
        compose.waitUntil(25_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
        return compose.onNode(match)
    }
    private fun text(label:String)=hasText(label,substring=false)
    private fun shown(match:SemanticsMatcher)=exact(match).let{if(!it.isDisplayed())it.performScrollTo();it.assertIsDisplayed()}
    private fun touch(match:SemanticsMatcher){shown(match and hasClickAction() and isEnabled()).assertIsEnabled().performTouchInput{click()}}
    private fun tab(label:String)=text(label) and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab)
    private fun screenshot(stage:String){
        compose.waitForIdle();instrumentation.waitForIdleSync()
        val pixels=captureStableAppOwnedRaster(instrumentation,context.packageName,stage);val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"native-owner-$stage.png");put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa");put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(pixels.compress(android.graphics.Bitmap.CompressFormat.PNG,100,it))};resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)}finally{pixels.recycle()}
    }

    private fun field(label:String)=text(label) and hasSetTextAction()
    private fun button(label:String)=text(label) and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button)
    private fun heading(label:String)=hasText(label,substring=true) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)
    private fun within(tag:String,matcher:SemanticsMatcher)=hasAnyAncestor(hasTestTag(tag)) and matcher
    private fun date(label:String,day:String){
        val control=button(label) and hasClickAction();touch(control)
        val dialog=hasAnyAncestor(isDialog())
        val entry=dialog and hasSetTextAction() and isEnabled()
        compose.waitUntil(15_000){compose.onAllNodes(dialog and hasClickAction()).fetchSemanticsNodes().isNotEmpty()}
        if(compose.onAllNodes(entry).fetchSemanticsNodes().isEmpty())touch(dialog and hasContentDescription("In den Texteingabemodus wechseln",substring=false))
        shown(entry).performTextReplacement(LocalDate.parse(day).format(DateTimeFormatter.ofPattern("ddMMyyyy",Locale.ROOT)))
        touch(dialog and button("Auswählen"))
        compose.waitUntil(15_000){compose.onAllNodes(isDialog()).fetchSemanticsNodes().isEmpty()}
        shown(control).assertTextContains(LocalDate.parse(day).format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(Locale.GERMAN)),substring=true)
    }
    private fun canonical(kind:String,id:String,child:String){
        val link=requireNotNull(schoolResourceFromUri(Uri.parse(BuildConfig.API_ORIGIN.trimEnd('/')+"/de/open/$kind/$id?child=$child")))
        assertEquals(id,link.id);assertEquals(child,link.childId)
        compose.runOnIdle{model.routeSchoolResource(link)}
    }
    private fun stage(name:String,block:()->Unit){try{block()}catch(problem:Throwable){android.util.Log.e("MadrastyNativeQA","W25 assessment stage=$name failure=${problem.javaClass.simpleName}");throw problem}}

    @Test fun w25NativeTeacherExamCreateReviewAndPublish(){
        init()
        try{
            val a=fixture.getJSONObject("assessmentAcceptance");val offering=a.getString("offeringId");val day=a.getString("day")
            val child=a.getString("childId");val sibling=a.getString("otherChildId")
            val title="QA W25 Native mündliche Prüfung";val edited="$title aktualisiert"
            lateinit var examId:String
            fun root()="/academics/exams/$examId"
            fun teacherExamList()=list("/academics/exams?offeringId=$offering&limit=30")
            fun openTeacherExam(title:String){touch(tab("Mehr"));touch(text("Prüfungen"));compose.waitUntil(25_000){nav.value.page is WorkspacePage.Exams};touch(hasText(title,substring=true) and hasClickAction());shown(heading(title))}
            signIn("teacher",Persona.Teacher)
            stage("actual-atomic-exam"){
                assertEquals(listOf(offering),list("/academics/offerings").filter{it.getBoolean("canPlan")}.map{it.getString("id")});assertTrue(teacherExamList().isEmpty())
                val options=obj("/academics/exams/schedule-options?offeringId=$offering")
                assertTrue(options.getJSONArray("dates").let{array->(0 until array.length()).any{array.getString(it)==day}})
                touch(tab("Mehr"));touch(text("Prüfungen"));touch(button("+ Prüfung"))
                shown(field("Prüfungstitel") and isEnabled()).performTextReplacement(title);date("Unterrichtstag",day)
                val occurrence=options.getJSONArray("occurrences").rows().single{it.getString("slotId")==a.getString("slotId")&&it.getString("date")==day}
                assertEquals("09:00",occurrence.getString("time"));assertEquals(a.getString("roomId"),occurrence.getJSONObject("room").getString("id"))
                shown(hasText("09:00",substring=true) and hasText("QA-Raum",substring=true) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)).assertIsSelected()
                touch(text("Mündlich") and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected));shown(field("Höchstpunktzahl")).performTextReplacement("25")
                screenshot("w25-exam-atomic-editor")
                touch(button("Termin veröffentlichen"))
                shown(within("exam-announcement-review",hasText(title,substring=true)));shown(within("exam-announcement-review",hasText("Höchstpunktzahl",substring=true) and hasText("25",substring=true)))
                shown(within("exam-announcement-review",hasText("09:00",substring=true)))
                assertTrue(teacherExamList().isEmpty());screenshot("w25-exam-announcement-review")
                touch(button("Veröffentlichung bestätigen"));shown(heading(title))
                val published=teacherExamList().single();examId=published.getString("id");assertEquals(title,published.getString("title"));assertEquals(day,published.getString("announcedDate"));assertEquals("09:00",published.getString("announcedTime"));assertEquals(a.getString("roomId"),published.getJSONObject("announcedRoom").getString("id"));assertEquals("oral",published.getString("kind"));assertEquals(25.0,published.getDouble("maxScore"),0.0);assertFalse(published.isNull("announcementId"));assertEquals(2,published.getInt("revision"))
                touch(button("Prüfung bearbeiten"));shown(field("Prüfungstitel") and isEnabled()).performTextReplacement(edited)
                touch(text("Eigener Termin") and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected))
                shown(field("Uhrzeit im Format HH:mm")).performTextReplacement("09:30")
                touch(text("Raum nicht festgelegt") and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected))
                touch(button("Termin veröffentlichen"))
                shown(within("exam-announcement-review",hasText(edited,substring=true)));assertEquals(title,obj(root()).getString("title"));assertEquals(published.getString("announcementId"),obj(root()).getString("announcementId"))
                touch(button("Veröffentlichung bestätigen"));shown(heading(edited));val updated=obj(root());assertEquals(edited,updated.getString("title"));assertFalse(updated.isNull("announcementId"));assertEquals(4,updated.getInt("revision"));assertNotEquals(published.getString("announcementId"),updated.getString("announcementId"));assertEquals(day,updated.getString("announcedDate"));assertEquals("09:30",updated.getString("announcedTime"));assertTrue(updated.isNull("announcedRoom"));screenshot("w25-exam-corrected-published")
            }
            stage("actual-zero-and-missing"){
                touch(button("Prüfungspunkte"));val before=list(root()+"/marks?limit=30");assertEquals(setOf(child,sibling),before.map{it.getString("studentId")}.toSet());assertTrue(before.all{it.isNull("score")&&it.isNull("publishedId")})
                val target=before.single{it.getString("studentId")==child};val siblingRow=before.single{it.getString("studentId")==sibling}
                shown(within("exam-mark-row-$child",hasText(target.getString("studentNumber"),substring=true)))
                assertTrue("Exact pupil must have current mark authority",target.getBoolean("canMark"))
                stage("exact-mark-editor-open"){
                    touch(within("exam-mark-row-$child",button("Punktzahl erfassen")))
                    shown(heading("Punktzahl erfassen") and hasText(target.getString("studentName"),substring=true))
                }
                stage("exact-mark-zero-entry"){
                    val points=shown(field("Punkte") and isEnabled())
                    points.performTouchInput{click()};points.assertIsFocused()
                    points.performTextReplacement("0");points.assertTextContains("0")
                    val saveControl=button("Speichern") and hasClickAction() and isEnabled()
                    exact(saveControl).assertIsEnabled()
                    // The exact enabled action existed in the failed run, but
                    // the display assertion failed while the decimal IME occupied
                    // the editor viewport. Close only this app's actual IME,
                    // never send application Back or bypass the editor action.
                    val ime=android.view.WindowInsets.Type.ime()
                    val requests=java.util.IdentityHashMap<android.view.View,Long>()
                    val fallbacks=java.util.Collections.newSetFromMap(java.util.IdentityHashMap<android.view.View,Boolean>())
                    compose.waitUntil(15_000){
                        var hidden=false
                        instrumentation.runOnMainSync{
                            val own=android.view.inspector.WindowInspector.getGlobalWindowViews().filter{
                                it.isAttachedToWindow&&it.isShown&&it.windowToken!=null&&
                                    it.context.packageName==context.packageName&&it.rootWindowInsets!=null
                            }
                            val focused=own.filter{it.hasWindowFocus()}
                            fun visible(view:android.view.View)=view.rootWindowInsets?.let{it.isVisible(ime)||it.getInsets(ime).bottom>0}==true
                            hidden=focused.isNotEmpty()&&focused.none(::visible)
                            val owners=if(focused.isEmpty()&&own.size==1)own.filter(::visible) else focused.filter(::visible)
                            for(owner in owners){
                                val now=android.os.SystemClock.elapsedRealtime()
                                val first=requests[owner]
                                if(first==null){requests[owner]=now;owner.windowInsetsController?.hide(ime)}
                                else if(now-first>=500&&fallbacks.add(owner))owner.context.getSystemService(android.view.inputmethod.InputMethodManager::class.java)?.hideSoftInputFromWindow(owner.windowToken,0)
                            }
                        }
                        hidden
                    }
                    shown(heading("Punktzahl erfassen") and hasText(target.getString("studentName"),substring=true))
                    exact(field("Punkte") and isEnabled()).assertTextContains("0")
                    stage("exact-mark-zero-save-visible"){
                        shown(saveControl).assertIsEnabled().performTouchInput{click()}
                    }
                }
                stage("exact-mark-zero-receipt"){shown(text("Punktzahl gespeichert."))}
                val after=list(root()+"/marks?limit=30");val zero=after.single{it.getString("studentId")==child};assertEquals(0.0,zero.getDouble("score"),0.0);assertTrue(zero.isNull("publishedId"));assertTrue(zero.getBoolean("readyToPublish"));assertEquals(siblingRow.toString(),after.single{it.getString("studentId")==sibling}.toString())
            }
            signOut();signIn("guardian-ar",Persona.Guardian)
            val pending=obj(root()+"?childId=$child");assertTrue(pending.isNull("resultScore"));assertTrue(obj(root()+"?childId=$sibling").isNull("resultScore"))
            canonical("exam",examId,child);compose.waitUntil(25_000){nav.value.page==WorkspacePage.Exams(child,examId)};shown(heading(edited))
            // Same-day unmarked/awaiting and upcoming schedules are different
            // real server states; neither is a published result.
            if(pending.getString("scheduleGroup")=="upcoming")shown(hasText("Anstehende Prüfungen",substring=true))
            else shown(text("Ergebnis noch nicht veröffentlicht"))
            compose.onAllNodes(hasText("0 / 25",substring=true)).assertCountEquals(0)
            signOut();signIn("teacher",Persona.Teacher)
            stage("actual-result-review"){
                openTeacherExam(edited);touch(button("Prüfungspunkte"));val rows=list(root()+"/marks?limit=30");val zero=rows.single{it.getString("studentId")==child}
                val include=within("exam-mark-row-$child",hasText("Für Veröffentlichung auswählen",substring=true) and hasText(zero.getString("studentName"),substring=true) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected));touch(include);shown(include).assertIsSelected()
                compose.onAllNodes(within("exam-mark-row-$sibling",hasText("Für Veröffentlichung auswählen",substring=true))).assertCountEquals(0)
                touch(hasText("Ausgewählte Ergebnisse prüfen",substring=true) and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button))
                shown(hasTestTag("exam-reviewed-pupil-$child")).assertTextContains("0 / 25",substring=true);compose.onAllNodesWithTag("exam-reviewed-pupil-$sibling").assertCountEquals(0)
                assertTrue(list(root()+"/marks?limit=30").all{it.isNull("publishedId")});screenshot("w25-exam-result-review");touch(button("Ergebnisse veröffentlichen"));shown(text("Ausgewählte Ergebnisse veröffentlicht."))
                val confirmed=list(root()+"/marks?limit=30");val published=confirmed.single{it.getString("studentId")==child};assertEquals(0.0,published.getDouble("publishedScore"),0.0);assertEquals(25.0,published.getDouble("publishedMaxScore"),0.0);assertFalse(published.isNull("publishedId"));assertTrue(confirmed.single{it.getString("studentId")==sibling}.isNull("score"));assertTrue(confirmed.single{it.getString("studentId")==sibling}.isNull("publishedId"))
            }
            signOut();signIn("guardian-ar",Persona.Guardian)
            val public=obj(root()+"?childId=$child");assertEquals(0.0,public.getDouble("resultScore"),0.0);assertEquals(25.0,public.getDouble("resultMaxScore"),0.0);assertTrue(obj(root()+"?childId=$sibling").isNull("resultScore"))
            canonical("exam",examId,child);compose.waitUntil(25_000){nav.value.page==WorkspacePage.Exams(child,examId)};shown(heading(edited));shown(heading("Veröffentlichtes Ergebnis"));shown(hasText("0 / 25",substring=true));screenshot("w25-exam-guardian-zero")
            // The guardian list defaults to upcoming, then exposes recorded zero in Results.
            compose.runOnIdle{nav.value.back()}
            touch(tab("Kinder"));touch(text("Prüfungen"))
            shown(text("Anstehend")).assertIsSelected()
            compose.onAllNodes(hasText("0 / 25",substring=true)).assertCountEquals(0)
            touch(text("Ergebnisse"));shown(text("Ergebnisse")).assertIsSelected()
            shown(hasText(edited,substring=true) and hasText("0 / 25",substring=true))
            screenshot("w25-exam-guardian-history")

            signOut();signIn("guardian-other",Persona.Guardian);denied(root()+"?childId=$child");denied(root()+"?childId="+a.getString("strangerChildId"));canonical("exam",examId,child);compose.waitUntil(25_000){nav.value.page is WorkspacePage.ResourceUnavailable};compose.onAllNodes(hasText(edited,substring=true)).assertCountEquals(0)
        }finally{cleanup()}
    }

    @Test fun w25NativeTeacherEvaluationEditReviewAndPublish(){
        init()
        try{
            val a=fixture.getJSONObject("assessmentAcceptance");val id=a.getString("evaluationId");val child=a.getString("childId");val title=a.getString("title");val old=a.getString("strengths");val reviewed="QA W25 geprüfte Stärken";val root="/academics/evaluations/$id"
            signIn("guardian-ar",Persona.Guardian);denied("$root?childId=$child")
            signOut();signIn("teacher",Persona.Teacher)
            val initial=obj(root)
            stage("actual-evaluation-edit"){
                assertEquals(a.getInt("revision"),initial.getInt("revision"));assertEquals(old,initial.getString("strengths"));assertEquals(4,initial.getInt("participation"));assertTrue(initial.isNull("publishedId"))
                touch(tab("Mehr"));touch(text("Regelmäßige Beurteilungen"))
                date("Beginn des Zeitraums",initial.getString("periodStart"));date("Ende des Zeitraums",initial.getString("periodEnd"))
                touch(button("Zeitraum anzeigen"));touch(hasText(initial.getString("studentName"),substring=true) and hasText("Noch offen",substring=true) and hasClickAction())
                shown(heading(initial.getString("studentName")))
                val rating=within("evaluation-scale-${R.string.evaluation_participation}",text("5") and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected));touch(rating);shown(rating).assertIsSelected()
                val unknown=within("evaluation-scale-${R.string.evaluation_preparation}",text("Nicht bewertet") and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected));touch(unknown);shown(unknown).assertIsSelected()
                shown(field("Stärken (optional)")).performTextReplacement(reviewed)
                compose.onAllNodes(button("Entwurf speichern")).assertCountEquals(0)
            }
            stage("actual-evaluation-review"){
                touch(button("Beurteilung veröffentlichen"));shown(heading("Veröffentlichung prüfen"))
                shown(hasText(reviewed,substring=true));compose.onAllNodes(hasText(old,substring=true)).assertCountEquals(0)
                for((label,score) in listOf("Mitarbeit" to "5 / 5","Verständnis" to "5 / 5","Vorbereitung" to "Nicht bewertet"))shown(hasText(label,substring=true) and hasText(score,substring=true))
                assertEquals(initial.toString(),obj(root).toString());screenshot("w25-evaluation-review")
                touch(button("Veröffentlichung bestätigen"));shown(text("Beurteilung veröffentlicht."));val published=obj(root)
                assertFalse(published.isNull("publishedId"));assertEquals(initial.getInt("revision")+1,published.getInt("revision"));assertEquals(reviewed,published.getString("strengths"));assertEquals(5,published.getInt("participation"));assertTrue(published.isNull("preparation"))
                val publishedRow=hasText(initial.getString("studentName"),substring=true) and
                    hasText("Beurteilung veröffentlicht",substring=true) and hasClickAction() and isEnabled()
                shown(publishedRow).assertIsEnabled()
                // The exact published pupil is visible and no stale open status
                // survives after the signed result readback.
                compose.onAllNodes(hasText(initial.getString("studentName"),substring=true) and hasText("Noch offen",substring=true) and hasClickAction()).assertCountEquals(0)
            }
            signOut();signIn("guardian-ar",Persona.Guardian);val public=obj("$root?childId=$child");assertEquals(reviewed,public.getString("strengths"));assertEquals(5,public.getInt("participation"));assertEquals(5,public.getInt("understanding"));assertTrue(public.isNull("preparation"));assertFalse(public.getBoolean("canEdit"));denied("$root?childId="+a.getString("otherChildId"))
            canonical("evaluation",id,child);compose.waitUntil(25_000){nav.value.page==WorkspacePage.Evaluations(child,id)};shown(heading(title));shown(hasText(reviewed,substring=true));compose.onAllNodes(hasText(old,substring=true)).assertCountEquals(0);screenshot("w25-evaluation-family")
            shown(heading("Beurteilungen"));compose.onAllNodes(heading("Beurteilungsübersicht")).assertCountEquals(0)
            touch(text("Zurück"))
            val parentRow=hasText(title,substring=true) and hasClickAction()
            for((label,score) in listOf("Mitarbeit" to "5 / 5","Verständnis" to "5 / 5","Vorbereitung" to "Nicht bewertet"))
                shown(parentRow and hasText(label,substring=true) and hasText(score,substring=true))
            screenshot("w25-evaluation-family-list");touch(parentRow);shown(heading(title));shown(hasText(reviewed,substring=true))

            signOut();signIn("guardian-other",Persona.Guardian);denied("$root?childId=$child");denied("$root?childId="+a.getString("strangerChildId"));canonical("evaluation",id,child);compose.waitUntil(25_000){nav.value.page is WorkspacePage.ResourceUnavailable};compose.onAllNodes(hasText(reviewed,substring=true)).assertCountEquals(0)
        }finally{cleanup()}
    }
}
