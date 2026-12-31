package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.material3.Surface
import androidx.compose.ui.semantics.Role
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
import de.madrasty.app.ui.SchoolTab
import de.madrasty.app.ui.SchoolTheme
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeSavedImportResumeTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(stage:String,prefix:String="admin-de-saved-import-"){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val bitmap=if(prefix=="admin-de-import-diagnostics-")captureStableAppOwnedRaster(instrumentation,context.packageName,"w13-$stage")
            else requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"$prefix$stage.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun nativeW13ImportDiagnosticDocument(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val item=fixture.getJSONObject("importDiagnostics")
        val email=fixture.getJSONObject("emails").getString("admin")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.admin@madrasty\\.invalid")))
        val id=item.getString("id").also{check(it.matches(Regex("[a-f0-9-]{36}")))}
        val key=item.getString("key").also{check(it.matches(Regex("[a-f0-9-]{36}")))}
        val job="/school/family-imports/$id"
        val outputName="qa-native-w13-$key.csv"
        val downloadsPath=Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS).absolutePath
        val outputPath="$downloadsPath/$outputName"
        val store=ViewModelStore()
        val nav=SchoolNavigation()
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
            compose.waitUntil(30_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            return compose.onNode(match)
        }
        fun label(text:String)=hasText(text,substring=false)
        fun click(text:String)=exact(label(text) and hasClickAction())
        fun shown(match:SemanticsMatcher)=exact(match).let{if(!it.isDisplayed())it.performScrollTo();it.assertIsDisplayed()}
        fun authority(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path))}
        fun noReceipt(){
            try{authority("$job/receipt");fail("A diagnostic export must not commit an import")}
            catch(problem:de.madrasty.app.identity.HttpFailure){assertEquals(409,problem.status)}
        }
        fun shellBytes(command:String):ByteArray{
            // The synthetic Downloads path contains no shell metacharacters.
            // Direct stat/cat/rm arguments avoid compound-shell/quote ambiguity.
            // A broken UiAutomation shell pipe cannot hold this fixture forever.
            val descriptor=java.util.concurrent.atomic.AtomicReference<android.os.ParcelFileDescriptor?>()
            val worker=java.util.concurrent.Executors.newSingleThreadExecutor{task->Thread(task,"native-w13-shell").apply{isDaemon=true}}
            val result=worker.submit<ByteArray>{
                val fd=instrumentation.uiAutomation.executeShellCommand(command)
                descriptor.set(fd)
                try{
                    android.os.ParcelFileDescriptor.AutoCloseInputStream(fd).use{input->
                        val output=java.io.ByteArrayOutputStream()
                        val buffer=ByteArray(512)
                        while(true){
                            val n=input.read(buffer);if(n<0)break
                            check(output.size()+n<=4096){"Unexpected oversized synthetic SAF file"}
                            output.write(buffer,0,n)
                        }
                        output.toByteArray()
                    }
                }finally{descriptor.set(null)}
            }
            return try{result.get(6,java.util.concurrent.TimeUnit.SECONDS)}
            catch(problem:java.util.concurrent.TimeoutException){
                android.util.Log.e("MadrastyNativeQA","Native W13 bounded shell probe timeout")
                runCatching{descriptor.getAndSet(null)?.close()};result.cancel(true)
                throw AssertionError("Bounded exact synthetic SAF file probe timed out",problem)
            }finally{worker.shutdownNow()}
        }
        fun safeFile(path:String):String{
            check(path.matches(Regex("/(?:storage/emulated/0|sdcard)/Download/[A-Za-z0-9._-]+")))
            return path
        }
        fun exactFile(path:String,nonempty:Boolean=false):Boolean{
            val size=shellBytes("stat -c %s "+safeFile(path)).toString(Charsets.UTF_8).trim().toLongOrNull()?:return false
            return if(nonempty)size>0 else size>=0
        }
        fun sha256(bytes:ByteArray)=java.security.MessageDigest.getInstance("SHA-256").digest(bytes).joinToString(""){byte->"%02x".format(byte.toInt() and 0xff)}
        fun readExactOutput(expected:ByteArray):ByteArray{
            // Bounded wait for the real, exact synthetic Downloads file; do not
            // list a directory, select an alternate path or normalize the data.
            val deadline=android.os.SystemClock.elapsedRealtime()+5_000
            while(!exactFile(outputPath,true)&&android.os.SystemClock.elapsedRealtime()<deadline)android.os.SystemClock.sleep(150)
            val present=exactFile(outputPath)
            if(!present){
                android.util.Log.e("MadrastyNativeQA","Native W13 exact-output present=false extraCsv="+exactFile("$outputPath.csv")+
                    " noExtension="+exactFile(outputPath.removeSuffix(".csv"))+" defaultPresent="+exactFile("$downloadsPath/import-diagnostics.csv"))
            }
            assertTrue("Actual SAF save must materialize the exact chosen Downloads file",present)
            val bytes=shellBytes("cat "+safeFile(outputPath))
            if(!bytes.contentEquals(expected)){
                val observed=bytes.toString(Charsets.UTF_8)
                android.util.Log.e("MadrastyNativeQA","Native W13 exact-output present=true length="+bytes.size+" expectedLength="+expected.size+
                    " sha256="+sha256(bytes)+" expectedSha256="+sha256(expected)+" crlf="+Regex("\\r\\n").findAll(observed).count()+
                    " lf="+observed.count{it=='\n'}+" header="+observed.startsWith("Row,Reason,Field"))
            }
            return bytes
        }
        fun systemNodes():List<android.view.accessibility.AccessibilityNodeInfo>{
            val root=instrumentation.uiAutomation.rootInActiveWindow?:return emptyList()
            if(!root.packageName.toString().endsWith("documentsui"))return emptyList()
            val found=mutableListOf<android.view.accessibility.AccessibilityNodeInfo>()
            fun visit(node:android.view.accessibility.AccessibilityNodeInfo){
                found.add(node)
                for(i in 0 until node.childCount)node.getChild(i)?.let(::visit)
            }
            visit(root)
            return found.filter{it.isVisibleToUser}
        }
        fun systemFind(label:String,match:(android.view.accessibility.AccessibilityNodeInfo)->Boolean):android.view.accessibility.AccessibilityNodeInfo{
            val deadline=android.os.SystemClock.elapsedRealtime()+30_000
            do{
                systemNodes().firstOrNull(match)?.let{return it}
                android.os.SystemClock.sleep(150)
            }while(android.os.SystemClock.elapsedRealtime()<deadline)
            error("System document picker did not expose $label")
        }
        fun clickableAncestor(node:android.view.accessibility.AccessibilityNodeInfo):android.view.accessibility.AccessibilityNodeInfo?{
            var action:android.view.accessibility.AccessibilityNodeInfo?=node
            while(action!=null){
                if(action.isVisibleToUser&&action.isEnabled&&action.isClickable)return action
                action=action.parent
            }
            return null
        }
        fun systemClick(node:android.view.accessibility.AccessibilityNodeInfo){
            val action=clickableAncestor(node)
            assertNotNull("Expected real enabled clickable DocumentsUI control",action)
            assertTrue(action!!.performAction(android.view.accessibility.AccessibilityNodeInfo.ACTION_CLICK))
        }
        fun downloads(node:android.view.accessibility.AccessibilityNodeInfo)=
            node.text?.toString()?.trim()?.lowercase() in setOf("downloads","heruntergeladene dateien","التنزيلات")
        fun currentDownloads(node:android.view.accessibility.AccessibilityNodeInfo):Boolean{
            if(!downloads(node))return false
            // A visible Downloads title alone can also belong to a root row.
            // Only a breadcrumb/path/toolbar-owned title proves the existing destination.
            var owner:android.view.accessibility.AccessibilityNodeInfo?=node
            while(owner!=null){
                val resource=owner.viewIdResourceName.orEmpty().substringAfterLast(':').substringAfterLast('/').lowercase()
                if(resource.contains("breadcrumb")||resource.contains("pathbar")||resource=="toolbar"||resource=="action_bar")return true
                owner=owner.parent
            }
            return false
        }
        try{
            compose.setContent{
                InterfaceLanguageProvider("de",{}){
                    SchoolTheme(darkMode=false){Surface{model.session?.let{session->SchoolWorkspace(model,session,nav)}}}
                }
            }
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            val before=authority("$job/status").getJSONObject("data")
            val preview=authority("$job/preview").getJSONObject("data")
            assertEquals(id,before.getString("id"))
            assertEquals("review",before.getString("state"));assertEquals(item.getInt("revision"),before.getInt("revision"))
            val diagnostic=preview.getJSONArray("rows").getJSONObject(0)
            assertEquals(2,diagnostic.getInt("rowNo"));assertTrue(diagnostic.isNull("display"))
            val issues=diagnostic.getJSONArray("diagnostics")
            assertEquals(2,issues.length())
            assertEquals("formula",issues.getJSONObject(0).getString("reason"));assertEquals("childKey",issues.getJSONObject(0).getString("column"))
            assertEquals("invalid_value",issues.getJSONObject(1).getString("reason"));assertEquals("childName",issues.getJSONObject(1).getString("column"))
            noReceipt()
            tap(click("Schüler"))
            compose.waitUntil(20_000){nav.tab==SchoolTab.Students}
            tap(click("Familien importieren"))
            compose.waitUntil(20_000){nav.page==WorkspacePage.Import()}
            shown(label("CSV- oder XLSX-Datei auswählen · 1 / 4"))
            // Saved review history is a real clickable file row. Opening it
            // restores the signed preview without submitting mapping again.
            val savedFile=label("\u2068"+item.getString("fileName")+"\u2069") and hasClickAction()
            tap(exact(savedFile))
            shown(label("Zeilen prüfen · 3 / 4"))
            assertEquals(before.toString(),authority("$job/status").getJSONObject("data").toString())
            assertEquals(preview.toString(),authority("$job/preview").getJSONObject("data").toString())
            noReceipt()
            shown(label("Ersetzen Sie die Formel durch einen Textwert. · Schülerschlüssel"))
            shown(label("Prüfen Sie Dateityp, Größe und erforderliche Zeilen. · Schülername"))
            val commit=label("Zeilen übernehmen") and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button)
            shown(commit).assertIsNotEnabled()
            android.util.Log.e("MadrastyNativeQA","Native W13 stage=review-raster")
            capture("review","admin-de-import-diagnostics-")
            tap(click("Fehlerbericht herunterladen"))
            // Exercise the real Android Storage Access Framework chooser.
            // No mocked activity result and no direct call to export helper.
            fun fileNameEditor(node:android.view.accessibility.AccessibilityNodeInfo)=
                node.className.toString()=="android.widget.EditText"&&node.isEditable
            fun fileNameNode(node:android.view.accessibility.AccessibilityNodeInfo)=
                fileNameEditor(node)&&node.text?.toString()?.contains("import-diagnostics")==true
            fun rootsNode(node:android.view.accessibility.AccessibilityNodeInfo):Boolean{
                val desc=node.contentDescription?.toString()?.lowercase().orEmpty()
                return node.isClickable&&(desc in setOf("show roots","open navigation drawer","navigation öffnen","wurzeln anzeigen","إظهار الجذور")||
                    node.viewIdResourceName?.endsWith(":id/home")==true)
            }
            systemFind("document picker filename",::fileNameNode)
            if(systemNodes().none(::currentDownloads)){
                systemClick(systemFind("navigation roots",::rootsNode))
                // Wait for the drawer's actionable entry, not a similarly named
                // non-actionable toolbar/title that can remain visible during animation.
                systemClick(systemFind("actionable Downloads root"){node->
                    downloads(node)&&!currentDownloads(node)&&clickableAncestor(node)!=null
                })
            }
            val name=systemFind("document filename",::fileNameNode)
            val args=android.os.Bundle().apply{putCharSequence(android.view.accessibility.AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,outputName)}
            assertTrue(name.performAction(android.view.accessibility.AccessibilityNodeInfo.ACTION_SET_TEXT,args))
            systemFind("exact renamed document filename"){node->fileNameEditor(node)&&node.text?.toString()==outputName}
            android.util.Log.e("MadrastyNativeQA","Native W13 stage=filename-confirmed")
            val save=systemFind("Save document"){node->node.isEnabled&&
                node.text?.toString()?.trim()?.lowercase() in setOf("save","speichern","حفظ")}
            systemClick(save)
            shown(label("Fehlerbericht gespeichert"))
            val expected="Row,Reason,Field\r\n2,formula,childKey\r\n2,invalid_value,childName"
            val expectedBytes=expected.toByteArray(Charsets.UTF_8)
            android.util.Log.e("MadrastyNativeQA","Native W13 stage=exact-file-read")
            val bytes=readExactOutput(expectedBytes)
            assertArrayEquals(expectedBytes,bytes)
            val text=bytes.toString(Charsets.UTF_8)
            for(field in listOf("formula","guardianName","guardianKey","contact","key"))assertFalse(text.contains(item.getString(field)))
            assertEquals(before.toString(),authority("$job/status").getJSONObject("data").toString())
            assertEquals(preview.toString(),authority("$job/preview").getJSONObject("data").toString())
            noReceipt()
            assertEquals(0,authority("/school/families?query="+android.net.Uri.encode(key)).getJSONArray("data").length())
            assertEquals(actor,model.session?.actor)
            shown(commit).assertIsNotEnabled()
            capture("saved","admin-de-import-diagnostics-")
        }finally{
            // Only the exact unique synthetic output from this test is removed.
            shellBytes("rm -f "+safeFile(outputPath))
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun uiT0606NativeSavedImportResumesWithoutWrites(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val item=fixture.getJSONObject("savedImport")
        val email=fixture.getJSONObject("emails").getString("admin")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.admin@madrasty\\.invalid")))
        val id=item.getString("id").also{check(it.matches(Regex("[a-f0-9-]{36}")))}
        val job="/school/family-imports/$id"
        val store=ViewModelStore()
        val nav=SchoolNavigation()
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
        fun label(text:String)=hasText(text,substring=false)
        fun click(text:String)=exact(label(text) and hasClickAction())
        fun shown(match:SemanticsMatcher)=exact(match).let{if(!it.isDisplayed())it.performScrollTo();it.assertIsDisplayed()}
        fun authority(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path))}
        fun validateAuthority(){
            val saved=authority("$job/status").getJSONObject("data")
            assertEquals(id,saved.getString("id"))
            assertEquals("review",saved.getString("state"))
            assertEquals(item.getInt("revision"),saved.getInt("revision"))
            val preview=authority("$job/preview").getJSONObject("data")
            assertEquals(1,preview.getJSONObject("counts").getInt("new"))
            assertEquals(1,preview.getJSONArray("rows").length())
            val row=preview.getJSONArray("rows").getJSONObject(0).getJSONObject("display")
            assertEquals(item.getString("childName"),row.getString("childName"))
            assertEquals(item.getString("guardianName"),row.getString("guardianName"))
            val familyQuery=android.net.Uri.encode(item.getString("familyName"))
            assertEquals(0,authority("/school/families?query=$familyQuery").getJSONArray("data").length())
        }
        try{
            compose.setContent{
                InterfaceLanguageProvider("de",{}){
                    SchoolTheme(darkMode=false){Surface{model.session?.let{session->SchoolWorkspace(model,session,nav)}}}
                }
            }
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            tap(click("Schüler"))
            compose.waitUntil(20_000){nav.tab==SchoolTab.Students}
            fun <T> step(name:String,action:()->T):T {
                try{return action()}catch(error:Throwable){
                    // Fixed source stage only. No UI dumps, body, names or IDs.
                    android.util.Log.e("MadrastyNativeQA","Native saved Import stage="+name+
                        " failure="+error.javaClass.simpleName)
                    throw error
                }
            }
            val rowContent=SemanticsMatcher("exact resumed saved synthetic row"){node->
                if(SemanticsProperties.Text !in node.config)false else
                    node.config[SemanticsProperties.Text].any{
                        it.text.replace(Regex("[\u061c\u200e\u200f\u2066-\u2069]"),"")==
                            item.getString("childName")+" · "+item.getString("guardianName")
                    }
            }
            val commit=label("Zeilen übernehmen") and
                SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button)
            fun resume(lane:String){
                step("$lane-entry"){
                    tap(click("Familien importieren"))
                    compose.waitUntil(20_000){nav.page==WorkspacePage.Import()}
                    shown(label("CSV- oder XLSX-Datei auswählen · 1 / 4"))
                    shown(hasText(item.getString("fileName"),substring=true))
                    tap(click("Vorschau anzeigen"))
                }
                step("$lane-review-heading"){shown(label("Zeilen prüfen · 3 / 4"))}
                step("$lane-review-count"){shown(label("Neu · 1"))}
                step("$lane-review-row"){shown(rowContent)}
                // A disabled control must still be a named real button. Do
                // not require a published click action on disabled semantics.
                step("$lane-unconfirmed-disabled"){shown(commit).assertIsNotEnabled()}
            }
            resume("first")
            capture("review")
            step("return-to-caller"){
                tap(click("Zurück"))
                compose.waitUntil(20_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Students}
            }
            resume("reopened")
            tap(click("Spalten zuordnen"))
            shown(label("Spalten zuordnen · 2 / 4"))
            // Compare the rendered saved control value to the actual fixture
            // column. Avoid matching list options that exist but are unopen.
            val savedColumn=SemanticsMatcher("saved mapping childName column 4"){node->
                if(SemanticsProperties.Text !in node.config)false else
                    node.config[SemanticsProperties.Text].any{
                        it.text.replace(Regex("[\u061c\u200e\u200f\u2066-\u2069]"),"")=="Schülername · 4 · childName"
                    }
            }
            shown(savedColumn)
            capture("mapping")
            validateAuthority()
            assertEquals(actor,model.session?.actor)
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
    @Test fun uiT0205NativeImportReviewTogglesFromTextAndPassiveGlyph(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val item=fixture.getJSONObject("savedImport")
        val email=fixture.getJSONObject("emails").getString("admin")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.admin@madrasty\\.invalid")))
        val width=context.resources.configuration.screenWidthDp
        assertTrue(width in setOf(320,390))
        val id=item.getString("id").also{check(it.matches(Regex("[a-f0-9-]{36}")))}
        val job="/school/family-imports/$id"
        val store=ViewModelStore()
        val nav=SchoolNavigation()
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
        fun label(text:String)=hasText(text,substring=false)
        fun click(text:String)=exact(label(text) and hasClickAction())
        fun shown(match:SemanticsMatcher)=exact(match).let{if(!it.isDisplayed())it.performScrollTo();it.assertIsDisplayed()}
        fun authority(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path))}
        fun validateAuthority(){
            val saved=authority("$job/status").getJSONObject("data")
            assertEquals(id,saved.getString("id"))
            assertEquals("review",saved.getString("state"))
            assertEquals(item.getInt("revision"),saved.getInt("revision"))
            val preview=authority("$job/preview").getJSONObject("data")
            assertEquals(1,preview.getJSONObject("counts").getInt("new"))
            assertEquals(1,preview.getJSONArray("rows").length())
            val row=preview.getJSONArray("rows").getJSONObject(0).getJSONObject("display")
            assertEquals(item.getString("childName"),row.getString("childName"))
            assertEquals(item.getString("guardianName"),row.getString("guardianName"))
            val familyQuery=android.net.Uri.encode(item.getString("familyName"))
            assertEquals(0,authority("/school/families?query=$familyQuery").getJSONArray("data").length())
        }
        try{
            compose.setContent{
                InterfaceLanguageProvider("de",{}){
                    SchoolTheme(darkMode=false){Surface{model.session?.let{session->SchoolWorkspace(model,session,nav)}}}
                }
            }
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            tap(click("Schüler"))
            compose.waitUntil(20_000){nav.tab==SchoolTab.Students}
            fun <T> step(name:String,action:()->T):T {
                try{return action()}catch(error:Throwable){
                    // Fixed source stage only. No UI dumps, body, names or IDs.
                    android.util.Log.e("MadrastyNativeQA","Native saved Import stage="+name+
                        " failure="+error.javaClass.simpleName)
                    throw error
                }
            }
            val rowContent=SemanticsMatcher("exact resumed saved synthetic row"){node->
                if(SemanticsProperties.Text !in node.config)false else
                    node.config[SemanticsProperties.Text].any{
                        it.text.replace(Regex("[\u061c\u200e\u200f\u2066-\u2069]"),"")==
                            item.getString("childName")+" · "+item.getString("guardianName")
                    }
            }
            val commit=label("Zeilen übernehmen") and
                SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button)
            fun resume(lane:String){
                step("$lane-entry"){
                    tap(click("Familien importieren"))
                    compose.waitUntil(20_000){nav.page==WorkspacePage.Import()}
                    shown(label("CSV- oder XLSX-Datei auswählen · 1 / 4"))
                    shown(hasText(item.getString("fileName"),substring=true))
                    tap(click("Vorschau anzeigen"))
                }
                step("$lane-review-heading"){shown(label("Zeilen prüfen · 3 / 4"))}
                step("$lane-review-count"){shown(label("Neu · 1"))}
                step("$lane-review-row"){shown(rowContent)}
                // A disabled control must still be a named real button. Do
                // not require a published click action on disabled semantics.
                step("$lane-unconfirmed-disabled"){shown(commit).assertIsNotEnabled()}
            }

            resume("choice-target")
            validateAuthority()
            val consentLabel="Ich habe die Verknüpfungen geprüft."
            val row=shown(label(consentLabel) and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Checkbox)).performScrollTo().assertIsDisplayed()
            val text=compose.onNode(label(consentLabel),useUnmergedTree=true).assertIsDisplayed()
            val glyph=compose.onNodeWithTag("family-import-review-consent-glyph",useUnmergedTree=true)
                .assertIsDisplayed().assertHasNoClickAction()
            compose.onAllNodes(label(consentLabel) and hasClickAction()).assertCountEquals(1)
            val density=context.resources.displayMetrics.density
            fun rect(node:SemanticsNodeInteraction)=node.fetchSemanticsNode().boundsInRoot
            fun touchAt(p:androidx.compose.ui.geometry.Offset){
                val surface=rect(row)
                assertTrue(surface.contains(p))
                row.performTouchInput{click(p-androidx.compose.ui.geometry.Offset(surface.left,surface.top))}
            }
            row.assertIsOff()
            val r=rect(row)
            val t=rect(text)
            val g=rect(glyph)
            assertTrue(r.height>=48*density-1)
            assertTrue(g.width>=18*density-1&&g.height>=18*density-1)
            val textLayout=mutableListOf<androidx.compose.ui.text.TextLayoutResult>()
            text.performSemanticsAction(androidx.compose.ui.semantics.SemanticsActions.GetTextLayoutResult){assertTrue(it(textLayout))}
            val layout=textLayout.single()
            val char=layout.getBoundingBox(layout.layoutInput.text.length-2).center
            val farText=androidx.compose.ui.geometry.Offset(t.left+char.x,t.top+char.y)
            assertTrue(t.contains(farText)&&!g.contains(farText))
            assertTrue(kotlin.math.abs(farText.x-g.center.x)>=30*density)
            step("real-visible-label-touch"){
                touchAt(farText)
                row.assertIsOn()
                exact(commit).assertIsEnabled()
                capture("label-checked",prefix="admin-de-import-choice-target-")
            }
            step("real-passive-glyph-touch"){
                val glyphPoint=rect(glyph).center
                assertTrue(row.fetchSemanticsNode().boundsInRoot.contains(glyphPoint))
                touchAt(glyphPoint)
                row.assertIsOff()
                exact(commit).assertIsNotEnabled()
                capture("glyph-unchecked",prefix="admin-de-import-choice-target-")
            }
            step("real-disabled-commit-center-is-inert"){
                val disabled=shown(commit).assertIsNotEnabled()
                val commitArea=rect(disabled)
                assertTrue(commitArea.width>0f&&commitArea.height>0f)
                // Direct physical hit at the real existing disabled control;
                // do not call the disabled semantics action or fake a checkbox mode.
                disabled.performTouchInput{click(center)}
                compose.waitForIdle()
                shown(commit).assertIsNotEnabled()
                row.assertIsOff()
                capture("disabled-commit-inert",prefix="admin-de-import-choice-target-")
            }
            compose.runOnIdle{
                assertEquals(WorkspacePage.Import(),nav.page)
                assertEquals(SchoolTab.Students,nav.tab)
                assertEquals(actor,model.session?.actor)
            }
            validateAuthority()
            context.filesDir.resolve("native-qa-import-choice-target.json").writeText(JSONObject()
                .put("caseId","UI-T02-05").put("owner","AK-076").put("widthDp",width)
                .put("rowHeightDp",(r.height/density).toDouble())
                .put("glyphWidthDp",(g.width/density).toDouble()).put("glyphHeightDp",(g.height/density).toDouble())
                .put("separationDp",(kotlin.math.abs(farText.x-g.center.x)/density).toDouble())
                .put("states",org.json.JSONArray(listOf(false,true,false))).put("passiveGlyph",true)
                .put("retainedReviewAuthority",true).put("disabledCommitTouchInert",true).toString())
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
