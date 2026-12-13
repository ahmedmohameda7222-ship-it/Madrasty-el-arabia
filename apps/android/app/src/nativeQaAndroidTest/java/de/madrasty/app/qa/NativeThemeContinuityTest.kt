package de.madrasty.app.qa

import android.content.ContentValues
import android.content.res.Configuration
import android.graphics.Bitmap
import android.os.Environment
import android.os.ParcelFileDescriptor
import android.provider.MediaStore
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.test.espresso.Espresso
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.MainActivity
import de.madrasty.app.R
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.Persona
import java.util.Locale
import java.util.concurrent.atomic.AtomicReference
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeThemeContinuityTest {
    @get:Rule val compose=createAndroidComposeRule<MainActivity>()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext
    private val scenario get()=compose.activityRule.scenario

    private fun shell(value:String)=ParcelFileDescriptor.AutoCloseInputStream(instrumentation.uiAutomation.executeShellCommand(value))
        .bufferedReader().use{it.readText().trim()}
    private fun previousMode():String{
        val response=shell("cmd uimode night")
        return requireNotNull(Regex("^Night mode: (yes|no|auto|custom)$").find(response)?.groupValues?.get(1))
    }

    private fun setNight(dark:Boolean){
        val option=if(dark)"yes" else "no"
        val response=shell("cmd uimode night "+option)
        assertFalse("Shell rejected genuine Android UiMode: $response",response.contains("not allowed",true)||response.contains("error",true))
        assertEquals(option,previousMode())
        val expected=if(dark)Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO
        compose.waitUntil(20_000){
            runCatching{
                var actual=0
                scenario.onActivity{activity->actual=activity.resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK}
                actual==expected
            }.getOrDefault(false)
        }
    }

    private fun owner():Pair<MainActivity,IdentityViewModel>{
        val current=AtomicReference<Pair<MainActivity,IdentityViewModel>>()
        scenario.onActivity{current.set(it to ViewModelProvider(it)[IdentityViewModel::class.java])}
        return requireNotNull(current.get())
    }

    private fun get(path:String):JSONObject{
        val model=owner().second
        return runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).getJSONObject("data")}
    }

    private fun label(id:Int):String{
        val localized=context.createConfigurationContext(Configuration(context.resources.configuration).apply{setLocale(Locale.GERMAN)})
        return localized.getString(id)
    }

    private fun text(value:String)=hasText(value,substring=false)
    private fun button(value:String)=text(value) and hasClickAction()
    private fun exact(match:SemanticsMatcher):SemanticsNodeInteraction{
        compose.waitUntil(20_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
        return compose.onNode(match)
    }
    private fun touch(match:SemanticsMatcher){
        val node=exact(match)
        if(!node.isDisplayed())node.performScrollTo()
        node.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
    }

    private fun signIn(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("guardian-de")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.guardian-de@madrasty\\.invalid")))
        compose.waitUntil(30_000){!owner().second.pending}
        scenario.onActivity{activity->ViewModelProvider(activity)[IdentityViewModel::class.java].signIn(email,fixture.getString("password"))}
        compose.waitUntil(45_000){owner().second.session?.actor?.persona==Persona.Guardian}
        compose.waitUntil(25_000){owner().second.preference?.second?.uiLocale=="de"}
        exact(hasTestTag("workspace-account-menu")).assertIsDisplayed()
    }

    private fun prefs()=get("/account/preferences?locale=de")
    private fun chooseTheme(theme:String){
        val before=prefs()
        if(before.getString("theme")==theme)return
        touch(hasTestTag("workspace-account-menu"))
        touch(hasTestTag("workspace-settings-open"))
        touch(button(label(R.string.account_appearance)))
        val option=label(when(theme){
            "dark"->R.string.account_theme_dark;"light"->R.string.account_theme_light;else->R.string.account_theme_system
        })
        touch(button(option) and hasAnyAncestor(isPopup()))
        touch(button(label(R.string.account_save)))
        compose.waitUntil(25_000){owner().second.preference?.second?.theme==theme}
        val after=prefs()
        assertEquals(theme,after.getString("theme"))
        assertEquals(before.getInt("revision")+1,after.getInt("revision"))
        val back=button(label(R.string.back))
        if(compose.onAllNodes(back).fetchSemanticsNodes().size==1)touch(back) else Espresso.pressBack()
        exact(hasTestTag("workspace-account-menu")).assertIsDisplayed()
    }

    private fun hideEditingIme(){
        var requested=false
        var settledSince:Long?=null
        val ime=android.view.WindowInsets.Type.ime()
        compose.waitUntil(15_000){
            var ready=false
            scenario.onActivity{activity->
                val decor=activity.window.decorView
                val insets=decor.rootWindowInsets
                val now=android.os.SystemClock.elapsedRealtime()
                if(decor.hasWindowFocus()&&insets!=null&&!insets.isVisible(ime)&&insets.getInsets(ime).bottom==0){
                    val since=settledSince?:now
                    settledSince=since
                    ready=(now-since)>=225L
                }else{
                    settledSince=null
                    if(decor.hasWindowFocus()&&!requested)decor.windowInsetsController?.let{it.hide(ime);requested=true}
                }
            }
            ready
        }
    }

    private fun sample(stage:String,dark:Boolean):JSONObject{
        var bitmap:Bitmap?=null
        var lightCount=0
        var darkCount=0
        try{
            compose.waitUntil(15_000){
                instrumentation.waitForIdleSync()
                bitmap?.recycle()
                val image=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
                bitmap=image
                lightCount=0;darkCount=0
                // Real foreground Activity raster; exclude bars and any keyboard.
                for(y in image.height/12 until image.height*2/3 step 4){
                    for(x in image.width/16 until image.width*15/16 step 4){
                        when(image.getPixel(x,y) and 0xffffff){
                            0xf7f8fa,0xffffff,0xe8eeeb,0xedf2ef->lightCount++
                            0x121212,0x1c1c1c,0x26312c,0x282828->darkCount++
                        }
                    }
                }
                val semanticScope=runCatching{
                    var focused=false
                    scenario.onActivity{focused=it.window.decorView.hasWindowFocus()}
                    focused
                }.getOrDefault(false)
                semanticScope&&(if(dark)darkCount>300&&darkCount>lightCount*4 else lightCount>300&&lightCount>darkCount*4)
            }
            val resolver=context.contentResolver
            val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
                put(MediaStore.MediaColumns.DISPLAY_NAME,"guardian-de-theme-$stage.png")
                put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
                put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
                put(MediaStore.MediaColumns.IS_PENDING,1)
            }))
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(requireNotNull(bitmap).compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
            return JSONObject().put("stage",stage).put("dark",dark).put("lightSamples",lightCount).put("darkSamples",darkCount)
                .put("atMillis",android.os.SystemClock.elapsedRealtime())
        }finally{bitmap?.recycle()}
    }

    @Test fun uiT0112NativeRealUIModeRetainsDirtyProfileFocus(){
        val oldMode=previousMode()
        val failureFile=context.filesDir.resolve("native-qa-theme-dirty.json")
        val evidence=JSONObject()
        try{
            setNight(true)
            signIn()
            chooseTheme("system")
            val start=prefs()
            val profile=get("/account/profile")
            val (activity,model)=owner()
            val actor=requireNotNull(model.session).actor
            touch(hasTestTag("workspace-account-menu"))
            touch(hasTestTag("workspace-profile-open"))
            exact(text(label(R.string.profile_mine))).assertExists()
            touch(button(label(R.string.profile_edit)))
            val editMatcher=hasSetTextAction() and text(label(R.string.profile_address))
            val editor=exact(editMatcher)
            if(!editor.isDisplayed())editor.performScrollTo()
            editor.performTouchInput{click()}
            editor.performTextReplacement("QA unsubmitted theme continuity")
            hideEditingIme()
            editor.assertIsDisplayed().assertIsFocused().assertTextContains("QA unsubmitted theme continuity")
            val nodeId=editor.fetchSemanticsNode().id
            evidence.put("before",sample("system-dark-dirty",true))
            for((mode,stage) in listOf(false to "system-light-dirty",true to "system-dark-return")){
                setNight(mode)
                val painted=sample(stage,mode)
                compose.waitUntil(20_000){owner().second.session?.actor==actor}
                val present=compose.onAllNodes(editMatcher).fetchSemanticsNodes()
                assertEquals(actor,owner().second.session?.actor)
                assertEquals(start.toString(),prefs().toString())
                assertEquals(profile.toString(),get("/account/profile").toString())
                evidence.put(stage,painted.put("sameActivity",owner().first===activity)
                    .put("editorNodes",present.size).put("sameNode",present.singleOrNull()?.id==nodeId))
                // No navigation, fallback local state, focus or clicking after the OS event.
                assertEquals("The same authorized Profile editor must remain mounted",1,present.size)
                editor.assertIsFocused().assertTextContains("QA unsubmitted theme continuity")
                assertSame("Actual Activity instance changed during the dirty system theme event",activity,owner().first)
                assertEquals(nodeId,present.singleOrNull()?.id)
            }
        }finally{
            failureFile.writeText(evidence.toString())
            shell("cmd uimode night "+oldMode)
        }
    }

    @Test fun uiT0112NativeRealExplicitThemeOverridesUiMode(){
        val oldMode=previousMode()
        try{
            setNight(false)
            signIn()
            if(InstrumentationRegistry.getArguments().getString("themeColdSetup")=="true"){
                chooseTheme("dark")
                val confirmed=prefs()
                assertEquals("dark",confirmed.getString("theme"))
                context.filesDir.resolve("native-qa-theme-explicit.json").writeText(JSONObject()
                    .put("coldSetupOnly",true).put("savedTheme","dark").put("darkRevision",confirmed.getInt("revision"))
                    .put("coldProcessReplay",false).toString())
                // Host runs a separate real cold process; do not replay warm-only checks.
                return
            }
            chooseTheme("light")
            val light=prefs()
            val actor=requireNotNull(owner().second.session).actor
            val before=sample("explicit-light-os-light",false)
            setNight(true)
            exact(hasTestTag("workspace-account-menu")).assertIsDisplayed()
            val opposite=sample("explicit-light-os-dark",false)
            assertEquals(actor,owner().second.session?.actor)
            assertEquals(light.toString(),prefs().toString())
            setNight(false)
            chooseTheme("dark")
            val persistedDark=prefs()
            val dark=sample("explicit-dark-os-light",true)
            assertEquals("dark",persistedDark.getString("theme"))
            context.filesDir.resolve("native-qa-theme-explicit.json").writeText(JSONObject()
                .put("explicitLightOpposesRealDark",opposite).put("explicitLightInitial",before)
                .put("storedDarkOpposesRealLight",dark).put("darkRevision",persistedDark.getInt("revision"))
                .put("coldProcessReplay",false).toString())
            // Isolated session intentionally stays signed in for an independently
            // scheduled, real host cold-process observation before fixture teardown.
        }finally{shell("cmd uimode night "+oldMode)}
    }
}
