package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import android.view.inspector.WindowInspector
import androidx.compose.material3.Surface
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.text.TextLayoutResult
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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeGradebookNumericPresentationTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun foreground():Boolean{
        val focused=compose.runOnIdle{WindowInspector.getGlobalWindowViews().any{it.hasWindowFocus()}}
        return focused&&instrumentation.uiAutomation.rootInActiveWindow?.packageName?.toString()==context.packageName
    }

    private fun capture(stage:String){
        compose.waitForIdle()
        compose.waitUntil(7500){foreground()}
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        try{
            check(foreground()){"Non-app window obscured the authenticated Gradebook"}
            val resolver=context.contentResolver
            val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
                put(MediaStore.MediaColumns.DISPLAY_NAME,"teacher-de-gradebook-numeric-$stage.png")
                put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
                put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
                put(MediaStore.MediaColumns.IS_PENDING,1)
            }))
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT1213NativeGradebookDistinguishesConfirmedZeroFromUngraded(){
        val args=InstrumentationRegistry.getArguments()
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",args.getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("teacher")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.teacher@madrasty\\.invalid")))
        val binding=fixture.getJSONObject("gradeNumeric")
        val work=binding.getString("work")
        val title=binding.getString("title")
        val scoredId=fixture.getJSONObject("ids").getString("ahmed")
        val missingId=fixture.getJSONObject("ids").getString("omar")
        assertNotEquals(scoredId,missingId)
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun authority()=runBlocking(Dispatchers.Main.immediate){
            val reply=JSONObject(model.schoolRequest("/academics/homework/$work/grades")).getJSONArray("data")
            (0 until reply.length()).map(reply::getJSONObject).associateBy{it.getString("studentId")}
        }
        fun exact(match:SemanticsMatcher,unmerged:Boolean=false):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(match,useUnmergedTree=unmerged).fetchSemanticsNodes().size==1}
            return compose.onNode(match,useUnmergedTree=unmerged)
        }
        fun tap(node:SemanticsNodeInteraction){
            if(!node.isDisplayed())node.performScrollTo()
            node.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
        }
        fun action(label:String)=hasText(label,substring=false) and hasClickAction()
        fun normalized(value:String)=value.replace(Regex("[\\u061c\\u200e\\u200f\\u2066-\\u2069]"),"")
        fun literal(value:String)=SemanticsMatcher("exact rendered Gradebook value $value"){node->
            SemanticsProperties.Text in node.config&&node.config[SemanticsProperties.Text].any{normalized(it.text)==value}
        }
        fun snapshot(rows:Map<String,JSONObject>)=rows.mapValues{(_,row)->
            listOf(row.getInt("revision"),row.getString("studentNumber"),
                row.opt("score"),row.opt("feedback"),row.getBoolean("canEdit"))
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
            assertEquals(Persona.Teacher,actor.persona)
            val original=authority()
            assertEquals(setOf(scoredId,missingId),original.keys)
            assertTrue(original.values.all{it.getBoolean("canEdit")&&it.isNull("feedback")})
            val scored=original.getValue(scoredId)
            val ungraded=original.getValue(missingId)
            assertFalse(scored.isNull("score"))
            assertEquals(0.0,scored.getDouble("score"),0.0)
            assertTrue(ungraded.isNull("score"))

            tap(exact(action("Mehr")))
            tap(exact(action("Hausaufgaben")))
            tap(exact(hasText(title,substring=true) and hasClickAction()))
            tap(exact(action("Bewertungsliste")))
            compose.runOnIdle{assertEquals(WorkspacePage.Gradebook(work,homeworkWorkspace=true),nav.page)}
            val zero="0 / 20"
            val pending="Noch keine Punktzahl erfasst"
            exact(literal(zero),unmerged=true)
            exact(literal(pending),unmerged=true)

            fun assertOwnedMetric(row:JSONObject,metric:String,stage:String){
                val number=row.getString("studentNumber")
                val identity=exact(literal(number),unmerged=true)
                val display=exact(literal(metric) and SemanticsMatcher.keyIsDefined(SemanticsActions.GetTextLayoutResult),unmerged=true)
                val fieldMatcher=hasSetTextAction() and hasContentDescription(isolate(number),substring=false)
                val field=exact(fieldMatcher,unmerged=true)
                display.performScrollTo().assertIsDisplayed()
                if(!identity.isDisplayed()||!field.isDisplayed())field.performScrollTo()
                identity.assertIsDisplayed()
                display.assertIsDisplayed()
                field.assertIsDisplayed()
                val identityRect=identity.fetchSemanticsNode().boundsInRoot
                val valueRect=display.fetchSemanticsNode().boundsInRoot
                val fieldRect=field.fetchSemanticsNode().boundsInRoot
                assertTrue("The observed value belongs between the pupil identity and its own editable score",
                    identityRect.height>0f&&valueRect.height>0f&&fieldRect.height>0f&&
                        identityRect.bottom<=valueRect.top+1f&&valueRect.bottom<=fieldRect.top+1f)
                val textLayout=mutableListOf<TextLayoutResult>()
                display.performSemanticsAction(SemanticsActions.GetTextLayoutResult){get->assertTrue(get(textLayout))}
                assertEquals(1,textLayout.size)
                val rendered=textLayout.single()
                val logical=rendered.layoutInput.text.text
                assertEquals(metric,normalized(logical))
                // Compose's MultiParagraph can report the parent width constraint
                // as overflow for a smaller wrapping Text. Test actual ink cells
                // against measured and ancestor-clipped production bounds instead.
                val width=minOf(rendered.size.width.toFloat(),valueRect.width)
                val height=minOf(rendered.size.height.toFloat(),valueRect.height)
                val epsilon=0.01f
                fun fits(left:Float,top:Float,right:Float,bottom:Float):Boolean=
                    listOf(left,top,right,bottom).all{it.isFinite()}&&left>=-epsilon&&top>=-epsilon&&
                        right>=left&&bottom>=top&&right<=width+epsilon&&bottom<=height+epsilon
                val linesFit=rendered.lineCount>0&&(0 until rendered.lineCount).all{line->
                    !rendered.isLineEllipsized(line)&&fits(
                        rendered.getLineLeft(line),rendered.getLineTop(line),rendered.getLineRight(line),rendered.getLineBottom(line))
                }
                val visibleOffsets=logical.indices.filter{offset->
                    !logical[offset].isWhitespace()&&Character.getType(logical[offset])!=Character.FORMAT.toInt()
                }
                val cellsFit=visibleOffsets.isNotEmpty()&&visibleOffsets.all{offset->
                    val line=rendered.getLineForOffset(offset)
                    val cell=rendered.getBoundingBox(offset)
                    offset in rendered.getLineStart(line) until rendered.getLineEnd(line,visibleEnd=true)&&
                        cell.width>0f&&cell.height>0f&&fits(cell.left,cell.top,cell.right,cell.bottom)
                }
                val diagnostic="Gradebook metric stage=$stage width=$width height=$height lines="+rendered.lineCount+
                    " linesFit=$linesFit cellsFit=$cellsFit didOverflowWidth="+rendered.didOverflowWidth+
                    " didOverflowHeight="+rendered.didOverflowHeight+" exceededMaxLines="+rendered.multiParagraph.didExceedMaxLines
                android.util.Log.i("MadrastyNativeQA",diagnostic)
                assertTrue(diagnostic,width>0f&&height>0f&&!rendered.didOverflowHeight&&
                    !rendered.multiParagraph.didExceedMaxLines&&linesFit&&cellsFit)
                compose.onAllNodes(action("Speichern")).assertCountEquals(0)
                capture(stage)
            }
            assertOwnedMetric(scored,zero,"recorded-zero")
            assertOwnedMetric(ungraded,pending,"ungraded")
            compose.runOnIdle{
                assertEquals(WorkspacePage.Gradebook(),nav.page)
                assertEquals(actor,model.session?.actor)
            }
            assertTrue("Read-only fixture must not change either pupil's authorized revision, score, or feedback",snapshot(authority())==snapshot(original))
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
