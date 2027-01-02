package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.os.SystemClock
import android.provider.MediaStore
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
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
import de.madrasty.app.ui.SchoolTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

import android.graphics.pdf.PdfDocument
import android.view.accessibility.AccessibilityNodeInfo
import java.io.ByteArrayOutputStream
import de.madrasty.app.identity.HttpFailure

class NativePrivateHomeworkDocumentTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext
    private fun capture(stage:String){
        compose.waitForIdle()
        compose.waitUntil(10_000){instrumentation.uiAutomation.rootInActiveWindow?.packageName?.toString()==context.packageName}
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        try{
            assertEquals(context.packageName,instrumentation.uiAutomation.rootInActiveWindow?.packageName?.toString())
            val resolver=context.contentResolver
            val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
                put(MediaStore.Downloads.DISPLAY_NAME,"native-private-homework-$stage.png")
                put(MediaStore.Downloads.MIME_TYPE,"image/png")
                put(MediaStore.Downloads.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
                put(MediaStore.Downloads.IS_PENDING,1)
            }))
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.Downloads.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    private fun documentsNodes():List<AccessibilityNodeInfo>{
        val root=instrumentation.uiAutomation.rootInActiveWindow?:return emptyList()
        if(!root.packageName.toString().endsWith("documentsui")){root.recycle();return emptyList()}
        val found=mutableListOf<AccessibilityNodeInfo>()
        fun walk(node:AccessibilityNodeInfo){found.add(node);for(i in 0 until node.childCount)node.getChild(i)?.let(::walk)}
        walk(root)
        return found.filter{it.isVisibleToUser}
    }
    private fun findDocumentNode(timeout:Long,match:(AccessibilityNodeInfo)->Boolean):AccessibilityNodeInfo?{
        val end=SystemClock.elapsedRealtime()+timeout
        do{documentsNodes().firstOrNull(match)?.let{return it};SystemClock.sleep(150)}while(SystemClock.elapsedRealtime()<end)
        return null
    }
    private fun clickDocumentNode(node:AccessibilityNodeInfo){
        var owner:AccessibilityNodeInfo?=node
        while(owner!=null){
            if(owner.isVisibleToUser&&owner.isEnabled&&owner.isClickable){
                assertTrue(owner.performAction(AccessibilityNodeInfo.ACTION_CLICK));return
            }
            owner=owner.parent
        }
        error("Actual enabled DocumentsUI control not found")
    }

    @Test fun nativeW09ActualPrivateHomeworkAttachment(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val binding=fixture.getJSONObject("homeworkCreateRetry")
        val offering=binding.getString("offering")
        val day=LocalDate.parse(binding.getString("day"))
        val child=binding.getString("child")
        val title="Synthetische Hausaufgabe mit privatem PDF"
        val body="Isolierter Nachweis eines tatsächlichen Dateianhangs."
        val name="madrasty-qa-private-attachment.pdf"
        val bytes=ByteArrayOutputStream().use{out->
            val pdf=PdfDocument()
            try{val page=pdf.startPage(PdfDocument.PageInfo.Builder(100,100,1).create())
                page.canvas.drawText("QA",20f,30f,android.graphics.Paint());pdf.finishPage(page);pdf.writeTo(out)
            }finally{pdf.close()};out.toByteArray()
        }
        assertTrue(bytes.size in 1..100_000)
        val resolver=context.contentResolver
        val source=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.Downloads.DISPLAY_NAME,name)
            put(MediaStore.Downloads.MIME_TYPE,"application/pdf")
            put(MediaStore.Downloads.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS)
            put(MediaStore.Downloads.IS_PENDING,1)
        }))
        assertEquals(name,resolver.query(source,arrayOf(MediaStore.MediaColumns.DISPLAY_NAME),null,null,null)!!.use{check(it.moveToFirst());it.getString(0)})
        resolver.openOutputStream(source)!!.use{it.write(bytes)}
        resolver.update(source,ContentValues().apply{put(MediaStore.Downloads.IS_PENDING,0)},null,null)
        val navigation=mutableStateOf(SchoolNavigation())
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun read(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path))}
        fun named(value:String)=hasText(value,substring=false)
        fun shown(match:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(30_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            return compose.onNode(match).let{if(!it.isDisplayed())it.performScrollTo();it.assertIsDisplayed()}
        }
        fun button(value:String)=named(value) and hasClickAction()
        fun tap(match:SemanticsMatcher)=shown(match).assertIsEnabled().performTouchInput{click()}
        fun field(value:String)=named(value) and hasSetTextAction()
        fun signIn(principal:String,persona:Persona){
            val email=fixture.getJSONObject("emails").getString(principal)
            check(email.matches(Regex("qa-[a-f0-9]{32}\\.${principal}@madrasty\\.invalid")))
            compose.runOnIdle{navigation.value=SchoolNavigation();model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            assertEquals(persona,model.session?.actor?.persona)
        }
        fun signOut(){compose.runOnIdle{model.signOut(false)};compose.waitUntil(45_000){!model.pending&&model.session==null}}
        fun selectDate(label:String){
            tap(button(label))
            val inPicker=hasAnyAncestor(isDialog())
            shown(inPicker and hasClickAction() and hasContentDescription("In den Texteingabemodus wechseln",substring=false)).performClick()
            shown(inPicker and hasSetTextAction() and isEnabled()).performTextReplacement(day.format(DateTimeFormatter.ofPattern("ddMMyyyy",Locale.ROOT)))
            tap(inPicker and button("Auswählen"))
            compose.waitUntil(10_000){compose.onAllNodes(isDialog()).fetchSemanticsNodes().isEmpty()}
            val display=day.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(Locale.GERMAN))
            shown(button(label)).assertTextContains(display,substring=true)
        }
        try{
            compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Box(Modifier.fillMaxSize()){
                model.session?.let{session->key(session.actor){SchoolWorkspace(model,session,navigation.value)}}
            }}}}
            signIn("teacher",Persona.Teacher)
            val scope=read("/academics/offerings").getJSONArray("data")
            val course=(0 until scope.length()).map(scope::getJSONObject).single{it.getString("id")==offering}
            assertTrue(course.getBoolean("canPlan"))
            val subject=course.optString("subjectNameDe").takeIf{it.isNotBlank()}?:read("/academics/subjects?limit=100").getJSONArray("data").let{
                (0 until it.length()).map(it::getJSONObject).single{row->row.getString("id")==course.getString("subjectId")}.getString("nameDe")
            }
            tap(button("Mehr") and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab))
            tap(button("Hausaufgaben"))
            compose.waitUntil(20_000){navigation.value.page==WorkspacePage.Homework()}
            tap(button("Auswahl ändern"))
            tap(hasClickAction() and hasText(course.getString("classNameDe"),substring=true) and hasText(course.getString("classCode"),substring=true) and hasText(subject,substring=true) and hasText(course.getString("yearStart"),substring=true) and hasText(course.getString("yearEnd"),substring=true) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected))
            shown(hasTestTag("homework-selected-course-$offering"))
            tap(button("Hausaufgabe anlegen"))
            shown(field("Titel der Hausaufgabe")).performTextReplacement(title)
            shown(field("Aufgabenstellung")).performTextReplacement(body)
            tap(hasClickAction() and hasText("Ausgabe planen",substring=true))
            selectDate("Aufgegeben am");selectDate("Fällig am")
            tap(button("Datei auswählen"))
            // Actual system file picker; synthetic fixture is in Downloads, not a mocked result.
            val matchingFile:(AccessibilityNodeInfo)->Boolean={it.text?.toString()==name||it.contentDescription?.toString()==name}
            var file=findDocumentNode(8_000,matchingFile)
            if(file==null){
                val menu=findDocumentNode(10_000){it.contentDescription?.toString()?.lowercase() in setOf("show roots","show navigation drawer","open navigation drawer","stammordner anzeigen","navigationsleiste öffnen")}
                    ?:error("Actual DocumentsUI navigation control not visible")
                clickDocumentNode(menu)
                val downloads=findDocumentNode(10_000){it.text?.toString()?.lowercase() in setOf("downloads","heruntergeladene dateien")}
                    ?:error("Actual Downloads root not visible")
                clickDocumentNode(downloads);file=findDocumentNode(15_000,matchingFile)
            }
            clickDocumentNode(requireNotNull(file){"Actual synthetic PDF not shown by DocumentsUI"})
            shown(button("Anhang entfernen"))
            shown(hasText("application/pdf",substring=true))
            capture("selected")
            tap(button("Hausaufgabe speichern"))
            shown(named("Gespeichert"))
            shown(button("Anhang herunterladen"))
            capture("confirmed")
            val rows=read("/academics/homework?limit=25&offeringId=$offering").getJSONArray("data")
            val saved=(0 until rows.length()).map(rows::getJSONObject).single{it.getString("title")==title}
            val id=saved.getString("id")
            val doc=read("/academics/homework/$id").getJSONObject("data").getJSONObject("document")
            assertEquals(bytes.size,doc.getInt("bytes"));assertEquals("application/pdf",doc.getString("mime"));assertFalse(doc.has("url"))
            val path="/documents/homework/${doc.getString("id")}/chunk?entity=$id"
            fun assertChunk(url:String){
                val chunk=read(url).getJSONObject("data")
                assertEquals(doc.getString("id"),chunk.getString("id"));assertEquals(bytes.size,chunk.getInt("bytes"))
                assertArrayEquals(bytes,android.util.Base64.decode(chunk.getString("data"),android.util.Base64.NO_WRAP))
            }
            assertChunk("$path&offset=0")
            signOut();signIn("guardian-ar",Persona.Guardian)
            assertEquals(doc.getString("id"),read("/academics/homework/$id?childId=$child").getJSONObject("data").getJSONObject("document").getString("id"))
            assertChunk("$path&child=$child&offset=0")
            signOut();signIn("guardian-other",Persona.Guardian)
            try{read("$path&child=$child&offset=0");fail("Unrelated guardian could read private document")}catch(failure:HttpFailure){assertEquals(404,failure.status)}
        }finally{
            if(model.session!=null)signOut()
            instrumentation.runOnMainSync{store.clear()}
            resolver.delete(source,null,null)
        }
    }
}
