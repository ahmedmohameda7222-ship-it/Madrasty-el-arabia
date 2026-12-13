package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.content.res.Configuration
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import android.provider.Settings
import androidx.compose.material3.Surface
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.sp
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.R
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.SchoolNavigation
import de.madrasty.app.identity.SchoolWorkspace
import de.madrasty.app.identity.WorkspacePage
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTab
import de.madrasty.app.ui.SchoolTheme
import de.madrasty.app.ui.formatSchoolDate
import java.util.Locale
import kotlin.math.abs
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeCalendarDayActionLabelTest{
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun capture(lang:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val frame=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"admin-$lang-calendar-day-save-label.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(frame.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{frame.recycle()}
    }

    @Test fun uiT0211_nativeCalendarDaySaveRetainsActualLabelAndTarget(){
        val args=InstrumentationRegistry.getArguments()
        val expectedScale=args.getString("calendarFontScale")?.toFloatOrNull()
        fun systemScale()=Settings.System.getFloat(context.contentResolver,Settings.System.FONT_SCALE,1f)
        val config=try{
            assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
            assertEquals("de.madrasty.app.nativeqa",context.packageName)
            assertEquals("private-file",args.getString("fixtureMode"))
            assertTrue(expectedScale==1f||expectedScale==2f)
            if(expectedScale==2f){
                // The system setting is already written by the selected QA lane.
                // Wait only for the real resources to adopt it, never override density.
                compose.waitUntil(8_000){systemScale()==expectedScale&&
                    context.resources.configuration.fontScale==expectedScale}
            }
            android.content.res.Configuration(context.resources.configuration).also{
                assertTrue(it.screenWidthDp in setOf(320,390))
                assertEquals("Observe the genuine Android font setting, not a local test Density",
                    requireNotNull(expectedScale),systemScale(),.001f)
                assertEquals(requireNotNull(expectedScale),it.fontScale,.001f)
            }
        }catch(failure:Throwable){
            val actual=context.resources.configuration
            val where=failure.stackTrace.firstOrNull{it.className.startsWith(NativeCalendarDayActionLabelTest::class.java.name)}?.lineNumber?:-1
            android.util.Log.e("MadrastyNativeQA","Calendar DayForm owner probe phase=fixture-preflight sourceLine=$where "+
                "requestedScale=$expectedScale systemScale=${systemScale()} resourceScale=${actual.fontScale} "+
                "widthDp=${actual.screenWidthDp} kind=${failure.javaClass.simpleName}")
            throw failure
        }
        val scale=config.fontScale
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("admin")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.admin@madrasty\\.invalid")))
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        val locale=mutableStateOf("de")
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun authority(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).getJSONArray("data")}
        fun activeYear():JSONObject{
            val list=authority("/school/years")
            return (0 until list.length()).map(list::getJSONObject).single{it.optString("state")=="active"}
        }
        fun exact(match:SemanticsMatcher,unmerged:Boolean=false):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(match,useUnmergedTree=unmerged).fetchSemanticsNodes().size==1}
            return compose.onNode(match,useUnmergedTree=unmerged)
        }
        fun click(match:SemanticsMatcher,allowScroll:Boolean=true){
            val node=exact(match)
            // Persistent Material tabs are not children of the body scroller.
            // A real visible tab gets a touch, never a Scroll semantics call.
            if(allowScroll&&!node.isDisplayed())node.performScrollTo()
            node.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
        }
        fun clickable(label:String)=hasClickAction() and hasText(label,substring=false)
        val buttonRole=SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button)
        val trace=JSONArray()
        var phase="setup"
        var observationLocale="de"
        try{
            compose.setContent{
                key(locale.value){
                    InterfaceLanguageProvider(locale.value,{}){
                        SchoolTheme(darkMode=false){Surface{model.session?.let{SchoolWorkspace(model,it,nav)}}}
                    }
                }
            }
            instrumentation.runOnMainSync{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            val year=activeYear()
            val yearId=year.getString("id")
            val revision=year.getInt("revision")
            val daysPath="/school/years/$yearId/days"
            val before=authority(daysPath).toString()
            for(lang in listOf("de","ar")){
                observationLocale=lang
                phase="admin-tab"
                compose.runOnIdle{locale.value=lang}
                val language=Locale.forLanguageTag(lang)
                val localized=context.createConfigurationContext(Configuration(config).apply{setLocale(language)})
                fun label(res:Int)=localized.getString(res)
                val admin=clickable(label(R.string.nav_admin)) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)
                if(nav.tab!=SchoolTab.More)click(admin,allowScroll=false)
                compose.waitUntil(20_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.More}
                exact(admin).assertIsSelected()
                phase="calendar-caller"
                val calendar=clickable(label(R.string.school_calendar))
                click(calendar)
                compose.waitUntil(20_000){nav.page==WorkspacePage.Calendar}
                phase="active-year"
                val period="${formatSchoolDate(year.getString("startsOn"),language)} – ${formatSchoolDate(year.getString("endsExclusive"),language)}"
                click(clickable(period))
                phase="day-form-ownership"
                val reason=exact(hasSetTextAction() and hasText(label(R.string.school_reason),substring=false))
                val date=exact(hasSetTextAction() and hasText(label(R.string.school_day),substring=false))
                exact(hasText(label(R.string.school_exceptions),substring=false)).performScrollTo().assertIsDisplayed()
                val saveLabel=label(R.string.school_save)
                val anySave=clickable(saveLabel) and buttonRole
                val dayButtonId=compose.onAllNodes(anySave).fetchSemanticsNodes()
                    .filter{it.positionInRoot.y>reason.fetchSemanticsNode().positionInRoot.y}.single().id
                val daySave=anySave and SemanticsMatcher("authorized final DayForm action"){it.id==dayButtonId}
                exact(daySave).performScrollTo().assertIsDisplayed().assertIsNotEnabled()
                // Draft state only; deliberately no button click, no mutation.
                phase="draft-no-write"
                date.performScrollTo().performTextReplacement(year.getString("startsOn"))
                reason.performScrollTo().performTextReplacement("QA day action observation")
                reason.assertTextContains("QA day action observation")
                phase="save-ime-neutral"
                // The text replacement may bring up the real system keyboard.
                // A separately captured node can show its backing pixels even
                // while the keyboard occludes its label in a live window image.
                // Neutralize only this input overlay, retaining the actual draft
                // and Calendar route, before making a neutral layout claim.
                val ime=android.view.WindowInsets.Type.ime()
                var hiddenSince:Long?=null
                var hideIssued=false
                compose.waitUntil(12_000){
                    var stable=false
                    instrumentation.runOnMainSync{
                        val owner=android.view.inspector.WindowInspector.getGlobalWindowViews().singleOrNull{
                            it.hasWindowFocus()&&it.context.packageName==context.packageName&&it.rootWindowInsets!=null
                        }
                        val insets=owner?.rootWindowInsets
                        val now=android.os.SystemClock.elapsedRealtime()
                        if(insets!=null&&!insets.isVisible(ime)&&insets.getInsets(ime).bottom==0){
                            val since=hiddenSince?:now
                            hiddenSince=since
                            stable=now-since>=225
                        }else{
                            hiddenSince=null
                            if(owner!=null&&!hideIssued){
                                owner.windowInsetsController?.let{it.hide(ime);hideIssued=true}
                            }
                        }
                    }
                    stable
                }
                reason.assertTextContains("QA day action observation")
                val save=exact(daySave).performScrollTo().assertIsDisplayed().assertIsEnabled().assertTextContains(saveLabel,substring=false)
                phase="save-rendered-raster"
                // A semantics-idle full screenshot previously lagged the
                // enabled button on A320 1x. Before exporting the full image,
                // require the real owned Compose raster to show the actual
                // enabled primary fill and white glyphs in the pill interior.
                var paintedEnabled=false
                var lastRaster="unavailable"
                try{
                    compose.waitUntil(5_000){
                        val real=save.captureToImage().asAndroidBitmap()
                        try{
                            val y=real.height/2
                            var primary=0
                            var foreground=0
                            var leading=0
                            var trailing=0
                            for(row in real.height/4 until (real.height*3/4)){
                                for(x in real.width/5 until (real.width*4/5)){
                                    when (real.getPixel(x,row) and 0xffffff){
                                        0x076e61 -> {
                                            primary++
                                            if(x<real.width/2)leading++ else trailing++
                                        }
                                        0xffffff -> foreground++
                                    }
                                }
                            }
                            val quarter=real.getPixel(real.width/4,y) and 0xffffff
                            // At 2x Arabic the enlarged word may legitimately
                            // paint over the old single center-line sample.
                            // Require unmistakable primary fill on both halves
                            // plus the original white foreground and total fill.
                            val fill=if(lang=="ar"&&scale==2f)leading>=80&&trailing>=80 else quarter==0x076e61
                            lastRaster="${real.width}x${real.height} primary=$primary foreground=$foreground " +
                                "leading=$leading trailing=$trailing quarter=${quarter.toString(16)}"
                            paintedEnabled=primary>160&&foreground>30&&fill
                            paintedEnabled
                        }finally{real.recycle()}
                    }
                }catch(failure:Throwable){
                    android.util.Log.e("MadrastyNativeQA","Calendar DayForm raster counts locale=$lang scale=$scale $lastRaster")
                    runCatching{capture(lang+"-raster-red")}
                    throw failure
                }
                check(paintedEnabled)
                capture(lang)
                phase="save-label-node"
                val target=save.fetchSemanticsNode()
                // In the unmerged tree the Button owns Role/OnClick and
                // the child alone owns the text/layout result; use the known ID.
                val sameButton=SemanticsMatcher("same actual DayForm button"){it.id==dayButtonId}
                val saveText=exact(hasText(saveLabel,substring=false) and hasAnyAncestor(sameButton) and
                    SemanticsMatcher.keyIsDefined(SemanticsActions.GetTextLayoutResult),unmerged=true)
                    .assertIsDisplayed().assertHasNoClickAction()
                phase="save-get-text-layout"
                val layout=mutableListOf<TextLayoutResult>()
                saveText.performSemanticsAction(SemanticsActions.GetTextLayoutResult){assertTrue(it(layout))}
                val painted=layout.single()
                val input=painted.layoutInput
                val hit=target.touchBoundsInRoot
                val text=saveText.fetchSemanticsNode().boundsInRoot
                val density=input.density.density
                val contained=hit.left<=text.left&&hit.top<=text.top&&hit.right>=text.right&&hit.bottom>=text.bottom
                val ellipsized=(0 until painted.lineCount).any{painted.isLineEllipsized(it)}
                val last=painted.getLineEnd(painted.lineCount-1,visibleEnd=true)
                // Match the existing signed Native Gradebook/Finance text oracle:
                // MultiParagraph's nominal width can be wider than its final
                // clipped Text node; prove each actual glyph cell and each
                // visible line fit both the Text layout and ancestor clip.
                val width=minOf(painted.size.width.toFloat(),text.width)
                val height=minOf(painted.size.height.toFloat(),text.height)
                val epsilon=.01f // floating-point representation only, never a pixel of clipping
                fun fits(l:Float,t:Float,r:Float,b:Float)=listOf(l,t,r,b).all{it.isFinite()}&&
                    l>=-epsilon&&t>=-epsilon&&r>=l&&b>=t&&r<=width+epsilon&&b<=height+epsilon
                // RTL text uses the paragraph's right edge as its nominal
                // origin even though the WrapContent Text node is tighter.
                // Translate coordinate origins, not widths. Keep LTR unchanged.
                val rtlOffset=if(input.layoutDirection==LayoutDirection.Rtl)
                    (painted.multiParagraph.width-painted.size.width).coerceAtLeast(0f) else 0f
                val linesFit=painted.lineCount>0&&(0 until painted.lineCount).all{line->
                    !painted.isLineEllipsized(line)&&fits(
                        painted.getLineLeft(line)-rtlOffset,painted.getLineTop(line),
                        painted.getLineRight(line)-rtlOffset,painted.getLineBottom(line))
                }
                val offsets=input.text.text.indices.filter{offset->
                    !input.text.text[offset].isWhitespace()&&Character.getType(input.text.text[offset])!=Character.FORMAT.toInt()
                }
                val cells=offsets.map(painted::getBoundingBox)
                val glyphsFit=cells.any{it.width>0f}&&offsets.zip(cells).all{(offset,cell)->
                    val line=painted.getLineForOffset(offset)
                    offset in painted.getLineStart(line) until painted.getLineEnd(line,visibleEnd=true)&&
                        cell.height>0f&&fits(cell.left-rtlOffset,cell.top,cell.right-rtlOffset,cell.bottom)
                }
                android.util.Log.e("MadrastyNativeQA","Calendar DayForm safe layout locale=$lang "+
                    "fontSp=${input.style.fontSize.value} lineSp=${input.style.lineHeight.value} fontScale=${input.density.fontScale} "+
                    "widthDp=${hit.width/density} heightDp=${hit.height/density} contained=$contained "+
                    "overflowWidth=${painted.didOverflowWidth} overflowHeight=${painted.didOverflowHeight} "+
                    "paragraphWidth=${painted.multiParagraph.width} paragraphHeight=${painted.multiParagraph.height} "+
                    "layoutWidth=$width layoutHeight=$height rawFirstLine=${painted.getLineLeft(0)}:${painted.getLineRight(0)} "+
                    "rawCellRange=${cells.minOfOrNull{it.left}}:${cells.maxOfOrNull{it.right}} rtlOrigin=$rtlOffset "+
                    "linesFit=$linesFit glyphsFit=$glyphsFit "+
                    "ellipsized=$ellipsized lines=${painted.lineCount} visibleEnd=$last expectedChars=${saveLabel.length}")
                phase="save-localized-text"
                assertEquals(saveLabel,input.text.text)
                phase="save-d01"
                assertEquals(14.sp,input.style.fontSize);assertEquals(20.sp,input.style.lineHeight)
                phase="save-font-scale-and-direction"
                assertEquals(scale,input.density.fontScale,.001f)
                assertEquals(if(lang=="ar")LayoutDirection.Rtl else LayoutDirection.Ltr,input.layoutDirection)
                phase="save-target"
                assertTrue(hit.width/density>=48f&&hit.height/density>=48f)
                phase="save-content-fit"
                assertTrue(contained)
                assertTrue(width>0f&&height>0f&&!painted.didOverflowHeight&&!painted.multiParagraph.didExceedMaxLines&&
                    !ellipsized&&linesFit&&glyphsFit&&paintedEnabled)
                assertEquals(saveLabel.length,last)
                phase="related-control"
                val checkbox=SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Checkbox) and hasClickAction()
                val neighbor=compose.onAllNodes(checkbox).fetchSemanticsNodes().filter{it.boundsInRoot.height>0f&&
                    it.positionInRoot.y>reason.fetchSemanticsNode().positionInRoot.y&&it.positionInRoot.y<target.positionInRoot.y}.single()
                val adjacentGap=(hit.top-neighbor.touchBoundsInRoot.bottom)/density
                assertTrue("Real nearby DayForm control may not collide with Save: $adjacentGap",adjacentGap>=8f)
                assertTrue(abs(target.boundsInRoot.height-hit.height)<=density)
                trace.put(JSONObject().put("locale",lang).put("fontSp",input.style.fontSize.value.toDouble())
                    .put("lineSp",input.style.lineHeight.value.toDouble()).put("widthDp",(hit.width/density).toDouble())
                    .put("heightDp",(hit.height/density).toDouble()).put("nearbyGapDp",adjacentGap.toDouble())
                    .put("lines",painted.lineCount).put("clipped",false).put("accessibleButtonNameExact",true))
                phase="signed-no-write-caller"
                assertEquals(before,authority(daysPath).toString())
                assertEquals(revision,activeYear().getInt("revision"))
                compose.runOnIdle{assertEquals(actor,model.session?.actor);assertEquals(WorkspacePage.Calendar,nav.page)}
                click(clickable(label(R.string.back)))
                compose.waitUntil(20_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.More}
            }
            val witness=JSONObject().put("caseId","UI-T02-11").put("fixture","isolated-authorized-admin-calendar")
                .put("owner","AK-071 DayForm Submit").put("widthDp",config.screenWidthDp).put("fontScale",scale.toDouble())
                .put("samples",trace).put("yearAndExceptionAuthorityUnchanged",true).put("nativeRemovalApplicable",false)
            context.filesDir.resolve("native-qa-calendar-day-action-label.json").writeText(witness.toString())
        }catch(problem:Throwable){
            android.util.Log.e("MadrastyNativeQA",
                "Calendar DayForm owner probe locale=$observationLocale phase=$phase kind=${problem.javaClass.simpleName}")
            throw problem
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
