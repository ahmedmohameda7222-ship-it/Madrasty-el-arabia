package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.material3.Surface
import androidx.compose.runtime.mutableStateOf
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
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTab
import de.madrasty.app.ui.SchoolTheme
import de.madrasty.app.ui.isolate
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

/** Synthetic-only signed acceptance; actual Compose controls and provider. */
class NativeCommsOwnerTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext
    private val nav=mutableStateOf(SchoolNavigation())
    private val language=mutableStateOf("de")
    private lateinit var fixture:JSONObject
    private lateinit var binding:JSONObject
    private lateinit var store:ViewModelStore
    private lateinit var model:IdentityViewModel
    private fun init(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN);assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText());binding=fixture.getJSONObject("contactAudience");store=ViewModelStore()
        instrumentation.runOnMainSync{model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]}
        compose.setContent{InterfaceLanguageProvider(language.value,{}){SchoolTheme(darkMode=false){Surface{model.session?.let{SchoolWorkspace(model,it,nav.value)}}}}}
    }
    private fun signIn(principal:String,persona:Persona){
        val email=fixture.getJSONObject("emails").getString(principal);check(email.matches(Regex("qa-[a-f0-9]{32}\\.[a-z-]+@madrasty\\.invalid")))
        compose.runOnIdle{nav.value=SchoolNavigation();model.signIn(email,fixture.getString("password"))}
        compose.waitUntil(45_000){!model.pending&&model.session!=null};assertNull(model.failure);assertEquals(persona,model.session?.actor?.persona)
    }
    private fun signOut(){compose.runOnIdle{model.signOut(false)};compose.waitUntil(45_000){!model.pending&&model.session==null};assertNull(model.failure)}
    private fun cleanup(){if(::model.isInitialized&&model.session!=null)signOut();if(::store.isInitialized)instrumentation.runOnMainSync{store.clear()}}
    private fun api(path:String):Any=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).get("data")}
    private fun obj(path:String)=api(path) as JSONObject
    private fun list(path:String)=(api(path) as JSONArray).let{a->List(a.length(),a::getJSONObject)}
    private fun denied(path:String){try{api(path);fail("Foreign scope returned content")}catch(error:HttpFailure){assertEquals(404,error.status)}}
    private fun text(label:String)=hasText(label,substring=false)
    private fun button(label:String)=text(label) and hasClickAction()
    private fun shown(match:SemanticsMatcher):SemanticsNodeInteraction{
        compose.waitUntil(25_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
        val node=compose.onNode(match);if(!node.isDisplayed())node.performScrollTo();return node.assertIsDisplayed()
    }
    private fun touch(match:SemanticsMatcher){shown(match and hasClickAction()).assertIsEnabled().performTouchInput{click()}}
    private fun fill(match:SemanticsMatcher,value:String){shown(match and hasSetTextAction()).assertIsEnabled().performTextReplacement(value)}
    private fun tab(label:String)=button(label) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)
    private fun screenshot(stage:String){
        compose.waitForIdle();instrumentation.waitForIdleSync();val pixels=captureStableAppOwnedRaster(instrumentation,context.packageName,stage)
        val resolver=context.contentResolver;val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{put(MediaStore.MediaColumns.DISPLAY_NAME,"native-owner-$stage.png");put(MediaStore.MediaColumns.MIME_TYPE,"image/png");put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa");put(MediaStore.MediaColumns.IS_PENDING,1)}))
        try{requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(pixels.compress(Bitmap.CompressFormat.PNG,100,it))};resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)}finally{pixels.recycle()}
    }
    @Test fun w21NativeFirstContactFromConfirmedEmpty(){
        init();var stage="empty"
        try{
            signIn("guardian-de",Persona.Guardian);val actor=requireNotNull(model.session).actor
            val target=binding.getJSONObject("target");val excluded=binding.getJSONObject("denied");val targetName=target.getString("displayName");val message=binding.getString("message")
            val inbox="/threads?limit=100&archived=false"
            assertEquals(0,list(inbox).size);denied("/directory/${excluded.getString("id")}")
            val contacts=list("/directory?view=mine&limit=100");assertTrue(contacts.any{it.getString("id")==target.getString("id")});assertFalse(contacts.any{it.getString("id")==excluded.getString("id")})
            val start=button("Unterhaltung beginnen");touch(tab("Kontakt"));shown(start);shown(text("Noch keine Unterhaltungen."));compose.onAllNodesWithContentDescription("Neue Nachricht").assertCountEquals(0);screenshot("w21-empty")
            compose.runOnIdle{language.value="ar"};shown(button("ابدأ محادثة"));shown(text("لا توجد محادثات بعد."));compose.onAllNodesWithContentDescription("رسالة جديدة").assertCountEquals(0);screenshot("w21-empty-ar")
            compose.runOnIdle{language.value="de"};shown(start)
            touch(start);compose.waitUntil(25_000){nav.value.page==WorkspacePage.Directory}
            stage="direct-first-contact"
            val row=hasClickAction() and hasText(targetName,substring=true) and hasText(binding.getString("appleName"),substring=true)
            shown(row).assertIsEnabled();compose.onAllNodes(hasText(excluded.getString("displayName"),substring=true)).assertCountEquals(0)
            touch(row);shown(hasText(targetName,substring=true) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading));shown(hasText("1 Empfänger · Private Unterhaltung",substring=true));shown(hasText("Antworten nach bestätigter Berechtigung",substring=true));assertEquals(0,list(inbox).size)
            fill(hasTestTag("chat-input"),message);touch(hasTestTag("chat-send-action"));compose.waitUntil(25_000){nav.value.page is WorkspacePage.Thread}
            val thread=(nav.value.page as WorkspacePage.Thread).id;val path="/threads/$thread/messages?limit=30"
            val read=list(path);assertEquals(1,read.size);val sent=read.single();assertEquals(message,sent.getString("body"));val messageId=sent.getString("id")
            val detail=obj("/threads/$thread");assertEquals("direct",detail.getString("kind"));assertTrue(detail.getBoolean("canReply"));assertEquals(targetName,detail.getJSONObject("contact").getString("displayName"))
            // The actual tagged timeline Row is deliberately non-merging; the
            // body supplies its own isolated accessible text on a descendant.
            val bubble=hasTestTag("chat-bubble-$messageId")
            shown(bubble).assertIsEnabled()
            val exactBody=hasAnyAncestor(bubble) and text(isolate(message))
            compose.waitUntil(25_000){compose.onAllNodes(exactBody,useUnmergedTree=true).fetchSemanticsNodes().size==1}
            val body=compose.onNode(exactBody,useUnmergedTree=true)
            if(!body.isDisplayed())body.performScrollTo()
            body.assertIsDisplayed().assertIsEnabled();shown(bubble).assertIsDisplayed()
            assertEquals(actor,model.session?.actor);screenshot("w21-first-sent")
            assertEquals(listOf(thread),list(inbox).map{it.getString("id")})
            stage="recipient-private-authority";signOut();signIn("teacher",Persona.Teacher);val received=list(path).single();assertEquals(messageId,received.getString("id"));assertEquals(message,received.getString("body"))
            signOut();signIn("guardian-other",Persona.Guardian);denied(path);denied("/threads/$thread")
        }catch(error:Throwable){android.util.Log.e("MadrastyNativeQA","W21 first contact stage=$stage");throw error}finally{cleanup()}
    }
    @Test fun w22NativeExactClassPublicationAndReceipt(){
        init();var stage="preview"
        try{
            signIn("admin",Persona.Admin);val actor=requireNotNull(model.session).actor
            val title=binding.getString("title");val body=binding.getString("body");val count=binding.getInt("count");val classId=binding.getString("appleId")
            fun sent()=list("/broadcasts?limit=100").filter{it.getJSONObject("copy").getJSONObject("de").getString("title")==title}
            assertEquals(0,sent().size);touch(tab("Kontakt"));compose.onAllNodesWithTag("contact-compose-broadcast").assertCountEquals(0);compose.runOnIdle{nav.value.open(WorkspacePage.Broadcasts())};compose.waitUntil(25_000){nav.value.page is WorkspacePage.Broadcasts}
            touch(button("Sorgeberechtigte der Klasse"));touch(button(isolate(binding.getString("appleCode"))+" · "+isolate(binding.getString("appleName"))))
            fill(text("Titel"),title);fill(text("Text der Mitteilung"),body)
            touch(button("Vorschau erstellen"));shown(button("Veröffentlichung bestätigen"));val countText="Anzahl der Empfänger · "+isolate(count.toString())
            shown(text(countText));shown(hasText("private Unterhaltungen",substring=true));shown(hasText("Keine Gruppen-Antwort",substring=true))
            touch(button("Wie erfolgt die Zustellung?"));shown(hasText("Anzahl der berechtigten Empfänger in der Vorschau ist keine Zustellbestätigung",substring=true));shown(hasText("Antworten hängen von den Rechten",substring=true));touch(button("Wie erfolgt die Zustellung?"));assertEquals(0,sent().size)
            shown(button("Veröffentlichung bestätigen"));screenshot("w22-class-preview");stage="publish-one-receipt";touch(button("Veröffentlichung bestätigen"));shown(button("Mitteilung ansehen"))
            val record=sent().single();val publicationId=record.getString("id");assertEquals(count,record.getInt("recipientCount"));assertEquals("class_guardians",record.getJSONObject("audience").getString("kind"));assertEquals(classId,record.getJSONObject("audience").getString("classId"));assertEquals(title,record.getJSONObject("copy").getJSONObject("ar").getString("title"));assertEquals(body,record.getJSONObject("copy").getJSONObject("de").getString("body"))
            touch(button("Mitteilung ansehen"));shown(text(countText));shown(hasText("Sorgeberechtigte der Klasse",substring=true) and hasText(binding.getString("appleName"),substring=true));shown(hasText("Vom Anbieter angenommen",substring=true));shown(hasText("Zugestellt",substring=true));assertEquals(actor,model.session?.actor);screenshot("w22-exact-sent")
            val path="/broadcasts/inbox/$publicationId?locale=de";stage="recipient-authority"
            for(principal in listOf("guardian-de","guardian-ar")){signOut();signIn(principal,Persona.Guardian);val entry=obj(path);assertEquals(publicationId,entry.getString("id"));assertEquals(title,entry.getString("title"));assertEquals(body,entry.getString("body"))}
            signOut();signIn("guardian-other",Persona.Guardian);denied(path);signOut();signIn("teacher",Persona.Teacher);denied(path)
        }catch(error:Throwable){android.util.Log.e("MadrastyNativeQA","W22 class publication stage=$stage");throw error}finally{cleanup()}
    }
}
