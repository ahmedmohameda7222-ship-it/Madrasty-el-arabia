package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.graphics.Color
import androidx.compose.ui.graphics.asAndroidBitmap
import kotlin.math.ceil
import kotlin.math.floor
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Canvas
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.text.Paragraph
import androidx.compose.ui.text.resolveDefaults
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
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
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import java.util.Locale
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

class NativeHeaderNoticeScopeGeometryTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext

    private fun appOwnsActiveWindow():Boolean {
        var focused=false
        instrumentation.runOnMainSync{
            focused=android.view.inspector.WindowInspector.getGlobalWindowViews().any{it.hasWindowFocus()}
        }
        val root=instrumentation.uiAutomation.rootInActiveWindow
        try{return focused&&root?.packageName?.toString()==context.packageName}finally{root?.recycle()}
    }

    private fun capture(stage:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        compose.waitUntil(8_000){appOwnsActiveWindow()}
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        if(!appOwnsActiveWindow()){
            bitmap.recycle()
            error("Unexpected external window obscured Native signed header/scope capture")
        }
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.Downloads.DISPLAY_NAME,"guardian-header-notice-scope-$stage.png")
            put(MediaStore.Downloads.MIME_TYPE,"image/png")
            put(MediaStore.Downloads.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.Downloads.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.Downloads.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    @Test fun uiT0108NativeHomeLongScopeCoexistsWithExactHeaderNotice(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val fixture=JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
        val email=fixture.getJSONObject("emails").getString("guardian-ar")
        check(email.matches(Regex("qa-[a-f0-9]{32}\\.guardian-ar@madrasty\\.invalid")))
        val binding=fixture.getJSONObject("headerNoticeScope")
        val longId=binding.getString("longId")
        val otherId=binding.getString("otherId")
        val noticeId=binding.getString("noticeId")
        check(listOf(longId,otherId,noticeId).all{it.matches(Regex("[a-f0-9-]{36}"))}&&longId!=otherId)
        val store=ViewModelStore()
        val nav=SchoolNavigation()
        val lang=mutableStateOf("de")
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun authority(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).get("data")}
        fun identities():Map<String,String>{
            val rows=authority("/me/children?limit=100") as org.json.JSONArray
            return (0 until rows.length()).associate{index->
                val child=rows.getJSONObject(index)
                child.getString("id") to child.getString("displayName")
            }
        }
        fun notice(){
            assertEquals(1,(authority("/notifications/count") as JSONObject).getInt("unread"))
            assertEquals(0,(authority("/threads/count") as JSONObject).getInt("unread"))
            val items=authority("/notifications?limit=10&unread=true") as org.json.JSONArray
            assertEquals(1,items.length())
            val only=items.getJSONObject(0)
            assertEquals(noticeId,only.getString("id"))
            assertEquals("school_publication",only.getString("template"))
            assertTrue(only.isNull("readAt"))
        }
        val hasHeading=SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)
        val layoutAction=SemanticsMatcher.keyIsDefined(SemanticsActions.GetTextLayoutResult)
        val radio=SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.RadioButton)
        fun visible(node:SemanticsNodeInteraction)=runCatching{node.isDisplayed()}.getOrDefault(false)
        fun rect(node:SemanticsNodeInteraction)=node.fetchSemanticsNode().boundsInRoot
        fun tap(node:SemanticsNodeInteraction)=node.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
        fun picker(name:String)=hasHeading and hasClickAction() and hasText(isolate(name),substring=false)
        fun scope(name:String)=compose.onNode(picker(name))
        fun select(from:String,to:String){
            compose.waitUntil(20_000){visible(scope(from))}
            tap(scope(from))
            val option=compose.onNode(radio and hasClickAction() and hasText(isolate(to),substring=false))
            compose.waitUntil(12_000){visible(option)}
            tap(option.assertIsNotSelected())
            compose.waitUntil(20_000){visible(scope(to))}
            option.assertDoesNotExist()
        }
        fun within(inner:Rect,outer:Rect)=inner.left>=outer.left-1f&&inner.right<=outer.right+1f&&
            inner.top>=outer.top-1f&&inner.bottom<=outer.bottom+1f
        fun apart(a:Rect,b:Rect)=minOf(a.right,b.right)-maxOf(a.left,b.left)<=1f||
            minOf(a.bottom,b.bottom)-maxOf(a.top,b.top)<=1f
        fun ink(name:String){
            val title=compose.onNode(hasText(isolate(name),substring=false) and layoutAction,useUnmergedTree=true)
            title.assertIsDisplayed()
            val titleRect=rect(title)
            assertTrue("Long-name text is inside the actual clickable scope",within(titleRect,rect(scope(name))))
            val layout=mutableListOf<TextLayoutResult>()
            title.performSemanticsAction(SemanticsActions.GetTextLayoutResult){get->assertTrue(get(layout))}
            assertEquals(1,layout.size)
            val actual=layout.single()
            val value=actual.layoutInput.text.text
            assertEquals(isolate(name),value)
            val input=actual.layoutInput
            assertEquals(if(lang.value=="ar")LayoutDirection.Rtl else LayoutDirection.Ltr,input.layoutDirection)
            assertTrue(input.softWrap)
            assertEquals(Int.MAX_VALUE,input.maxLines)
            assertTrue(input.placeholders.isEmpty())
            assertEquals(TextOverflow.Clip,input.overflow)
            // Text(String) actually paints one Paragraph with resolved defaults.
            // AndroidX TextStringSimpleNode's semantic TextLayoutResult instead
            // re-lays out a MultiParagraph with raw max constraints and the raw
            // style. It is not a glyph reference for that RTL rendering path.
            // Derive the reference from the real measured width and exact typed
            // text/style/density, with no parent and with unconstrained height.
            val paragraph=Paragraph(text=value,style=resolveDefaults(input.style,input.layoutDirection),
                constraints=Constraints(maxWidth=actual.size.width),density=input.density,
                fontFamilyResolver=input.fontFamilyResolver,maxLines=input.maxLines,overflow=TextOverflow.Clip)
            val w=minOf(titleRect.width,actual.size.width.toFloat())
            val h=minOf(titleRect.height,actual.size.height.toFloat())
            fun fits(a:Float,b:Float,c:Float,d:Float)=
                listOf(a,b,c,d).all{it.isFinite()}&&a>=-1f&&b>=-1f&&c<=w+1f&&d<=h+1f
            assertTrue("No clipped/ellipsized multiline real name",actual.lineCount>=2&&!actual.didOverflowHeight&&
                !actual.multiParagraph.didExceedMaxLines&&paragraph.lineCount==actual.lineCount&&
                paragraph.height<=h+1f&&!paragraph.didExceedMaxLines&&(0 until paragraph.lineCount).all{line->
                    !paragraph.isLineEllipsized(line)&&fits(paragraph.getLineLeft(line),paragraph.getLineTop(line),
                        paragraph.getLineRight(line),paragraph.getLineBottom(line))
                })
            val offsets=value.indices.filter{offset->
                val c=value[offset]
                !c.isWhitespace()&&!Character.isSurrogate(c)&&
                    Character.getType(c) !in setOf(Character.FORMAT.toInt(),Character.NON_SPACING_MARK.toInt(),Character.COMBINING_SPACING_MARK.toInt())
            }
            assertTrue("Visible name ink cells fit actual Compose crop",offsets.isNotEmpty()&&offsets.all{offset->
                val line=paragraph.getLineForOffset(offset)
                val cell=paragraph.getBoundingBox(offset)
                offset in paragraph.getLineStart(line) until paragraph.getLineEnd(line,visibleEnd=true)&&
                    cell.height>0f&&fits(cell.left,cell.top,cell.right,cell.bottom)
            })
            // Reference is the live authorized, bidi-shaped text drawn without any
            // parent Surface; actual is the same title from the composited window.
            // Unlike per-character advance boxes, connected Arabic ink can cross cells.
            val reference=ImageBitmap(actual.size.width,ceil(paragraph.height).toInt())
            paragraph.paint(canvas=Canvas(reference),color=androidx.compose.ui.graphics.Color.White)
            val expected=reference.asAndroidBitmap()
            val raster=title.captureToImage().asAndroidBitmap()
            assertTrue("Actual title raster matches visible text bounds",
                kotlin.math.abs(raster.width-titleRect.width)<=2f && kotlin.math.abs(raster.height-titleRect.height)<=2f)
            fun captured(x:Int,y:Int):Boolean{
                if(x !in 0 until raster.width||y !in 0 until raster.height)return false
                val color=raster.getPixel(x,y)
                return Color.alpha(color)>=225&&Color.red(color)>=225&&Color.green(color)>=225&&Color.blue(color)>=225
            }
            val byLine=(0 until paragraph.lineCount).map{line->
                val top=floor(paragraph.getLineTop(line)).toInt().coerceIn(0,expected.height)
                val bottom=ceil(paragraph.getLineBottom(line)).toInt().coerceIn(0,expected.height)
                buildList{
                    for(y in top until bottom)for(x in 0 until expected.width){
                        if(Color.alpha(expected.getPixel(x,y))>=245)add(x to y)
                    }
                }
            }
            assertTrue("Every independently drawn line contains strong real name ink",byLine.all{it.size>=20})
            val referencePoints=byLine.flatten()
            // One shared origin correction (subpixel-to-raster rounding), not
            // independent line/word matching that could hide displaced text.
            val shift=(-2..2).flatMap{x->(-2..2).map{y->x to y}}.maxByOrNull{(dx,dy)->
                referencePoints.count{(x,y)->captured(x+dx,y+dy)}
            }!!
            for((line,points) in byLine.withIndex()){
                val left=points.minOf{it.first}
                val right=points.maxOf{it.first}
                val span=right-left+1
                val thirds=points.groupBy{(x,_)->minOf(2,(x-left)*3/span)}
                assertEquals("Each painted line has interior and both visible edges",setOf(0,1,2),thirds.keys)
                for((part,area) in thirds){
                    val match=area.count{(x,y)->
                        // Check genuine high-coverage stroke pixels; allow one pixel
                        // around the same location for GPU/software antialiasing.
                        (-1..1).any{dx->(-1..1).any{dy->captured(x+shift.first+dx,y+shift.second+dy)}}
                    }
                    val percent=100*match/area.size
                    if(percent<97){
                        // Diagnose the same failing crop without logging title,
                        // pixel data, identity, raw screenshot, or relaxing the
                        // single shared origin or strict coverage criterion.
                        val observed=buildList{
                            val top=floor(paragraph.getLineTop(line)).toInt().coerceIn(0,raster.height)
                            val end=ceil(paragraph.getLineBottom(line)).toInt().coerceIn(top,raster.height)
                            for(y in top until end)for(x in 0 until raster.width){
                                if(captured(x,y))add(x to y)
                            }
                        }
                        fun bounds(ink:List<Pair<Int,Int>>)=if(ink.isEmpty())"empty" else
                            listOf(ink.minOf{it.first},ink.minOf{it.second},ink.maxOf{it.first},ink.maxOf{it.second}).joinToString(":")
                        val exact=points.count{(x,y)->captured(x+shift.first,y+shift.second)}
                        fail("R14 composed paint line=${line+1}/${byLine.size} part=$part matched=$percent% (${area.size} reference pixels)"+
                            " layout=${actual.layoutInput.layoutDirection} crop=${raster.width}x${raster.height}"+
                            " independentParagraph=${paragraph.width}x${paragraph.height} semanticWidth=${actual.multiParagraph.width}"+
                            " fullLine=${points.size}/${observed.size} strongExact=$exact shift=${shift.first}:${shift.second}"+
                            " expectedBox=${bounds(points)} actualBox=${bounds(observed)}")
                    }
                }
            }
            android.util.Log.i("MadrastyNativeQA","Native R14 long name measured: lines="+actual.lineCount+
                " width="+w+" height="+h+" offsets="+offsets.size)
        }
        var stage="signin"
        try{
            compose.setContent {
                InterfaceLanguageProvider(lang.value,{}) {
                    SchoolTheme(darkMode=false) {
                        Box(Modifier.fillMaxSize()){
                            model.session?.let{session->key(session.actor){SchoolWorkspace(model,session,nav)}}
                        }
                    }
                }
            }
            compose.runOnIdle{model.signIn(email,fixture.getString("password"))}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            val authorized=identities()
            assertEquals(setOf(longId,otherId),authorized.keys)
            val long=authorized.getValue(longId)
            val other=authorized.getValue(otherId)
            assertTrue(long.codePointCount(0,long.length)>=90)
            notice()
            for(locale in listOf("de","ar")){
                compose.runOnIdle{lang.value=locale}
                val de=locale=="de"
                val expectedBell=(if(de)"Benachrichtigungen. Ungelesen " else "الإشعارات. غير المقروءة ")+
                    String.format(Locale.forLanguageTag(locale),"%d",1)
                val bell=compose.onNodeWithTag("notice-bell")
                val account=compose.onNodeWithTag("workspace-account-menu")
                val cta=compose.onNode(hasClickAction() and hasText(if(de)"Kind öffnen" else "افتح بيانات الطفل",substring=false))
                stage=locale+"-scope"
                compose.waitUntil(22_000){visible(scope(long))||visible(scope(other))}
                // The device actually traverses both fixture children; no state
                // insertion, fake semantics, direct navigation, or Inbox replay.
                if(visible(scope(other)))select(other,long)
                select(long,other)
                select(other,long)
                stage=locale+"-header-and-ink"
                compose.waitUntil(22_000){visible(bell)&&visible(account)}
                bell.assertContentDescriptionEquals(expectedBell)
                account.assertContentDescriptionEquals(if(de)"Profil" else "الملف الشخصي")
                bell.assert(hasClickAction());account.assert(hasClickAction())
                compose.onAllNodesWithTag("notice-bell").assertCountEquals(1)
                compose.onAllNodesWithTag("workspace-account-menu").assertCountEquals(1)
                val b=rect(bell);val a=rect(account);val s=rect(scope(long));val action=rect(cta)
                val actualHeaderActionIds=compose.onAllNodes(hasClickAction()).fetchSemanticsNodes().filter{node->
                    val area=node.boundsInRoot
                    area.width>0f&&area.height>0f&&area.center.y>=minOf(a.top,b.top)&&area.center.y<=maxOf(a.bottom,b.bottom)
                }.map{it.id}.toSet()
                assertEquals(setOf(bell.fetchSemanticsNode().id,account.fetchSemanticsNode().id),actualHeaderActionIds)
                assertTrue("Header bell and account stay separate and in logical order",apart(b,a)&&
                    (if(de)b.center.x<a.center.x else b.center.x>a.center.x))
                assertTrue("Long scope remains below both header actions without intersecting the genuine adjacent CTA",
                    s.top>=maxOf(b.bottom,a.bottom)-1f&&apart(s,b)&&apart(s,a)&&apart(s,action)&&s.bottom<=action.top+1f)
                scope(long).assertHeightIsAtLeast(48.dp)
                capture(locale)
                ink(long)
                compose.runOnIdle{
                    assertEquals(actor,model.session?.actor)
                    assertEquals(WorkspacePage.Tabs,nav.page)
                    assertEquals(SchoolTab.Home,nav.tab)
                    assertEquals(longId,nav.child)
                }
                notice()
                assertEquals(authorized,identities())
            }
        }catch(error:Throwable){
            val source=error.stackTrace.firstOrNull{it.fileName=="NativeHeaderNoticeScopeGeometryTest.kt"}?.lineNumber
            val criterion=error.message?.takeIf{it.startsWith("R14 composed paint line=")}
            android.util.Log.e("MadrastyNativeQA","Native R14 Home scope stage="+stage+" failure="+error.javaClass.simpleName+
                " source="+source+(criterion?.let{" "+it}?:""))
            throw error
        }finally{
            if(model.session!=null){
                compose.runOnIdle{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }
}
