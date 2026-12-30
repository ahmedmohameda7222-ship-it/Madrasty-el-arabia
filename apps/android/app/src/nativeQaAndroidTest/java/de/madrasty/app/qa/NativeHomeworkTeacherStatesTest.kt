package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.content.res.Configuration
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.material3.Surface
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import java.util.Locale

class NativeHomeworkTeacherStatesTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(stage:String){
        compose.waitForIdle()
        compose.waitUntil(8000){instrumentation.uiAutomation.rootInActiveWindow?.packageName?.toString()==context.packageName}
        val frame=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        try{
            assertEquals(context.packageName,instrumentation.uiAutomation.rootInActiveWindow?.packageName?.toString())
            val resolver=context.contentResolver
            val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
                put(MediaStore.MediaColumns.DISPLAY_NAME,"teacher-w36-homework-$stage.png")
                put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
                put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
                put(MediaStore.MediaColumns.IS_PENDING,1)
            }))
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(frame.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{frame.recycle()}
    }

    @Test fun nativeW36TeacherHomeworkStates(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val offering=fixture.getJSONObject("w36Homework").getString("offeringId")
        assertTrue(offering.matches(Regex("[a-f0-9-]{36}")))
        val locale=mutableStateOf("de")
        val navigation=mutableStateOf(SchoolNavigation())
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun read(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).getJSONArray("data")}
        fun options()=read("/academics/offerings").let{array->(0 until array.length()).map(array::getJSONObject).filter{it.optBoolean("canPlan")||it.optBoolean("canGrade")}}
        fun one(m:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(30_000){compose.onAllNodes(m).fetchSemanticsNodes().size==1}
            return compose.onNode(m).let{if(!it.isDisplayed())it.performScrollTo();it.assertIsDisplayed()}
        }
        fun text(value:String)=hasText(value,substring=false)
        fun button(value:String)=text(value) and hasClickAction()
        fun tap(m:SemanticsMatcher)=one(m).assertIsEnabled().performTouchInput{click()}
        fun signOut(){compose.runOnIdle{model.signOut(false)};compose.waitUntil(30_000){!model.pending&&model.session==null}}
        try{
            compose.setContent{key(locale.value,navigation.value){InterfaceLanguageProvider(locale.value,{}){
                SchoolTheme(darkMode=false){Surface{model.session?.let{session->key(session.actor){SchoolWorkspace(model,session,navigation.value)}}}}
            }}}
            for(lang in listOf("de","ar")){
                val resources=context.createConfigurationContext(Configuration(context.resources.configuration).apply{setLocale(Locale.forLanguageTag(lang))})
                fun label(id:Int)=resources.getString(id)
                fun login(principal:String){
                    val email=fixture.getJSONObject("emails").getString(principal)
                    check(email.matches(Regex("qa-[a-f0-9]{32}\\.${principal}@madrasty\\.invalid")))
                    compose.runOnIdle{locale.value=lang;navigation.value=SchoolNavigation();model.signIn(email,fixture.getString("password"))}
                    compose.waitUntil(45_000){!model.pending&&model.session!=null}
                    assertNull(model.failure);assertEquals(Persona.Teacher,model.session?.actor?.persona)
                }
                fun openHomework(){
                    tap(button(label(R.string.nav_more)) and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab))
                    compose.waitUntil(20_000){navigation.value.tab==SchoolTab.More}
                    tap(button(label(R.string.homework_title)))
                    compose.waitUntil(20_000){navigation.value.page==WorkspacePage.Homework()}
                }
                val create=button(label(R.string.homework_new))
                val noAssignment=text(label(R.string.homework_no_assignment))
                val noEntries=text(label(R.string.homework_no_class_entries))
                login("teacher")
                assertTrue(options().any{it.getString("id")==offering&&it.getBoolean("canPlan")})
                assertEquals(0,read("/academics/homework?limit=25&offeringId=$offering").length())
                openHomework()
                one(hasTestTag("homework-selected-course-$offering"))
                one(noEntries).assertHasNoClickAction();one(create).assertIsEnabled()
                compose.onAllNodes(noAssignment).assertCountEquals(0)
                capture("$lang-assigned")
                assertEquals(0,read("/academics/homework?limit=25&offeringId=$offering").length())
                signOut()
                login("teacher-other");assertTrue(options().isEmpty());openHomework()
                one(noAssignment).assertHasNoClickAction();compose.onAllNodes(create).assertCountEquals(0)
                compose.onAllNodes(noEntries).assertCountEquals(0);capture("$lang-unassigned")
                // Test direct known-but-unauthorized typed route admission,
                // not a fabricated permission or action visible in the menu.
                compose.runOnIdle{navigation.value.back();navigation.value.open(WorkspacePage.Homework(offering=offering,create=true))}
                one(text(label(R.string.forbidden)));compose.onAllNodes(create).assertCountEquals(0)
                compose.onAllNodes(noAssignment).assertCountEquals(0);compose.onAllNodes(noEntries).assertCountEquals(0)
                capture("$lang-denied");assertTrue(options().isEmpty());signOut()
            }
        }finally{
            if(model.session!=null)signOut()
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
