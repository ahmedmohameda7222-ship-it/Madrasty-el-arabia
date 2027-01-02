package de.madrasty.app.qa

import android.app.Application
import android.content.res.Configuration
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import android.view.KeyEvent
import androidx.compose.material3.Surface
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.unit.dp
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
import de.madrasty.app.ui.SchoolTab
import de.madrasty.app.ui.SchoolTheme
import de.madrasty.app.ui.isolate
import java.util.Locale
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeHomeworkDisclosureTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(lang:String,state:String,emptyOwner:Boolean=false){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val frame=if(state.startsWith("w27-"))captureStableAppOwnedRaster(instrumentation,context.packageName,state) else requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,if(emptyOwner)"guardian-$lang-homework-authorized-empty.png" else "guardian-$lang-homework-subject-$state.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(frame.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{frame.recycle()}
    }

    @Test fun uiT0908_nativeGuardianHomeworkShowsAuthorizedTrueZero(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        assertTrue(context.resources.configuration.screenWidthDp in setOf(320,390))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("guardian-de")
        assertTrue(email.matches(Regex("qa-[a-f0-9]{32}\\.guardian-de@madrasty\\.invalid")))
        val child=fixture.getJSONObject("ids").getString("ahmed")
        assertTrue(child.matches(Regex("[a-f0-9-]{36}")))
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        val locale=mutableStateOf("de")
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun read(path:String)=runBlocking(Dispatchers.Main.immediate){
            JSONObject(model.schoolRequest(path)).getJSONArray("data")
        }
        val homeworkPath="/academics/homework?limit=25&childId=$child"
        fun one(matcher:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(25_000){compose.onAllNodes(matcher).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher)
        }
        fun button(label:String)=hasClickAction() and hasText(label,substring=false)
        var stage="mount"
        try{
            compose.setContent{
                key(locale.value){
                    InterfaceLanguageProvider(locale.value,{}){
                        SchoolTheme(darkMode=false){Surface{model.session?.let{SchoolWorkspace(model,it,nav)}}}
                    }
                }
            }
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            stage="signed-baseline"
            val allowed=read("/me/children?limit=100")
            assertTrue((0 until allowed.length()).any{allowed.getJSONObject(it).getString("id")==child})
            assertEquals(0,read(homeworkPath).length())
            for(lang in listOf("de","ar")){
                compose.runOnIdle{locale.value=lang}
                val resources=context.createConfigurationContext(Configuration(context.resources.configuration).apply{
                    setLocale(Locale.forLanguageTag(lang))
                })
                fun label(res:Int)=resources.getString(res)
                val childTab=button(label(R.string.nav_children)) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)
                stage="$lang-kinder"
                if(nav.tab!=SchoolTab.Children)one(childTab).assertIsDisplayed().performTouchInput{click()}
                compose.waitUntil(25_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Children&&nav.child==child}
                stage="$lang-homework"
                one(button(label(R.string.homework_title))).performScrollTo().assertIsDisplayed().performTouchInput{click()}
                compose.waitUntil(25_000){nav.page==WorkspacePage.Homework(child)}
                val expected=if(lang=="de")"Keine offenen Hausaufgaben" else "لا توجد واجبات مفتوحة"
                val empty=one(hasText(expected,substring=false)).assertIsDisplayed().assertHasNoClickAction()
                assertFalse(empty.fetchSemanticsNode().boundsInWindow.isEmpty)
                one(button(if(lang=="de")"Abgeschlossen" else "مكتملة")).performTouchInput{click()}
                one(hasText(if(lang=="de")"Keine abgeschlossenen Hausaufgaben" else "لا توجد واجبات مكتملة",substring=false)).assertIsDisplayed()
                one(button(if(lang=="de")"Offen" else "مفتوحة")).performTouchInput{click()};one(hasText(expected,substring=false)).assertIsDisplayed()
                compose.onAllNodes(button(label(R.string.homework_new))).assertCountEquals(0)
                compose.runOnIdle{
                    assertEquals(WorkspacePage.Homework(child),nav.page)
                    assertEquals(child,nav.child)
                    assertEquals(actor,model.session?.actor)
                }
                capture(lang,"empty",emptyOwner=true)
                stage="$lang-system-back"
                instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
                compose.waitUntil(25_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Children&&nav.child==child}
                one(childTab).assertIsSelected()
            }
            stage="signed-postcheck"
            assertEquals(0,read(homeworkPath).length())
        }catch(failure:Throwable){
            android.util.Log.e("MadrastyNativeQA","Guardian Homework authorized true zero stage=$stage")
            throw failure
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun w27GuardianHomeworkDuePriorityAndExactMarks(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val witness=fixture.getJSONObject("homeworkPriority")
        val first=witness.getString("childId");val sibling=witness.getString("siblingId")
        val store=ViewModelStore();val nav=SchoolNavigation();val activeNav=mutableStateOf(nav)
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]}
        fun read(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).getJSONArray("data")}
        fun rows(source:org.json.JSONArray)=List(source.length(),source::getJSONObject)
        fun list(child:String)=rows(read("/academics/homework?limit=25&childId=$child"))
        fun button(label:String)=hasClickAction() and hasText(label,substring=false)
        fun one(matcher:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(25_000){compose.onAllNodes(matcher).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher)
        }
        fun touch(matcher:SemanticsMatcher){val node=one(matcher);if(!node.isDisplayed())node.performScrollTo();node.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}}
        var stage="mount"
        try{
            compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Surface{model.session?.let{SchoolWorkspace(model,it,activeNav.value)}}}}}
            val email=fixture.getJSONObject("emails").getString("guardian-ar")
            check(email.matches(Regex("qa-[a-f0-9]{32}\\.guardian-ar@madrasty\\.invalid")))
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending&&model.session!=null};assertNull(model.failure)
            val actor=requireNotNull(model.session).actor;assertEquals(Persona.Guardian,actor.persona)
            val children=rows(read("/me/children?limit=100"));assertEquals(setOf(first,sibling),children.map{it.getString("id")}.toSet())
            fun childName(id:String)=children.single{it.getString("id")==id}.getString("displayName")
            fun snapshot(child:String)=list(child).associate{it.getString("id") to it.toString()}
            val firstBefore=snapshot(first);val secondBefore=snapshot(sibling);assertEquals(4,firstBefore.size);assertEquals(4,secondBefore.size)
            try{list(witness.getString("strangerId"));fail("Foreign child homework returned")}
            catch(error:de.madrasty.app.identity.HttpFailure){assertEquals(404,error.status)}
            touch(button("Kinder") and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected))
            compose.waitUntil(25_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Children&&nav.child in setOf(first,sibling)}
            for((child,orderKey) in listOf(first to "ordered",sibling to "siblingOrdered")){
                stage=if(child==first)"first-child" else "sibling-child"
                if(nav.child!=child){
                    touch(hasClickAction() and hasText(childName(requireNotNull(nav.child)),substring=true))
                    touch(hasClickAction() and hasText(childName(child),substring=true))
                    compose.waitUntil(25_000){nav.child==child}
                }
                touch(button("Hausaufgaben"));compose.waitUntil(25_000){nav.page==WorkspacePage.Homework(child)}
                val authorized=list(child);val expected=rows(witness.getJSONArray(orderKey));assertEquals(expected.map{it.getString("id")}.toSet(),authorized.map{it.getString("id")}.toSet())
                val openTab=button("Offen");val completedTab=button("Abgeschlossen")
                val allTitles=authorized.map{isolate(it.getString("title"))}
                val allRows=allTitles.map{button(it)}.reduce{a,b->a or b}
                fun checkView(completed:Boolean){
                    one(if(completed)completedTab else openTab).assertIsSelected()
                    one(if(completed)openTab else completedTab).assertIsNotSelected()
                    val wanted=authorized.filter{(it.getJSONObject("submission").getString("state")=="received")==completed}.sortedWith{a,b->
                        val date=if(completed)b.getString("dueOn").compareTo(a.getString("dueOn"))else a.getString("dueOn").compareTo(b.getString("dueOn"))
                        if(date!=0)date else a.getString("id").compareTo(b.getString("id"))
                    }
                    compose.waitUntil(25_000){compose.onAllNodes(allRows).fetchSemanticsNodes().size==wanted.size}
                    val actual=compose.onAllNodes(allRows).fetchSemanticsNodes().map{node->node.config[SemanticsProperties.Text].map{it.text}.single{it in allTitles}}
                    assertEquals(wanted.map{isolate(it.getString("title"))},actual)
                    if(wanted.isEmpty())one(hasText(if(completed)"Keine abgeschlossenen Hausaufgaben" else "Keine offenen Hausaufgaben",substring=false)).assertIsDisplayed()
                    for(entry in wanted){
                        val source=expected.single{it.getString("id")==entry.getString("id")}
                        val status=entry.getJSONObject("submission").getString("state")
                        val unmarked=child==sibling||source.isNull("score")
                        assertEquals(unmarked,entry.isNull("score"));assertEquals(source.getString("dueOn"),entry.getString("dueOn"))
                        val expectedStatus=when{child==first&&entry.getString("id")==witness.getString("notReceivedId")->"not_received";child==first&&(entry.getString("id")==witness.getString("receivedId")||!source.isNull("score")&&source.getDouble("score")==0.0)->"received";else->"unknown"}
                        assertEquals(expectedStatus,status)
                        val state=when{completed&&!unmarked->"Bewertet";status=="received"->"Abgegeben";status=="not_received"->"Nicht abgegeben";else->"Abgabestatus nicht erfasst."}
                        var matcher=button(isolate(entry.getString("title"))) and hasText(state,substring=true)
                        if(!unmarked){assertEquals(source.getDouble("score"),entry.getDouble("score"),0.0);matcher=matcher and hasText(if(entry.getDouble("score")==0.0)"0 / 20" else "5,5 / 20",substring=true)}
                        if(!completed&&entry.getString("dueOn")==witness.getString("day"))matcher=matcher and hasText("Heute fällig",substring=true)
                        val row=one(matcher);if(!row.isDisplayed())row.performScrollTo();row.assertIsDisplayed().assertIsEnabled()
                    }
                    if(wanted.isNotEmpty()){
                        touch(button(isolate(wanted.first().getString("title"))))
                        one(hasText(isolate(wanted.first().getString("title")),substring=false) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)).assertExists()
                        instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
                        one(if(completed)completedTab else openTab).assertIsSelected()
                        one(button(isolate(wanted.first().getString("title")))).assertExists()
                    }
                }
                checkView(false);touch(completedTab);checkView(true);capture("de",if(child==first)"w27-completed" else "w27-sibling-completed-empty")
                touch(openTab);checkView(false)
                capture("de",if(child==first)"w27-ordered" else "w27-sibling-unassessed")
                instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
                compose.waitUntil(25_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Children&&nav.child==child}
                assertEquals(actor,model.session?.actor)
            }
            assertEquals(firstBefore,snapshot(first));assertEquals(secondBefore,snapshot(sibling))
            // New actor/session and navigation, through actual teacher entry point.
            stage="teacher-submission"
            instrumentation.runOnMainSync{model.signOut(false)}
            compose.waitUntil(45_000){!model.pending&&model.session==null}
            val teacherEmail=fixture.getJSONObject("emails").getString("teacher")
            check(teacherEmail.matches(Regex("qa-[a-f0-9]{32}\\.teacher@madrasty\\.invalid")))
            instrumentation.runOnMainSync{activeNav.value=SchoolNavigation();model.signIn(teacherEmail,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            assertEquals(Persona.Teacher,model.session?.actor?.persona)
            val workId=witness.getString("notReceivedId")
            val gradePath="/academics/homework/$workId/grades"
            fun gradeRows()=rows(read("$gradePath?limit=35"))
            val prior=gradeRows();assertEquals(setOf(first,sibling),prior.map{it.getString("studentId")}.toSet())
            val beforeTarget=prior.single{it.getString("studentId")==first}
            val beforeSibling=prior.single{it.getString("studentId")==sibling}
            assertEquals("not_received",beforeTarget.getJSONObject("submission").getString("state"))
            assertEquals("unknown",beforeSibling.getJSONObject("submission").getString("state"))
            val title=rows(witness.getJSONArray("ordered")).single{it.getString("id")==workId}.getString("title")
            touch(button("Mehr"));touch(button("Hausaufgaben korrigieren"))
            touch(hasClickAction() and hasText(title,substring=true))
            val submissionButton=button("Abgabe erfassen")
            val toggle=hasTestTag("submission-options-$first")
            touch(toggle)
            compose.waitUntil(25_000){compose.onAllNodes(submissionButton).fetchSemanticsNodes().size==1}
            val action=compose.onNode(submissionButton)
            if(!action.isDisplayed())action.performScrollTo()
            action.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
            compose.waitUntil(25_000){
                gradeRows().single{it.getString("studentId")==first}.getJSONObject("submission").getString("state")=="received"
            }
            val after=gradeRows()
            val actual=after.single{it.getString("studentId")==first}
            assertEquals(2,actual.getJSONObject("submission").getInt("revision"))
            assertEquals(beforeTarget.getInt("revision"),actual.getInt("revision"))
            assertTrue(actual.isNull("score"))
            assertEquals(beforeSibling.toString(),after.single{it.getString("studentId")==sibling}.toString())
            compose.waitUntil(25_000){compose.onAllNodes(submissionButton).fetchSemanticsNodes().isEmpty()}
            touch(toggle);compose.onNode(submissionButton).assertIsNotEnabled();touch(toggle)
            capture("de","w27-teacher-submission-receipt")
            // Return to the exact original guardian and observe the actual
            // receipt move the homework from Offen to Abgeschlossen.
            instrumentation.runOnMainSync{model.signOut(false)};compose.waitUntil(45_000){!model.pending&&model.session==null}
            val afterNav=SchoolNavigation()
            instrumentation.runOnMainSync{activeNav.value=afterNav;model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending&&model.session?.actor?.persona==Persona.Guardian}
            assertEquals(actor.accountId,model.session?.actor?.accountId)
            touch(button("Kinder") and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected))
            compose.waitUntil(25_000){afterNav.page==WorkspacePage.Tabs&&afterNav.tab==SchoolTab.Children&&afterNav.child in setOf(first,sibling)}
            if(afterNav.child!=first){touch(hasClickAction() and hasText(children.single{it.getString("id")==afterNav.child}.getString("displayName"),substring=true));touch(hasClickAction() and hasText(childName(first),substring=true));compose.waitUntil(25_000){afterNav.child==first}}
            touch(button("Hausaufgaben"));compose.waitUntil(25_000){afterNav.page==WorkspacePage.Homework(first)}
            one(button("Offen")).assertIsSelected();val row=button(isolate(title))
            compose.waitUntil(25_000){compose.onAllNodes(row).fetchSemanticsNodes().isEmpty()};touch(button("Abgeschlossen"))
            one(row and hasText("Abgegeben",substring=true)).assertExists()
            assertEquals("received",list(first).single{it.getString("id")==workId}.getJSONObject("submission").getString("state"));assertEquals(secondBefore,snapshot(sibling))
        }catch(failure:Throwable){android.util.Log.e("MadrastyNativeQA","W27 guardian homework priority stage=$stage");throw failure}
        finally{if(model.session!=null){instrumentation.runOnMainSync{model.signOut(false)};compose.waitUntil(45_000){!model.pending}};instrumentation.runOnMainSync{store.clear()}}
    }

    @Test fun uiF15_nativeGuardianHomeworkSubjectDisclosureUsesWholeRow(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        assertTrue(context.resources.configuration.screenWidthDp in setOf(320,390))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("guardian-de")
        assertTrue(email.matches(Regex("qa-[a-f0-9]{32}\\.guardian-de@madrasty\\.invalid")))
        val child=fixture.getJSONObject("ids").getString("ahmed")
        val ids=fixture.getJSONObject("homeworkDisclosure").getJSONArray("ids")
        val expectedIds=(0 until ids.length()).map(ids::getString).toSet()
        assertEquals(2,expectedIds.size)
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        val locale=mutableStateOf("de")
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun read()=runBlocking(Dispatchers.Main.immediate){
            val list=JSONObject(model.schoolRequest("/academics/homework?limit=25&childId=$child")).getJSONArray("data")
            List(list.length(),list::getJSONObject)
        }
        fun unique(matcher:SemanticsMatcher,unmerged:Boolean=false):SemanticsNodeInteraction{
            compose.waitUntil(25_000){compose.onAllNodes(matcher,useUnmergedTree=unmerged).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher,useUnmergedTree=unmerged)
        }
        fun button(label:String)=hasClickAction() and hasText(label,substring=false)
        var stage="mount"
        try{
            compose.setContent{
                key(locale.value){
                    InterfaceLanguageProvider(locale.value,{}){
                        SchoolTheme(darkMode=false){Surface{model.session?.let{SchoolWorkspace(model,it,nav)}}}
                    }
                }
            }
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            val before=read()
            assertEquals(expectedIds,before.map{it.getString("id")}.toSet())
            assertEquals(1,before.map{it.getString("subjectId")}.toSet().size)
            val snapshot=before.associate{it.getString("id") to it.toString()}
            for(lang in listOf("de","ar")){
                compose.runOnIdle{locale.value=lang}
                val resources=context.createConfigurationContext(Configuration(context.resources.configuration).apply{
                    setLocale(Locale.forLanguageTag(lang))
                })
                fun label(res:Int)=resources.getString(res)
                val childTab=button(label(R.string.nav_children)) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)
                stage="$lang-kinder"
                if(nav.tab!=SchoolTab.Children)unique(childTab).assertIsDisplayed().performTouchInput{click()}
                compose.waitUntil(25_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Children&&nav.child==child}
                stage="$lang-homework"
                unique(button(label(R.string.homework_title))).performScrollTo().assertIsDisplayed().performTouchInput{click()}
                compose.waitUntil(25_000){nav.page==WorkspacePage.Homework(child)}
                val open=button(if(lang=="de")"Offen" else "مفتوحة")
                val completed=button(if(lang=="de")"Abgeschlossen" else "مكتملة")
                val work=before.map{button(isolate(it.getString("title")))}
                fun assertState(isOpen:Boolean):SemanticsNodeInteraction{
                    val expected=if(isOpen)open else completed
                    val selected=unique(expected).assertIsDisplayed().assertHeightIsAtLeast(48.dp).assertWidthIsAtLeast(48.dp).assertIsSelected()
                    unique(if(isOpen)completed else open).assertIsNotSelected()
                    for(item in work){if(isOpen)unique(item).assertExists()else compose.onAllNodes(item).assertCountEquals(0)}
                    if(!isOpen)unique(hasText(if(lang=="de")"Keine abgeschlossenen Hausaufgaben" else "لا توجد واجبات مكتملة",substring=false)).assertIsDisplayed()
                    compose.runOnIdle{assertEquals(WorkspacePage.Homework(child),nav.page);assertEquals(child,nav.child);assertEquals(actor,model.session?.actor)}
                    return selected
                }
                stage="$lang-initial-open";assertState(true)
                stage="$lang-touch-label"
                val completeButton=unique(completed).performScrollTo().assertIsDisplayed()
                val labelBounds=unique(hasText(if(lang=="de")"Abgeschlossen" else "مكتملة",substring=false),unmerged=true).fetchSemanticsNode().boundsInWindow
                val rowBounds=completeButton.fetchSemanticsNode().boundsInWindow
                val point=labelBounds.center-rowBounds.topLeft
                assertTrue(point.x in 0f..rowBounds.width&&point.y in 0f..rowBounds.height)
                completeButton.performTouchInput{click(point)};assertState(false);capture(lang,"collapsed")
                stage="$lang-touch-outer-row"
                val openButton=unique(open).assertIsDisplayed();val openBounds=openButton.fetchSemanticsNode().boundsInWindow
                openButton.performTouchInput{click(Offset(4f,openBounds.height/2))};assertState(true)
                stage="$lang-touch-center";unique(completed).performTouchInput{click(center)};assertState(false)
                stage="$lang-keyboard-open"
                var steps=0
                while(compose.onAllNodes(open and isFocused()).fetchSemanticsNodes().isEmpty()&&steps<40){instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_TAB);compose.waitForIdle();steps++}
                unique(open).assertIsFocused();instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_ENTER);assertState(true).assertIsFocused();capture(lang,"expanded")
                assertEquals(snapshot,read().associate{it.getString("id") to it.toString()})
                stage="$lang-back"
                instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
                compose.waitUntil(25_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Children}
                unique(childTab).assertIsSelected()
            }
        }catch(failure:Throwable){
            android.util.Log.e("MadrastyNativeQA","Guardian Homework subject disclosure stage=$stage")
            throw failure
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
