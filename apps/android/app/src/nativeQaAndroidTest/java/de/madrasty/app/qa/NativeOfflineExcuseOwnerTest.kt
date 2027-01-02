package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.os.SystemClock
import android.provider.MediaStore
import android.view.WindowInsets
import android.view.inspector.WindowInspector
import androidx.compose.material3.Surface
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityScreen
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTheme
import de.madrasty.app.ui.isolate
import java.util.UUID
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

/** Cold ViewModel/repository reconstruction uses the actual encrypted session
 * and actual restricted TLS transport. No injected UI state or OS/physical
 * process-death claim. The production IdentityScreen selects offline scope. */
class NativeOfflineExcuseOwnerTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext
    private val modelRef=mutableStateOf<IdentityViewModel?>(null)
    private val model get()=requireNotNull(modelRef.value)
    private lateinit var store:ViewModelStore
    private lateinit var fixture:JSONObject
    private lateinit var binding:JSONObject
    private val marker get()=context.filesDir.resolve("native-qa-w12-excuse-offline")
    private fun replaceModel(){
        instrumentation.runOnMainSync{
            if(::store.isInitialized)store.clear();store=ViewModelStore()
            modelRef.value=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        compose.waitUntil(45_000){!model.pending}
    }
    private fun signIn(principal:String,persona:Persona){
        val email=fixture.getJSONObject("emails").getString(principal);check(email.matches(Regex("qa-[a-f0-9]{32}\\.[a-z-]+@madrasty\\.invalid")))
        compose.runOnIdle{model.signIn(email,fixture.getString("password"))}
        compose.waitUntil(45_000){!model.pending&&model.session?.actor?.persona==persona};assertNull(model.failure);assertFalse(requireNotNull(model.session).offlineOnly)
    }
    private fun signOut(){compose.runOnIdle{model.signOut(false)};compose.waitUntil(45_000){!model.pending&&model.session==null};assertNull(model.failure)}
    private fun api(path:String,body:JSONObject?=null,method:String=if(body==null)"GET" else "POST"):Any=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path,body,method,if(method=="GET")null else UUID.randomUUID().toString())).get("data")}
    private fun obj(path:String,body:JSONObject?=null,method:String=if(body==null)"GET" else "POST")=api(path,body,method) as JSONObject
    private fun rows(array:JSONArray)=List(array.length(),array::getJSONObject)
    private fun list(path:String)=rows(api(path) as JSONArray)
    private fun denied(path:String){try{api(path);fail("Foreign child excuse/history returned")}catch(error:HttpFailure){assertTrue(error.status in setOf(403,404))}}
    private fun text(label:String)=hasText(label,substring=false)
    private fun button(label:String)=text(label) and hasClickAction()
    private fun shown(match:SemanticsMatcher):SemanticsNodeInteraction{
        compose.waitUntil(25_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
        val node=compose.onNode(match);if(!node.isDisplayed())node.performScrollTo();return node.assertIsDisplayed()
    }
    private fun touch(match:SemanticsMatcher){shown(match and hasClickAction()).assertIsEnabled().performTouchInput{click()}}
    private fun heading(name:String)=text(isolate(name)) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)
    private fun field()=shown(text("Grund der Abwesenheit") and hasSetTextAction()).assertIsEnabled()
    private fun noteField():SemanticsNodeInteraction{
        val field=text("Zusätzliche Anmerkungen (optional)") and hasSetTextAction()
        val details=button("Anmerkungen oder Anhang hinzufügen (optional)")
        if(compose.onAllNodes(field).fetchSemanticsNodes().isEmpty()&&compose.onAllNodes(details).fetchSemanticsNodes().size==1)touch(details)
        return shown(field).assertIsEnabled()
    }
    private fun stableIme(){
        var hiddenAt:Long?=null
        compose.waitUntil(15_000){var ready=false;instrumentation.runOnMainSync{
            val focused=WindowInspector.getGlobalWindowViews().filter{it.hasWindowFocus()&&it.rootWindowInsets!=null}
            val ime=WindowInsets.Type.ime();val visible=focused.filter{it.rootWindowInsets?.isVisible(ime)==true}
            visible.forEach{it.windowInsetsController?.hide(ime)}
            val now=SystemClock.elapsedRealtime();if(focused.isEmpty()||visible.isNotEmpty())hiddenAt=null else if(hiddenAt==null)hiddenAt=now
            ready=hiddenAt?.let{now-it>=450}==true
        };ready}
    }
    private fun capture(stage:String){
        stableIme();compose.waitForIdle();instrumentation.waitForIdleSync();val pixels=captureStableAppOwnedRaster(instrumentation,context.packageName,stage)
        val resolver=context.contentResolver;val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{put(MediaStore.MediaColumns.DISPLAY_NAME,"native-owner-w12-$stage.png");put(MediaStore.MediaColumns.MIME_TYPE,"image/png");put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa");put(MediaStore.MediaColumns.IS_PENDING,1)}))
        try{requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(pixels.compress(Bitmap.CompressFormat.PNG,100,it))};resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)}finally{pixels.recycle()}
    }
    @Test fun w12NativeOfflineTwoChildExcuseAndApproval(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN);assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"));assertFalse(marker.exists())
        fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText());binding=fixture.getJSONObject("offlineExcuse")
        val a=binding.getString("childId");val b=binding.getString("siblingId");val aName=binding.getString("childName");val bName=binding.getString("siblingName");val day=binding.getString("day")
        val reason=binding.getString("reason");val revised=binding.getString("revisedReason");val note="QA W12 note Ahmad";val revisedNote="QA W12 note Ahmad offline";val classId=binding.getString("classId");val sheetId=binding.getString("sheetId")
        val sheetPath="/attendance/classes/$classId/days/$day";val send=button("Entschuldigung an die Schule senden");val unsent="Entschuldigung nicht gesendet"
        fun slot(child:String)="excuse/$child/$day"
        fun draft(child:String)=runBlocking{model.readAttendanceDraft(slot(child))}
        fun expectCached(child:String,expected:String,expectedNote:String=""){
            compose.waitUntil(25_000){draft(child)?.let{it.getJSONObject("child").getString("id")==child&&it.getString("schoolDate")==day&&it.getString("reason")==expected&&it.optString("note","")==expectedNote&&it.optJSONObject("inFlight")==null}==true}
        }
        fun receipts(child:String)=rows(obj("/children/$child/attendance/excuses?date=$day").getJSONArray("receipts"))
        fun exactReason(value:String){assertEquals(value,field().fetchSemanticsNode().config[SemanticsProperties.EditableText].text)}
        fun exactNote(value:String){assertEquals(value,noteField().fetchSemanticsNode().config[SemanticsProperties.EditableText].text)}
        fun chooseChild(name:String,other:String){
            compose.waitUntil(25_000){compose.onAllNodes(heading(name) or heading(other)).fetchSemanticsNodes().size==1}
            if(compose.onAllNodes(heading(name)).fetchSemanticsNodes().isEmpty()){
                touch(hasClickAction() and hasText(other,substring=true))
                touch(hasText(name,substring=true) and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.RadioButton))
            }
            shown(heading(name))
        }
        fun childrenTab(){touch(button("Kinder") and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected))}
        fun enterExcuse(name:String,other:String){chooseChild(name,other);touch(button("Abwesenheit entschuldigen"));shown(heading(name));field()}
        fun offlineChild(name:String){touch(hasClickAction() and text(isolate(name)));shown(heading(name));shown(text("Entschuldigung auf diesem Gerät"));shown(text(unsent));compose.onAllNodes(send).assertCountEquals(0)}
        var phase="online-authorized-drafts"
        val syntheticSummary=mutableStateOf<JSONObject?>(null)
        try{
            // Real IdentityScreen owns navigation and session restoration.
            instrumentation.runOnMainSync{store=ViewModelStore();modelRef.value=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]}
            compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(false){Surface{val sample=syntheticSummary.value;if(sample!=null)de.madrasty.app.attendance.FamilyAttendanceSummary(sample,"",true,{}) else modelRef.value?.let{owner->key(owner){IdentityScreen(owner,null){}}}}}}}
            compose.waitUntil(45_000){!model.pending};assertNull(model.session);signIn("guardian-ar",Persona.Guardian);val guardian=requireNotNull(model.session).actor
            assertEquals(setOf(a,b),list("/me/children?limit=100").map{it.getString("id")}.toSet());assertEquals(0,receipts(a).size);assertEquals(0,receipts(b).size)
            childrenTab();enterExcuse(bName,aName);exactReason("");expectCached(b,"");shown(send).assertIsNotEnabled();touch(button("Zurück"));
            enterExcuse(aName,bName);field().performTextReplacement(reason);noteField().performTextReplacement(note);exactReason(reason);exactNote(note);expectCached(a,reason,note);expectCached(b,"");compose.onAllNodes(text(unsent)).assertCountEquals(0);stableIme()
            assertTrue(marker.createNewFile());phase="cold-restore-real-transport-outage"
            replaceModel();compose.waitUntil(45_000){model.session?.offlineOnly==true};assertEquals(guardian,model.session?.actor)
            shown(text("Entwürfe für Entschuldigungen"));compose.onAllNodes(hasTestTag("workspace-account-menu")).assertCountEquals(0)
            offlineChild(aName);exactReason(reason);exactNote(note);field().performTextReplacement(revised);noteField().performTextReplacement(revisedNote);stableIme();shown(text("Auf diesem Gerät gespeichert, noch nicht an die Schule gesendet."));expectCached(a,revised,revisedNote);capture("offline-a-saved")
            touch(button("Zurück"));offlineChild(bName);exactReason("");exactNote("");expectCached(b,"");capture("offline-b-blank")
            touch(button("Zurück"));offlineChild(aName);exactReason(revised);exactNote(revisedNote);expectCached(a,revised,revisedNote);expectCached(b,"");assertTrue(requireNotNull(model.session).offlineOnly)
            phase="reconnect-selected-child";assertTrue(marker.delete());touch(button("Verbindung wiederherstellen"));compose.waitUntil(45_000){model.session?.offlineOnly==false};assertEquals(guardian,model.session?.actor)
            shown(heading(aName));exactReason(revised);exactNote(revisedNote);shown(send).assertIsEnabled();assertEquals(0,receipts(a).size);assertEquals(0,receipts(b).size)
            phase="one-real-send";touch(send);shown(text("Entschuldigung eingegangen"));compose.onAllNodes(send).assertCountEquals(0)
            val submitted=receipts(a).single();assertEquals(a,submitted.getString("studentId"));assertEquals(day,submitted.getString("schoolDate"));assertEquals(revised,submitted.getString("reason"));assertEquals(revisedNote,submitted.getString("note"));assertEquals("pending",submitted.getString("state"));assertEquals(0,receipts(b).size)
            expectCached(a,"");expectCached(b,"");capture("one-confirmed-receipt")
            phase="teacher-signed-approval";signOut();signIn("teacher",Persona.Teacher)
            var sheet=obj(sheetPath);assertEquals(sheetId,sheet.getString("id"));val initial=rows(sheet.getJSONArray("rows"));val excused=initial.single{it.getString("studentId")==a};assertEquals("absent_excused",excused.getString("status"));assertEquals(revisedNote,obj("/attendance/rows/"+excused.getString("id")+"?detail=private").getString("excuseNote"));assertTrue(obj("/attendance/rows/"+excused.getString("id")).isNull("excuseNote"))
            val sibling=initial.single{it.getString("studentId")==b}
            val change=obj("/attendance/sheets/$sheetId/rows",JSONObject().put("edits",JSONArray().put(JSONObject().put("rowId",sibling.getString("id")).put("revision",sibling.getInt("revision")).put("status","present"))),"PATCH")
            assertEquals(0,change.getJSONArray("conflicts").length());assertEquals(0,change.getJSONArray("skippedLocked").length())
            assertEquals(sibling.getString("id"),rows(change.getJSONArray("applied")).single().getString("id"))
            sheet=obj(sheetPath);val expected=JSONArray(rows(sheet.getJSONArray("rows")).map{JSONObject().put("rowId",it.getString("id")).put("revision",it.getInt("revision"))})
            val approved=obj("/attendance/sheets/$sheetId/approve",JSONObject().put("approvalRevision",sheet.getInt("approvalRevision")).put("expectedRows",expected));assertEquals("approved",approved.getString("state"));assertEquals(1,approved.getJSONObject("counts").getInt("present"));assertEquals(1,approved.getJSONObject("counts").getInt("absent_excused"))
            phase="guardian-approved-readback";signOut();signIn("guardian-ar",Persona.Guardian)
            val history="/children/$a/attendance?from=$day&to=$day";val siblingHistory="/children/$b/attendance?from=$day&to=$day"
            val record=rows(obj(history).getJSONArray("entries")).single();assertEquals(a,record.getString("studentId"));assertEquals(day,record.getString("schoolDate"));assertEquals("absent_excused",record.getString("status"))
            val otherRecord=rows(obj(siblingHistory).getJSONArray("entries")).single();assertEquals(b,otherRecord.getString("studentId"));assertEquals("present",otherRecord.getString("status"))
            assertEquals(submitted.getString("id"),receipts(a).single().getString("id"));assertEquals(0,receipts(b).size)
            assertEquals(0.0,requireNotNull(de.madrasty.app.attendance.familyAttendanceFraction(listOf(0,0,1,0))),0.0)
            assertEquals(0.5,requireNotNull(de.madrasty.app.attendance.familyAttendanceFraction(listOf(1,0,1,0))),0.0)
            assertEquals(1.0,requireNotNull(de.madrasty.app.attendance.familyAttendanceFraction(listOf(1,0,0,0))),0.0)
            assertNull(de.madrasty.app.attendance.familyAttendanceFraction(listOf(0,0,0,0)))
            childrenTab();chooseChild(aName,bName);touch(button("Anwesenheitsverlauf"));shown(text("Entschuldigt abwesend"));shown(text(java.text.NumberFormat.getPercentInstance(java.util.Locale.GERMAN).format(0.0)));capture("approved-history")
            touch(button("Zurück"));childrenTab();chooseChild(bName,aName);touch(button("Anwesenheitsverlauf"));shown(text(java.text.NumberFormat.getPercentInstance(java.util.Locale.GERMAN).format(1.0)));capture("approved-sibling-history")
            signOut();signIn("guardian-other",Persona.Guardian);denied("/children/$a/attendance/excuses?date=$day");denied(history);signOut()
            phase="rendered-attendance-fraction-boundaries"
            val formats=java.text.NumberFormat.getPercentInstance(java.util.Locale.GERMAN)
            for((captureKey,counts) in listOf("zero" to listOf(0,0,1,0),"half" to listOf(1,0,1,0),"full" to listOf(1,0,0,0),"empty" to listOf(0,0,0,0))){
                val sample=JSONObject();listOf("present","late","absent_excused","absent_unexcused").zip(counts).forEach{(key,value)->sample.put(key,value)}
                compose.runOnIdle{syntheticSummary.value=sample}
                val fraction=de.madrasty.app.attendance.familyAttendanceFraction(counts)
                shown(text(fraction?.let{formats.format(it)}?:"Keine anrechenbaren Tage"))
                capture("attendance-fraction-"+captureKey)
            }
        }catch(error:Throwable){android.util.Log.e("MadrastyNativeQA","W12 offline excuse stage=$phase");throw error}
        finally{marker.delete();if(model.session!=null)signOut();instrumentation.runOnMainSync{store.clear()}}
    }
}
