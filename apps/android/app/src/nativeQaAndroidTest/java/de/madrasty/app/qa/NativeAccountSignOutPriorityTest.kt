package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.graphics.toArgb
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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test
import kotlin.math.*

class NativeAccountSignOutPriorityTest {
    @get:Rule val compose=createComposeRule()

    @Test fun uiT0707_nativeAccountSignOutOffersExplicitSafeActions(){
        val inst=InstrumentationRegistry.getInstrumentation()
        val context=inst.targetContext
        val args=InstrumentationRegistry.getArguments()
        assertTrue(context.resources.configuration.screenWidthDp in setOf(320,390))
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",args.getString("fixtureMode"))
        assertEquals("account-sign-out-priority",args.getString("accountDialogProbe"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("guardian-de")
        assertTrue(email.matches(Regex("qa-[a-f0-9]{32}\\.[a-z-]+@madrasty\\.invalid")))
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        inst.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        val nav=SchoolNavigation()
        val lang=mutableStateOf("de")
        val density=context.resources.displayMetrics.density
        var errorColor=0
        fun tagged(tag:String)=hasTestTag(tag)
        fun locate(match:SemanticsMatcher,scroll:Boolean=false):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            val node=compose.onNode(match)
            if(scroll&&!node.isDisplayed())node.performScrollTo()
            return node.assertIsDisplayed()
        }
        fun authority()=runBlocking(Dispatchers.Main.immediate){
            val data=JSONObject(model.schoolRequest("/account/profile")).getJSONObject("data")
            data.getJSONObject("guardian").getInt("revision")
        }
        fun capture(bitmap:Bitmap,stage:String):JSONObject{
            // The input is the actual Compose dialog capture, not a window screenshot.
            val bytes=java.io.ByteArrayOutputStream().use{
                assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))
                it.toByteArray()
            }
            assertTrue(bytes.size in 33..550_000)
            val sha=java.security.MessageDigest.getInstance("SHA-256").digest(bytes)
                .joinToString(""){(it.toInt() and 255).toString(16).padStart(2,'0')}
            val resolver=context.contentResolver
            val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
                put(MediaStore.MediaColumns.DISPLAY_NAME,"guardian-account-signout-"+stage+".png")
                put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
                put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
                put(MediaStore.MediaColumns.IS_PENDING,1)
            }))
            requireNotNull(resolver.openOutputStream(uri)).use{it.write(bytes)}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
            return JSONObject().put("width",bitmap.width).put("height",bitmap.height).put("sha256",sha)
        }
        fun pixels(bitmap:Bitmap,color:Int):Int{
            val samples=IntArray(bitmap.width*bitmap.height)
            bitmap.getPixels(samples,0,bitmap.width,0,0,bitmap.width,bitmap.height)
            return samples.count{(it and 0xffffff)==(color and 0xffffff)}
        }
        fun rounded(bitmap:Bitmap):Boolean{
            fun px(dp:Float)=round(dp*density).toInt()
            if(bitmap.height<=px(48f)||bitmap.width<=px(140f))return false
            return listOf(24f,28f).any{radius->
                listOf(true,false).all{top->listOf(true,false).all{left->
                    listOf(3f,7f).all{scan->
                        val y=if(top)px(scan) else bitmap.height-1-px(scan)
                        val fill=bitmap.getPixel(bitmap.width/2,y)
                        val first=(0 until px(36f)).firstOrNull{x->
                            (0..2).all{k->bitmap.getPixel(if(left)x+k else bitmap.width-1-x-k,y)==fill}
                        }?:-1
                        val expected=radius-sqrt(2f*radius*scan-scan*scan)
                        first>=0&&abs(first/density-expected)<=2f
                    }
                }}
            }
        }
        val failures=mutableListOf<String>()
        val observations=JSONArray()
        fun check(stage:String,criterion:String,passed:Boolean){if(!passed)failures.add(stage+":"+criterion)}
        try{
            compose.setContent{InterfaceLanguageProvider(lang.value,{}){
                SchoolTheme(darkMode=false){Surface{
                    val error=MaterialTheme.colorScheme.error.toArgb()
                    SideEffect{errorColor=error}
                    model.session?.let{SchoolWorkspace(model,it,nav)}
                }}
            }}
            inst.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            val original=authority()
            locate(tagged("workspace-account-menu")).assertIsEnabled().performTouchInput{click()}
            locate(tagged("workspace-settings-open")).assertIsEnabled().performTouchInput{click()}
            compose.runOnIdle{assertEquals(WorkspacePage.Account,nav.page)}
            for(locale in listOf("de","ar")){
                compose.runOnIdle{lang.value=locale}
                val ar=locale=="ar"
                val cancelLabel=if(ar)"إلغاء" else "Abbrechen"
                for(all in listOf(false,true)){
                    val rowTag=if(all)"settings-sign-out-all" else "settings-sign-out"
                    val stage=locale+"-"+(if(all)"all" else "single")
                    val action=if(ar){if(all)"تسجيل الخروج من كل الأجهزة" else "تسجيل الخروج"}
                        else {if(all)"Von allen Geräten abmelden" else "Abmelden"}
                    locate(tagged(rowTag),scroll=true).assertIsEnabled().assertTextContains(action,substring=false).performTouchInput{click()}
                    val dialog=locate(isDialog())
                    val safe=locate(tagged("settings-sign-out-cancel")).assertIsEnabled().assertTextContains(cancelLabel,substring=false)
                    val danger=locate(tagged("settings-sign-out-confirm")).assertIsEnabled()
                    val focus=hasTestTag("settings-sign-out-cancel") and isFocused()
                    val safeFocused=try{
                        compose.waitUntil(3_000){compose.onAllNodes(focus).fetchSemanticsNodes().size==1}
                        (isFocused()).matches(safe.fetchSemanticsNode())
                    }catch(_:ComposeTimeoutException){false}
                    val dangerFocused=isFocused().matches(danger.fetchSemanticsNode())
                    val explicit=danger.fetchSemanticsNode().config[SemanticsProperties.Text].any{it.text==action}
                    val a=safe.fetchSemanticsNode().boundsInWindow
                    val b=danger.fetchSemanticsNode().boundsInWindow
                    val gap=maxOf(b.left-a.right,a.left-b.right,b.top-a.bottom,a.top-b.bottom)/density
                    val targets=minOf(a.height,b.height)/density
                    val card=dialog.captureToImage().asAndroidBitmap()
                    val (corners,crop)=try{rounded(card) to capture(card,stage)}finally{card.recycle()}
                    val safeBitmap=safe.captureToImage().asAndroidBitmap()
                    val dangerBitmap=danger.captureToImage().asAndroidBitmap()
                    val separatedDanger=try{
                        pixels(dangerBitmap,errorColor)>=8&&pixels(safeBitmap,errorColor)==0
                    }finally{safeBitmap.recycle();dangerBitmap.recycle()}
                    check(stage,"explicit-localized-action",explicit)
                    check(stage,"initial-safe-focus",safeFocused&&!dangerFocused)
                    check(stage,"independent-gap-12dp",gap>=12f)
                    check(stage,"48dp-actions",targets>=48f)
                    check(stage,"rendered-radius24-or28",corners)
                    check(stage,"danger-only-error-palette",separatedDanger)
                    safe.performTouchInput{click()}
                    compose.waitUntil(8_000){compose.onAllNodes(isDialog()).fetchSemanticsNodes().isEmpty()}
                    locate(tagged(rowTag)).assertIsEnabled()
                    compose.runOnIdle{assertEquals(WorkspacePage.Account,nav.page);assertEquals(actor,model.session?.actor)}
                    assertEquals(original,authority())
                    observations.put(JSONObject().put("scenario",stage).put("explicit",explicit).put("safeFocused",safeFocused)
                        .put("dangerFocused",dangerFocused).put("gapDp",gap.toDouble()).put("minHeightDp",targets.toDouble())
                        .put("rounded24Or28",corners).put("dangerSeparated",separatedDanger).put("cancelSameCaller",true)
                        .put("dialogCrop",crop))
                }
            }
            val witness=context.filesDir.resolve("native-qa-account-signout-priority-witness.json")
            witness.writeText(JSONObject().put("caseId","UI-T07-07").put("owner","AK-084").put("observations",observations).toString())
            assertTrue("Account confirmation criteria: "+failures.joinToString(","),failures.isEmpty())
        }finally{
            // This probe owns no logout or revoke mutation; fixture teardown
            // disposes the isolated account outside the observed app window.
            inst.runOnMainSync{store.clear()}
        }
    }
}
