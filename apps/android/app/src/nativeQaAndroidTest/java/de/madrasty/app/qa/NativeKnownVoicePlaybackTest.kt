package de.madrasty.app.qa

import android.app.Application
import android.os.SystemClock
import androidx.compose.material3.Surface
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.comms.LocalNativeVoicePlaybackObservation
import de.madrasty.app.comms.NativeVoicePlaybackObservation
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.SchoolNavigation
import de.madrasty.app.identity.SchoolWorkspace
import de.madrasty.app.identity.WorkspacePage
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTheme
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicReference
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeKnownVoicePlaybackTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private data class Native(val t:Long,val ms:Int,val duration:Int)
    private data class Bars(val t:Long,val ms:Int,val duration:Int,val lit:Int,val bars:Int,
                            val low:Float,val high:Float,val litAlpha:Float,val mutedAlpha:Float)
    private data class Pairing(val native:Native,val bars:Bars,val sliderMs:Int)
    private fun decodeDuration(bytes:ByteArray):Int{
        check(bytes.size>=46)
        val wav=ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
        fun tag(at:Int,value:String)=bytes.copyOfRange(at,at+value.length).toString(Charsets.US_ASCII)==value
        check(tag(0,"RIFF")&&tag(8,"WAVE")&&tag(12,"fmt ")&&tag(36,"data"))
        val dataBytes=wav.getInt(40)
        val rate=wav.getInt(24)
        check(wav.getShort(20).toInt()==1&&wav.getShort(22).toInt()==1&&wav.getShort(34).toInt()==16)
        check(dataBytes==bytes.size-44&&rate==16000&&dataBytes%2==0)
        return (1000L*dataBytes/(rate*2)).toInt()
    }
    private fun fmt(ms:Int)=String.format(java.util.Locale.ROOT,"%d:%02d",(ms/1000)/60,(ms/1000)%60)

    @Test fun uiT1109NativeSignedVoiceKnownDurationTracksActualPlayback(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val item=fixture.getJSONObject("knownVoicePlayback")
        val email=fixture.getJSONObject("emails").getString("teacher")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.teacher@madrasty\\.invalid")))
        val thread=item.getString("thread")
        val message=item.getString("message")
        val media=item.getString("media")
        val title=item.getString("title")
        val playbackRoot="/threads/$thread"
        val store=ViewModelStore()
        val navigation=SchoolNavigation()
        val native=AtomicReference<Native>()
        val painted=AtomicReference<Bars>()
        val stopped=AtomicLong()
        val observer=object:NativeVoicePlaybackObservation{
            override fun playing(atMs:Long,actualMs:Int,durationMs:Int){
                native.set(Native(atMs,actualMs,durationMs))
            }
            override fun canvas(atMs:Long,positionMs:Int,durationMs:Int,played:Int,bars:Int,
                                lowHeight:Float,highHeight:Float,playedAlpha:Float,mutedAlpha:Float){
                painted.set(Bars(atMs,positionMs,durationMs,played,bars,lowHeight,highHeight,playedAlpha,mutedAlpha))
            }
            override fun stopped(atMs:Long){stopped.set(atMs)}
        }
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun tap(node:SemanticsNodeInteraction){
            if(!node.isDisplayed())node.performScrollTo()
            node.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
        }
        fun exact(match:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            return compose.onNode(match)
        }
        fun action(label:String)=hasText(label,substring=false) and hasClickAction() and isEnabled()
        fun readMessages()=runBlocking(Dispatchers.Main.immediate){
            JSONObject(model.schoolRequest("$playbackRoot/messages?limit=30&timeline=true")).getJSONArray("data")
        }
        try{
            compose.setContent{
                CompositionLocalProvider(LocalNativeVoicePlaybackObservation provides observer){
                    InterfaceLanguageProvider("de",{}){
                        SchoolTheme(darkMode=false){Surface{model.session?.let{session->SchoolWorkspace(model,session,navigation)}}}
                    }
                }
            }
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Teacher,actor.persona)
            val baseline=readMessages()
            assertEquals(1,baseline.length())
            val incoming=baseline.getJSONObject(0)
            assertFalse(incoming.getBoolean("own"))
            assertEquals(message,incoming.getString("id"))
            assertEquals(title,incoming.getString("body"))
            val attachment=incoming.getJSONArray("attachments").getJSONObject(0)
            assertEquals(media,attachment.getString("id"))
            assertEquals(8000,attachment.getInt("durationMs"))
            val bytes=runBlocking(Dispatchers.Main.immediate){
                model.schoolPrivateMedia("$playbackRoot/media/$media","audio/wav",1024*1024)
            }
            val hash=MessageDigest.getInstance("SHA-256").digest(bytes).joinToString(""){b->"%02x".format(b.toInt() and 255)}
            assertEquals(item.getString("pcmSha256"),hash)
            assertEquals(attachment.getInt("bytes"),bytes.size)
            val duration=decodeDuration(bytes)
            assertEquals(8000,duration)
            assertEquals(item.getInt("durationMs"),duration)

            tap(exact(action("Kontakt")))
            tap(exact(hasText(title,substring=true) and hasClickAction() and isEnabled()))
            compose.waitUntil(20_000){navigation.page==WorkspacePage.Thread(thread)}
            val bubble=hasAnyAncestor(hasTestTag("chat-bubble-"+message))
            tap(exact(bubble and action("Sprachnachricht öffnen")))
            val seek=exact(hasTestTag("voice-preview-seek"))
            seek.assertIsDisplayed()
            fun sliderMs()=(seek.fetchSemanticsNode().config[SemanticsProperties.ProgressBarRangeInfo].current*duration).roundToInt()
            fun clockPresent(ms:Int):Boolean{
                val text=fmt(ms)+" / "+fmt(duration)
                return compose.onAllNodes(hasText(text,substring=true),useUnmergedTree=true).fetchSemanticsNodes().isNotEmpty()
            }
            fun matchingFrame(frame:Bars,expected:Int=frame.ms):Boolean{
                val expectedLit=ceil(40.0*frame.ms/frame.duration).toInt()
                return frame.duration==duration&&frame.bars==40&&frame.ms==expected&&
                    abs(frame.lit-expectedLit)<=1&&frame.high>frame.low*3f&&frame.low>0&&
                    frame.mutedAlpha in 0.44f..0.46f&&(frame.lit==0||frame.litAlpha>.97f)
            }
            fun awaitRest(notBefore:Long=0):Bars{
                var result:Bars?=null
                compose.waitUntil(4000){
                    val f=painted.get()
                    if(f!=null&&f.t>=notBefore&&matchingFrame(f,0)&&sliderMs()==0&&clockPresent(0))result=f
                    result!=null
                }
                return requireNotNull(result)
            }
            fun observe(label:String,oldNotBefore:Long,min:Int,max:Int):Pairing{
                var result:Pairing?=null
                try{
                    compose.waitUntil(6000){
                        val device=native.get()
                        val frame=painted.get()
                        if(device!=null&&frame!=null){
                            val slide=sliderMs()
                            if(device.t>=oldNotBefore&&device.ms in min..max&&abs(device.duration-duration)<=50&&
                                matchingFrame(frame)&&frame.ms>0&&abs(frame.ms-device.ms)<=200&&
                                abs(slide-frame.ms)<=130&&abs(frame.t-device.t)<=350&&clockPresent(frame.ms)){
                                result=Pairing(device,frame,slide)
                            }
                        }
                        result!=null
                    }
                }catch(problem:Throwable){
                    val device=native.get();val frame=painted.get()
                    android.util.Log.e("MadrastyNativeQA","Native signed voice phase=$label actualMs=${device?.ms} frameMs=${frame?.ms} bars=${frame?.lit}")
                    throw problem
                }
                return requireNotNull(result)
            }
            val before=awaitRest()
            tap(exact(action("Audio abspielen")))
            val first=observe("playing",before.t,750,2500)
            val touch=SystemClock.elapsedRealtime()
            seek.assertIsDisplayed().assertIsEnabled().performTouchInput{click(Offset(width*.66f,height*.5f))}
            val afterSeek=observe("seeked",touch,4600,6100)
            assertTrue(afterSeek.native.ms-first.native.ms>=2000)
            assertTrue(afterSeek.bars.lit>=first.bars.lit+10)
            val progressed=observe("progressed",afterSeek.native.t,afterSeek.native.ms+500,7400)
            assertTrue(progressed.bars.lit>afterSeek.bars.lit)
            val stopTouch=SystemClock.elapsedRealtime()
            tap(exact(action("Audio stoppen")))
            exact(action("Audio abspielen")).assertIsDisplayed()
            assertTrue(stopped.get()>=stopTouch)
            val reset=awaitRest(stopped.get())
            val lastNative=native.get()
            val wait=SystemClock.elapsedRealtime()
            SystemClock.sleep(300)
            assertTrue(SystemClock.elapsedRealtime()-wait>=250)
            exact(action("Audio abspielen")).assertIsDisplayed()
            assertEquals(0,sliderMs())
            assertEquals(lastNative,native.get())
            assertEquals(reset.lit,awaitRest().lit)
            assertEquals(actor,model.session?.actor)
            tap(exact(action("Anhang schließen") and hasAnyAncestor(isDialog())))
            compose.waitUntil(5000){compose.onAllNodesWithTag("voice-preview-seek").fetchSemanticsNodes().isEmpty()}
            val after=readMessages()
            assertEquals(1,after.length())
            assertEquals(incoming.toString(),after.getJSONObject(0).toString())

            fun paired(sample:Pairing)=JSONObject().put("nativeAtMs",sample.native.t-before.t)
                .put("frameAtMs",sample.bars.t-before.t).put("nativeMs",sample.native.ms)
                .put("canvasMs",sample.bars.ms).put("sliderMs",sample.sliderMs).put("lit",sample.bars.lit)
                .put("deviceDurationMs",sample.native.duration)
            val evidence=JSONObject().put("version",1).put("caseId","UI-T11-09").put("scope","signed-recipient-secure-native-playback")
                .put("durationMs",duration).put("fixturePcmSha256",hash)
                .put("phase",JSONArray(listOf(paired(first),paired(afterSeek),paired(progressed))))
                .put("stopAtMs",stopped.get()-before.t).put("resetAtMs",reset.t-before.t)
                .put("zeroBefore",before.lit==0).put("zeroAfterStop",reset.lit==0)
                .put("alphaAndWaveformVerified",true).put("securePixelCapture",false).put("physicalDevice",false)
            context.filesDir.resolve("native-qa-known-voice.json").writeText(evidence.toString())
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
