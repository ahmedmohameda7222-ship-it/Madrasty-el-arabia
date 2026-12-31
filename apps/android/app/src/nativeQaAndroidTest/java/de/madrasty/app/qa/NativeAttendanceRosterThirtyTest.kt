package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.os.SystemClock
import android.provider.MediaStore
import android.view.WindowInsets
import android.view.inspector.WindowInspector
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import java.util.UUID

class NativeAttendanceRosterThirtyTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(stage:String){
        compose.waitForIdle()
        compose.waitUntil(8000){instrumentation.uiAutomation.rootInActiveWindow?.packageName?.toString()==context.packageName}
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        try{
            assertEquals(context.packageName,instrumentation.uiAutomation.rootInActiveWindow?.packageName?.toString())
            val resolver=context.contentResolver
            val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
                put(MediaStore.MediaColumns.DISPLAY_NAME,"teacher-de-w01-attendance-$stage.png")
                put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
                put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
                put(MediaStore.MediaColumns.IS_PENDING,1)
            }))
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun nativeW01AttendanceRosterThirty(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val binding=fixture.getJSONObject("w01Attendance")
        val classroom=binding.getJSONObject("classroom")
        val classId=classroom.getString("id")
        val day=binding.getString("day")
        val path=binding.getString("path")
        val late=binding.getJSONObject("late")
        val absent=binding.getJSONObject("absent")
        val sheetId=binding.getString("sheetId")
        val lateId=late.getString("id")
        val absentId=absent.getString("id")
        val email=fixture.getJSONObject("emails").getString("teacher")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.teacher@madrasty\\.invalid")))
        val nav=SchoolNavigation()
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun named(label:String)=hasText(label,substring=false)
        fun exact(m:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(40_000){compose.onAllNodes(m).fetchSemanticsNodes().size==1}
            return compose.onNode(m)
        }
        fun shown(m:SemanticsMatcher)=exact(m).let{if(!it.isDisplayed())it.performScrollTo();it.assertIsDisplayed()}
        fun tap(m:SemanticsMatcher)=shown(m).assertIsEnabled().performTouchInput{click()}
        fun settleIme(){
            var hiddenSince:Long?=null
            compose.waitUntil(12_000){
                var stable=false
                instrumentation.runOnMainSync{
                    val focused=WindowInspector.getGlobalWindowViews().filter{it.hasWindowFocus()&&it.rootWindowInsets!=null}
                    val ime=WindowInsets.Type.ime()
                    val visible=focused.filter{it.rootWindowInsets?.isVisible(ime)==true||it.rootWindowInsets?.getInsets(ime)?.bottom!=0}
                    visible.forEach{it.windowInsetsController?.hide(ime)}
                    val now=SystemClock.elapsedRealtime()
                    if(focused.isEmpty()||visible.isNotEmpty())hiddenSince=null else if(hiddenSince==null)hiddenSince=now
                    stable=hiddenSince?.let{now-it>=450}==true
                }
                stable
            }
        }
        fun visibleReady(match:SemanticsMatcher):SemanticsNodeInteraction{
            // A provider refresh temporarily replaces stale rows and can move a
            // conflict outside the shorter filtered viewport. Retry only exact
            // read-only scroll/geometry acquisition, never the mutation touch.
            val actionable=match and isEnabled()
            val until=SystemClock.elapsedRealtime()+12_000
            var acquired:SemanticsNodeInteraction?=null
            while(SystemClock.elapsedRealtime()<until&&acquired==null){
                runCatching{
                    if(compose.onAllNodes(actionable).fetchSemanticsNodes().size==1){
                        val target=compose.onNode(actionable)
                        if(!target.isDisplayed())target.performScrollTo()
                        val current=compose.onNode(actionable)
                        current.assertIsDisplayed().assertIsEnabled()
                        val geometry=current.fetchSemanticsNode().boundsInRoot
                        check(geometry.width>0f&&geometry.height>0f)
                        acquired=current
                    }
                }
                if(acquired==null)SystemClock.sleep(120)
            }
            return requireNotNull(acquired){"Exact enabled conflict action was not reachable after scoped refresh"}
        }
        fun read()=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).getJSONObject("data")}
        fun chooseMark(mark:SemanticsMatcher,id:String,state:String,revision:Int){
            val slot="sheet/$classId/$day"
            // The first physical tap must be delivered to the fully scrolled
            // exact row, then both selected semantics and the real encrypted
            // slot must agree before the competing authoritative write.
            val node=exact(mark)
            node.performScrollTo()
            compose.waitUntil(10_000){compose.onAllNodes(mark and isEnabled()).fetchSemanticsNodes().singleOrNull()?.boundsInRoot?.let{it.width>0f&&it.height>0f}==true}
            node.assertIsDisplayed().assertIsEnabled().assertIsNotSelected()
            val layout=compose.onNodeWithTag("attendance-row-layout-$id",useUnmergedTree=true).fetchSemanticsNode().boundsInRoot
            val identity=compose.onNodeWithTag("attendance-row-identity-$id",useUnmergedTree=true).fetchSemanticsNode().boundsInRoot
            val markBox=compose.onNodeWithTag("attendance-row-mark-$id",useUnmergedTree=true).fetchSemanticsNode().boundsInRoot
            val density=context.resources.displayMetrics.density
            if(layout.width/density>=560f&&context.resources.configuration.fontScale<1.4f){
                assertTrue("Adaptive row must have horizontally adjacent identity and marks",markBox.left>=identity.right-1f)
                assertTrue("Adaptive row must align identity and marks",kotlin.math.abs(identity.top-markBox.top)<=density*2f)
            }else assertTrue("Compact row must keep marks beneath identity",markBox.top>=identity.bottom-1f)
            node.performTouchInput{click()}
            compose.waitUntil(10_000){compose.onAllNodes(mark and isSelected()).fetchSemanticsNodes().size==1}
            node.assertIsSelected()
            fun saved()=runBlocking{model.readAttendanceDraft(slot)}?.optJSONObject("drafts")?.optJSONObject(id)
            compose.waitUntil(10_000){saved()?.let{it.optString("status")==state&&it.optInt("revision")==revision}==true}
            val value=requireNotNull(saved());assertEquals(state,value.getString("status"));assertEquals(revision,value.getInt("revision"))
        }
        fun row(value:JSONObject,id:String):JSONObject{
            val rows=value.getJSONArray("rows")
            return (0 until rows.length()).map(rows::getJSONObject).single{it.getString("id")==id}
        }
        fun status(id:String)=row(read(),id).optString("status")
        fun shownCount(visible:Int)=shown(named("Angezeigte Schüler: $visible / 30"))
        val save=named("Entwurf speichern") and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button)
        fun review(count:Int,label:String,stage:String):SemanticsMatcher{
            val dialog=hasAnyAncestor(isDialog())
            val confirm=named(label) and hasClickAction() and dialog
            try{
                shown(named("Betroffene Schüler: $count") and dialog)
                shown(confirm).assertIsEnabled()
            }catch(problem:Throwable){
                // Preserve exact dialog-owned evidence if authority or language
                // differs; never continue through a disabled or stale review.
                val text=compose.onAllNodes(dialog).fetchSemanticsNodes().mapNotNull{node->
                    if(SemanticsProperties.Text in node.config)node.config[SemanticsProperties.Text].joinToString(" | "){it.text}.take(180)else null
                }.take(12)
                android.util.Log.e("MadrastyNativeQA","W01 review stage=$stage expectedCount=$count confirmEnabled="+
                    compose.onAllNodes(confirm and isEnabled()).fetchSemanticsNodes().size+" dialogTexts="+text)
                runCatching{capture(stage)}
                throw problem
            }
            return confirm
        }
        val search=hasSetTextAction() and hasText("Name oder Schülernummer suchen",substring=true)
        val lateTag=hasTestTag("attendance-mark-$lateId-late")
        val absentTag=hasTestTag("attendance-mark-$absentId-absent_unexcused")
        try{
            compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Box(Modifier.fillMaxSize()){
                model.session?.let{session->key(session.actor){SchoolWorkspace(model,session,nav)}}
            }}}}
            compose.runOnIdle{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            assertEquals(Persona.Teacher,requireNotNull(model.session).actor.persona)
            // Wide sessions use Material NavigationRail with its full visible label;
            // the compact bar instead exposes the full accessible description.
            tap(hasClickAction() and (hasContentDescription("Anwesenheit",substring=false) or hasText("Anwesenheit",substring=false)) and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab))
            compose.waitUntil(20_000){nav.tab==SchoolTab.Attendance&&nav.page==WorkspacePage.Tabs}
            // Bind the actual civil date to the signed fixture, not the current
            // date at instrumentation time (a hosted emulator can cross midnight).
            tap(named("Anwesenheitstag (YYYY-MM-DD)") and hasClickAction())
            val dialog=hasAnyAncestor(isDialog())
            val locale=java.util.Locale.GERMAN
            val localized=context.createConfigurationContext(android.content.res.Configuration(context.resources.configuration).apply{setLocale(locale)})
            fun material(name:String):String{
                val res=localized.resources.getIdentifier("m3c_date_picker_"+name,"string",context.packageName)
                assertTrue(res!=0)
                return localized.getString(res)
            }
            fun formatter(skeleton:String)=android.icu.text.DateFormat.getInstanceForSkeleton(skeleton,locale).apply{
                timeZone=android.icu.util.TimeZone.getTimeZone("UTC")
            }
            fun utc(value:java.time.LocalDate)=java.util.Date(value.atStartOfDay().toInstant(java.time.ZoneOffset.UTC).toEpochMilli())
            val targetDate=java.time.LocalDate.parse(day)
            val targetMonth=java.time.YearMonth.from(targetDate)
            val monthFormat=formatter("yMMMM")
            val nowMonth=java.time.YearMonth.now(java.time.Clock.systemUTC())
            val possibleMonths=listOf(nowMonth.minusMonths(1),nowMonth,nowMonth.plusMonths(1))
            fun displayed(month:java.time.YearMonth)=hasText(monthFormat.format(utc(month.atDay(1))),substring=false) and dialog
            compose.waitUntil(20_000){possibleMonths.any{compose.onAllNodes(displayed(it)).fetchSemanticsNodes().isNotEmpty()}}
            var shownMonth=possibleMonths.single{compose.onAllNodes(displayed(it)).fetchSemanticsNodes().isNotEmpty()}
            assertTrue(kotlin.math.abs(java.time.temporal.ChronoUnit.MONTHS.between(shownMonth,targetMonth))<=2)
            while(shownMonth!=targetMonth){
                val forward=shownMonth<targetMonth
                tap(hasContentDescription(material(if(forward)"switch_to_next_month" else "switch_to_previous_month"),substring=false) and hasClickAction() and dialog)
                shownMonth=if(forward)shownMonth.plusMonths(1)else shownMonth.minusMonths(1)
                compose.waitUntil(20_000){compose.onAllNodes(displayed(shownMonth)).fetchSemanticsNodes().isNotEmpty()}
            }
            val exactDate=formatter("yMMMMEEEEd").format(utc(targetDate))
            // Material3 prepends the localized Today description to the same
            // full civil date when the hosted run reaches that day. Both are
            // exact accessible labels, not a partial day-number match.
            val todayDate=material("today_description")+", "+exactDate
            val dayLabels=hasText(exactDate,substring=false) or hasText(todayDate,substring=false) or
                hasContentDescription(exactDate,substring=false) or hasContentDescription(todayDate,substring=false)
            val dayCell=dayLabels and hasClickAction() and dialog and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button)
            try{tap(dayCell)}catch(problem:Throwable){runCatching{capture("date-picker-mismatch")};throw problem}
            tap(named("Auswählen") and hasClickAction() and dialog)
            compose.waitUntil(20_000){compose.onAllNodes(isDialog()).fetchSemanticsNodes().isEmpty()}
            val expectedDisplay=targetDate.format(java.time.format.DateTimeFormatter.ofLocalizedDate(java.time.format.FormatStyle.MEDIUM).withLocale(locale))
            shown(named("Anwesenheitstag (YYYY-MM-DD)") and hasClickAction()).assertTextContains(expectedDisplay,substring=false)
            tap(named("Tag anzeigen") and hasClickAction())
            val dayCatalog=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest("/attendance/classes?date=$day")).getJSONObject("data")}
            assertEquals(day,dayCatalog.getString("date"))
            val catalogRows=dayCatalog.getJSONArray("classes")
            assertTrue((0 until catalogRows.length()).map(catalogRows::getJSONObject).any{it.getString("id")==classId})
            val classChoice=hasClickAction() and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected) and
                hasText(classroom.getString("code"),substring=true) and hasText(classroom.getString("nameDe"),substring=true)
            tap(named("Auswahl ändern") and hasClickAction())
            shown(classChoice).assertIsEnabled().performClick()
            shown(named("Anwesenheitsentwurf"));shownCount(30)
            val initial=read();assertEquals(sheetId,initial.getString("id"));assertEquals("open",initial.getString("state"))
            assertEquals(day,initial.getString("schoolDate"));assertEquals(classId,initial.getJSONObject("classroom").getString("id"))
            assertEquals(30,initial.getJSONArray("rows").length());assertEquals(30,initial.getJSONObject("counts").getInt("unmarked"))
            val started=SystemClock.elapsedRealtime()
            // Actual scroll to the final named pupil and then exact number search.
            try{chooseMark(lateTag,lateId,"late",late.getInt("revision"))}catch(problem:Throwable){runCatching{capture("first-mark-failure")};throw problem}
            shown(search).performTextReplacement(absent.getString("studentNumber"));shownCount(1)
            chooseMark(absentTag,absentId,"absent_unexcused",absent.getInt("revision"))
            settleIme();assertEquals(30,read().getJSONObject("counts").getInt("unmarked"))
            // A real authorized competing write changes the row revision. The
            // local explicitly dirty editor must never silently overwrite it.
            val competing=JSONObject().put("edits",JSONArray().put(JSONObject().put("rowId",lateId).put("revision",late.getInt("revision")).put("status","present")))
            runBlocking(Dispatchers.Main.immediate){model.schoolRequest("/attendance/sheets/$sheetId/rows",competing,"PATCH",UUID.randomUUID().toString())}
            assertEquals("present",status(lateId))
            // Save submits stale revision and must expose the conflict, while
            // the nonconflicting absence persists. A live update may expose
            // conflict sooner; either case still has authoritative readback.
            tap(save)
            val reapply=named("Eigene Auswahl mit der neuen Version übernehmen") and hasClickAction()
            compose.waitUntil(20_000){val current=read();row(current,lateId).optString("status")=="present"&&row(current,absentId).optString("status")=="absent_unexcused"}
            val conflicted=read();assertEquals("present",row(conflicted,lateId).getString("status"));assertEquals("absent_unexcused",row(conflicted,absentId).getString("status"))
            val newRevision=row(conflicted,lateId).getInt("revision");assertTrue(newRevision>late.getInt("revision"))
            fun saved()=runBlocking{model.readAttendanceDraft("sheet/$classId/$day")}?.optJSONObject("drafts")?.optJSONObject(lateId)
            try{
                visibleReady(named("Angezeigte Schüler: 2 / 30"))
                compose.waitUntil(10_000){saved()?.let{it.optString("status")=="late"&&it.optInt("revision")==late.getInt("revision")}==true}
                settleIme();visibleReady(reapply);capture("conflict")
                visibleReady(reapply).performTouchInput{click()}
                compose.waitUntil(10_000){saved()?.let{it.optString("status")=="late"&&it.optInt("revision")==newRevision}==true}
                visibleReady(named("Angezeigte Schüler: 1 / 30"))
            }catch(problem:Throwable){runCatching{capture("conflict-reapply-failure")};throw problem}
            tap(save)
            shown(named("Gespeichert"))
            val two=read();assertEquals("late",row(two,lateId).getString("status"));assertEquals("absent_unexcused",row(two,absentId).getString("status"))
            assertEquals(28,two.getJSONObject("counts").getInt("unmarked"))
            tap(named("Alle ohne Eintrag als anwesend markieren") and hasClickAction())
            val bulkConfirm=review(28,"Sammelerfassung bestätigen","bulk-review")
            assertEquals(28,read().getJSONObject("counts").getInt("unmarked"));capture("bulk-review")
            tap(bulkConfirm)
            shown(named("Anwesend · 28"));assertEquals(28,read().getJSONObject("counts").getInt("present"))
            val savedMs=SystemClock.elapsedRealtime()-started
            tap(named("Anwesenheit freigeben") and hasClickAction())
            val approvalConfirm=review(30,"Endgültige Anwesenheit bestätigen","approval-review")
            assertEquals("open",read().getString("state"))
            tap(approvalConfirm)
            shown(named("Liste bestätigt"))
            val final=read();assertEquals("approved",final.getString("state"));assertEquals(30,final.getJSONArray("rows").length())
            val counts=final.getJSONObject("counts")
            for((name,n) in mapOf("present" to 28,"late" to 1,"absent_unexcused" to 1,"unmarked" to 0,"absent_excused" to 0))assertEquals(n,counts.getInt(name))
            assertEquals("late",row(final,lateId).getString("status"));assertEquals("absent_unexcused",row(final,absentId).getString("status"))
            val approvedMs=SystemClock.elapsedRealtime()-started
            // Return from filtered view and verify complete roster visible to
            // the authorized UI without pretending all rows fit one viewport.
            shown(search).performTextReplacement("");shownCount(30)
            capture("approved")
            context.filesDir.resolve("native-qa-w01-attendance-timing.json").writeText(JSONObject()
                .put("source","signed isolated synthetic native UI")
                .put("pupilCount",30).put("savedMs",savedMs).put("approvedMs",approvedMs)
                .put("counts",counts).toString())
            android.util.Log.i("MadrastyNativeQA","W01 signed synthetic 30-row attendance: savedMs=$savedMs approvedMs=$approvedMs present=28 absent=1 late=1")
        }finally{
            if(model.session!=null){compose.runOnIdle{model.signOut(false)};compose.waitUntil(30_000){!model.pending&&model.session==null}}
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
