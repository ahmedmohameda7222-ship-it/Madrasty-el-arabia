package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.Modifier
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
import java.text.NumberFormat
import java.util.Locale
import android.os.SystemClock
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeHeaderNoticeCountTest {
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

    private fun capture(stage:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        compose.waitUntil(8_000){appOwnsActiveWindow()}
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        if(!appOwnsActiveWindow()){
            bitmap.recycle()
            error("Unexpected external window obscured Native header notification capture")
        }
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.Downloads.DISPLAY_NAME,"guardian-header-notice-$stage.png")
            put(MediaStore.Downloads.MIME_TYPE,"image/png")
            put(MediaStore.Downloads.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.Downloads.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.Downloads.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT0108NativeHeaderBellExposesExactNotificationUnreadCounts(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("guardian-de")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.guardian-de@madrasty\\.invalid")))
        val ids=fixture.getJSONArray("headerNoticeIds")
        val notices=(0 until ids.length()).map(ids::getString)
        check(notices.size==100&&notices.toSet().size==100&&notices.all{it.matches(Regex("[a-f0-9-]{36}"))})
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        val language=mutableStateOf("de")
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun authority(path:String,body:JSONObject?=null,method:String="GET")=runBlocking(Dispatchers.Main.immediate){
            JSONObject(model.schoolRequest(path,body,method)).getJSONObject("data")
        }
        fun actualUnread():Set<String> =runBlocking(Dispatchers.Main.immediate){
            val rows=JSONObject(model.schoolRequest("/notifications?limit=100&unread=true")).getJSONArray("data")
            (0 until rows.length()).map{
                val item=rows.getJSONObject(it)
                assertEquals("school_publication",item.getString("template"))
                assertTrue(item.isNull("readAt"))
                assertFalse(item.getBoolean("superseded"))
                item.getString("id")
            }.toSet()
        }
        fun tap(node:SemanticsNodeInteraction)=node.assertIsDisplayed().performTouchInput{click()}
        fun visible(node:SemanticsNodeInteraction)=runCatching{node.isDisplayed()}.getOrDefault(false)
        fun rect(node:SemanticsNodeInteraction)=node.fetchSemanticsNode().boundsInRoot
        fun separated(a:Rect,b:Rect)=minOf(a.right,b.right)-maxOf(a.left,b.left)<=1f||
            minOf(a.bottom,b.bottom)-maxOf(a.top,b.top)<=1f
        fun inside(a:Rect,b:Rect)=a.left>=b.left-1f&&a.right<=b.right+1f&&a.top>=b.top-1f&&a.bottom<=b.bottom+1f
        val bell=compose.onNodeWithTag("notice-bell")
        val account=compose.onNodeWithTag("workspace-account-menu")
        val insideBell=hasAnyAncestor(hasTestTag("notice-bell"))
        val invisibleToAx=mutableListOf<Boolean>()
        var stage="signin"
        try{
            compose.setContent {
                InterfaceLanguageProvider(language.value,{}) {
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
            assertEquals(Persona.Guardian,actor.persona)
            fun state(count:Int){
                assertEquals(count,authority("/notifications/count").getInt("unread"))
                assertEquals(0,authority("/threads/count").getInt("unread"))
                assertEquals(notices.takeLast(count).toSet(),actualUnread())
            }
            fun markOne(id:String){
                val result=authority("/notifications/"+id,JSONObject().put("read",true),"PATCH")
                assertEquals(id,result.getString("id"))
                assertTrue(result.getString("readAt").isNotEmpty())
            }
            for(count in listOf(100,99,1,0)){
                stage="authority-"+count
                when(count){
                    99->markOne(notices.first())
                    // The only individual mark contract is read:true. One
                    // bounded sequential batch leaves exactly the final notice
                    // unread; read-all here could not prove the count of one.
                    1->notices.subList(1,99).forEach(::markOne)
                    0->{
                        // Actual existing user action, not an injected wake:
                        // leave Home through its real bell, mark exactly that
                        // last scoped notice, then return to the same Home.
                        tap(bell)
                        val mark=compose.onNode(hasClickAction() and hasText("Alle als gelesen markieren",substring=false))
                        compose.waitUntil(20_000){visible(mark)}
                        tap(mark)
                        val stop=SystemClock.elapsedRealtime()+20_000
                        while(SystemClock.elapsedRealtime()<stop&&authority("/notifications/count").getInt("unread")!=0){
                            SystemClock.sleep(150)
                        }
                        assertEquals(0,authority("/notifications/count").getInt("unread"))
                        tap(compose.onNode(hasClickAction() and hasText("Zurück",substring=false)))
                    }
                }
                state(count)
                for(lang in listOf("de","ar")){
                    stage=lang+"-"+count
                    compose.runOnIdle{language.value=lang}
                    val isDe=lang=="de"
                    val title=if(isDe)"Benachrichtigungen" else "الإشعارات"
                    val profile=if(isDe)"Profil" else "الملف الشخصي"
                    val languageTag=Locale.forLanguageTag(lang)
                    val exact=if(count==0)title else title+
                        (if(isDe)". Ungelesen " else ". غير المقروءة ")+String.format(languageTag,"%d",count)
                    val expected=compose.onNode(hasContentDescription(exact,substring=false) and insideBell,useUnmergedTree=true)
                    // Wait for the real production bell's signed periodic read
                    // when individual marks did not themselves signal the UI.
                    compose.waitUntil(32_000){visible(expected)&&visible(account)}
                    bell.assertIsDisplayed().assertIsEnabled().assert(hasClickAction())
                    account.assertIsDisplayed().assert(hasClickAction())
                    // In addition to this exact delivered owner name, the
                    // merged action must not announce a second clamped count.
                    val config=bell.fetchSemanticsNode().config
                    assertEquals(listOf(exact),config.getOrNull(SemanticsProperties.ContentDescription))
                    invisibleToAx.add(config.getOrNull(SemanticsProperties.Text).orEmpty().isEmpty())
                    account.assertContentDescriptionEquals(profile)
                    val b=rect(bell)
                    val p=rect(account)
                    assertTrue("Header bell never overlaps account",separated(b,p))
                    assertTrue("Bell is logically before account in the localized header",if(isDe)b.center.x<p.center.x else b.center.x>p.center.x)
                    if(count==0){
                        compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.Text) and insideBell,useUnmergedTree=true).assertDoesNotExist()
                    }else{
                        val display=if(count>99)"99+" else NumberFormat.getIntegerInstance().format(count)
                        val badge=compose.onNode(hasText(display,substring=false) and insideBell,useUnmergedTree=true)
                        badge.assertIsDisplayed()
                        assertTrue("Rendered badge text fits its actual bell button",inside(rect(badge),b))
                        assertTrue("Rendered badge does not cover the adjacent account",separated(rect(badge),p))
                    }
                    compose.runOnIdle{
                        assertEquals(actor,model.session?.actor)
                        assertEquals(WorkspacePage.Tabs,nav.page)
                        assertEquals(SchoolTab.Home,nav.tab)
                        assertEquals(lang,language.value)
                    }
                    capture(lang+"-"+count)
                    state(count)
                }
                // Restore the existing locale for the real button before the
                // final native read-all interaction.
                compose.runOnIdle{language.value="de"}
            }
            stage="merged-accessibility"
            assertTrue("Do not expose a separately announced visible numeric badge (especially 99+) on the merged action",invisibleToAx.all{it})
        }catch(error:Throwable){
            android.util.Log.e("MadrastyNativeQA","Native signed notification bell stage="+stage+" failure="+error.javaClass.simpleName)
            throw error
        }finally{
            if(model.session!=null){
                compose.runOnIdle{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
