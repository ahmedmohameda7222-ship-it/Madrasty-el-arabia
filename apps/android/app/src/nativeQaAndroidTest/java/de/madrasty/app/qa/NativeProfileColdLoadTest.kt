package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.os.SystemClock
import android.provider.MediaStore
import androidx.compose.material3.Surface
import androidx.compose.ui.geometry.Rect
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
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import kotlin.math.roundToInt

class NativeProfileColdLoadTest {
    @get:Rule val compose=createComposeRule()
    @Test fun uiT0914_nativeOwnProfileCapturesLiveColdAndReadyIdentity(){
        val inst=InstrumentationRegistry.getInstrumentation()
        val context=inst.targetContext
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        assertTrue(context.resources.configuration.screenWidthDp in setOf(320,390))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("guardian-de")
        assertTrue(email.matches(Regex("qa-[a-f0-9]{32}\\.guardian-de@madrasty\\.invalid")))
        val expectedName="Johanna Marie Sophie von Hohenlohe-Langenburg-Wiśniewska-Kowalczyk"
        val mark={phase:String->context.filesDir.resolve("native-qa-profile-cold-$phase")}
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        lateinit var model:IdentityViewModel
        inst.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun one(matcher:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(matcher).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher)
        }
        fun tap(tag:String)=one(hasTestTag(tag)).assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
        fun bounds(rect:Rect)=org.json.JSONArray(listOf(rect.left,rect.top,rect.right,rect.bottom))
        // The authorized held PNG must contain an actual painted 80dp circular reserve.
        // Sample the real window pixels, not a test tag or a fabricated identity.
        fun coldAvatarBounds(frame:Bitmap,headerBottom:Float):Rect {
            val density=context.resources.displayMetrics.density
            val diameter=(80*density).roundToInt()
            val centerX=(56*density).roundToInt()
            val tolerance=density.roundToInt().coerceAtLeast(1)
            val tone=0xffedf2ef.toInt() // Existing light surfaceVariant token, fixed by this DE fixture.
            fun painted(x:Int,y:Int)=x in 0 until frame.width&&y in 0 until frame.height&&frame.getPixel(x,y)==tone
            val start=headerBottom.roundToInt().coerceAtLeast(0)
            val end=(start+(220*density).roundToInt()).coerceAtMost(frame.height)
            var top=start
            while(top<end){
                if(!painted(centerX,top)){top++;continue}
                var bottom=top+1
                while(bottom<end&&painted(centerX,bottom))bottom++
                if(kotlin.math.abs(bottom-top-diameter)<=tolerance){
                    val middle=(top+bottom)/2
                    var left=centerX
                    var right=centerX+1
                    while(painted(left-1,middle))left--
                    while(painted(right,middle))right++
                    if(kotlin.math.abs(right-left-diameter)<=tolerance&&
                        kotlin.math.abs(left-(16*density).roundToInt())<=tolerance&&
                        !painted(left+2,top+2)&&!painted(right-3,top+2)&&
                        !painted(left+2,bottom-3)&&!painted(right-3,bottom-3)){
                        return Rect(left.toFloat(),top.toFloat(),right.toFloat(),bottom.toFloat())
                    }
                }
                top=bottom
            }
            throw AssertionError("Actual held Profile frame lacks the leading circular 80dp avatar reserve")
        }
        fun capture(stage:String,headerBottom:Float?=null):Rect?{
            compose.waitForIdle()
            inst.waitForIdleSync()
            val frame=requireNotNull(inst.uiAutomation.takeScreenshot())
            val resolver=context.contentResolver
            val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
                put(MediaStore.MediaColumns.DISPLAY_NAME,"guardian-de-own-profile-cold-$stage.png")
                put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
                put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
                put(MediaStore.MediaColumns.IS_PENDING,1)
            }))
            try{
                requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(frame.compress(Bitmap.CompressFormat.PNG,100,it))}
                resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
                return headerBottom?.let{coldAvatarBounds(frame,it)}
            }finally{frame.recycle()}
        }
        var stage="mount"
        try{
            compose.setContent{InterfaceLanguageProvider("de",{}){
                SchoolTheme(darkMode=false){Surface{model.session?.let{SchoolWorkspace(model,it,nav)}}}
            }}
            inst.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            tap("workspace-account-menu")
            val profile=one(hasTestTag("workspace-profile-open")).assertIsDisplayed().assertIsEnabled()
            assertFalse(mark("ready").exists())
            stage="open-real-owner"
            val opened=SystemClock.elapsedRealtime()
            mark("armed").writeText("armed")
            profile.performTouchInput{click()}
            compose.waitUntil(8_000){mark("ready").exists()}
            compose.runOnIdle{assertEquals(WorkspacePage.Profile,nav.page)}
            // Keep the response held through the actual screenshot, beyond
            // the product's 180-ms skeleton timer, without changing its clock.
            val upstreamReady=SystemClock.elapsedRealtime()
            compose.waitUntil(5_000){SystemClock.elapsedRealtime()-upstreamReady>=240}
            stage="held-frame"
            val header=one(hasText("Profil",substring=false)).assertIsDisplayed().fetchSemanticsNode().boundsInWindow
            compose.onAllNodes(hasText(expectedName,substring=true)).assertCountEquals(0)
            compose.onAllNodes(hasText(email,substring=true)).assertCountEquals(0)
            for(text in listOf("Meine Daten","Geburtsdatum","Handynummer"))
                compose.onAllNodes(hasText(text,substring=false)).assertCountEquals(0)
            val coldAvatar=requireNotNull(capture("held",header.bottom))
            assertFalse(mark("delivered").exists())
            val frameAt=SystemClock.elapsedRealtime()
            mark("release").writeText("release")
            stage="ready-frame"
            val identity=one(hasText(isolate(expectedName),substring=false)).assertIsDisplayed().fetchSemanticsNode().boundsInWindow
            val facts=one(hasText("Meine Daten",substring=false)).assertIsDisplayed().fetchSemanticsNode().boundsInWindow
            one(hasText(email,substring=true)).assertExists()
            compose.waitUntil(4_000){mark("delivered").exists()}
            compose.runOnIdle{assertEquals(actor,model.session?.actor);assertEquals(WorkspacePage.Profile,nav.page)}
            capture("ready")
            mark("observation").writeText(JSONObject().put("noIdentityOrFactsBeforeRelease",true)
                .put("sameAuthorizedIdentityAfterRelease",true).put("coldCaptureAfterOpenerMs",frameAt-opened)
                .put("coldCaptureAfterUpstreamReadyMs",frameAt-upstreamReady)
                .put("header",bounds(header)).put("coldAvatar",bounds(coldAvatar)).put("readyIdentity",bounds(identity)).put("readyFacts",bounds(facts))
                .put("density",context.resources.displayMetrics.density.toDouble()).toString())
        }catch(failure:Throwable){
            android.util.Log.e("MadrastyNativeQA","Own Profile cold stage=$stage")
            throw failure
        }finally{
            if(mark("ready").exists()&&!mark("release").exists())mark("release").writeText("failure-cleanup")
            run {
                if(model.session!=null){
                    inst.runOnMainSync{model.signOut(false)}
                    compose.waitUntil(45_000){!model.pending}
                }
            }
            inst.runOnMainSync{store.clear()}
        }
    }
}
