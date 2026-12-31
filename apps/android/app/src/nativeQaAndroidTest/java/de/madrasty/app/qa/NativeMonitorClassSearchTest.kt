package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.key
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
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
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeMonitorClassSearchTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun appOwnsActiveWindow():Boolean {
        var focused=false
        instrumentation.runOnMainSync{
            focused=android.view.inspector.WindowInspector.getGlobalWindowViews().any{it.hasWindowFocus()}
        }
        val root=instrumentation.uiAutomation.rootInActiveWindow
        try{return focused&&root?.packageName?.toString()==context.packageName}finally{root?.recycle()}
    }

    private fun capture(stage:String,prefix:String="admin-de-monitor-class-clear-"){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        compose.waitUntil(8_000){appOwnsActiveWindow()}
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        if(!appOwnsActiveWindow()){
            bitmap.recycle()
            error("Unexpected external window obscured Native Monitor capture")
        }
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.Downloads.DISPLAY_NAME,"$prefix$stage.png")
            put(MediaStore.Downloads.MIME_TYPE,"image/png")
            put(MediaStore.Downloads.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.Downloads.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.Downloads.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun nativeW20MonitorLessonScheduleExact(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("admin")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.admin@madrasty\\.invalid")))
        val binding=fixture.getJSONObject("monitorLessonSchedule")
        val year=binding.getString("yearId").also{check(it.matches(Regex("[a-f0-9-]{36}")))}
        val day=binding.getString("day")
        val future=binding.getString("future")
        val rooms=binding.getJSONArray("rooms")
        val records=(0 until rooms.length()).map(rooms::getJSONObject).associateBy{it.getString("code")}
        assertEquals(setOf("QA_A","QA_B"),records.keys)
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        val locale=java.util.Locale.GERMAN
        fun date(value:String)=de.madrasty.app.ui.formatSchoolDate(value,locale)
        fun clean(value:String)=value.replace(Regex("[\\u061c\\u200e\\u200f\\u2066-\\u2069]"),"")
        fun texts(node:androidx.compose.ui.semantics.SemanticsNode):List<String> =
            if(SemanticsProperties.Text in node.config)node.config[SemanticsProperties.Text].map{clean(it.text)}else emptyList()
        fun exactLabel(value:String)=SemanticsMatcher("exact logical confirmed Monitor label"){node->value in texts(node)}
        fun row(code:String):SemanticsMatcher{
            val entity=requireNotNull(records[code])
            return exactLabel(code+" · "+entity.getString("nameDe")) and hasClickAction()
        }
        fun completeRow(code:String,day:String,status:String,lesson:String)=row(code) and SemanticsMatcher("same class/date/attendance/timetable row"){node->
            val content=texts(node)
            date(day)+" · "+status in content&&lesson in content
        }
        fun shown(match:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(30_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            val node=compose.onNode(match)
            if(!node.isDisplayed())node.performScrollTo()
            return node.assertIsDisplayed()
        }
        fun click(match:SemanticsMatcher)=shown(match).assertIsEnabled().performTouchInput{click()}
        fun action(label:String)=hasText(label,substring=false) and hasClickAction()
        var currentDatedTeachers=emptyMap<String,String>()
        fun authority(day:String):Map<String,List<Any?>>{
            val data=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest("/school/oversight?date="+day)).getJSONObject("data")}
            assertEquals(day,data.getString("date"))
            val classes=data.getJSONArray("classes")
            assertEquals(2,classes.length())
            if(day==binding.getString("day")){
                val rows=(0 until classes.length()).map(classes::getJSONObject)
                val first=rows.single{it.getString("classCode")=="QA_A"};val second=rows.single{it.getString("classCode")=="QA_B"}
                assertTrue(first.isNull("unmarkedCount"))
                assertEquals(0,second.getInt("unmarkedCount"))
                currentDatedTeachers=rows.associate{it.getString("classCode") to it.getString("teacherName")}
                assertTrue(currentDatedTeachers.values.all{it.isNotBlank()})
            }
            return (0 until classes.length()).map(classes::getJSONObject).associate{record->
                record.getString("classId") to listOf(record.getString("yearId"),record.getString("attendanceFollowUp"),
                    record.getString("lessonSchedule"),record.optInt("lessonCount",-1))
            }
        }
        val a=requireNotNull(records["QA_A"]).getString("classId")
        val b=requireNotNull(records["QA_B"]).getString("classId")
        val expectedToday=mapOf(
            a to listOf(year,"awaiting_approval","scheduled",1),
            b to listOf(year,"approved","none_scheduled",0))
        val expectedFuture=mapOf(
            a to listOf(year,"future","none_scheduled",0),
            b to listOf(year,"future","none_scheduled",0))
        val scheduled="Unterrichtsstunden laut Stundenplan: 1"
        val none="Keine Stunde im Stundenplan für diesen Tag; Anwesenheit separat prüfen."
        val pending="Freigabe ausstehend (1 Liste)"
        val approved="Bestätigt"
        val futureStatus="Zukünftiger Termin"
        fun currentRows(){
            shown(completeRow("QA_A",day,pending,scheduled)).assertIsEnabled()
            shown(completeRow("QA_B",day,approved,none)).assertIsEnabled()
            compose.onNode(completeRow("QA_A",day,pending,none)).assertDoesNotExist()
            compose.onNode(completeRow("QA_B",day,approved,scheduled)).assertDoesNotExist()
            val directory=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest("/school/monitor/classes?yearId=$year")).getJSONArray("data")}
            val assigned=(0 until directory.length()).map(directory::getJSONObject).associate{it.getString("code") to it.getString("teacherName")}
            for(code in listOf("QA_A","QA_B")){
                val same=assigned.getValue(code)==currentDatedTeachers.getValue(code)
                val primary=(if(same)"Lehrkraft: " else "Zugeordnete Lehrkraft: ")+assigned.getValue(code)
                shown(row(code) and exactLabel(primary))
                if(same){
                    compose.onNode(row(code) and hasText("Lehrkraft am Tag:",substring=true)).assertDoesNotExist()
                    val singleName=SemanticsMatcher("one displayed teacher identity in row"){node->texts(node).count{it.contains(currentDatedTeachers.getValue(code))}==1}
                    shown(row(code) and singleName)
                }else shown(row(code) and exactLabel("Lehrkraft am Tag: "+currentDatedTeachers.getValue(code)))
            }
            shown(row("QA_B") and exactLabel("Nicht erfasst (bestätigte Liste): 0"))
            compose.onNode(row("QA_A") and hasText("Nicht erfasst (bestätigte Liste)",substring=true)).assertDoesNotExist()
            shown(exactLabel("Freigabe ausstehend: 1 · Nicht geöffnete Listen: 0"))
        }
        fun futureRows(){
            shown(completeRow("QA_A",future,futureStatus,none)).assertIsEnabled()
            shown(completeRow("QA_B",future,futureStatus,none)).assertIsEnabled()
            // A stale previous date cannot masquerade as an available schedule.
            compose.onNode(completeRow("QA_A",day,pending,scheduled)).assertDoesNotExist()
            compose.onNode(completeRow("QA_B",day,approved,none)).assertDoesNotExist()
            compose.onNode(row("QA_B") and hasText("Nicht erfasst (bestätigte Liste)",substring=true)).assertDoesNotExist()
            shown(exactLabel("Freigabe ausstehend: 0 · Nicht geöffnete Listen: 0"))
        }
        try{
            compose.setContent {
                InterfaceLanguageProvider("de",{}) {
                    SchoolTheme(darkMode=false) {
                        Box(Modifier.fillMaxSize()){
                            model.session?.let{session->key(session.actor){SchoolWorkspace(model,session,nav)}}
                        }
                    }
                }
            }
            compose.runOnIdle{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            assertEquals(expectedToday,authority(day))
            assertEquals(expectedFuture,authority(future))
            click(action("Admin") and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab))
            compose.waitUntil(20_000){nav.tab==SchoolTab.More}
            click(action("Klassenübersicht"))
            compose.waitUntil(30_000){nav.page==WorkspacePage.AcademicMonitor}
            shown(exactLabel(date(binding.getString("startsOn"))+" – "+date(binding.getString("endsExclusive"))) and isSelected()).assertIsSelected()
            currentRows()
            shown(completeRow("QA_A",day,pending,scheduled));capture("current-open","admin-de-monitor-lesson-schedule-")
            shown(completeRow("QA_B",day,approved,none));capture("current-approved","admin-de-monitor-lesson-schedule-")
            // Select the real future civil day using the platform date picker,
            // not a mocked route or direct mutation of monitor browse state.
            val pick=action("Anwesenheitstag (YYYY-MM-DD)")
            click(pick)
            val dialog=hasAnyAncestor(isDialog())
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
            val nextDate=java.time.LocalDate.parse(future)
            val initialMonth=java.time.YearMonth.from(java.time.LocalDate.parse(day))
            val targetMonth=java.time.YearMonth.from(nextDate)
            val monthFormat=formatter("yMMMM")
            var selectedMonth=initialMonth
            while(selectedMonth!=targetMonth){
                val forward=selectedMonth<targetMonth
                click(hasContentDescription(material(if(forward)"switch_to_next_month" else "switch_to_previous_month"),substring=false) and hasClickAction() and dialog)
                selectedMonth=if(forward)selectedMonth.plusMonths(1)else selectedMonth.minusMonths(1)
                compose.waitUntil(20_000){compose.onAllNodes(hasText(monthFormat.format(utc(selectedMonth.atDay(1))),substring=false) and dialog).fetchSemanticsNodes().isNotEmpty()}
            }
            val full=formatter("yMMMMEEEEd").format(utc(nextDate))
            click(hasText(full,substring=false) and hasClickAction() and dialog and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button))
            click(action("Auswählen") and dialog)
            compose.waitUntil(20_000){compose.onAllNodes(isDialog()).fetchSemanticsNodes().isEmpty()}
            futureRows()
            shown(completeRow("QA_A",future,futureStatus,none));capture("future-a","admin-de-monitor-lesson-schedule-")
            shown(completeRow("QA_B",future,futureStatus,none));capture("future-b","admin-de-monitor-lesson-schedule-")
            click(action("Aktualisieren"))
            futureRows()
            click(action("Heute"))
            currentRows()
            capture("restored","admin-de-monitor-lesson-schedule-")
            assertEquals(expectedToday,authority(day))
            assertEquals(expectedFuture,authority(future))
            compose.runOnIdle{
                assertEquals(WorkspacePage.AcademicMonitor,nav.page)
                assertEquals(actor,model.session?.actor)
            }
        }finally{
            if(model.session!=null){
                compose.runOnIdle{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun uiT0604NativeMonitorKeepsLocalClassSearchAndRestoresSignedRows(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("admin")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.admin@madrasty\\.invalid")))
        val binding=fixture.getJSONObject("monitorClassClear")
        val year=binding.getString("yearId").also{check(it.matches(Regex("[a-f0-9-]{36}")))}
        val yearLabel=binding.getString("startsOn")+" – "+binding.getString("endsExclusive")
        val expected=binding.getJSONArray("expected")
        fun classes(json:org.json.JSONArray):List<List<Any>> = (0 until json.length()).map{index->
            val row=json.getJSONObject(index)
            listOf(row.getString("classId"),row.getString("code"),row.getString("nameDe"),row.getInt("studentCount"))
        }
        val wanted=classes(expected)
        assertEquals(setOf("QA_A","QA_B"),wanted.map{it[1]}.toSet())
        assertEquals(2,wanted.size)
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun authority()=runBlocking(Dispatchers.Main.immediate){
            classes(JSONObject(model.schoolRequest("/school/monitor/classes?yearId=$year")).getJSONArray("data"))
        }
        fun clean(value:String)=value.replace(Regex("[\u061c\u200e\u200f\u2066-\u2069]"),"")
        fun label(value:String)=SemanticsMatcher("exact logical confirmed Monitor label"){node->
            if(SemanticsProperties.Text !in node.config)false else
                node.config[SemanticsProperties.Text].any{clean(it.text)==value}
        }
        fun rowMatcher(code:String):SemanticsMatcher{
            val entity=wanted.single{it[1]==code}
            return label(code+" · "+entity[2]) and hasClickAction()
        }
        fun row(code:String)=compose.onNode(rowMatcher(code))
        fun shown(node:SemanticsNodeInteraction){
            if(!node.isDisplayed())node.performScrollTo()
            node.assertIsDisplayed()
        }
        fun <T> step(name:String,block:()->T):T{
            try{return block()}catch(error:Throwable){
                android.util.Log.e("MadrastyNativeQA","Native Monitor class query stage="+name+" failure="+error.javaClass.simpleName)
                throw error
            }
        }
        try{
            compose.setContent {
                InterfaceLanguageProvider("de",{}) {
                    SchoolTheme(darkMode=false) {
                        Box(Modifier.fillMaxSize()){
                            model.session?.let{session->key(session.actor){SchoolWorkspace(model,session,nav)}}
                        }
                    }
                }
            }
            compose.runOnIdle{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            val admin=compose.onNode(hasClickAction() and hasText("Admin",substring=false) and
                SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab))
            val title=compose.onNodeWithText("Klassenübersicht",substring=false)
            val entry=compose.onNode(hasClickAction() and hasText("Klassenübersicht",substring=false))
            val selectedYear=compose.onNode(label(yearLabel) and isSelected())
            val field=compose.onNode(hasSetTextAction(),useUnmergedTree=true)
            val clear=compose.onNodeWithContentDescription("Suche zurücksetzen",useUnmergedTree=true)
            val empty=compose.onNodeWithText("Keine Treffer für diese Suche",substring=false)
            fun root(){
                compose.runOnIdle{
                    assertEquals(WorkspacePage.AcademicMonitor,nav.page)
                    assertEquals(SchoolTab.More,nav.tab)
                    assertEquals(actor,model.session?.actor)
                }
                selectedYear.assertIsSelected()
            }
            fun matching(result:String,excluded:String){
                shown(row(result))
                row(excluded).assertDoesNotExist()
                empty.assertDoesNotExist()
                field.assertIsFocused()
                root()
            }
            fun restored(){
                field.assertIsFocused()
                clear.assertDoesNotExist()
                empty.assertDoesNotExist()
                shown(row("QA_A"))
                shown(row("QA_B"))
                field.assertIsFocused()
                root()
            }
            step("signed-monitor"){
                admin.assertIsDisplayed().performTouchInput{click()}
                compose.waitUntil(20_000){nav.tab==SchoolTab.More}
                compose.waitUntil(20_000){entry.isDisplayed()||compose.onAllNodes(hasClickAction() and hasText("Klassenübersicht",substring=false)).fetchSemanticsNodes().size==1}
                shown(entry)
                entry.performTouchInput{click()}
                compose.waitUntil(25_000){nav.page==WorkspacePage.AcademicMonitor&&
                    compose.onAllNodes(hasSetTextAction(),useUnmergedTree=true).fetchSemanticsNodes().size==1}
                shown(title)
                // The input mounts after the year list, before the independent
                // signed class read resolves. Wait for the real decoded rows,
                // not just the input, before scrolling to their exact targets.
                compose.waitUntil(25_000){
                    listOf("QA_A","QA_B").all{code->
                        compose.onAllNodes(rowMatcher(code)).fetchSemanticsNodes().size==1
                    }
                }
                shown(row("QA_A"))
                shown(row("QA_B"))
                root()
                shown(field)
                field.assertHeightIsAtLeast(56.dp)
                clear.assertDoesNotExist()
            }
            step("local-trimmed-match"){
                field.performTouchInput{click()}
                field.performTextInput(" qa_a ")
                matching("QA_A","QA_B")
                clear.assertIsDisplayed().assertIsEnabled().assertHeightIsAtLeast(48.dp).assertWidthIsAtLeast(48.dp)
            }
            step("local-no-match"){
                field.performTextReplacement("ZZNoSuchClass")
                empty.assertIsDisplayed()
                row("QA_A").assertDoesNotExist()
                row("QA_B").assertDoesNotExist()
                field.assertIsFocused()
                root()
                capture("no-match")
            }
            step("actual-clear"){
                clear.assertIsDisplayed().performTouchInput{click()}
                restored()
                capture("restored")
            }
            step("focused-alternate"){
                field.performTextInput("QA_B")
                matching("QA_B","QA_A")
                clear.assertIsDisplayed().performTouchInput{click()}
                restored()
                assertEquals(wanted,authority())
            }
        }finally{
            if(model.session!=null){
                compose.runOnIdle{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
