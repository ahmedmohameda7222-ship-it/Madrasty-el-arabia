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
import java.util.Locale
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeInboxUnreadBadgeTest {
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
            error("Unexpected external window obscured Native unread-badge capture")
        }
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.Downloads.DISPLAY_NAME,"guardian-inbox-unread-$stage.png")
            put(MediaStore.Downloads.MIME_TYPE,"image/png")
            put(MediaStore.Downloads.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.Downloads.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.Downloads.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT0108NativeInboxAndContactTabExposeExactUnreadCounts(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("guardian-de")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.guardian-de@madrasty\\.invalid")))
        val binding=fixture.getJSONObject("inboxUnreadExact")
        val id=binding.getString("thread")
        val checkpoints=binding.getJSONObject("checkpoints")
        check(id.matches(Regex("[a-f0-9-]{36}")))
        val markerOrder=listOf(100,99,1,0).map{checkpoints.getString(it.toString()).toLong()}
        check(markerOrder.zipWithNext().all{(a,b)->b>a})
        val finalSequence=binding.getString("lastSequence")
        assertEquals(markerOrder.last().toString(),finalSequence)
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
        fun tap(node:SemanticsNodeInteraction)=node.assertIsDisplayed().performTouchInput{click()}
        fun visible(node:SemanticsNodeInteraction)=runCatching{node.isDisplayed()}.getOrDefault(false)
        fun rect(node:SemanticsNodeInteraction)=node.fetchSemanticsNode().boundsInRoot
        fun spatiallySeparate(a:Rect,b:Rect)=
            minOf(a.right,b.right)-maxOf(a.left,b.left)<=1f||minOf(a.bottom,b.bottom)-maxOf(a.top,b.top)<=1f
        fun inside(a:Rect,b:Rect)=a.left>=b.left-1f&&a.right<=b.right+1f&&a.top>=b.top-1f&&a.bottom<=b.bottom+1f
        val preview=compose.onNodeWithTag("thread-row-preview-"+id,useUnmergedTree=true)
        val avatar=compose.onNodeWithTag("thread-row-avatar-"+id,useUnmergedTree=true)
        val time=compose.onNodeWithTag("thread-row-time-"+id,useUnmergedTree=true)
        val rowMatcher=hasClickAction() and hasAnyDescendant(hasTestTag("thread-row-preview-"+id))
        val row=compose.onNode(rowMatcher,useUnmergedTree=true)
        val role=SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab)
        fun navTab(label:String)=hasClickAction() and role and hasText(label,substring=false)
        fun selectContact()=tap(compose.onNode(navTab(if(language.value=="de")"Kontakt" else "التواصل")))
        fun refresh(){
            val de=language.value=="de"
            tap(compose.onNodeWithContentDescription(if(de)"Unterhaltungen filtern" else "تصفية المحادثات",useUnmergedTree=true))
            tap(compose.onNodeWithText(if(de)"Erneut versuchen" else "إعادة المحاولة",substring=false))
        }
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
            selectContact()
            compose.waitUntil(25_000){visible(preview)}
            for(count in listOf(100,99,1,0)){
                stage="authority-"+count
                val marker=checkpoints.getString(count.toString())
                // Exactly three ordinary read-state fixture updates on this one
                // synthetic thread. No DB/RPC override or intercepted count response.
                if(count!=100){
                    val read=authority("/threads/"+id+"/state",JSONObject().put("readThroughSeq",marker),"PATCH")
                    assertEquals(marker,read.getString("readThroughSeq"))
                    assertFalse(read.getBoolean("archived"))
                }
                fun verifyAuthority(){
                    val live=authority("/threads/"+id)
                    assertEquals(marker,live.getString("readThroughSeq"))
                    assertEquals(finalSequence,live.getString("lastSequence"))
                    assertEquals(count,live.getInt("unread"))
                    assertEquals(count,authority("/threads/count").getInt("unread"))
                }
                verifyAuthority()
                if(count!=100)refresh()
                for(lang in listOf("de","ar")){
                    stage=lang+"-"+count
                    compose.runOnIdle{language.value=lang}
                    val label=if(lang=="de")"Kontakt" else "التواصل"
                    val tabOwner=hasClickAction() and role and hasAnyDescendant(hasText(label,substring=false))
                    val tab=compose.onNode(tabOwner,useUnmergedTree=true)
                    val tabLabel=compose.onNode(hasText(label,substring=false) and hasAnyAncestor(tabOwner),useUnmergedTree=true)
                    val rowPrefix=if(lang=="de")"Ungelesene Nachrichten " else "رسائل غير مقروءة "
                    val tabSuffix=if(lang=="de")" ungelesene Nachrichten" else " رسائل غير مقروءة"
                    val rowAny=hasContentDescription(rowPrefix,substring=true) and hasAnyAncestor(rowMatcher)
                    val tabAny=hasContentDescription(tabSuffix,substring=true) and hasAnyAncestor(tabOwner)
                    if(count==0){
                        compose.waitUntil(20_000){visible(preview)&&visible(tab)&&
                            compose.onAllNodes(rowAny or tabAny,useUnmergedTree=true).fetchSemanticsNodes().isEmpty()}
                        row.assertIsDisplayed()
                        tabLabel.assertIsDisplayed()
                    }else{
                        val rowBadge=compose.onNode(hasContentDescription(rowPrefix+count,substring=false) and
                            hasAnyAncestor(rowMatcher),useUnmergedTree=true)
                        val tabNumber=String.format(Locale.forLanguageTag(lang),"%d",count)
                        val tabBadge=compose.onNode(hasContentDescription(tabNumber+tabSuffix,substring=false) and
                            hasAnyAncestor(tabOwner),useUnmergedTree=true)
                        compose.waitUntil(20_000){visible(rowBadge)&&visible(tabBadge)}
                        val rb=rect(rowBadge)
                        val tb=rect(tabBadge)
                        assertTrue("Real row badge size",rb.width>0&&rb.height>0)
                        assertTrue("Real tab badge size",tb.width>0&&tb.height>0)
                        assertTrue("Row badge remains in its actual hit target",inside(rb,rect(row)))
                        assertTrue("Tab badge remains in its actual hit target",inside(tb,rect(tab)))
                        for(peer in listOf(preview,avatar,time))assertTrue("Row badge does not overlap preview, avatar or time",spatiallySeparate(rb,rect(peer)))
                        assertTrue("Tab badge does not overlap actual Contact label",spatiallySeparate(tb,rect(tabLabel)))
                        // Cleared badge semantics intentionally expose exact
                        // count rather than the displayed clamp. Retain raster
                        // for visual review of 99 vs 99+; do not infer this from accessibility.
                    }
                    val lead=rect(avatar).center.x
                    val trail=rect(time).center.x
                    assertTrue("Actual Inbox row mirrors its avatar and time",if(lang=="ar")lead>trail else lead<trail)
                    compose.runOnIdle{
                        assertEquals(actor,model.session?.actor)
                        assertEquals(WorkspacePage.Tabs,nav.page)
                        assertEquals(SchoolTab.Messages,nav.tab)
                        assertEquals("chat",nav.communicationSection)
                    }
                    capture(lang+"-"+count)
                    verifyAuthority()
                }
            }
        }catch(error:Throwable){
            android.util.Log.e("MadrastyNativeQA","Native signed unread badge stage="+stage+" failure="+error.javaClass.simpleName)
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
