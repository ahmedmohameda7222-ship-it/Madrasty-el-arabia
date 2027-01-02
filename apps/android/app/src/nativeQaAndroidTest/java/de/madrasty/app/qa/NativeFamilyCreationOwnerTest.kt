package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.net.Uri
import android.os.Environment
import android.os.SystemClock
import android.provider.MediaStore
import android.view.WindowInsets
import android.view.inspector.WindowInspector
import androidx.compose.material3.Surface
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
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.SchoolNavigation
import de.madrasty.app.identity.SchoolWorkspace
import de.madrasty.app.identity.WorkspacePage
import de.madrasty.app.school.classLabel
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTab
import de.madrasty.app.ui.SchoolTheme
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeFamilyCreationOwnerTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext
    private val nav=mutableStateOf(SchoolNavigation())
    private lateinit var fixture:JSONObject
    private lateinit var binding:JSONObject
    private lateinit var store:ViewModelStore
    private lateinit var model:IdentityViewModel
    private fun rows(array:JSONArray)=List(array.length(),array::getJSONObject)
    private fun strings(array:JSONArray)=List(array.length(),array::getString)
    private fun api(path:String):Any=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).get("data")}
    private fun list(path:String)=rows(api(path) as JSONArray)
    private fun obj(path:String)=api(path) as JSONObject
    private fun post(path:String,body:JSONObject):JSONObject=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path,body,"POST",java.util.UUID.randomUUID().toString())).getJSONObject("data")}
    private fun uniqueNumber()="0"+java.util.UUID.randomUUID().toString().filter{it in '0'..'9'}.padEnd(24,'7')
    private fun awaitNumberReady(){compose.waitUntil(25_000){compose.onAllNodes(hasText("Schülernummer verfügbar.",substring=false),useUnmergedTree=true).fetchSemanticsNodes().isNotEmpty()}}

    private fun denied(path:String){try{api(path);fail("Foreign family scope returned")}catch(error:HttpFailure){assertEquals(403,error.status)}}
    private fun signIn(principal:String,persona:Persona){
        val email=fixture.getJSONObject("emails").getString(principal);check(email.matches(Regex("qa-[a-f0-9]{32}\\.[a-z-]+@madrasty\\.invalid")))
        compose.runOnIdle{nav.value=SchoolNavigation();model.signIn(email,fixture.getString("password"))}
        compose.waitUntil(45_000){!model.pending&&model.session!=null};assertNull(model.failure);assertEquals(persona,model.session?.actor?.persona)
    }
    private fun signOut(){compose.runOnIdle{model.signOut(false)};compose.waitUntil(45_000){!model.pending&&model.session==null};assertNull(model.failure)}
    private fun text(label:String)=hasText(label,substring=false)
    private fun action(label:String)=text(label) and hasClickAction()
    private fun displayed(node:SemanticsNodeInteraction):SemanticsNodeInteraction{if(!node.isDisplayed())node.performScrollTo();return node.assertIsDisplayed()}
    private fun one(match:SemanticsMatcher):SemanticsNodeInteraction{compose.waitUntil(25_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1};return compose.onNode(match)}
    private fun touch(node:SemanticsNodeInteraction){displayed(node).assertIsEnabled().performTouchInput{click()}}
    private fun touch(match:SemanticsMatcher)=touch(one(match and hasClickAction()))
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
    private fun names(values:List<String>){
        val matcher=text("Name") and hasSetTextAction();compose.waitUntil(25_000){compose.onAllNodes(matcher).fetchSemanticsNodes().size==values.size}
        for((i,value) in values.withIndex()){val node=displayed(compose.onAllNodes(matcher)[i]);node.assertIsEnabled().performTextReplacement(value);node.assertTextContains(value)}
    }
    private fun choice(label:String,option:String,firstRemaining:Int=1){
        val match=action(label);compose.waitUntil(25_000){compose.onAllNodes(match).fetchSemanticsNodes().size==firstRemaining}
        touch(compose.onAllNodes(match)[0]);touch(action(option) and hasAnyAncestor(isPopup()))
    }
    private fun scopeChoice(label:String,option:String,already:Boolean=false){
        touch(action(label));val match=text(isolate(option)) and hasClickAction() and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)
        val row=displayed(one(match));if(already)row.assertIsSelected()else row.assertIsNotSelected();touch(row)
        compose.waitUntil(25_000){compose.onAllNodes(match).fetchSemanticsNodes().isEmpty()}
    }
    private fun capture(stage:String){
        stableIme();compose.waitForIdle();instrumentation.waitForIdleSync();val pixels=captureStableAppOwnedRaster(instrumentation,context.packageName,stage)
        val resolver=context.contentResolver;val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{put(MediaStore.MediaColumns.DISPLAY_NAME,"native-owner-w03-$stage.png");put(MediaStore.MediaColumns.MIME_TYPE,"image/png");put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa");put(MediaStore.MediaColumns.IS_PENDING,1)}))
        try{requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(pixels.compress(Bitmap.CompressFormat.PNG,100,it))};resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)}finally{pixels.recycle()}
    }
    @Test fun w03NativeFamilyCreateConfirmedReceipt(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN);assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText());binding=fixture.getJSONObject("familyCreation");store=ViewModelStore()
        instrumentation.runOnMainSync{model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]}
        compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Surface{model.session?.let{SchoolWorkspace(model,it,nav.value)}}}}}
        val createdIds=mutableListOf<String>();var phase="open-students"
        fun families(name:String)=list("/school/families?limit=100&query="+Uri.encode(name)).filter{it.getString("displayName")==name}
        try{
            signIn("admin",Persona.Admin);val actor=requireNotNull(model.session).actor
            val classId=binding.getString("classId");val yearId=binding.getString("yearId");val yearLabel=binding.getString("yearLabel")
            val classroom=list("/school/classes?yearId=$yearId&limit=100").single{it.getString("id")==classId};val label=classLabel(classroom,"de")
            touch(action("Schüler") and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected));compose.waitUntil(25_000){nav.value.tab==SchoolTab.Students&&nav.value.page==WorkspacePage.Tabs}
            var previousOfficial:String?=null
            for((index,draft) in rows(binding.getJSONArray("scenarios")).withIndex()){
                val familyName=draft.getString("family");val adults=strings(draft.getJSONArray("adults"));val children=strings(draft.getJSONArray("children"));assertEquals(0,families(familyName).size)
                phase="wizard-$index-identities";touch(action("Schüler hinzufügen"));touch(action(isolate("Neue Familie hinzufügen")))
                displayed(one(text("Familie und Personen · 1 / 2")))
                if(adults.size==2)touch(action("+ Sorgeberechtigte Person"))
                // Set the first child class before adding a second identical selector.
                names(listOf(familyName)+adults+children.take(1));stableIme()
                val selectedYear="Schuljahr · $yearLabel"
                if(compose.onAllNodes(text(selectedYear)).fetchSemanticsNodes().isEmpty())scopeChoice("Schuljahr · Ohne Zuordnung",yearLabel)
                scopeChoice(selectedYear,yearLabel,true);scopeChoice("Klasse · Ohne Klasse",label)
                if(children.size==2){touch(action("+ Kind"));names(listOf(familyName)+adults+children)}
                compose.onAllNodesWithText("Vorhandene Person wählen",substring=false).assertCountEquals(0)
                compose.onAllNodesWithText("Vorhandenes Kind wählen",substring=false).assertCountEquals(0)
                var official=uniqueNumber()
                val numberField=hasTestTag("family-student-number-0") and hasSetTextAction()
                val nationality=hasSetTextAction() and text("Staatsangehörigkeit")
                displayed(compose.onAllNodes(nationality)[0]).performTextReplacement("Ägyptisch")
                previousOfficial?.let{taken->
                    displayed(one(numberField)).performTextReplacement(taken)
                    compose.waitUntil(25_000){compose.onAllNodesWithText("Diese Schülernummer ist bereits vergeben",substring=false,useUnmergedTree=true).fetchSemanticsNodes().isNotEmpty()}
                    displayed(one(text("Weiter"))).assertIsNotEnabled()
                }
                displayed(one(numberField)).performTextReplacement(official);awaitNumberReady()
                if(children.size==2){
                    val second=hasTestTag("family-student-number-1") and hasSetTextAction()
                    val same=("00"+official.trimStart('0')).map{c->'٠'+(c-'0')}.joinToString("")
                    displayed(one(second)).performTextReplacement(same)
                    compose.waitUntil(25_000){compose.onAllNodesWithText("Diese Schülernummer ist bereits vergeben",substring=false,useUnmergedTree=true).fetchSemanticsNodes().size>=2}
                    displayed(one(text("Weiter"))).assertIsNotEnabled()
                    displayed(one(second)).performTextReplacement("")
                    awaitNumberReady() // sibling intentionally receives a server-generated number
                }
                stableIme();touch(action("Weiter"));displayed(one(text("Zuordnung und Prüfung · 2 / 2")))
                phase="wizard-$index-links"
                var remaining=adults.size*children.size
                for(i in children.indices)for(j in adults.indices){
                    val isPending=j==1&&i==0
                    choice("Verknüpfung · Nicht neu verknüpfen",if(isPending)"Prüfung ausstehend" else "Bestätigt",remaining--)
                    choice("Beziehung · Nicht angegeben",if(j==0)"Mutter" else "Vater")
                }
                val payer=action("Zahlungspflichtige Person · Später festlegen");compose.onAllNodes(payer).assertCountEquals(children.size)
                assertEquals(0,families(familyName).size)
                val save=hasTestTag("native-family-wizard-save");displayed(one(save)).assertIsNotEnabled()
                val consent=hasTestTag("native-family-confirm-review") and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Checkbox)
                displayed(one(consent)).assertIsOff();touch(consent);one(consent).assertIsOn();displayed(one(save)).assertIsEnabled()
                if(index==0){
                    // Another authorized synthetic write claims the number after preflight but before Save.
                    phase="concurrent-number-conflict"
                    post("/school/students",JSONObject().put("displayName","QA concurrent number owner "+java.util.UUID.randomUUID()).put("officialNumber",official))
                    touch(save)
                    displayed(one(text("Familie und Personen · 1 / 2")))
                    assertEquals(0,families(familyName).size)
                    displayed(one(numberField)).assertTextContains(official)
                    compose.waitUntil(25_000){compose.onAllNodesWithText("Diese Schülernummer ist bereits vergeben",substring=false,useUnmergedTree=true).fetchSemanticsNodes().isNotEmpty()}
                    official=uniqueNumber();displayed(one(numberField)).performTextReplacement(official);awaitNumberReady()
                    stableIme();touch(action("Weiter"));displayed(one(text("Zuordnung und Prüfung · 2 / 2")))
                    assertEquals(children.size*adults.size,compose.onAllNodes(hasText("Verknüpfung · Bestätigt",substring=false) or hasText("Verknüpfung · Prüfung ausstehend",substring=false)).fetchSemanticsNodes().size)
                    displayed(one(save)).assertIsNotEnabled();touch(consent);displayed(one(save)).assertIsEnabled()
                }
                phase="wizard-$index-submit";touch(save)
                displayed(one(hasTestTag("native-family-creation-receipt")))
                displayed(one(hasText(familyName,substring=true) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)))
                compose.onAllNodes(save).assertCountEquals(0)
                touch(action("Registrierungsdetails"))
                val familyList=families(familyName);assertEquals(1,familyList.size);val familyId=familyList.single().getString("id");assertFalse(familyId in createdIds);createdIds.add(familyId)
                val detail=obj("/school/families/$familyId");assertEquals(adults.size,detail.getInt("guardianCount"));assertEquals(children.size,detail.getInt("childCount"))
                val guardianRows=rows(detail.getJSONArray("guardians"));val actualChildren=rows(detail.getJSONArray("children"));val links=rows(detail.getJSONArray("links"))
                assertEquals(adults.toSet(),guardianRows.map{it.getString("displayName")}.toSet());assertEquals(children.toSet(),actualChildren.map{it.getString("displayName")}.toSet())
                phase="wizard-$index-receipt-authority"
                val receiptLabels=mutableListOf<String>()
                for((i,name) in children.withIndex()){
                    val child=actualChildren.single{it.getString("displayName")==name};val id=child.getString("id");val approved=draft.getJSONArray("approved").getInt(i);val pending=draft.getJSONArray("pending").getInt(i)
                    val childLinks=links.filter{it.getString("studentId")==id};assertEquals(approved,childLinks.count{it.getString("state")=="approved"});assertEquals(pending,childLinks.count{it.getString("state")=="pending"})
                    for((j,adult) in adults.withIndex()){
                        val guardian=guardianRows.single{it.getString("displayName")==adult};assertFalse(guardian.getBoolean("linkedAccount"));val link=childLinks.single{it.getString("guardianId")==guardian.getString("id")}
                        assertEquals(if(j==1&&i==0)"pending" else "approved",link.getString("state"));assertEquals(if(j==0)"mother" else "father",link.getString("relationship"));assertEquals(0,list("/school/guardians/${guardian.getString("id")}/invitations").size)
                    }
                    val placed=draft.getJSONArray("placed").getBoolean(i);assertEquals(if(placed)listOf(classId)else emptyList<String>(),list("/school/students/$id/enrollments").map{it.getString("classId")})
                    val payerRecord=obj("/finance/children/$id/payer");assertEquals(0,payerRecord.getJSONArray("designations").length());assertEquals(childLinks.filter{it.getString("state")=="approved"}.map{it.getString("guardianId")}.toSet(),rows(payerRecord.getJSONArray("choices")).map{it.getString("id")}.toSet());assertEquals(0,list("/finance/invoices?studentId=$id&limit=100").size)
                    assertTrue(child.getString("studentNumber").matches(Regex("MA-[0-9]{6,}")))
                    val childDetail=obj("/school/students/$id")
                    if(i==0){assertEquals(official,child.getString("officialNumber"));assertEquals("Ägyptisch",childDetail.getString("nationality"))}
                    else assertTrue(child.optString("officialNumber").isBlank()||child.isNull("officialNumber"))
                    val counts="Profil angelegt · Bestätigte Verknüpfungen: $approved · Ausstehend: $pending"
                    val inReceipt=hasAnyAncestor(hasTestTag("admission-receipt-child-$id"))
                    displayed(one(text(isolate(name)) and inReceipt));displayed(one(text(isolate(if(i==0)official else child.getString("studentNumber"))) and inReceipt));displayed(one(text(counts) and inReceipt))
                    if(placed)displayed(one(hasText(binding.getString("className"),substring=true) and inReceipt))else displayed(one(text("Keine neue Einschreibung bei dieser Registrierung") and inReceipt))
                    receiptLabels.add(isolate(name));receiptLabels.add(counts)
                }
                val receiptMatch=receiptLabels.map(::text).reduce{left,right->left or right} and hasAnyAncestor(hasTestTag("native-family-registration-details"))
                val order=compose.onAllNodes(receiptMatch).fetchSemanticsNodes().map{n->n.config[SemanticsProperties.Text].map{it.text}.single{it in receiptLabels}}
                assertEquals(receiptLabels,order)
                compose.onAllNodes(text("Kein Zahler in dieser Registrierung festgelegt")).assertCountEquals(children.size)
                compose.onAllNodes(text("Keine Einladung gesendet und keine Gebühren ausgestellt.")).assertCountEquals(1)
                capture("receipt-$index")
                assertEquals(1,families(familyName).size);assertEquals(detail.toString(),obj("/school/families/$familyId").toString());assertEquals(actor,model.session?.actor)
                previousOfficial=official
                if(index==0){
                    phase="existing-family-new-child-number"
                    touch(action("Registrierungsdetails"));touch(action("+ Kind hinzufügen"))
                    val extraName="QA sibling "+java.util.UUID.randomUUID().toString().take(8)
                    val extraNumber=uniqueNumber()
                    displayed(one(hasSetTextAction() and text("Name"))).performTextReplacement(extraName)
                    displayed(one(hasSetTextAction() and text("Staatsangehörigkeit"))).performTextReplacement("Deutsch")
                    val extraField=hasTestTag("existing-family-new-student-number") and hasSetTextAction()
                    displayed(one(extraField)).performTextReplacement(official)
                    choice("Zugang · Kein Zugang","Bestätigt",adults.size);choice("Beziehung · Keine Angabe","Mutter")
                    compose.waitUntil(25_000){compose.onAllNodesWithText("Diese Schülernummer ist bereits vergeben",substring=false,useUnmergedTree=true).fetchSemanticsNodes().isNotEmpty()}
                    displayed(one(text("Speichern"))).assertIsNotEnabled()
                    displayed(one(extraField)).performTextReplacement(extraNumber);awaitNumberReady();stableIme();touch(action("Speichern"))
                    displayed(one(hasText(extraName,substring=true) and hasClickAction()))
                    val after=obj("/school/families/$familyId")
                    assertEquals(children.size+1,after.getInt("childCount"))
                    val added=rows(after.getJSONArray("children")).single{it.getString("displayName")==extraName}
                    assertEquals(extraNumber,added.getString("officialNumber"));assertEquals("Deutsch",obj("/school/students/"+added.getString("id")).getString("nationality"))
                    assertEquals(0,list("/finance/invoices?studentId="+added.getString("id")+"&limit=100").size)
                }
                touch(action("Zurück"));displayed(one(action("Schüler hinzufügen")))
            }
            phase="foreign-authority";signOut();signIn("teacher",Persona.Teacher);for(id in createdIds)denied("/school/families/$id")
            signOut();signIn("guardian-other",Persona.Guardian);for(id in createdIds)denied("/school/families/$id")
        }catch(error:Throwable){android.util.Log.e("MadrastyNativeQA","W03 family creation stage=$phase");throw error}
        finally{if(model.session!=null)signOut();instrumentation.runOnMainSync{store.clear()}}
    }
}
