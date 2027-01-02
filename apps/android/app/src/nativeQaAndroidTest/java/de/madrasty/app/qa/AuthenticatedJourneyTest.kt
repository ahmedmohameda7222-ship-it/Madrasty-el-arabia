package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Canvas
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.text.Paragraph
import androidx.compose.ui.text.resolveDefaults
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Constraints
import androidx.compose.material3.Surface
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.width
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.testTag
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.key
import androidx.compose.material3.Text
import androidx.compose.ui.test.*
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.R
import de.madrasty.app.comms.SchoolPublicationScreen
import de.madrasty.app.comms.PublicationSection
import de.madrasty.app.finance.RecordPayment
import de.madrasty.app.finance.ReceiptDetails
import de.madrasty.app.finance.InvoiceDetails
import de.madrasty.app.attendance.AttendanceDraftStore
import de.madrasty.app.attendance.DailySheetScreen
import de.madrasty.app.attendance.FamilyExcuseScreen
import de.madrasty.app.attendance.AttendanceHistoryScreen
import de.madrasty.app.attendance.SupervisorAttendanceScreen
import de.madrasty.app.identity.AuthRepository
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityScreen
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.SchoolNavigation
import de.madrasty.app.identity.SchoolWorkspace
import de.madrasty.app.identity.WorkspacePage
import de.madrasty.app.navigation.schoolResourceFromUri
import de.madrasty.app.ui.SchoolTab
import de.madrasty.app.identity.decodeSchoolCapabilityAccess
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTheme
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.Dispatchers
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

// This source is compiled only for the isolated native QA build. These journeys
// exercise actual production Compose components, AuthRepository, password authentication,
// encrypted SessionStore and real authorization; no response or account is mocked.
class AuthenticatedJourneyTest {
    // v2 uses StandardTestDispatcher instead of immediate unconfined test execution.
    // Keep the full set of real authenticated assertions and report failures.
    @get:Rule val compose=createComposeRule()
    private val instrumentation get()=InstrumentationRegistry.getInstrumentation()
    private val context get()=instrumentation.targetContext
    private val fixture by lazy {
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        val mode=InstrumentationRegistry.getArguments().getString("fixtureMode")
        val content=when(mode){
            // The runner supplies only synthetic data through adb stdin into
            // this isolated debug package. No fallback if private mode fails.
            "private-file" -> context.filesDir.resolve("native-qa-fixture.json").readText()
            null -> instrumentation.context.assets.open("native-fixture.json").bufferedReader().use{it.readText()}
            else -> error("Unsupported native QA fixture mode")
        }
        JSONObject(content)
    }
    private fun email(principal:String)=fixture.getJSONObject("emails").getString(principal).also {
        check(it.matches(Regex("qa-[a-f0-9]{32}\\.[a-z-]+@madrasty\\.invalid")))
    }
    private fun guardedExit(kind:String,checkUi:()->Unit){
        val configured=InstrumentationRegistry.getArguments().getString("pendingExitGate") ?: return
        assertEquals(kind,configured)
        assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
        val ready=context.filesDir.resolve("native-qa-hold-ready")
        val release=context.filesDir.resolve("native-qa-hold-release")
        compose.waitUntil(20_000){ready.isFile}
        assertFalse(release.exists())
        checkUi()
        assertTrue(release.createNewFile())
    }
    private val password get()=fixture.getString("password")
    private fun id(name:String)=fixture.getJSONObject("ids").getString(name)
    private fun array(raw:String)=JSONObject(raw).getJSONArray("data")
    private fun childIds(raw:String)=array(raw).let { rows ->
        (0 until rows.length()).map { rows.getJSONObject(it).getString("id") }.toSet()
    }
    private suspend fun denied(status:Int,work:suspend ()->Unit){
        try{work();fail("Protected request unexpectedly succeeded")}
        catch(error:HttpFailure){assertEquals(status,error.status)}
    }
    private fun waitForText(label:String){
        compose.waitUntil(30_000){compose.onAllNodesWithText(label,substring=false).fetchSemanticsNodes().isNotEmpty()}
    }

    private fun openAccountMenu(){
        clickWorkflowControl("workspace-account-menu","Profil",description=true)
    }

    private fun openProfileFromAccountMenu(teacher:Boolean=false){
        openAccountMenu()
        clickWorkflowControl("workspace-profile-open",if(teacher)"Profil & Einstellungen" else "Profil",popup=true)
    }

    // Dialogs and localized CompositionLocals can replace the original
    // Compose root. Resolve the real focused window on every poll instead of
    // retaining a view captured before the dialog was opened.
    private fun profileSecurityButton(label:String):SemanticsNodeInteraction {
        val target=hasClickAction() and hasText(label,substring=false)
        val button=compose.onNode(target)
        // The real Profile owner uses LazyColumn. An off-screen node may not
        // exist yet, so scroll its owner instead of addressing it prematurely.
        if(!button.isDisplayed()){
            // The profile stores email and password in one keyed lazy item.
            // Ask the owning list to reveal that item before scrolling to its child.
            if(compose.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsActions.ScrollToIndex)).fetchSemanticsNodes().isNotEmpty())
                compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsActions.ScrollToIndex)).performScrollToKey("profile-security")
            compose.waitUntil(15_000){compose.onAllNodes(target).fetchSemanticsNodes().size==1}
            if(!button.isDisplayed())button.performScrollTo()
        }
        return button.assertIsDisplayed().assertIsEnabled()
    }

    private fun awaitFocusedImeHidden(stableMillis:Long=0){
        if(android.os.Build.VERSION.SDK_INT<30){
            androidx.test.espresso.Espresso.closeSoftKeyboard()
            return
        }
        val requests=java.util.IdentityHashMap<android.view.View,Long>()
        val fallbacks=java.util.Collections.newSetFromMap(java.util.IdentityHashMap<android.view.View,Boolean>())
        var ownerCount=0
        var attachedOwnCount=0
        var visibleCount=0
        var hiddenSince:Long?=null
        var hiddenOwners=emptySet<android.view.View>()
        try{
            compose.waitUntil(15_000){
                var ready=false
                instrumentation.runOnMainSync{
                    val ime=android.view.WindowInsets.Type.ime()
                    val roots=android.view.inspector.WindowInspector.getGlobalWindowViews()
                    val own=roots.filter{it.isAttachedToWindow&&it.isShown&&it.windowToken!=null&&
                        it.context.packageName==context.packageName&&it.rootWindowInsets!=null}
                    val owners=own.filter{it.hasWindowFocus()}
                    fun imeVisible(view:android.view.View)=view.rootWindowInsets?.let{it.isVisible(ime)||it.getInsets(ime).bottom>0}==true
                    ready=owners.isNotEmpty()&&owners.none(::imeVisible)
                    val visible=owners.filter(::imeVisible)
                    ownerCount=owners.size
                    attachedOwnCount=own.size
                    visibleCount=own.count(::imeVisible)
                    // The IME can temporarily own focus itself: waiting only
                    // for a focused app root prevented any dismiss request in
                    // the observed owners=0 failure. Address a single exact,
                    // visible attached app root in that case, never another
                    // window. Still require real app focus and hidden insets
                    // before proceeding; this is not an absence-as-success path.
                    val requestOwners=if(owners.isEmpty()&&own.size==1)own else visible
                    val now=android.os.SystemClock.elapsedRealtime()
                    if(stableMillis>0){
                        val identity=if(ready)owners.toSet() else emptySet()
                        if(!ready){hiddenSince=null;hiddenOwners=emptySet()}
                        else if(hiddenSince==null||identity!=hiddenOwners){hiddenSince=now;hiddenOwners=identity}
                        ready=hiddenSince?.let{now-it>=stableMillis}==true
                    }
                    for(owner in requestOwners){
                        val first=requests[owner]
                        if(first==null){
                            requests[owner]=now
                            owner.windowInsetsController?.hide(ime)
                        }else if(now-first>=500&&fallbacks.add(owner)){
                            // Some hosted editor windows keep the IME after
                            // the insets request. Ask the same focused window's
                            // input manager once; never send application Back.
                            owner.context.getSystemService(android.view.inputmethod.InputMethodManager::class.java)
                                ?.hideSoftInputFromWindow(owner.windowToken,0)
                        }
                    }
                }
                ready
            }
        }catch(failure:ComposeTimeoutException){
            val detail="Focused editor IME did not hide; owners=$ownerCount; attachedOwn=$attachedOwnCount; visible=$visibleCount; fallbackTried=${fallbacks.isNotEmpty()}"
            android.util.Log.e("MadrastyNativeQA",detail)
            throw AssertionError(detail,failure)
        }
    }

    private fun focusedImeVisible():Boolean{
        var visible=false
        instrumentation.runOnMainSync{
            val ime=android.view.WindowInsets.Type.ime()
            visible=android.view.inspector.WindowInspector.getGlobalWindowViews()
                .filter{it.hasWindowFocus()}.any{it.rootWindowInsets?.isVisible(ime)==true}
        }
        return visible
    }

    // The IME owns the first real Back when visible. Distinguish that event
    // from the actual application Back; never send blind repeated keys.
    private fun dismissVisibleImeUsingSystemBack(checkKept:()->Unit){
        assertTrue(android.os.Build.VERSION.SDK_INT>=30)
        compose.waitUntil(15_000){focusedImeVisible()}
        androidx.test.espresso.Espresso.pressBack()
        compose.waitUntil(15_000){!focusedImeVisible()}
        compose.waitForIdle()
        checkKept()
    }

    private fun captureProfile(name:String,fullWindow:Boolean=false,region:SemanticsNodeInteraction?=null){
        compose.waitForIdle()
        val bitmap=if(fullWindow){
            instrumentation.waitForIdleSync()
            requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        }else (region?:compose.onRoot()).captureToImage().asAndroidBitmap()
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,name+".png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
        resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        bitmap.recycle()
    }

    @Test fun uiT0705NativeConversationMenuAnchorsAndStagesExactReply(){
        val width=context.resources.configuration.screenWidthDp
        assertTrue(width in setOf(320,390))
        val chat=fixture.getJSONObject("chat")
        val thread=chat.getString("thread")
        val text=chat.getString("verticalTail")
        val nav=SchoolNavigation()
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        lateinit var appView:android.view.View
        val density=context.resources.displayMetrics.density
        var phase="setup"
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun authority()=runBlocking(Dispatchers.Main.immediate){
            val payload=JSONObject(model.schoolRequest("/threads/$thread")).getJSONObject("data")
            check(payload.getBoolean("canReply"))
            listOf("lastSequence","readThroughSeq","pinned","muted","archived").map{payload.getString(it)}
        }
        fun node(matcher:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(matcher).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher).assertIsDisplayed()
        }
        fun windowOrigin(view:android.view.View):Offset{
            val s=IntArray(2)
            val w=IntArray(2)
            view.getLocationOnScreen(s)
            view.getLocationInWindow(w)
            return Offset((s[0]-w[0]).toFloat(),(s[1]-w[1]).toFloat())
        }
        fun screenRect(view:android.view.View):androidx.compose.ui.geometry.Rect{
            val at=IntArray(2)
            view.getLocationOnScreen(at)
            return androidx.compose.ui.geometry.Rect(at[0].toFloat(),at[1].toFloat(),(at[0]+view.width).toFloat(),(at[1]+view.height).toFloat())
        }
        fun translated(r:androidx.compose.ui.geometry.Rect,p:Offset)=
            androidx.compose.ui.geometry.Rect(r.left+p.x,r.top+p.y,r.right+p.x,r.bottom+p.y)
        fun inside(r:androidx.compose.ui.geometry.Rect,window:androidx.compose.ui.geometry.Rect)=
            r.left>=window.left-2f&&r.top>=window.top-2f&&r.right<=window.right+2f&&r.bottom<=window.bottom+2f
        fun evidence(r:androidx.compose.ui.geometry.Rect)=JSONArray(listOf(r.left,r.top,r.right,r.bottom))
        fun popupView():android.view.View?{
            var result:android.view.View?=null
            instrumentation.runOnMainSync{
                result=android.view.inspector.WindowInspector.getGlobalWindowViews().singleOrNull{view->
                    val type=(view.layoutParams as? android.view.WindowManager.LayoutParams)?.type
                    view.isAttachedToWindow&&view.hasWindowFocus()&&type!=null&&
                        type in android.view.WindowManager.LayoutParams.FIRST_SUB_WINDOW..android.view.WindowManager.LayoutParams.LAST_SUB_WINDOW&&
                        view.rootWindowInsets?.isVisible(android.view.WindowInsets.Type.ime())==false
                }
            }
            return result
        }
        try{
            compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Surface{
                val view=androidx.compose.ui.platform.LocalView.current
                androidx.compose.runtime.SideEffect{appView=view}
                model.session?.let{SchoolWorkspace(model,it,nav)}
            }}}}
            instrumentation.runOnMainSync{model.signIn(email("guardian-ar"),password)}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            val before=authority()
            assertEquals(before[0],before[1])
            val fixtureRow=runBlocking(Dispatchers.Main.immediate){
                JSONObject(model.schoolRequest("/threads/$thread/messages?limit=30&timeline=true")).getJSONArray("data").let{rows->
                    (0 until rows.length()).map(rows::getJSONObject).single{it.optString("body")==text}
                }
            }
            assertTrue(fixtureRow.getBoolean("replyable"))
            val message=fixtureRow.getString("id")
            phase="signed-owner"
            node(hasClickAction() and hasText("Kontakt",substring=false)).performTouchInput{click()}
            node(hasClickAction() and hasText(de.madrasty.app.ui.isolate(text),substring=false)).performTouchInput{click()}
            compose.waitUntil(20_000){nav.page==WorkspacePage.Thread(thread)}
            val anchorMatch=hasTestTag("chat-message-timestamp-actions") and
                hasAnyAncestor(hasTestTag("chat-bubble-"+message))
            val anchor=node(anchorMatch).assertIsEnabled()
            val anchorBounds=anchor.fetchSemanticsNode().boundsInWindow
            var mainOrigin=Offset.Zero
            lateinit var visible:androidx.compose.ui.geometry.Rect
            instrumentation.runOnMainSync{
                val frame=android.graphics.Rect()
                appView.getWindowVisibleDisplayFrame(frame)
                visible=androidx.compose.ui.geometry.Rect(frame.left.toFloat(),frame.top.toFloat(),frame.right.toFloat(),frame.bottom.toFloat())
                mainOrigin=windowOrigin(appView)
            }
            val opener=translated(anchorBounds,mainOrigin)
            assertTrue("Actual timestamp has a full 48dp hit height",opener.height>=48*density-1)
            assertTrue("Real message anchor must be visible",inside(opener,visible))
            val viewport=translated(node(hasTestTag("chat-timeline-viewport")).fetchSemanticsNode().boundsInWindow,mainOrigin)
            assertTrue("Last signed bubble must actually be near its timeline edge",kotlin.math.abs(viewport.bottom-opener.bottom)<=112*density)
            val popupMatcher=hasAnyAncestor(isPopup()) and hasClickAction()
            val actions=listOf("Antworten","Text kopieren","Reaktionen","Nachricht melden")
            fun open():android.view.View{
                node(anchorMatch).performTouchInput{click()}
                node(hasTestTag("chat-action-reply") and popupMatcher).assertIsEnabled()
                compose.waitUntil(15_000){popupView()!=null}
                compose.waitForIdle()
                return requireNotNull(popupView())
            }
            phase="real-popup-bounds"
            val popup=open()
            val popupNode=node(isPopup())
            val popupWindowBounds=popupNode.fetchSemanticsNode().boundsInWindow
            lateinit var nativeWindow:androidx.compose.ui.geometry.Rect
            var popupOrigin=Offset.Zero
            instrumentation.runOnMainSync{nativeWindow=screenRect(popup);popupOrigin=windowOrigin(popup)}
            val menu=translated(popupWindowBounds,popupOrigin)
            assertTrue("Actual popup visible and inside its Android window",menu.width>0&&menu.height>0&&inside(menu,nativeWindow))
            assertTrue("Actual popup not occluded by Android system insets",inside(menu,visible))
            assertTrue("Popup overlaps the actual anchor horizontally",menu.right>opener.left&&menu.left<opener.right)
            val gap=listOf(menu.top-opener.bottom,menu.bottom-opener.top,menu.top-opener.top,menu.bottom-opener.bottom)
                .minOf{kotlin.math.abs(it)}
            assertTrue("Material popup attaches to the real message edge, not unrelated window coordinates",gap<=32*density)
            val rows=actions.map{label->
                val item=node(popupMatcher and hasText(label,substring=false)).assertIsEnabled()
                val bounds=translated(item.fetchSemanticsNode().boundsInWindow,popupOrigin)
                assertTrue("Full Material action-row hit target",bounds.width>=48*density-1&&bounds.height>=48*density-1&&inside(bounds,menu))
                bounds
            }
            assertTrue(rows.zipWithNext().all{(a,b)->b.top>=a.bottom-2})
            captureProfile("guardian-de-conversation-menu-edge-open",fullWindow=true)
            phase="system-back-and-explicit-reply"
            instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
            compose.waitUntil(15_000){compose.onAllNodes(isPopup()).fetchSemanticsNodes().isEmpty()}
            compose.runOnIdle{assertEquals(WorkspacePage.Thread(thread),nav.page);assertNull(nav.chatDrafts.read(thread))}
            open()
            node(hasTestTag("chat-action-reply") and popupMatcher).performTouchInput{click()}
            compose.waitUntil(15_000){compose.onAllNodes(isPopup()).fetchSemanticsNodes().isEmpty()}
            val cancel=node(hasClickAction() and hasText("Antwort verwerfen",substring=false))
            compose.runOnIdle{assertEquals(message,nav.chatDrafts.read(thread)?.quote?.getString("id"))}
            captureProfile("guardian-de-conversation-menu-edge-reply",fullWindow=true)
            cancel.performTouchInput{click()}
            compose.waitUntil(15_000){compose.onAllNodesWithText("Antwort verwerfen",substring=false).fetchSemanticsNodes().isEmpty()}
            compose.runOnIdle{
                assertEquals(actor,model.session?.actor)
                assertEquals(WorkspacePage.Thread(thread),nav.page)
                assertNull(nav.chatDrafts.read(thread)?.quote)
            }
            assertEquals(before,authority())
            context.filesDir.resolve("native-qa-conversation-menu-edge.json").writeText(JSONObject()
                .put("caseId","UI-T07-05").put("owner","AK-025").put("widthDp",width).put("density",density.toDouble())
                .put("viewport",evidence(visible)).put("timeline",evidence(viewport)).put("opener",evidence(opener))
                .put("popupWindow",evidence(nativeWindow)).put("menu",evidence(menu)).put("rows",JSONArray(rows.map(::evidence)))
                .put("gap",gap.toDouble()).put("dismissedWithSystemBack",true).put("exactReply",true).put("sameAuthority",true).toString())
        }catch(failure:Throwable){
            val line=failure.stackTrace.firstOrNull{it.className.startsWith(AuthenticatedJourneyTest::class.java.name)}?.lineNumber?:-1
            android.util.Log.e("MadrastyNativeQA","Native conversation menu edge phase=$phase sourceLine=$line type=${failure.javaClass.simpleName}")
            throw failure
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(30_000){!model.pending&&model.session==null}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }


    private fun boundaryRect(rect:androidx.compose.ui.geometry.Rect)=JSONArray(listOf(rect.left,rect.top,rect.right,rect.bottom))
    private fun boundaryOverlap(a:androidx.compose.ui.geometry.Rect,b:androidx.compose.ui.geometry.Rect):Float=
        (minOf(a.right,b.right)-maxOf(a.left,b.left)).coerceAtLeast(0f)*
            (minOf(a.bottom,b.bottom)-maxOf(a.top,b.top)).coerceAtLeast(0f)
    private fun actualBoundaryTap(node:SemanticsNodeInteraction,point:Offset){
        val r=node.fetchSemanticsNode().boundsInRoot
        assertTrue("Physical target inside visible semantic bounds",point.x>r.left&&point.x<r.right&&point.y>r.top&&point.y<r.bottom)
        node.performTouchInput{click(Offset(point.x-r.left,point.y-r.top))}
    }
    private fun verifyBoundarySize(rect:androidx.compose.ui.geometry.Rect,density:Float){
        assertTrue("Actual target meets minimum 48dp: "+rect,
            rect.width>=48*density-1f&&rect.height>=48*density-1f)
    }

    @Test fun uiT0907NativeInboxRetainedRefreshFailure(){
        val width=context.resources.configuration.screenWidthDp
        assertTrue(width in setOf(320,390))
        val data=fixture.getJSONObject("inboxRetained")
        val ids=data.getJSONArray("threads").let{a->(0 until a.length()).map{a.getString(it)}}
        assertEquals(2,ids.toSet().size)
        val nav=SchoolNavigation()
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        val density=context.resources.displayMetrics.density
        fun marker(stage:String)=context.filesDir.resolve("native-qa-inbox-retained-"+stage)
        fun mark(stage:String){assertTrue("Fresh marker "+stage,marker(stage).createNewFile())}
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun node(matcher:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(matcher).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher).assertIsDisplayed()
        }
        fun authority()=runBlocking(Dispatchers.Main.immediate){
            ids.map{thread->
                val p=JSONObject(model.schoolRequest("/threads/$thread")).getJSONObject("data")
                listOf("lastSequence","readThroughSeq","pinned","muted","archived").map{p.getString(it)}
            }
        }
        val warning=hasText("Daten konnten nicht geladen werden",substring=false)
        val retry=hasClickAction() and hasText("Erneut versuchen",substring=false)
        var phase="setup"
        fun anchors()=ids.map{id->
            node(hasTestTag("thread-row-actions-"+id) and hasClickAction()).fetchSemanticsNode().boundsInRoot
        }
        fun same(a:List<androidx.compose.ui.geometry.Rect>,b:List<androidx.compose.ui.geometry.Rect>)=
            a.zip(b).all{(x,y)->kotlin.math.abs(x.top-y.top)<=1f&&kotlin.math.abs(x.bottom-y.bottom)<=1f}
        try{
            compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Surface{
                model.session?.let{SchoolWorkspace(model,it,nav)}
            }}}}
            instrumentation.runOnMainSync{model.signIn(email("guardian-ar"),password)}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            val before=authority()
            before.forEach{assertEquals(it[0],it[1])}
            node(hasClickAction() and hasText("Kontakt",substring=false) and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab)).performTouchInput{click()}
            compose.waitUntil(20_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Messages}
            phase="actual-pull"
            val baseline=anchors()
            val list=node(hasScrollAction())
            val beforeRevision=compose.runOnIdle{
                assertEquals(0,nav.inbox.list.firstVisibleItemIndex)
                assertEquals(0,nav.inbox.list.firstVisibleItemScrollOffset)
                nav.inbox.countRevision
            }
            val progress=SemanticsMatcher.keyIsDefined(SemanticsProperties.ProgressBarRangeInfo)
            list.performTouchInput{
                val start=Offset(width*.62f,20f*density)
                assertTrue(start.y+210f*density<height)
                down(start)
                repeat(12){i->
                    advanceEventTime(32L)
                    moveTo(start+Offset(0f,(i+1)*210f*density/12f))
                }
            }
            compose.waitUntil(3_000){compose.onAllNodes(progress).fetchSemanticsNodes().size==1}
            assertTrue(compose.onNode(progress).fetchSemanticsNode().config[SemanticsProperties.ProgressBarRangeInfo].current>=.99f)
            compose.runOnIdle{assertEquals(beforeRevision,nav.inbox.countRevision)}
            mark("armed")
            list.performTouchInput{up()}
            phase="held"
            compose.waitUntil(20_000){marker("held").isFile}
            compose.runOnIdle{assertEquals(beforeRevision+1,nav.inbox.countRevision)}
            val held=anchors()
            compose.onAllNodes(warning).assertCountEquals(0)
            captureProfile("guardian-inbox-retained-held",fullWindow=true)
            phase="failed-warning"
            mark("release")
            node(warning)
            val failed=anchors()
            captureProfile("guardian-inbox-retained-failed",fullWindow=true)
            phase="retry"
            val retryAction=node(retry)
            mark("retry")
            retryAction.performTouchInput{click()}
            compose.waitUntil(20_000){compose.onAllNodes(warning).fetchSemanticsNodes().isEmpty()}
            val recovered=anchors()
            mark("done")
            captureProfile("guardian-inbox-retained-recovered",fullWindow=true)
            compose.runOnIdle{assertEquals(WorkspacePage.Tabs,nav.page);assertEquals(SchoolTab.Messages,nav.tab);assertEquals(actor,model.session?.actor)}
            assertEquals(before,authority())
            val observations=JSONObject().put("caseId","UI-T09-07").put("owner","AK-035").put("widthDp",width).put("density",density.toDouble())
                .put("baseline",JSONArray(baseline.map(::boundaryRect))).put("held",JSONArray(held.map(::boundaryRect)))
                .put("failed",JSONArray(failed.map(::boundaryRect))).put("recovered",JSONArray(recovered.map(::boundaryRect)))
                .put("authorityUnchanged",true).put("anchorStayed",same(baseline,held)&&same(baseline,failed)&&same(baseline,recovered))
            context.filesDir.resolve("native-qa-inbox-retained.json").writeText(observations.toString())
            assertTrue("Inbox rows shifted on held/failed/recovered refresh: "+observations,same(baseline,held)&&same(baseline,failed)&&same(baseline,recovered))
        }catch(failure:Throwable){
            android.util.Log.e("MadrastyNativeQA","Native retained Inbox phase=$phase type=${failure.javaClass.simpleName}")
            runCatching{captureProfile("guardian-inbox-retained-diagnostic",fullWindow=true)}
            throw failure
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(30_000){!model.pending&&model.session==null}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun uiT0209NativeInboxSiblingBoundary(){
        val width=context.resources.configuration.screenWidthDp
        assertTrue(width in setOf(320,390))
        val chat=fixture.getJSONObject("chat")
        val thread=chat.getString("thread")
        val tail=chat.getString("verticalTail")
        val nav=SchoolNavigation()
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        val language=mutableStateOf("de")
        val density=context.resources.displayMetrics.density
        val inset=2*density
        var phase="setup"
        var geometry=""
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun authority()=runBlocking(Dispatchers.Main.immediate){
            val p=JSONObject(model.schoolRequest("/threads/$thread")).getJSONObject("data")
            listOf("lastSequence","readThroughSeq","pinned","muted","archived").map{p.getString(it)}
        }
        fun node(matcher:SemanticsMatcher,unmerged:Boolean=false):SemanticsNodeInteraction{
            compose.waitUntil(25_000){compose.onAllNodes(matcher,useUnmergedTree=unmerged).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher,useUnmergedTree=unmerged).assertIsDisplayed()
        }
        val preview=hasTestTag("thread-row-preview-"+thread)
        val primaryMatcher=hasClickAction() and hasAnyDescendant(preview)
        val actionMatcher=hasTestTag("thread-row-actions-"+thread) and hasClickAction()
        val samples=JSONArray()
        try{
            compose.setContent{InterfaceLanguageProvider(language.value,{}){SchoolTheme(darkMode=false){Surface{
                model.session?.let{SchoolWorkspace(model,it,nav)}
            }}}}
            instrumentation.runOnMainSync{model.signIn(email("guardian-ar"),password)}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            val before=authority()
            assertEquals(before[0],before[1])
            val contact=hasClickAction() and hasText("Kontakt",substring=false) and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab)
            node(contact).performTouchInput{click()}
            compose.waitUntil(20_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Messages}
            for((locale,labels) in listOf(
                "de" to listOf("Chat-Aktionen","Chat anheften"),
                "ar" to listOf("خيارات المحادثة","تثبيت المحادثة"),
            )){
                compose.runOnIdle{language.value=locale}
                phase="targets-"+locale
                val row=node(primaryMatcher,true).assertIsEnabled()
                val action=node(actionMatcher and hasContentDescription(labels[0])).assertIsEnabled()
                val a=row.fetchSemanticsNode().boundsInRoot
                val b=action.fetchSemanticsNode().boundsInRoot
                geometry="Sibling geometry Inbox locale=$locale width=$width primaryDp=${a.width/density}x${a.height/density} actionDp=${b.width/density}x${b.height/density} overlapDp2=${boundaryOverlap(a,b)/(density*density)}"
                verifyBoundarySize(a,density);verifyBoundarySize(b,density)
                assertTrue("Independent Inbox targets must not geometrically overlap",boundaryOverlap(a,b)<=1f)
                val left=b.center.x<a.center.x
                val actionEdge=Offset(if(left)b.right-inset else b.left+inset,b.center.y)
                captureProfile("guardian-inbox-sibling-"+locale+"-targets",fullWindow=true)
                phase="trailing-edge-"+locale
                actualBoundaryTap(action,actionEdge)
                node(hasAnyAncestor(isPopup()) and hasClickAction() and hasText(labels[1],substring=false)).assertIsEnabled()
                compose.runOnIdle{assertEquals(WorkspacePage.Tabs,nav.page);assertEquals(SchoolTab.Messages,nav.tab);assertEquals(actor,model.session?.actor)}
                assertEquals(before,authority())
                captureProfile("guardian-inbox-sibling-"+locale+"-menu",fullWindow=true)
                instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
                compose.waitUntil(15_000){compose.onAllNodes(isPopup()).fetchSemanticsNodes().isEmpty()}
                phase="row-edge-"+locale
                val fresh=node(primaryMatcher,true).assertIsEnabled()
                val r=fresh.fetchSemanticsNode().boundsInRoot
                val nextAction=node(actionMatcher and hasContentDescription(labels[0])).fetchSemanticsNode().boundsInRoot
                val p=Offset((if(left)nextAction.right+inset else nextAction.left-inset).coerceIn(r.left+inset,r.right-inset),
                    nextAction.center.y.coerceIn(r.top+inset,r.bottom-inset))
                assertTrue(p.x<nextAction.left||p.x>nextAction.right||p.y<nextAction.top||p.y>nextAction.bottom)
                actualBoundaryTap(fresh,p)
                compose.waitUntil(25_000){nav.page==WorkspacePage.Thread(thread)}
                val message=hasText(de.madrasty.app.ui.isolate(tail),substring=false)
                compose.waitUntil(25_000){compose.onAllNodes(message,useUnmergedTree=true).fetchSemanticsNodes().isNotEmpty()}
                compose.onNodeWithTag("chat-timeline-viewport").assertIsDisplayed()
                compose.onAllNodes(isPopup()).assertCountEquals(0)
                captureProfile("guardian-inbox-sibling-"+locale+"-opened",fullWindow=true)
                assertEquals(before,authority())
                instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
                compose.waitUntil(25_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Messages}
                node(actionMatcher)
                samples.put(JSONObject().put("locale",locale).put("primary",boundaryRect(a)).put("action",boundaryRect(b))
                    .put("overlapPx2",boundaryOverlap(a,b).toDouble()).put("menuStayedInCaller",true)
                    .put("exactThreadOpened",true).put("authorityUnchanged",true))
            }
            context.filesDir.resolve("native-qa-sibling-boundary.json").writeText(JSONObject()
                .put("caseId","UI-T02-09").put("owner","AK-035").put("widthDp",width).put("density",density.toDouble())
                .put("samples",samples).toString())
            assertTrue("Independent Inbox targets must not geometrically overlap",
                (0 until samples.length()).all{samples.getJSONObject(it).getDouble("overlapPx2")<=1.0})
        }catch(failure:Throwable){
            val line=failure.stackTrace.firstOrNull{it.className.startsWith(AuthenticatedJourneyTest::class.java.name)}?.lineNumber?:-1
            android.util.Log.e("MadrastyNativeQA","Native Inbox sibling phase=$phase sourceLine=$line type="+failure.javaClass.simpleName+" "+geometry)
            throw failure
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(30_000){!model.pending&&model.session==null}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun uiT0209NativeFamilySiblingBoundary(){
        val width=context.resources.configuration.screenWidthDp
        assertTrue(width in setOf(320,390))
        val data=fixture.getJSONObject("familyBoundary")
        val family=data.getString("family")
        val child=data.getString("child")
        val childName=data.getString("childName")
        val familyName=data.getString("familyName")
        val route=WorkspacePage.Family(group=family)
        val nav=SchoolNavigation().apply{tab=SchoolTab.Students;open(route)}
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        val language=mutableStateOf("de")
        val density=context.resources.displayMetrics.density
        val inset=2*density
        var phase="setup"
        var geometry=""
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun read(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).getJSONObject("data")}
        val groupPath="/school/families/$family"
        val payerPath="/finance/children/$child/payer"
        fun node(matcher:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(25_000){compose.onAllNodes(matcher).fetchSemanticsNodes().size==1}
            val n=compose.onNode(matcher)
            if(!n.isDisplayed())n.performScrollTo()
            return n.assertIsDisplayed()
        }
        val samples=JSONArray()
        try{
            compose.setContent{InterfaceLanguageProvider(language.value,{}){SchoolTheme(darkMode=false){Surface{
                model.session?.let{SchoolWorkspace(model,it,nav)}
            }}}}
            instrumentation.runOnMainSync{model.signIn(email("admin"),password)}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            val before=read(groupPath)
            val payerBefore=read(payerPath)
            assertEquals(child,payerBefore.getString("studentId"))
            assertEquals(1,before.getJSONArray("children").length())
            val groupBefore=before.toString()
            val payerInitial=payerBefore.toString()
            val primaryMatcher=hasClickAction() and hasText(de.madrasty.app.ui.isolate(childName),substring=false)
            for((locale,payerLabel) in listOf("de" to "Zahlungspflichtige Person","ar" to "مسؤول السداد")){
                compose.runOnIdle{language.value=locale}
                phase="targets-"+locale
                val actionMatcher=hasClickAction() and hasText(payerLabel,substring=false)
                node(hasText(de.madrasty.app.ui.isolate(familyName),substring=false))
                // Bring the full existing payer control into the viewport
                // before measuring its visible bounds and the adjacent child.
                node(actionMatcher).performScrollTo()
                val row=node(primaryMatcher).assertIsEnabled()
                val action=node(actionMatcher).assertIsEnabled()
                val a=row.fetchSemanticsNode().boundsInRoot
                val b=action.fetchSemanticsNode().boundsInRoot
                geometry="Sibling geometry Family locale=$locale width=$width primaryDp=${a.width/density}x${a.height/density} actionDp=${b.width/density}x${b.height/density} separationDp=${(b.top-a.bottom)/density} overlapDp2=${boundaryOverlap(a,b)/(density*density)}"
                verifyBoundarySize(a,density);verifyBoundarySize(b,density)
                assertTrue("Actual payer control is a separate following target",b.top>=a.bottom-1)
                val overlap=boundaryOverlap(a,b)
                assertTrue("Independent Family targets must not overlap",overlap<=1f)
                captureProfile("admin-family-sibling-"+locale+"-targets",fullWindow=true)
                phase="payer-edge-"+locale
                val liveAction=node(actionMatcher).assertIsEnabled()
                val bb=liveAction.fetchSemanticsNode().boundsInRoot
                actualBoundaryTap(liveAction,Offset(bb.center.x,bb.top+inset))
                compose.waitUntil(25_000){nav.page==WorkspacePage.FeeSettings(child)}
                node(hasText(childName,substring=true)).assertIsDisplayed()
                captureProfile("admin-family-sibling-"+locale+"-payer",fullWindow=true)
                assertEquals(payerInitial,read(payerPath).toString())
                instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
                compose.waitUntil(25_000){nav.page==route}
                phase="child-edge-"+locale
                val liveRow=node(primaryMatcher).assertIsEnabled()
                val freshAction=node(actionMatcher).assertIsEnabled()
                val aa=liveRow.fetchSemanticsNode().boundsInRoot
                val next=freshAction.fetchSemanticsNode().boundsInRoot
                actualBoundaryTap(liveRow,Offset(next.center.x.coerceIn(aa.left+inset,aa.right-inset),aa.bottom-inset))
                val field=node(hasSetTextAction() and hasText(childName,substring=false))
                field.assertTextContains(childName)
                compose.runOnIdle{assertEquals(route,nav.page);assertEquals(actor,model.session?.actor)}
                captureProfile("admin-family-sibling-"+locale+"-child",fullWindow=true)
                assertEquals(groupBefore,read(groupPath).toString())
                assertEquals(payerInitial,read(payerPath).toString())
                instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
                node(primaryMatcher)
                samples.put(JSONObject().put("locale",locale).put("primary",boundaryRect(a)).put("action",boundaryRect(b))
                    .put("overlapPx2",overlap.toDouble()).put("exactChildOpened",true).put("exactPayerOpened",true)
                    .put("authorityUnchanged",true))
            }
            context.filesDir.resolve("native-qa-sibling-boundary.json").writeText(JSONObject()
                .put("caseId","UI-T02-09").put("owner","AK-073/FamilyGroupScreen").put("widthDp",width)
                .put("density",density.toDouble()).put("samples",samples).toString())
        }catch(failure:Throwable){
            val line=failure.stackTrace.firstOrNull{it.className.startsWith(AuthenticatedJourneyTest::class.java.name)}?.lineNumber?:-1
            android.util.Log.e("MadrastyNativeQA","Native Family sibling phase=$phase sourceLine=$line type="+failure.javaClass.simpleName+" "+geometry)
            throw failure
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(30_000){!model.pending&&model.session==null}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun uiT1107NativeComposerGeometryAndRealIme(){
        val width=context.resources.configuration.screenWidthDp
        assertTrue(width in setOf(320,390))
        val fixtureChat=fixture.getJSONObject("composer")
        val thread=fixtureChat.getString("thread")
        val message=fixtureChat.getString("message")
        val contactId=fixtureChat.getString("contactId")
        val contactName=fixtureChat.getString("contactName")
        val nav=SchoolNavigation().apply{tab=SchoolTab.Messages}
        val language=mutableStateOf("de")
        val density=context.resources.displayMetrics.density
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        val samples=JSONArray()
        val geometryFailures=mutableListOf<String>()
        var phase="setup"
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun authority()=runBlocking(Dispatchers.Main.immediate){
            val t=JSONObject(model.schoolRequest("/threads/$thread")).getJSONObject("data")
            check(t.getBoolean("canReply"))
            val c=JSONObject(model.schoolRequest("/directory/$contactId")).getJSONObject("data")
            check(c.getString("id")==contactId)
            listOf(t.getString("lastSequence"),t.getString("readThroughSeq"),t.getString("pinned"),
                t.getString("muted"),t.getString("archived"),c.optString("directThreadId"))
        }
        fun visible(m:SemanticsMatcher):SemanticsNodeInteraction{
            val target=compose.onNode(m)
            compose.waitUntil(25_000){runCatching{target.isDisplayed()}.getOrDefault(false)}
            return target.assertIsDisplayed()
        }
        fun frame():Pair<android.graphics.Rect,Offset>{
            var result:Pair<android.graphics.Rect,Offset>?=null
            instrumentation.runOnMainSync{
                val view=android.view.inspector.WindowInspector.getGlobalWindowViews().first{it.hasWindowFocus()&&it.rootWindowInsets!=null}
                val rect=android.graphics.Rect()
                view.getWindowVisibleDisplayFrame(rect)
                val screen=IntArray(2);val window=IntArray(2)
                view.getLocationOnScreen(screen);view.getLocationInWindow(window)
                result=rect to Offset((screen[0]-window[0]).toFloat(),(screen[1]-window[1]).toFloat())
            }
            return requireNotNull(result)
        }
        fun measure(owner:String,locale:String,stage:String,expectIme:Boolean,empty:Boolean,shot:Boolean=true):Float{
            phase="$owner-$locale-$stage"
            val editor=visible(hasTestTag("chat-input"))
            val primary=visible(hasTestTag(if(empty)"chat-voice-action" else "chat-send-action"))
            primary.assertIsEnabled()
            compose.onAllNodesWithTag(if(empty)"chat-send-action" else "chat-voice-action").assertCountEquals(0)
            val attachment=visible(hasContentDescription(if(locale=="de")"Anhang hinzufügen" else "إضافة مرفق"))
            val camera=if(owner=="thread")visible(hasContentDescription(if(locale=="de")"Foto aufnehmen" else "تصوير"))else null
            val (frame,origin)=frame()
            val ime=focusedImeVisible()
            assertEquals("Actual keyboard state $phase",expectIme,ime)
            fun screenBounds(n:SemanticsNodeInteraction)=n.fetchSemanticsNode().boundsInWindow.translate(origin)
            val field=screenBounds(editor)
            val controls=listOfNotNull(screenBounds(attachment),camera?.let{screenBounds(it)},screenBounds(primary))
            val items=(controls+field).sortedBy{it.left}
            val gaps=items.zipWithNext{a,b->(b.left-a.right)/density}
            val record=JSONObject().put("owner",owner).put("locale",locale).put("stage",stage).put("ime",ime)
                .put("frame",JSONArray(listOf(frame.left,frame.top,frame.right,frame.bottom)))
                .put("field",boundaryRect(field)).put("controls",JSONArray(controls.map{boundaryRect(it)}))
                .put("gapsDp",JSONArray(gaps.map{it.toDouble()}))
            fun checkGeometry(ok:Boolean,criterion:String){if(!ok)geometryFailures.add("$phase $criterion "+record.toString())}
            checkGeometry(controls.all{it.width>=48*density-1&&it.height>=48*density-1},"target >=48dp")
            checkGeometry(field.height>=48*density-1&&field.height<=140*density+1,"field 48..140dp")
            checkGeometry(gaps.all{it>=8-1/density},"gap >=8dp")
            checkGeometry(items.all{it.left>=frame.left-1&&it.right<=frame.right+1&&it.top>=frame.top-1&&it.bottom<=frame.bottom+1},"above actual IME and within visible window")
            if(shot)captureProfile("guardian-composer-$owner-$locale-$stage",fullWindow=true)
            samples.put(record)
            return field.height
        }
        try{
            compose.setContent{InterfaceLanguageProvider(language.value,{}){SchoolTheme(darkMode=false){Surface{
                model.session?.let{SchoolWorkspace(model,it,nav)}
            }}}}
            instrumentation.runOnMainSync{model.signIn(email("guardian-ar"),password)}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            val before=authority()
            assertEquals(before[0],before[1])
            for(locale in listOf("de","ar")){
                compose.runOnIdle{language.value=locale}
                for(owner in listOf("thread","first-contact")){
                    phase="$owner-$locale-open"
                    val route=if(owner=="thread")WorkspacePage.Thread(thread) else WorkspacePage.Directory
                    compose.runOnIdle{nav.open(route)}
                    if(owner=="thread"){
                        visible(hasText(de.madrasty.app.ui.isolate(message),substring=false))
                    }else{
                        val all=hasText(if(locale=="de")"Alle Personen" else "كل الأشخاص",substring=false) and hasClickAction()
                        compose.onAllNodes(all).assertCountEquals(0)
                        val contact=hasText(de.madrasty.app.ui.isolate(contactName),substring=false) and hasClickAction()
                        visible(contact).performClick()
                    }
                    val input=visible(hasTestTag("chat-input"))
                    input.assertTextContains("")
                    measure(owner,locale,"empty",false,true)
                    input.performClick()
                    compose.waitUntil(15_000){focusedImeVisible()}
                    val short=if(locale=="de")"Bitte morgen mitbringen" else "يرجى إحضار الدفتر غدا"
                    input.performTextReplacement(short)
                    input.assertTextContains(short)
                    val shortHeight=measure(owner,locale,"short-ime",true,false)
                    instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_ENTER)
                    input.assertTextContains(short+"\n")
                    val long=(1..14).joinToString("\n"){index->(if(locale=="de")"Zeile " else "سطر ")+index+" "+short}
                    input.performTextReplacement(long)
                    input.assertTextContains(long)
                    val longHeight=measure(owner,locale,"long-end",true,false)
                    assertTrue("Long multiline draft grows before scrolling",longHeight>shortHeight+1)
                    // The actual text layout must be taller than its bounded field.
                    val layouts=mutableListOf<androidx.compose.ui.text.TextLayoutResult>()
                    input.performSemanticsAction(SemanticsActions.GetTextLayoutResult){assertTrue(it(layouts))}
                    assertTrue("Long draft produces real text layout",layouts.isNotEmpty())
                    val layout=layouts.first()
                    assertTrue("Real multiline layout exceeds visible capped field",layout.lineCount>=14&&layout.getLineBottom(layout.lineCount-1)>longHeight)
                    input.performSemanticsAction(SemanticsActions.SetSelection){assertTrue(it(0,0,false))}
                    input.assertTextContains(long)
                    measure(owner,locale,"long-start",true,false)
                    input.performTextReplacement("")
                    measure(owner,locale,"cleared-ime",true,true,shot=false)
                    dismissVisibleImeUsingSystemBack{
                        compose.runOnIdle{assertEquals(route,nav.page)}
                        visible(hasTestTag("chat-voice-action"))
                    }
                    measure(owner,locale,"cleared",false,true)
                    compose.runOnIdle{
                        assertEquals(route,nav.page)
                        assertEquals(actor,model.session?.actor)
                        nav.back()
                    }
                    assertEquals(before,authority())
                }
            }
            context.filesDir.resolve("native-qa-composer-geometry.json").writeText(JSONObject()
                .put("caseId","UI-T11-07").put("owner","AK-025/AK-027/AK-056").put("widthDp",width)
                .put("density",density.toDouble()).put("samples",samples).put("authorityUnchanged",true).toString())
            assertTrue("Composer geometry REDs: "+geometryFailures.joinToString("\n"),geometryFailures.isEmpty())
        }catch(failure:Throwable){
            val line=failure.stackTrace.firstOrNull{it.className.startsWith(AuthenticatedJourneyTest::class.java.name)}?.lineNumber?:-1
            android.util.Log.e("MadrastyNativeQA","Native composer phase=$phase sourceLine=$line type="+failure.javaClass.simpleName)
            geometryFailures.take(8).forEach{android.util.Log.e("MadrastyNativeQA","Native composer geometry "+it)}
            runCatching{captureProfile("guardian-composer-failure",fullWindow=true)}
            throw failure
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(30_000){!model.pending&&model.session==null}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun uiT0307NativeAdaptiveBrowseActualWidth(){
        val deviceWidth=context.resources.configuration.screenWidthDp
        assertEquals(840,deviceWidth)
        val data=fixture.getJSONObject("adaptiveBrowse")
        val contactId=data.getString("contactId")
        val contactName=data.getString("contactName")
        val invoice=data.getString("invoice")
        val nav=SchoolNavigation().apply{tab=SchoolTab.Messages}
        val activeNav=mutableStateOf(nav)
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        val language=mutableStateOf("de")
        val available=mutableStateOf(600)
        val density=context.resources.displayMetrics.density
        val samples=JSONArray()
        val budgetFailures=mutableListOf<String>()
        val draft="QA adaptive contact draft"
        var phase="setup"
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun authority()=runBlocking(Dispatchers.Main.immediate){
            val person=JSONObject(model.schoolRequest("/directory/$contactId")).getJSONObject("data")
            check(person.getString("id")==contactId&&person.getString("displayName")==contactName)
            val item=JSONObject(model.schoolRequest("/finance/invoices/$invoice")).getJSONObject("data")
            check(item.getString("id")==invoice&&item.getLong("balanceMinor")==1234L)
            listOf(person.optString("directThreadId"),item.getString("revision"),item.getString("state"),
                item.getString("totalMinor"),item.getString("balanceMinor"),item.getJSONArray("lines").toString())
        }
        fun visible(m:SemanticsMatcher,unmerged:Boolean=false):SemanticsNodeInteraction{
            val target=compose.onNode(m,useUnmergedTree=unmerged)
            compose.waitUntil(25_000){runCatching{target.isDisplayed()}.getOrDefault(false)}
            return target.assertIsDisplayed()
        }
        fun inside(a:androidx.compose.ui.geometry.Rect,b:androidx.compose.ui.geometry.Rect)=
            a.left>=b.left-1f&&a.right<=b.right+1f&&a.top>=b.top-1f&&a.bottom<=b.bottom+1f
        fun close(a:Float,b:Float)=kotlin.math.abs(a-b)<=1f
        fun measureRoot(tag:String,width:Int):Pair<androidx.compose.ui.geometry.Rect,androidx.compose.ui.geometry.Rect>{
            compose.runOnIdle{available.value=width}
            compose.waitUntil(25_000){
                val nodes=compose.onAllNodesWithTag(tag,useUnmergedTree=true).fetchSemanticsNodes()
                nodes.size==1&&close(nodes.single().boundsInRoot.width,width*density)
            }
            val host=visible(hasTestTag("adaptive-browse-host"),true).fetchSemanticsNode().boundsInRoot
            val root=visible(hasTestTag(tag),true).fetchSemanticsNode().boundsInRoot
            assertTrue("Actual owner fills measured available width",close(root.width,host.width)&&inside(root,host))
            assertFalse("Adaptive browse measured with real IME hidden",focusedImeVisible())
            compose.onAllNodesWithTag("thread-adaptive-list",useUnmergedTree=true).assertCountEquals(0)
            compose.onAllNodesWithTag("thread-adaptive-detail",useUnmergedTree=true).assertCountEquals(0)
            compose.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.HorizontalScrollAxisRange),useUnmergedTree=true).assertCountEquals(0)
            return host to root
        }
        // D15 constrains the actual reading scroll column and the actual editable field,
        // not the outer FinancePage viewport or the width of one short label.
        fun readingBudget(root:androidx.compose.ui.geometry.Rect,stage:String):Float{
            val scroll=visible(SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange) and hasParent(hasTestTag("finance-page-viewport")),true)
                .fetchSemanticsNode().boundsInRoot
            assertTrue("Actual reading scroll column remains inside the authorized pane",inside(scroll,root)&&scroll.width>0)
            if(scroll.width>760*density+1f)budgetFailures.add("$stage reading=${scroll.width/density}dp >760dp")
            return scroll.width/density
        }
        try{
            compose.setContent{
                InterfaceLanguageProvider(language.value,{}){SchoolTheme(darkMode=false){Surface{
                    Box(Modifier.fillMaxSize(),contentAlignment=Alignment.Center){
                        Box(Modifier.width(available.value.dp).fillMaxHeight().testTag("adaptive-browse-host")){
                            model.session?.let{SchoolWorkspace(model,it,activeNav.value)}
                        }
                    }
                }}}
            }
            instrumentation.runOnMainSync{model.signIn(email("guardian-ar"),password)}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            val before=authority()
            for(locale in listOf("de","ar")){
                compose.runOnIdle{language.value=locale}
                for(owner in listOf("directory","invoice")){
                    phase="$owner-$locale-open"
                    val route=if(owner=="directory")WorkspacePage.Directory else WorkspacePage.Invoices(id=invoice)
                    compose.runOnIdle{available.value=600;nav.open(route)}
                    val tag=if(owner=="directory")"directory-viewport" else "finance-page-viewport"
                    val name=hasText(de.madrasty.app.ui.isolate(contactName),substring=false)
                    val input=hasTestTag("chat-input")
                    val fee=hasText(de.madrasty.app.ui.isolate(data.getString(if(locale=="de")"titleDe" else "titleAr")),substring=false)
                    val amount=de.madrasty.app.ui.isolate(de.madrasty.app.ui.formatMoney(1234L,"EUR",java.util.Locale.forLanguageTag(locale)))
                    if(owner=="directory"){
                        visible(name and hasClickAction()).performClick()
                        visible(input).performClick().performTextInput(draft)
                        dismissVisibleImeUsingSystemBack{
                            compose.runOnIdle{assertEquals(route,nav.page)}
                            visible(input).assertTextContains(draft)
                        }
                    }else visible(fee)
                    for((stage,width) in listOf("600" to 600,"703" to 703,"704" to 704,"840" to 840,"collapse" to 600)){
                        phase="$owner-$locale-$stage"
                        val (host,root)=measureRoot(tag,width)
                        val readingWidth=if(owner=="invoice")readingBudget(root,phase) else null
                        val composerGeometry=if(owner=="directory")adaptiveComposerBounds(locale,"first-contact",root,density) else JSONObject.NULL
                        val content=if(owner=="directory"){
                            val editor=visible(input)
                            editor.assertTextContains(draft)
                            listOf(visible(name,true).fetchSemanticsNode().boundsInRoot,editor.fetchSemanticsNode().boundsInRoot)
                        }else{
                            val title=visible(fee).fetchSemanticsNode().boundsInRoot
                            val amounts=compose.onAllNodesWithText(amount,substring=false,useUnmergedTree=true).fetchSemanticsNodes()
                            assertTrue("Exact authoritative amount on same fee row",amounts.any{r->
                                val b=r.boundsInRoot
                                inside(b,root)&&b.top<title.bottom&&b.bottom>title.top
                            })
                            listOf(title,amounts.first{r->val b=r.boundsInRoot;inside(b,root)&&b.top<title.bottom&&b.bottom>title.top}.boundsInRoot)
                        }
                        assertTrue("Actual selected record and action/content remain in pane",content.all{inside(it,root)&&it.width>0&&it.height>0})
                        compose.runOnIdle{assertEquals(route,nav.page);assertEquals(actor,model.session?.actor)}
                        assertEquals(before,authority())
                        captureProfile("guardian-adaptive-browse-$owner-$locale-$stage",fullWindow=true)
                        samples.put(JSONObject().put("owner",owner).put("locale",locale).put("stage",stage).put("requestedDp",width)
                            .put("host",boundaryRect(host)).put("root",boundaryRect(root)).put("content",JSONArray(content.map{boundaryRect(it)}))
                            .put("selectedRecordRetained",true).put("authorityUnchanged",true).put("composerGeometry",composerGeometry)
                            .put("readingWidthDp",readingWidth?.toDouble()?:JSONObject.NULL).put("formWidthDp",JSONObject.NULL))
                    }
                    if(owner=="directory")visible(input).performTextReplacement("")
                    compose.runOnIdle{nav.back()}
                }
            }
            // New actor/session gets a separate navigation instance. Reuse the issued invoice,
            // not the Guardian's navigation, draft, or retained authority.
            instrumentation.runOnMainSync{model.signOut(false)}
            compose.waitUntil(30_000){!model.pending&&model.session==null}
            val staffNav=SchoolNavigation().apply{tab=SchoolTab.More}
            compose.runOnIdle{activeNav.value=staffNav;language.value="de"}
            instrumentation.runOnMainSync{model.signIn(email("admin"),password)}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            val staffActor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,staffActor.persona)
            fun staffRead()=runBlocking(Dispatchers.Main.immediate){
                JSONObject(model.schoolRequest("/finance/invoices/$invoice")).getJSONObject("data")
            }
            val staffItem=staffRead()
            assertEquals(invoice,staffItem.getString("id"))
            assertEquals(1234L,staffItem.getLong("balanceMinor"))
            assertTrue(staffItem.getJSONObject("correction").getBoolean("canCancel"))
            val staffBefore=staffItem.toString()
            fun scrollVisible(m:SemanticsMatcher):SemanticsNodeInteraction{
                compose.waitUntil(25_000){compose.onAllNodes(m).fetchSemanticsNodes().size==1}
                return compose.onNode(m).performScrollTo().assertIsDisplayed()
            }
            for(locale in listOf("de","ar")){
                compose.runOnIdle{language.value=locale;available.value=600}
                val route=WorkspacePage.Invoices(id=invoice)
                compose.runOnIdle{staffNav.open(route)}
                val number=hasText(de.madrasty.app.ui.isolate(staffItem.getString("invoiceNumber")),substring=false) and !hasClickAction()
                val pupil=hasText(de.madrasty.app.ui.isolate(staffItem.getString("studentName")),substring=false) and !hasClickAction()
                val correction=hasClickAction() and hasText(if(locale=="de")"Rechnung korrigieren" else "تصحيح الفاتورة",substring=false)
                val field=hasSetTextAction() and hasText(if(locale=="de")"Begründung" else "السبب",substring=false)
                val submit=hasClickAction() and hasText(if(locale=="de")"Rechnung stornieren" else "تأكيد إلغاء الفاتورة",substring=false)
                val reason=if(locale=="de")"QA adaptive reason, not saved" else "سبب تجريبي دون حفظ"
                scrollVisible(number)
                for(owner in listOf("staff-invoice-document","staff-invoice-correction")){
                    phase="$owner-$locale-open"
                    if(owner=="staff-invoice-correction"){
                        scrollVisible(correction).performClick()
                        // A semantics text replacement can request the keyboard asynchronously.
                        // First establish the actual focused IME, then dismiss it using the existing
                        // system Back helper; do not sample geometry during its opening animation.
                        scrollVisible(field).performClick()
                        compose.waitUntil(10_000){focusedImeVisible()}
                        scrollVisible(field).performTextReplacement(reason)
                        dismissVisibleImeUsingSystemBack{
                            compose.runOnIdle{assertEquals(route,staffNav.page)}
                            scrollVisible(field).assertTextContains(reason)
                        }
                    }
                    for((stage,width) in listOf("600" to 600,"703" to 703,"704" to 704,"840" to 840,"collapse" to 600)){
                        phase="$owner-$locale-$stage"
                        val (host,root)=measureRoot("finance-page-viewport",width)
                        val readingWidth=readingBudget(root,phase)
                        val content=if(owner=="staff-invoice-document"){
                            compose.onAllNodes(field).assertCountEquals(0)
                            scrollVisible(number)
                            listOf(visible(number).fetchSemanticsNode().boundsInRoot,visible(pupil).fetchSemanticsNode().boundsInRoot)
                        }else{
                            scrollVisible(submit).assertIsEnabled()
                            val input=scrollVisible(field).assertTextContains(reason)
                            listOf(input.fetchSemanticsNode().boundsInRoot,visible(submit).fetchSemanticsNode().boundsInRoot)
                        }
                        assertTrue("Actual authorized staff record/action stays inside pane",content.all{inside(it,root)&&it.width>0&&it.height>0})
                        val formWidth=if(owner=="staff-invoice-correction")content.first().width/density else null
                        if(formWidth!=null&&formWidth>640+1f/density)budgetFailures.add("$phase correction=$formWidth dp >640dp")
                        compose.runOnIdle{assertEquals(route,staffNav.page);assertEquals(staffActor,model.session?.actor)}
                        assertEquals(staffBefore,staffRead().toString())
                        if(stage=="600"||stage=="840")captureProfile("guardian-adaptive-browse-$owner-$locale-$stage",fullWindow=true)
                        samples.put(JSONObject().put("owner",owner).put("persona","admin").put("locale",locale).put("stage",stage).put("requestedDp",width)
                            .put("host",boundaryRect(host)).put("root",boundaryRect(root)).put("content",JSONArray(content.map{boundaryRect(it)}))
                            .put("selectedRecordRetained",true).put("authorityUnchanged",true).put("composerGeometry",JSONObject.NULL)
                            .put("readingWidthDp",readingWidth.toDouble()).put("formWidthDp",formWidth?.toDouble()?:JSONObject.NULL))
                    }
                }
                scrollVisible(field).performClick()
                compose.waitUntil(10_000){focusedImeVisible()}
                scrollVisible(field).performTextReplacement("")
                dismissVisibleImeUsingSystemBack{compose.runOnIdle{assertEquals(route,staffNav.page)}}
                compose.runOnIdle{staffNav.back()}
            }
            phase="D15-content-width-budgets"
            context.filesDir.resolve("native-qa-adaptive-browse.json").writeText(JSONObject()
                .put("caseId","UI-T03-07").put("owners",JSONArray(listOf("AK-056","AK-044"))).put("widthDp",deviceWidth)
                .put("density",density.toDouble()).put("samples",samples).toString())
            assertTrue("Actual D15 Native Invoice width budget violations: "+budgetFailures.joinToString("; "),budgetFailures.isEmpty())
        }catch(failure:Throwable){
            val line=failure.stackTrace.firstOrNull{it.className.startsWith(AuthenticatedJourneyTest::class.java.name)}?.lineNumber?:-1
            android.util.Log.e("MadrastyNativeQA","Native adaptive browse phase=$phase sourceLine=$line type="+failure.javaClass.simpleName)
            runCatching{captureProfile("guardian-adaptive-browse-failure",fullWindow=true)}
            throw failure
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(30_000){!model.pending&&model.session==null}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    // The compact composer source changed after the first wide adaptive
    // witness. Measure actual post-fix controls in the selected detail pane,
    // including the 360dp minimum split pane, rather than reusing old geometry.
    private fun adaptiveComposerBounds(locale:String,owner:String,pane:androidx.compose.ui.geometry.Rect,density:Float):JSONObject {
        fun actual(matcher:SemanticsMatcher):androidx.compose.ui.geometry.Rect {
            val node=compose.onNode(matcher)
            compose.waitUntil(25_000){runCatching{node.isDisplayed()}.getOrDefault(false)}
            return node.assertIsDisplayed().fetchSemanticsNode().boundsInRoot
        }
        val field=actual(hasTestTag("chat-input"))
        val send=actual(hasTestTag("chat-send-action"))
        compose.onNodeWithTag("chat-send-action").assertIsEnabled()
        compose.onAllNodesWithTag("chat-voice-action").assertCountEquals(0)
        val attach=actual(hasContentDescription(if(locale=="de")"Anhang hinzufügen" else "إضافة مرفق"))
        val camera=if(owner=="thread")actual(hasContentDescription(if(locale=="de")"Foto aufnehmen" else "تصوير"))else null
        val controls=listOfNotNull(attach,camera,send)
        val items=(controls+field).sortedBy{it.left}
        val gaps=items.zipWithNext{a,b->(b.left-a.right)/density}
        val record=JSONObject().put("field",boundaryRect(field)).put("controls",JSONArray(controls.map{boundaryRect(it)}))
            .put("gapsDp",JSONArray(gaps.map{it.toDouble()}))
        assertTrue("Adaptive composer actual controls >=48dp: $record",controls.all{it.width>=48*density-1&&it.height>=48*density-1})
        assertTrue("Adaptive composer field 48..140dp: $record",field.height>=48*density-1&&field.height<=140*density+1)
        assertTrue("Adaptive composer gap >=8dp: $record",gaps.all{it>=8-1/density})
        assertTrue("Adaptive composer fully contained in active pane: $record",items.all{
            it.left>=pane.left-1&&it.right<=pane.right+1&&it.top>=pane.top-1&&it.bottom<=pane.bottom+1
        })
        return record
    }

    @Test fun uiT0307NativeAdaptiveThreadActualWidth(){
        val deviceWidth=context.resources.configuration.screenWidthDp
        assertEquals(840,deviceWidth)
        val chat=fixture.getJSONObject("chat")
        val activeNav=mutableStateOf(SchoolNavigation().apply{tab=SchoolTab.Messages})
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        val language=mutableStateOf("de")
        val available=mutableStateOf(703)
        val density=context.resources.displayMetrics.density
        val samples=JSONArray()
        val draft="QA adaptive draft 704"
        var phase="setup"
        var geometry=""
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun authority(thread:String)=runBlocking(Dispatchers.Main.immediate){
            val p=JSONObject(model.schoolRequest("/threads/$thread")).getJSONObject("data")
            check(p.getBoolean("canReply"))
            listOf("lastSequence","readThroughSeq","pinned","muted","archived").map{p.getString(it)}
        }
        fun node(matcher:SemanticsMatcher,unmerged:Boolean=false):SemanticsNodeInteraction{
            compose.waitUntil(25_000){compose.onAllNodes(matcher,useUnmergedTree=unmerged).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher,useUnmergedTree=unmerged).assertIsDisplayed()
        }
        fun rect(tag:String)=node(hasTestTag(tag),true).fetchSemanticsNode().boundsInRoot
        fun close(a:Float,b:Float)=kotlin.math.abs(a-b)<=1f
        fun inside(a:androidx.compose.ui.geometry.Rect,b:androidx.compose.ui.geometry.Rect)=
            a.left>=b.left-1f&&a.right<=b.right+1f&&a.top>=b.top-1f&&a.bottom<=b.bottom+1f
        try{
            compose.setContent{
                InterfaceLanguageProvider(language.value,{}){SchoolTheme(darkMode=false){Surface{
                    Box(Modifier.fillMaxSize(),contentAlignment=Alignment.Center){
                        Box(Modifier.width(available.value.dp).fillMaxHeight()){
                            model.session?.let{SchoolWorkspace(model,it,activeNav.value)}
                        }
                    }
                }}}
            }
            for(persona in listOf(Persona.Guardian,Persona.Admin)){
            val admin=persona==Persona.Admin
            val thread=chat.getString(if(admin)"adminThread" else "thread")
            val tail=chat.getString(if(admin)"adminTail" else "verticalTail")
            val nav=SchoolNavigation().apply{tab=SchoolTab.Messages}
            compose.runOnIdle{activeNav.value=nav;available.value=703;language.value="de"}
            instrumentation.runOnMainSync{model.signIn(email(if(admin)"admin" else "guardian-ar"),password)}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            val actor=requireNotNull(model.session).actor
            assertEquals(persona,actor.persona)
            val before=authority(thread)
            assertEquals(before[0],before[1])
            val inboxRow=hasTestTag("thread-row-actions-"+thread)
            node(inboxRow)
            compose.runOnIdle{nav.open(WorkspacePage.Thread(thread))}
            val tailMatcher=hasText(de.madrasty.app.ui.isolate(tail),substring=false)
            compose.waitUntil(25_000){compose.onAllNodes(tailMatcher,useUnmergedTree=true).fetchSemanticsNodes().isNotEmpty()}
            val input=hasTestTag("chat-input")
            node(input).performClick().performTextInput(draft)
            // Wait for the real IME to open before dismissing; an early hidden
            // inset sample can otherwise race a pending keyboard show.
            dismissVisibleImeUsingSystemBack{
                compose.runOnIdle{assertEquals(WorkspacePage.Thread(thread),nav.page)}
                node(input).assertTextContains(draft)
            }
            for(locale in listOf("de","ar")){
                compose.runOnIdle{language.value=locale}
                for(width in listOf(600,703,704,840,703)){
                    phase="$persona-$locale-$width"
                    compose.runOnIdle{available.value=width}
                    compose.waitUntil(25_000){
                        val nodes=compose.onAllNodesWithTag("thread-adaptive-available",useUnmergedTree=true).fetchSemanticsNodes()
                        nodes.size==1&&close(nodes.single().boundsInRoot.width,width*density)
                    }
                    assertFalse("Adaptive browse is measured with the real IME hidden",focusedImeVisible())
                    val root=rect("thread-adaptive-available")
                    val detail=rect("thread-adaptive-detail")
                    val timeline=rect("chat-timeline-viewport")
                    val editor=node(input)
                    editor.assertTextContains(draft)
                    assertTrue("Timeline and composer must be inside detail",inside(timeline,detail)&&inside(editor.fetchSemanticsNode().boundsInRoot,detail))
                    val composerGeometry=adaptiveComposerBounds(locale,"thread",detail,density)
                    if(admin){
                        val sender=node(hasText(if(locale=="de")"Gemeinsamer Chat als Schulverwaltung" else "محادثة مشتركة باسم إدارة المدرسة",substring=false)).fetchSemanticsNode().boundsInRoot
                        assertTrue("Actual Admin sender context stays within selected thread",inside(sender,detail))
                    }
                    val split=width>=704
                    val list=if(split)rect("thread-adaptive-list") else null
                    geometry="requested=$width actual="+root.width/density+" detail="+detail.width/density+" list="+(list?.width?.div(density))
                    assertTrue("Detail stays in available pane",inside(detail,root))
                    if(list!=null){
                        // Lazy list semantics can exist before the newly mounted pane is visibly laid out.
                        val visibleRow=compose.onNode(inboxRow)
                        try{
                            compose.waitUntil(25_000){runCatching{visibleRow.isDisplayed()}.getOrDefault(false)}
                        }catch(failure:Throwable){
                            val nodes=compose.onAllNodes(inboxRow,useUnmergedTree=true).fetchSemanticsNodes()
                            geometry+=" ime="+focusedImeVisible()+" rowCount="+nodes.size+" rowBounds="+nodes.map{boundaryRect(it.boundsInRoot)}+" listBounds="+boundaryRect(list)+" rootBounds="+boundaryRect(root)
                            throw failure
                        }
                        visibleRow.assertIsDisplayed()
                        assertTrue("Inbox action remains inside the list pane",inside(visibleRow.fetchSemanticsNode().boundsInRoot,list))
                        assertTrue("List >=320dp and detail >=360dp",list.width>=320*density-1f&&detail.width>=360*density-1f)
                        assertTrue("Both pane bounds within measured available width",inside(list,root))
                        val gap=if(list.left<detail.left)detail.left-list.right else list.left-detail.right
                        assertTrue("24dp gap with no overlap",close(gap,24*density))
                        assertTrue("Exact width allocation",close(list.width+gap+detail.width,root.width))
                        assertTrue("Mirrored pane placement",if(locale=="ar")list.left>detail.left else list.left<detail.left)
                    }else{
                        compose.onAllNodesWithTag("thread-adaptive-list",useUnmergedTree=true).assertCountEquals(0)
                        compose.onAllNodes(inboxRow).assertCountEquals(0)
                        assertTrue("Single pane fills measured width",close(detail.width,root.width))
                    }
                    compose.runOnIdle{
                        assertEquals(WorkspacePage.Thread(thread),nav.page)
                        assertEquals(SchoolTab.Messages,nav.tab)
                        assertEquals(actor,model.session?.actor)
                    }
                    assertEquals(before,authority(thread))
                    // The duplicate 703 sample proves collapse after expansion.
                    val stage=if(samples.length()%5==4)"collapse" else width.toString()
                    captureProfile("guardian-adaptive-${if(admin)"admin-" else ""}$locale-$stage",fullWindow=true)
                    samples.put(JSONObject().put("persona",if(admin)"admin" else "guardian").put("locale",locale).put("stage",stage).put("requestedDp",width)
                        .put("root",boundaryRect(root)).put("detail",boundaryRect(detail))
                        .put("list",list?.let{boundaryRect(it)}?:JSONObject.NULL)
                        .put("draftRetained",true).put("authorityUnchanged",true).put("composerGeometry",composerGeometry))
                }
            }
            instrumentation.runOnMainSync{model.signOut(false)}
            compose.waitUntil(30_000){!model.pending&&model.session==null}
            }
            context.filesDir.resolve("native-qa-adaptive-thread.json").writeText(JSONObject()
                .put("caseId","UI-T03-07").put("owner","AK-064/AK-035").put("deviceWidthDp",deviceWidth)
                .put("density",density.toDouble()).put("samples",samples).toString())
        }catch(failure:Throwable){
            runCatching{captureProfile("guardian-adaptive-failure",fullWindow=true)}
            val line=failure.stackTrace.firstOrNull{it.className.startsWith(AuthenticatedJourneyTest::class.java.name)}?.lineNumber?:-1
            android.util.Log.e("MadrastyNativeQA","Native adaptive phase=$phase sourceLine=$line type="+failure.javaClass.simpleName+" "+geometry)
            throw failure
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(30_000){!model.pending&&model.session==null}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun uiT0302NativeFamilySingleBackOwner(){
        val width=context.resources.configuration.screenWidthDp
        assertTrue(width in setOf(320,390))
        val data=fixture.getJSONObject("familyBoundary")
        val family=data.getString("family")
        val child=data.getString("child")
        val childName=data.getString("childName")
        val familyName=data.getString("familyName")
        val route=WorkspacePage.Family(group=family)
        val nav=SchoolNavigation().apply{tab=SchoolTab.Students;open(route)}
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        val language=mutableStateOf("de")
        var phase="setup"
        var observation=""
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun read(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).getJSONObject("data").toString()}
        fun node(matcher:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(25_000){compose.onAllNodes(matcher).fetchSemanticsNodes().size==1}
            val n=compose.onNode(matcher)
            if(!n.isDisplayed())n.performScrollTo()
            return n.assertIsDisplayed()
        }
        val groupMatcher=hasText(de.madrasty.app.ui.isolate(familyName),substring=false)
        val childMatcher=hasClickAction() and hasText(de.madrasty.app.ui.isolate(childName),substring=false)
        val childField=hasSetTextAction() and hasText(childName,substring=false)
        val locales=listOf("de" to "Zurück","ar" to "عودة")
        val samples=JSONArray()
        try{
            compose.setContent{InterfaceLanguageProvider(language.value,{}){SchoolTheme(darkMode=false){Surface{
                model.session?.let{SchoolWorkspace(model,it,nav)}
            }}}}
            instrumentation.runOnMainSync{model.signIn(email("admin"),password)}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            val groupPath="/school/families/$family"
            val payerPath="/finance/children/$child/payer"
            val before=read(groupPath)
            val payerBefore=read(payerPath)
            // Preserve bilingual RED captures before asserting the single-owner contract.
            val groupCounts=mutableListOf<Int>()
            for((locale,label) in locales){
                compose.runOnIdle{language.value=locale}
                phase="group-"+locale
                node(groupMatcher)
                val count=compose.onAllNodes(hasClickAction() and hasText(label,substring=false)).fetchSemanticsNodes().size
                groupCounts.add(count)
                observation="Group Back controls width=$width counts=$groupCounts"
                captureProfile("admin-family-back-"+locale+"-group",fullWindow=true)
            }
            assertEquals("External Family detail must expose exactly one Back owner in each locale",listOf(1,1),groupCounts)
            for((locale,label) in locales){
                compose.runOnIdle{language.value=locale;if(nav.page!=route)nav.open(route)}
                node(groupMatcher)
                val backMatcher=hasClickAction() and hasText(label,substring=false)
                phase="child-"+locale
                node(childMatcher).performTouchInput{click()}
                node(childField)
                val childCount=compose.onAllNodes(backMatcher).fetchSemanticsNodes().size
                observation="Child Back controls width=$width locale=$locale count=$childCount"
                assertEquals("Child detail must expose exactly one Back owner",1,childCount)
                node(backMatcher).performTouchInput{click()}
                node(groupMatcher)
                node(childMatcher)
                compose.onNode(childField).assertDoesNotExist()
                compose.runOnIdle{assertEquals(route,nav.page)}
                phase="caller-"+locale
                node(backMatcher).performTouchInput{click()}
                compose.waitUntil(25_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Students}
                compose.runOnIdle{nav.open(route)}
                node(groupMatcher)
                node(childMatcher).performTouchInput{click()}
                node(childField)
                instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
                node(groupMatcher)
                node(childMatcher)
                compose.onNode(childField).assertDoesNotExist()
                compose.runOnIdle{assertEquals(route,nav.page)}
                instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
                compose.waitUntil(25_000){nav.page==WorkspacePage.Tabs&&nav.tab==SchoolTab.Students}
                assertEquals(before,read(groupPath))
                assertEquals(payerBefore,read(payerPath))
                compose.runOnIdle{assertEquals(actor,model.session?.actor)}
                samples.put(JSONObject().put("locale",locale).put("groupBackCount",1).put("childBackCount",childCount)
                    .put("touchCallerRestored",true).put("systemCallerRestored",true).put("authorityUnchanged",true))
            }
            context.filesDir.resolve("native-qa-family-back-owner.json").writeText(JSONObject()
                .put("caseId","UI-T03-02").put("owner","AK-064/FamilyWorkspace").put("widthDp",width).put("samples",samples).toString())
        }catch(failure:Throwable){
            val line=failure.stackTrace.firstOrNull{it.className.startsWith(AuthenticatedJourneyTest::class.java.name)}?.lineNumber?:-1
            android.util.Log.e("MadrastyNativeQA","Native Family back phase=$phase sourceLine=$line type="+failure.javaClass.simpleName+" "+observation)
            throw failure
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(30_000){!model.pending&&model.session==null}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun uiT0705NativeInboxMeasuresLocalizedMenuAtActualEdge(){
        val width=context.resources.configuration.screenWidthDp
        assertTrue(width in setOf(320,390))
        val chat=fixture.getJSONObject("chat")
        val thread=chat.getString("thread")
        val text=chat.getString("verticalTail")
        val nav=SchoolNavigation()
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        lateinit var appView:android.view.View
        val locale=mutableStateOf("de")
        val density=context.resources.displayMetrics.density
        var phase="setup"
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun authority()=runBlocking(Dispatchers.Main.immediate){
            val payload=JSONObject(model.schoolRequest("/threads/$thread")).getJSONObject("data")
            check(payload.getBoolean("canReply"))
            listOf("lastSequence","readThroughSeq","pinned","muted","archived").map{payload.getString(it)}
        }
        fun node(matcher:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(matcher).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher).assertIsDisplayed()
        }
        fun windowOrigin(view:android.view.View):Offset{
            val s=IntArray(2)
            val w=IntArray(2)
            view.getLocationOnScreen(s)
            view.getLocationInWindow(w)
            return Offset((s[0]-w[0]).toFloat(),(s[1]-w[1]).toFloat())
        }
        fun screenRect(view:android.view.View):androidx.compose.ui.geometry.Rect{
            val at=IntArray(2)
            view.getLocationOnScreen(at)
            return androidx.compose.ui.geometry.Rect(at[0].toFloat(),at[1].toFloat(),(at[0]+view.width).toFloat(),(at[1]+view.height).toFloat())
        }
        fun translated(r:androidx.compose.ui.geometry.Rect,p:Offset)=
            androidx.compose.ui.geometry.Rect(r.left+p.x,r.top+p.y,r.right+p.x,r.bottom+p.y)
        fun inside(r:androidx.compose.ui.geometry.Rect,window:androidx.compose.ui.geometry.Rect)=
            r.left>=window.left-2f&&r.top>=window.top-2f&&r.right<=window.right+2f&&r.bottom<=window.bottom+2f
        fun evidence(r:androidx.compose.ui.geometry.Rect)=JSONArray(listOf(r.left,r.top,r.right,r.bottom))
        fun popupView():android.view.View?{
            var result:android.view.View?=null
            instrumentation.runOnMainSync{
                result=android.view.inspector.WindowInspector.getGlobalWindowViews().singleOrNull{view->
                    val type=(view.layoutParams as? android.view.WindowManager.LayoutParams)?.type
                    view.isAttachedToWindow&&view.hasWindowFocus()&&type!=null&&
                        type in android.view.WindowManager.LayoutParams.FIRST_SUB_WINDOW..android.view.WindowManager.LayoutParams.LAST_SUB_WINDOW&&
                        view.rootWindowInsets?.isVisible(android.view.WindowInsets.Type.ime())==false
                }
            }
            return result
        }

        try{
            compose.setContent{InterfaceLanguageProvider(locale.value,{}){SchoolTheme(darkMode=false){Surface{
                val view=androidx.compose.ui.platform.LocalView.current
                androidx.compose.runtime.SideEffect{appView=view}
                model.session?.let{SchoolWorkspace(model,it,nav)}
            }}}}
            instrumentation.runOnMainSync{model.signIn(email("guardian-ar"),password)}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            val before=authority()
            assertEquals(before[0],before[1])
            assertEquals(listOf("false","false","false"),before.drop(2))
            phase="signed-inbox"
            val contact=hasClickAction() and hasText("Kontakt",substring=false) and
                SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Tab)
            node(contact).performTouchInput{click()}
            val label=hasTestTag("thread-row-preview-"+thread)
            val viewportMatcher=SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange) and hasAnyDescendant(label)
            val trigger=hasTestTag("thread-row-actions-"+thread) and hasClickAction()
            val results=JSONArray()
            for((lang,labels) in listOf(
                "de" to listOf("Chat-Aktionen","Chat anheften","Chat stummschalten","Für mich archivieren"),
                "ar" to listOf("خيارات المحادثة","تثبيت المحادثة","كتم المحادثة","أرشفة عندي"),
            )){
                compose.runOnIdle{locale.value=lang}
                val anchor=node(trigger and hasContentDescription(labels.first())).assertIsEnabled()
                val preview=compose.onNode(label,useUnmergedTree=true).assertIsDisplayed()
                preview.assertTextContains(de.madrasty.app.ui.isolate(text),substring=false)
                val viewportNode=compose.onNode(viewportMatcher,useUnmergedTree=true).assertIsDisplayed()
                val anchorBounds=anchor.fetchSemanticsNode().boundsInWindow
                val rawViewport=viewportNode.fetchSemanticsNode().boundsInWindow
                var mainOrigin=Offset.Zero
                lateinit var visible:androidx.compose.ui.geometry.Rect
                instrumentation.runOnMainSync{
                    val frame=android.graphics.Rect()
                    appView.getWindowVisibleDisplayFrame(frame)
                    visible=androidx.compose.ui.geometry.Rect(frame.left.toFloat(),frame.top.toFloat(),frame.right.toFloat(),frame.bottom.toFloat())
                    mainOrigin=windowOrigin(appView)
                }
                val opener=translated(anchorBounds,mainOrigin)
                val viewport=translated(rawViewport,mainOrigin)
                assertTrue("Actual Inbox opener has a full 48dp hit target",opener.width>=48*density-1&&opener.height>=48*density-1)
                assertTrue("Real Inbox row anchor visible and near its first list edge",
                    inside(opener,visible)&&inside(opener,viewport)&&opener.top-viewport.top<=112*density)
                phase="real-inbox-popup-"+lang
                anchor.performTouchInput{click()}
                val popupMatcher=hasAnyAncestor(isPopup()) and hasClickAction()
                node(popupMatcher and hasText(labels[1],substring=false)).assertIsEnabled()
                compose.waitUntil(15_000){popupView()!=null}
                compose.waitForIdle()
                val popup=requireNotNull(popupView())
                val popupWindowBounds=node(isPopup()).fetchSemanticsNode().boundsInWindow
                lateinit var nativeWindow:androidx.compose.ui.geometry.Rect
                var popupOrigin=Offset.Zero
                instrumentation.runOnMainSync{nativeWindow=screenRect(popup);popupOrigin=windowOrigin(popup)}
                val menu=translated(popupWindowBounds,popupOrigin)
                assertTrue(menu.width in (180*density-2)..(320*density+2))
                assertTrue("Real menu stays inside the visible system frame and popup subwindow",
                    inside(menu,nativeWindow)&&inside(menu,visible))
                assertTrue("Popup overlaps the actual anchor horizontally",menu.right>opener.left&&menu.left<opener.right)
                val gap=listOf(menu.top-opener.bottom,menu.bottom-opener.top,menu.top-opener.top,menu.bottom-opener.bottom)
                    .minOf{kotlin.math.abs(it)}
                assertTrue("Actual geometric attachment to existing Inbox origin",gap<=32*density)
                val bounds=labels.drop(1).map{labelText->
                    val item=node(popupMatcher and hasText(labelText,substring=false)).assertIsEnabled()
                    val r=translated(item.fetchSemanticsNode().boundsInWindow,popupOrigin)
                    assertTrue(r.width>=48*density-1&&r.height>=48*density-1&&inside(r,menu))
                    r
                }
                compose.onAllNodes(popupMatcher).assertCountEquals(3)
                assertTrue(bounds.zipWithNext().all{(a,b)->b.top>=a.bottom-2})
                captureProfile("guardian-inbox-menu-edge-"+lang,fullWindow=true)
                instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
                compose.waitUntil(15_000){compose.onAllNodes(isPopup()).fetchSemanticsNodes().isEmpty()}
                node(trigger and hasContentDescription(labels.first())).assertIsEnabled()
                compose.runOnIdle{
                    assertEquals(WorkspacePage.Tabs,nav.page)
                    assertEquals(SchoolTab.Messages,nav.tab)
                    assertEquals(actor,model.session?.actor)
                }
                results.put(JSONObject().put("locale",lang).put("viewport",evidence(visible))
                    .put("list",evidence(viewport)).put("opener",evidence(opener)).put("popupWindow",evidence(nativeWindow))
                    .put("menu",evidence(menu)).put("rows",JSONArray(bounds.map(::evidence))).put("gap",gap.toDouble()))
            }
            assertEquals(before,authority())
            context.filesDir.resolve("native-qa-inbox-menu-edge.json").writeText(JSONObject()
                .put("caseId","UI-T07-05").put("owner","AK-035").put("widthDp",width).put("density",density.toDouble())
                .put("samples",results).put("dismissedWithSystemBack",true).put("sameAuthority",true).toString())
        }catch(failure:Throwable){
            val line=failure.stackTrace.firstOrNull{it.className.startsWith(AuthenticatedJourneyTest::class.java.name)}?.lineNumber?:-1
            android.util.Log.e("MadrastyNativeQA","Native Inbox menu edge phase=$phase sourceLine=$line type=${failure.javaClass.simpleName}")
            throw failure
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(30_000){!model.pending&&model.session==null}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun nativeConversationVerticalHoldNeverOpensActions(){
        assertEquals(390,context.resources.configuration.screenWidthDp)
        val chat=fixture.getJSONObject("chat")
        val thread=chat.getString("thread")
        val tail=chat.getString("verticalTail")
        require(thread.matches(Regex("[a-f0-9-]{36}")))
        val nav=SchoolNavigation()
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        lateinit var actualView:android.view.View
        var holdMillis=0L
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        var phase="setup"
        fun authority()=runBlocking(Dispatchers.Main.immediate){
            val payload=JSONObject(model.schoolRequest("/threads/$thread")).getJSONObject("data")
            listOf("lastSequence","readThroughSeq","pinned","muted","archived").map{payload.getString(it)}
        }
        fun noActions(){
            compose.onAllNodes(isPopup()).assertCountEquals(0)
            compose.onAllNodes(isDialog()).assertCountEquals(0)
            compose.runOnIdle{
                assertEquals(WorkspacePage.Thread(thread),nav.page)
                assertNull(nav.chatDrafts.read(thread))
            }
        }
        fun resolve(m:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(20_000){compose.onAllNodes(m).fetchSemanticsNodes().size==1}
            return compose.onNode(m)
        }
        val timeline=hasTestTag("chat-timeline-scroll") and SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange)
        fun offsets():Pair<Float,Float>{
            val stats=compose.onNode(timeline).fetchSemanticsNode().config[SemanticsProperties.VerticalScrollAxisRange]
            return compose.runOnIdle{stats.value() to stats.maxValue()}
        }
        fun now()=android.os.SystemClock.uptimeMillis()
        fun inject(down:Long,action:Int,p:Offset){
            val event=android.view.MotionEvent.obtain(down,now(),action,p.x,p.y,0)
            event.source=android.view.InputDevice.SOURCE_TOUCHSCREEN
            try{assertTrue("Actual Android touch injection rejected",instrumentation.uiAutomation.injectInputEvent(event,true))}
            finally{event.recycle()}
        }
        try{
            compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Surface{
                val view=androidx.compose.ui.platform.LocalView.current
                val timeout=androidx.compose.ui.platform.LocalViewConfiguration.current.longPressTimeoutMillis
                androidx.compose.runtime.SideEffect{actualView=view;holdMillis=timeout}
                model.session?.let{SchoolWorkspace(model,it,nav)}
            }}}}
            instrumentation.runOnMainSync{model.signIn(email("guardian-ar"),password)}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            assertTrue(holdMillis in 200L..2_000L)
            val before=authority()
            assertEquals(before[0],before[1])
            phase="open-real-contact"
            resolve(hasClickAction() and hasText("Kontakt",substring=false)).assertIsDisplayed().performTouchInput{click()}
            resolve(hasClickAction() and hasText(de.madrasty.app.ui.isolate(tail),substring=false))
                .assertIsDisplayed().performTouchInput{click()}
            compose.waitUntil(20_000){nav.page==WorkspacePage.Thread(thread)}
            resolve(timeline).assertIsDisplayed()
            phase="find-actual-viewport-and-message"
            val density=context.resources.displayMetrics.density
            compose.waitUntil(20_000){
                val (position,extent)=offsets()
                extent in 80f..10_000f&&position>80f
            }
            noActions()
            val viewport=compose.onNodeWithTag("chat-timeline-viewport").fetchSemanticsNode().boundsInWindow
            val bubble=compose.onAllNodesWithText("Native QA timeline pan message",substring=true)
                .fetchSemanticsNodes().map{it.boundsInWindow}
                .filter{it.width>40*density&&it.height>12*density}
                .firstOrNull{r->r.center.y>viewport.top+10*density&&r.center.y+66*density<viewport.bottom&&
                    r.center.x>viewport.left+24*density&&r.center.x<viewport.right-24*density}
                ?: error("No actual visible synthetic message has enough pan clearance")
            val onScreen=IntArray(2)
            val inWindow=IntArray(2)
            instrumentation.runOnMainSync{actualView.getLocationOnScreen(onScreen);actualView.getLocationInWindow(inWindow)}
            val startPoint=bubble.center+Offset((onScreen[0]-inWindow[0]).toFloat(),(onScreen[1]-inWindow[1]).toFloat())
            captureProfile("guardian-de-timeline-pan-before",fullWindow=true)
            val startOffset=offsets().first
            val down=now()
            var stillDown=false
            var point=startPoint
            var heldElapsed=0L
            var movedDp=0f
            phase="real-vertical-gesture-owner"
            try{
                inject(down,android.view.MotionEvent.ACTION_DOWN,point)
                stillDown=true
                for(step in 1..6){
                    android.os.SystemClock.sleep(24)
                    point=startPoint+Offset(0f,60*density*step/6f)
                    inject(down,android.view.MotionEvent.ACTION_MOVE,point)
                }
                android.os.SystemClock.sleep((down+holdMillis+90-now()).coerceAtLeast(0))
                heldElapsed=now()-down
                movedDp=(startOffset-offsets().first)/density
                assertTrue("Real while-held timeline scroll must exceed 15dp",movedDp>15)
                noActions()
                phase="real-vertical-release"
                inject(down,android.view.MotionEvent.ACTION_UP,point)
                stillDown=false
            }finally{
                if(stillDown)runCatching{inject(down,android.view.MotionEvent.ACTION_CANCEL,point)}
            }
            compose.waitForIdle()
            noActions()
            val settledDp=(startOffset-offsets().first)/density
            assertTrue("Timeline must retain its genuine movement after finger up",settledDp>15)
            assertEquals(before,authority())
            compose.runOnIdle{assertEquals(actor,model.session?.actor)}
            captureProfile("guardian-de-timeline-pan-moved",fullWindow=true)
            context.filesDir.resolve("native-qa-conversation-pan.json").writeText(JSONObject()
                .put("owner","native-thread-timeline").put("direction","older")
                .put("movedDp",movedDp.toDouble()).put("settledDp",settledDp.toDouble())
                .put("holdMillis",holdMillis).put("heldElapsedMs",heldElapsed).put("pointerCount",1)
                .put("touchAction","android-ui-automation").put("popupCount",0).put("replyDraft",false).toString())
        }catch(failure:Throwable){
            val line=failure.stackTrace.firstOrNull{it.className.startsWith(AuthenticatedJourneyTest::class.java.name)}?.lineNumber?:-1
            android.util.Log.e("MadrastyNativeQA","Native conversation vertical gesture phase=$phase sourceLine=$line type=${failure.javaClass.simpleName}")
            throw failure
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(30_000){!model.pending&&model.session==null}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun nativeAdminDirectoryGuardianSearchAndShortcuts(){
        val nav=SchoolNavigation()
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        val data=fixture.getJSONObject("directoryShortcuts")
        val studentId=data.getString("studentId")
        val studentName=data.getString("studentName")
        val guardianName=data.getString("guardianName")
        val classId=data.getString("classId")
        val classCode=data.getString("classCode")
        val day=data.getString("day")
        val sheetId=data.getString("sheetId")
        val rows=data.getJSONArray("matches")
        val expectedNames=(0 until rows.length()).map{rows.getJSONObject(it).getString("displayName")}
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun read(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).getJSONObject("data")}
        fun clickNode(match:SemanticsMatcher){
            compose.waitUntil(30_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            val node=compose.onNode(match)
            if(!node.isDisplayed())node.performScrollTo()
            node.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
        }
        fun action(label:String,substring:Boolean=false)=hasClickAction() and hasText(label,substring=substring)
        fun assertSingleQueue(){
            val summary=read("/school/work-queues?asOf="+day)
            val items=summary.getJSONArray("queues")
            val pending=(0 until items.length()).map(items::getJSONObject).single{it.optString("key")=="unapproved_attendance"}
            assertEquals(1,pending.getInt("count"))
            val target=pending.getJSONObject("singleAttendance")
            assertEquals(classId,target.getString("classId"));assertEquals(day,target.getString("date"))
            val list=read("/school/work-queues/unapproved_attendance?asOf="+day).getJSONArray("items")
            assertEquals(1,list.length());assertEquals(sheetId,list.getJSONObject(0).getString("id"))
        }
        fun backFromAttendance(caller:WorkspacePage){
            // Direct queue links must return to the owning caller in a single Back.
            instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
            compose.waitUntil(30_000){nav.page==caller}
        }
        try{
            compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Surface{
                model.session?.takeIf{it.actor.persona==Persona.Admin}?.let{SchoolWorkspace(model,it,nav)}
            }}}}
            instrumentation.runOnMainSync{model.signIn(email("admin"),password)}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            val baseline=read("/school/students/"+studentId)
            val monitor=read("/school/monitor/classes/"+classId+"/students/"+studentId).getJSONObject("student")
            assertEquals(studentName,monitor.getString("name"))
            assertEquals(studentId,monitor.getString("studentId"))
            assertEquals(classId,monitor.getString("classId"))
            assertSingleQueue()
            val expectedAttendance=WorkspacePage.AttendanceReview(classId,day)
            clickNode(action("Offene Anwesenheitsfreigaben",substring=true))
            compose.waitUntil(30_000){nav.page==expectedAttendance}
            compose.waitUntil(30_000){compose.onAllNodes(hasText(classCode,substring=true) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)).fetchSemanticsNodes().size==1}
            compose.waitUntil(30_000){compose.onAllNodesWithText("Die Anwesenheitsliste wartet auf die Bestätigung der Lehrkraft.",substring=true).fetchSemanticsNodes().size==1}
            captureProfile("admin-native-directory-shortcuts-home-attendance",fullWindow=true)
            backFromAttendance(WorkspacePage.Tabs)
            compose.runOnIdle{assertEquals(SchoolTab.Home,nav.tab)}
            clickNode(action("Aufgaben öffnen"))
            compose.waitUntil(30_000){nav.page==WorkspacePage.AdminTasks}
            clickNode(action("Offene Anwesenheitsfreigaben"))
            compose.waitUntil(30_000){nav.page==expectedAttendance}
            compose.waitUntil(30_000){compose.onAllNodes(hasText(classCode,substring=true) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)).fetchSemanticsNodes().size==1}
            compose.waitUntil(30_000){compose.onAllNodesWithText("Die Anwesenheitsliste wartet auf die Bestätigung der Lehrkraft.",substring=true).fetchSemanticsNodes().size==1}
            captureProfile("admin-native-directory-shortcuts-task-attendance",fullWindow=true)
            backFromAttendance(WorkspacePage.AdminTasks)
            instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
            compose.waitUntil(30_000){nav.page==WorkspacePage.Tabs}
            clickNode(action("Schüler"))
            compose.waitUntil(30_000){nav.tab==SchoolTab.Students&&nav.page==WorkspacePage.Tabs}
            val field=hasSetTextAction() and hasText("Nach Name, Schülernummer oder Erziehungsberechtigten suchen",substring=false)
            compose.waitUntil(30_000){compose.onAllNodes(field).fetchSemanticsNodes().size==1}
            compose.onNode(field).performScrollTo().performTextReplacement(guardianName)
            awaitFocusedImeHidden()
            clickNode(action("Suchen"))
            val directoryRows=hasTestTag("native-student-directory-row")
            compose.waitUntil(30_000){compose.onAllNodes(directoryRows and isEnabled()).fetchSemanticsNodes().size==expectedNames.size}
            compose.onAllNodes(directoryRows).assertCountEquals(expectedNames.size)
            for(name in expectedNames)compose.onNode(directoryRows and hasText(de.madrasty.app.ui.isolate(name),substring=false)).performScrollTo().assertIsDisplayed()
            captureProfile("admin-native-directory-shortcuts-guardian-search",fullWindow=true)
            clickNode(directoryRows and hasText(de.madrasty.app.ui.isolate(studentName),substring=false))
            val oversight=action("Schülerakte")
            compose.waitUntil(30_000){compose.onAllNodes(oversight).fetchSemanticsNodes().size==1}
            clickNode(action("Bearbeiten"))
            val studentNameField=hasAnyAncestor(hasTestTag("native-student-editor")) and hasSetTextAction() and hasText("Name",substring=false)
            compose.onNode(studentNameField).performScrollTo().assertTextContains(studentName).performTextReplacement("QA uncommitted student edit")
            awaitFocusedImeHidden()
            clickNode(oversight)
            compose.waitUntil(20_000){compose.onAllNodesWithTag("profile-discard-cancel").fetchSemanticsNodes().size==1}
            compose.onNodeWithTag("profile-discard-cancel").assertIsDisplayed().assertIsEnabled().performClick()
            compose.onNode(studentNameField).performScrollTo().assertTextContains("QA uncommitted student edit")
            clickNode(oversight)
            compose.waitUntil(20_000){compose.onAllNodesWithTag("profile-discard-confirm").fetchSemanticsNodes().size==1}
            compose.onNodeWithTag("profile-discard-confirm").assertIsDisplayed().assertIsEnabled().performClick()
            compose.waitUntil(30_000){nav.page==WorkspacePage.StudentMonitor(classId,studentId)}
            val reportName=hasText(de.madrasty.app.ui.isolate(studentName),substring=false)
            compose.waitUntil(30_000){compose.onAllNodes(reportName).fetchSemanticsNodes().size==1}
            compose.onNode(reportName).performScrollTo().assertIsDisplayed()
            compose.onNodeWithText("Nur ansehen",substring=true).assertExists()
            captureProfile("admin-native-directory-shortcuts-pupil-monitor",fullWindow=true)
            instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
            compose.waitUntil(30_000){nav.page==WorkspacePage.Family(student=studentId)}
            clickNode(action("Bearbeiten"))
            compose.waitUntil(30_000){compose.onAllNodes(studentNameField).fetchSemanticsNodes().size==1}
            compose.onNode(studentNameField).performScrollTo().assertTextContains(studentName)
            compose.runOnIdle{assertEquals(actor,model.session?.actor)}
            val after=read("/school/students/"+studentId)
            assertEquals(baseline.toString(),after.toString())
            assertSingleQueue()
            captureProfile("admin-native-directory-shortcuts-pupil-return",fullWindow=true)
        }finally{instrumentation.runOnMainSync{store.clear()}}
    }

    @Test fun nativeAdminDashboardQuickActionsFirstViewport(){
        assertEquals(390,context.resources.configuration.screenWidthDp)
        val nav=SchoolNavigation()
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun signIn(principal:String,persona:Persona=Persona.Admin){
            instrumentation.runOnMainSync{model.signIn(email(principal),password)}
            compose.waitUntil(45_000){!model.pending&&model.session?.actor?.persona==persona}
            assertNull(model.failure)
        }
        fun action(label:String)=hasText(label,substring=false) and hasClickAction() and isEnabled()
        fun ready(label:String):SemanticsNodeInteraction{
            val m=action(label)
            compose.waitUntil(30_000){compose.onAllNodes(m).fetchSemanticsNodes().size==1}
            return compose.onNode(m)
        }
        fun projection()=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest("/school/work-queues")).getJSONObject("data").getJSONObject("overview")}
        try{
            compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Surface{
                model.session?.let{SchoolWorkspace(model,it,nav)}
            }}}}
            signIn("admin")
            val expected=fixture.getJSONObject("firstViewport")
            val authoritative=projection()
            assertEquals(expected.getInt("studentCount"),authoritative.getInt("students"))
            assertEquals(expected.getInt("classCount"),authoritative.getInt("classes"))
            assertEquals(expected.getInt("teacherCount"),authoritative.getInt("teachers"))
            assertTrue(authoritative.getInt("students")>0)
            fun metric(key:String):SemanticsNodeInteraction{
                val match=hasTestTag("admin-home-metric-$key") and hasClickAction() and isEnabled()
                compose.waitUntil(30_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
                return compose.onNode(match)
            }
            val bottomNav=compose.onNode(hasText("Start",substring=false) and hasClickAction()).assertIsDisplayed()
            val navBox=bottomNav.getUnclippedBoundsInRoot()
            val density=context.resources.displayMetrics.density
            val all=listOf(metric("students"),metric("classes"),metric("teachers"),metric("finance"))
            // Four actual first-viewport controls are now the metrics themselves.
            for(node in all){
                node.assertIsDisplayed().assertIsEnabled().assertHeightIsAtLeast(48.dp).assertWidthIsAtLeast(44.dp)
                val layout=node.getUnclippedBoundsInRoot()
                val observed=node.fetchSemanticsNode().boundsInRoot
                assertTrue(layout.top>=0.dp&&layout.bottom<=navBox.top)
                assertTrue(layout.left>=0.dp&&layout.right<=390.dp)
                assertTrue(kotlin.math.abs(observed.width-(layout.right-layout.left).value*density)<=2f)
                assertTrue(kotlin.math.abs(observed.height-(layout.bottom-layout.top).value*density)<=2f)
            }
            for((key,field) in listOf("students" to "students","classes" to "classes","teachers" to "teachers")){
                metric(key).assertTextContains(de.madrasty.app.ui.isolate(java.text.NumberFormat.getIntegerInstance(java.util.Locale.GERMANY).format(authoritative.getLong(field))),substring=false)
            }
            compose.onNodeWithText("Schnellzugriff",substring=false).assertDoesNotExist()
            captureProfile("admin-native-w08-first-viewport",fullWindow=true)
            metric("students").performTouchInput{click()}
            compose.waitUntil(25_000){nav.tab==SchoolTab.Students&&nav.page==WorkspacePage.Tabs}
            val field=hasSetTextAction() and hasText("Nach Name, Schülernummer oder Erziehungsberechtigten suchen",substring=false)
            compose.waitUntil(25_000){compose.onAllNodes(field).fetchSemanticsNodes().size==1}
            instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
            compose.waitUntil(25_000){nav.tab==SchoolTab.Home&&nav.page==WorkspacePage.Tabs}
            metric("classes").performTouchInput{click()}
            compose.waitUntil(25_000){nav.page==WorkspacePage.Enrollment()}
            instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
            compose.waitUntil(25_000){nav.tab==SchoolTab.Home&&nav.page==WorkspacePage.Tabs}
            metric("teachers").performTouchInput{click()}
            compose.waitUntil(25_000){nav.page==WorkspacePage.Assignments()}
            instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
            compose.waitUntil(25_000){nav.tab==SchoolTab.Home&&nav.page==WorkspacePage.Tabs}
            metric("finance").performTouchInput{click()}
            compose.waitUntil(25_000){nav.page==WorkspacePage.FinanceReport()}
            fun reset(){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(30_000){!model.pending&&model.session==null}
                compose.runOnIdle{nav.switchRoot(SchoolTab.Home)}
            }
            // Ordinary Admins share the same approved operational powers.
            for(principal in listOf("finance","office")){
                reset();signIn(principal)
                assertEquals(expected.getInt("studentCount"),projection().getInt("students"))
                val capabilities=runBlocking(Dispatchers.Main.immediate){model.workspaceAccess()}
                assertTrue("students.manage" in capabilities.keys&&"finance.post" in capabilities.keys)
                assertFalse(capabilities.mayManageStaffAccess)
                for(key in listOf("students","classes","teachers","finance"))metric(key).assertIsDisplayed()
                if(principal=="office")captureProfile("admin-native-w08-ordinary-admin-parity",fullWindow=true)
            }
            // Negative scope uses real non-Admins, not invented restricted grants.
            for((principal,persona) in listOf("teacher" to Persona.Teacher,"guardian-de" to Persona.Guardian)){
                reset();signIn(principal,persona)
                runBlocking(Dispatchers.Main.immediate){
                    assertTrue(model.workspaceAccess().keys.isEmpty())
                    val denied=JSONObject(model.schoolRequest("/school/work-queues")).getJSONObject("data")
                    assertEquals(0,denied.getJSONArray("queues").length())
                    assertTrue(denied.isNull("overview"))
                }
                ready("Start").assertIsDisplayed()
                for(key in listOf("students","classes","teachers","finance"))compose.onNode(hasTestTag("admin-home-metric-$key")).assertDoesNotExist()
                if(persona==Persona.Teacher)captureProfile("admin-native-w08-teacher-denied",fullWindow=true)
            }
        }finally{
            if(model.session!=null){instrumentation.runOnMainSync{model.signOut(false)};compose.waitUntil(30_000){!model.pending}}
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun nativeAdminFamilyWizardBackEditRetainsClassAndReturnsToStudents(){
        val nav=SchoolNavigation()
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        val suffix=java.util.UUID.randomUUID().toString().take(8)
        val family="QA Family $suffix"
        val adult="QA Parent $suffix"
        val beforeName="QA Child Before $suffix"
        val afterName="QA Child After $suffix"
        var phase="setup"
        fun records(path:String)=runBlocking(Dispatchers.Main.immediate){array(model.schoolRequest(path))}
            .let{rows->List(rows.length(),rows::getJSONObject)}
        fun noCreatedFamily()=assertTrue("Synthetic draft reached authoritative family list",
            records("/school/families?limit=100&query="+android.net.Uri.encode(family)).isEmpty())
        fun click(m:SemanticsMatcher,scroll:Boolean=true){
            compose.waitUntil(25_000){compose.onAllNodes(m).fetchSemanticsNodes().size==1}
            val target=compose.onNode(m)
            if(scroll)target.performScrollTo()
            target.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
        }
        fun action(s:String)=hasText(s,substring=false) and hasClickAction()
        fun text(s:String)=compose.onNodeWithText(s,substring=false)
        fun shown(s:String)=text(s).performScrollTo().assertIsDisplayed()
        fun stage(s:String,n:Int){
            val caption="$s · $n / 2"
            // The real stage transition owns a BringIntoView animation. Wait for
            // the new caption to enter composition before querying its geometry.
            compose.waitUntil(25_000){compose.onAllNodesWithText(caption,substring=false).fetchSemanticsNodes().size==1}
            compose.waitForIdle()
            val node=text(caption)
            if(!node.isDisplayed())node.performScrollTo()
            node.assertIsDisplayed()
            val old=if(n==1)"Zuordnung und Prüfung · 2 / 2" else "Familie und Personen · 1 / 2"
            text(old).assertDoesNotExist()
        }
        fun name(index:Int)=compose.onAllNodes(hasSetTextAction() and hasText("Name",substring=false))[index].performScrollTo().assertIsDisplayed()
        fun next(){
            // Hide only the IME belonging to the currently focused window.
            // One real touch on Weiter, no retry that could skip a stage.
            awaitFocusedImeHidden(stableMillis=350)
            compose.waitForIdle()
            click(action("Weiter"))
        }
        fun previous()=click(hasTestTag("family-wizard-previous") and action("Zurück"))
        fun choice(label:String,option:String){
            click(action(label))
            click(action(option) and hasAnyAncestor(isPopup()),scroll=false)
        }
        // NativeStudentScope owns a modal scope sheet, unlike the relationship
        // dropdown. Require its exact isolated option and real Selected state.
        fun scopeChoice(label:String,option:String,alreadySelected:Boolean){
            click(action(label))
            val row=hasText(de.madrasty.app.ui.isolate(option),substring=false) and hasClickAction() and
                SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)
            compose.waitUntil(25_000){compose.onAllNodes(row).fetchSemanticsNodes().size==1}
            val target=compose.onNode(row)
            if(!target.isDisplayed())target.performScrollTo()
            target.assertIsDisplayed().assertIsEnabled()
            if(alreadySelected)target.assertIsSelected()else target.assertIsNotSelected()
            target.performTouchInput{click()}
            compose.waitUntil(25_000){compose.onAllNodes(row).fetchSemanticsNodes().isEmpty()}
        }
        try{
            compose.setContent{InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Surface{
                model.session?.takeIf{it.actor.persona==Persona.Admin}?.let{SchoolWorkspace(model,it,nav)}
            }}}}
            instrumentation.runOnMainSync{model.signIn(email("admin"),password)}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            val classId=fixture.getJSONObject("attendance").getString("classId")
            val (year,klass)=records("/school/years").filter{it.optString("state")!="closed"}.mapNotNull{y->
                records("/school/classes?yearId=${y.getString("id")}&limit=100")
                    .singleOrNull{it.getString("id")==classId}?.let{y to it}
            }.single()
            val yearLabel=year.getString("startsOn")+" – "+year.getString("endsExclusive")
            val classLabel=de.madrasty.app.school.classLabel(klass,"de")
            // Prove the rendered labels resolve to the one actual signed year
            // and class from the fixture, never a similarly named class.
            assertEquals(year.getString("id"),records("/school/years").filter{it.optString("state")!="closed"}
                .single{it.getString("startsOn")+" – "+it.getString("endsExclusive")==yearLabel}.getString("id"))
            assertEquals(classId,records("/school/classes?yearId=${year.getString("id")}&limit=100")
                .single{de.madrasty.app.school.classLabel(it,"de")==classLabel}.getString("id"))
            noCreatedFamily()
            phase="open-students"
            click(action("Schüler"),scroll=false)
            compose.waitUntil(25_000){nav.tab==SchoolTab.Students&&nav.page==WorkspacePage.Tabs}
            shown("Schüler und Familien")
            text("Familien importieren").assertDoesNotExist()
            click(action("Schüler hinzufügen"))
            val existingFamily=action(de.madrasty.app.ui.isolate("Schüler zu bestehender Familie hinzufügen"))
            val newFamily=action(de.madrasty.app.ui.isolate("Neue Familie hinzufügen"))
            click(existingFamily)
            shown("Wählen Sie zuerst die Familie aus.")
            click(action("Zurück"))
            shown("Schüler hinzufügen")
            noCreatedFamily()
            click(action("Schüler hinzufügen"))
            click(newFamily)
            phase="forward-identity"
            stage("Familie und Personen",1)
            name(0).performTextReplacement(family)
            name(1).performTextReplacement(adult)
            name(2).performTextReplacement(beforeName)
            phase="forward-scope"
            val selectedYear="Schuljahr · $yearLabel"
            if(compose.onAllNodesWithText(selectedYear,substring=false).fetchSemanticsNodes().isEmpty())
                scopeChoice("Schuljahr · Ohne Zuordnung",yearLabel,false)
            scopeChoice(selectedYear,yearLabel,true)
            scopeChoice("Klasse · Ohne Klasse",classLabel,false)
            scopeChoice("Klasse · $classLabel",classLabel,true)
            next()
            stage("Zuordnung und Prüfung",2)
            choice("Verknüpfung · Nicht neu verknüpfen","Bestätigt")
            choice("Beziehung · Nicht angegeben","Mutter")
            compose.onAllNodesWithText(de.madrasty.app.ui.isolate(beforeName),substring=false).onLast().performScrollTo().assertIsDisplayed()
            text("Speichern").performScrollTo().assertIsNotEnabled()
            phase="back-retained-grants"
            shown("Verknüpfung · Bestätigt");shown("Beziehung · Mutter")
            phase="back-edit-child"
            previous();stage("Familie und Personen",1)
            name(0).assertTextContains(family);name(1).assertTextContains(adult);name(2).assertTextContains(beforeName)
            shown("Schuljahr · $yearLabel");shown("Klasse · $classLabel")
            name(2).performTextReplacement(afterName)
            compose.waitForIdle()
            name(2).assertTextContains(afterName)
            next()
            phase="review-after-edit"
            stage("Zuordnung und Prüfung",2)
            shown("Verknüpfung · Bestätigt");shown("Beziehung · Mutter")
            shown(de.madrasty.app.ui.isolate(family))
            compose.onAllNodesWithText(de.madrasty.app.ui.isolate(afterName),substring=false).onLast().performScrollTo().assertIsDisplayed()
            shown(de.madrasty.app.ui.isolate(adult))
            shown("Verknüpfung · Bestätigt");shown("Beziehung · Mutter")
            text(de.madrasty.app.ui.isolate(beforeName)).assertDoesNotExist()
            text("Speichern").performScrollTo().assertIsNotEnabled()
            phase="review-actual-consent-target"
            val consentLabel="Ich habe die Angaben und Berechtigungen geprüft."
            val match=hasText(consentLabel,substring=false) and hasClickAction() and
                SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Checkbox)
            compose.waitUntil(20_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            val consent=compose.onNode(match).performScrollTo().assertIsDisplayed().assertIsOff()
            val label=compose.onNode(hasText(consentLabel,substring=false),useUnmergedTree=true).assertIsDisplayed()
            label.assertHasNoClickAction()
            val density=context.resources.displayMetrics.density
            val row=consent.fetchSemanticsNode().boundsInRoot
            val bounds=label.fetchSemanticsNode().boundsInRoot
            assertTrue(row.height>=48*density-1)
            val layout=mutableListOf<androidx.compose.ui.text.TextLayoutResult>()
            label.performSemanticsAction(androidx.compose.ui.semantics.SemanticsActions.GetTextLayoutResult){assertTrue(it(layout))}
            val measured=layout.single()
            val letter=measured.getBoundingBox(measured.layoutInput.text.length-2).center
            val farText=androidx.compose.ui.geometry.Offset(bounds.left-row.left+letter.x,bounds.top-row.top+letter.y)
            val bitmap=consent.captureToImage().asAndroidBitmap()
            val glyph=try{
                val ink=mutableListOf<Pair<Int,Int>>()
                val background=bitmap.getPixel(1,bitmap.height/2)
                fun luminance(px:Int)=android.graphics.Color.red(px)*3+android.graphics.Color.green(px)*6+android.graphics.Color.blue(px)
                val limit=minOf(bitmap.width,(bounds.left-row.left-3*density).toInt())
                assertTrue(limit>25*density)
                for(y in 0 until bitmap.height)for(x in 0 until limit){
                    if(luminance(background)-luminance(bitmap.getPixel(x,y))>500)ink.add(x to y)
                }
                assertTrue("Real checkbox outline must be painted independently from its label",ink.isNotEmpty())
                val first=ink.minOf{it.first};val last=ink.maxOf{it.first}
                val top=ink.minOf{it.second};val bottom=ink.maxOf{it.second}
                assertTrue((last-first+1)/density in 16f..24f&&(bottom-top+1)/density in 16f..24f)
                val x=(first+last)/2;val y=(top+bottom)/2
                assertTrue("Unchecked outline must surround an unpainted interior",luminance(background)-luminance(bitmap.getPixel(x,y))<200)
                androidx.compose.ui.geometry.Offset(x.toFloat(),y.toFloat())
            }finally{bitmap.recycle()}
            assertTrue(kotlin.math.abs(farText.x-glyph.x)>=30*density)
            consent.performTouchInput{click(farText)}
            consent.assertIsOn()
            text("Speichern").assertIsEnabled()
            captureProfile("admin-de-family-wizard-consent-label-checked",fullWindow=true)
            consent.performTouchInput{click(glyph)}
            consent.assertIsOff()
            text("Speichern").assertIsNotEnabled()
            captureProfile("admin-de-family-wizard-consent-glyph-unchecked",fullWindow=true)
            noCreatedFamily()
            compose.onAllNodesWithText(de.madrasty.app.ui.isolate(afterName),substring=false).onLast().performScrollTo().assertIsDisplayed()
            captureProfile("admin-de-family-wizard-review-edited",fullWindow=true)
            phase="dirty-exit-cancel-retains-review"
            click(hasTestTag("family-wizard-exit") and action("Zurück"))
            // The real dirty editor must never discard an unsaved family just
            // because the user taps Back. Cancellation preserves this review.
            val keep=hasTestTag("profile-discard-cancel") and hasClickAction()
            val discard=hasTestTag("profile-discard-confirm") and hasClickAction()
            compose.waitUntil(25_000){compose.onAllNodes(keep).fetchSemanticsNodes().size==1&&
                compose.onAllNodes(discard).fetchSemanticsNodes().size==1}
            noCreatedFamily()
            click(keep,scroll=false)
            stage("Zuordnung und Prüfung",2)
            shown("Verknüpfung · Bestätigt");shown("Beziehung · Mutter")
            shown(de.madrasty.app.ui.isolate(family))
            compose.onAllNodesWithText(de.madrasty.app.ui.isolate(afterName),substring=false).onLast().performScrollTo().assertIsDisplayed()
            text("Speichern").assertIsNotEnabled()
            noCreatedFamily()
            phase="one-return-to-students"
            click(hasTestTag("family-wizard-exit") and action("Zurück"))
            click(discard,scroll=false)
            compose.waitUntil(25_000){compose.onAllNodesWithText("Schüler und Familien",substring=false).fetchSemanticsNodes().size==1}
            compose.runOnIdle{
                assertEquals(SchoolTab.Students,nav.tab)
                assertEquals(WorkspacePage.Tabs,nav.page)
                assertEquals(actor,model.session?.actor)
            }
            text("Zuordnung und Prüfung · 2 / 2").assertDoesNotExist()
            shown("Schüler hinzufügen")
            text("Familien importieren").assertDoesNotExist()
            captureProfile("admin-de-family-wizard-returned",fullWindow=true)
            noCreatedFamily()
        }catch(failure:Throwable){
            val line=failure.stackTrace.firstOrNull{it.className.startsWith(AuthenticatedJourneyTest::class.java.name)}?.lineNumber?:-1
            android.util.Log.e("MadrastyNativeQA","FamilyWizardBackEdit phase=$phase sourceLine=$line type=${failure.javaClass.simpleName}")
            throw failure
        }finally{instrumentation.runOnMainSync{store.clear()}}
    }

    @Test fun nativeGuardianDirectorySearchClearRetainsFocus(){
        val nav=SchoolNavigation()
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun readPeople(query:String):List<JSONObject>{
            val suffix=android.net.Uri.encode(query)
            val rows=runBlocking(Dispatchers.Main.immediate){array(model.schoolRequest("/directory?limit=30&view=mine&query=$suffix"))}
            return (0 until rows.length()).map(rows::getJSONObject).filter{it.getJSONObject("target").getString("kind")=="person"}
        }
        fun matches(text:String)=hasText(text,substring=true)
        fun awaitPerson(name:String,visible:Boolean){
            compose.waitUntil(20_000){compose.onAllNodes(matches(name)).fetchSemanticsNodes().isNotEmpty()==visible}
        }
        try{
            compose.setContent {
                InterfaceLanguageProvider("de",{}) {
                    SchoolTheme(darkMode=false) {
                        Surface {
                            model.session?.takeIf{it.actor.persona==Persona.Guardian}?.let{SchoolWorkspace(model,it,nav)}
                        }
                    }
                }
            }
            instrumentation.runOnMainSync{model.signIn(email("guardian-de"),password)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            val original=readPeople("")
            val names=original.map{it.optString("displayName").trim()}
            val ordinal=names.indices.firstOrNull{
                val name=names[it]
                name.length in 5..100&&names.count{candidate->candidate.contains(name)}==1
            }
            assertNotNull("the authorized synthetic baseline must contain a named contact",ordinal)
            val chosen=requireNotNull(ordinal)
            val name=names[chosen]
            val id=original[chosen].getString("id")
            val missing="QA Directory Trefferlos 8642031"
            val matching=readPeople(name).map{it.getString("id")}
            assertTrue(id in matching)
            assertTrue(readPeople(missing).isEmpty())
            val extra=names.indices.firstOrNull{
                val other=names[it]
                other.length in 5..100&&original[it].getString("id") !in matching&&names.count{candidate->candidate.contains(other)}==1
            }
            assertNotNull("the authorized synthetic baseline must include a distinct filtered contact",extra)
            val other=names[requireNotNull(extra)]

            val contact=hasText("Kontakt",substring=false) and hasClickAction()
            compose.waitUntil(25_000){compose.onAllNodes(contact).fetchSemanticsNodes().size==1}
            compose.onNode(contact).performTouchInput{click()}
            compose.waitUntil(25_000){compose.onAllNodesWithTag("contact-compose").fetchSemanticsNodes().size==1}
            compose.onNodeWithTag("contact-compose").performTouchInput{click()}
            compose.waitUntil(25_000){nav.page==WorkspacePage.Directory}
            val allPeople=compose.onNodeWithText("Alle Personen",substring=false)
            allPeople.assertDoesNotExist()
            awaitPerson(name,true)
            awaitPerson(other,true)
            val query=compose.onNode(hasSetTextAction() and hasText("Name oder Funktion",substring=false))
            val clearAction=hasContentDescription("Suche zurücksetzen",substring=false) and hasClickAction()
            query.assertIsDisplayed().assertHeightIsAtLeast(56.dp).performTouchInput{click()}
            query.performTextReplacement(name)
            awaitPerson(other,false)
            awaitPerson(name,true)
            query.assertIsFocused()
            query.performTextReplacement(missing)
            waitForText("Keine passenden Kontakte.")
            awaitPerson(name,false)
            // Measure and use the actual clear affordance while the search
            // field owns input; don't substitute a test-only SetText reset.
            val clear=compose.onNode(clearAction,useUnmergedTree=true)
            clear.assertIsDisplayed().assertHeightIsAtLeast(48.dp).assertWidthIsAtLeast(48.dp)
            captureProfile("guardian-de-directory-search-empty",region=query)
            clear.performTouchInput{click()}
            query.assertIsFocused()
            assertEquals("",query.fetchSemanticsNode().config[SemanticsProperties.EditableText].text)
            awaitPerson(name,true)
            awaitPerson(other,true)
            compose.onNode(clearAction,useUnmergedTree=true).assertDoesNotExist()
            allPeople.assertIsSelected()
            captureProfile("guardian-de-directory-search-restored",region=query)
            query.performTextReplacement(name)
            awaitPerson(other,false)
            awaitPerson(name,true)
            query.assertIsFocused()
            compose.runOnIdle{assertEquals(actor,model.session?.actor);assertEquals(WorkspacePage.Directory,nav.page)}
            assertEquals(original.map{it.getString("id")},readPeople("").map{it.getString("id")})
        }finally{
            instrumentation.runOnMainSync{model.signOut(false)}
            compose.waitUntil(45_000){!model.pending}
            store.clear()
        }
    }

    @Test fun nativeAdminStaffSearchClearResetsCommittedQuery(){
        val nav=SchoolNavigation()
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun authority(query:String):List<JSONObject>{
            val suffix=android.net.Uri.encode(query)
            val rows=runBlocking(Dispatchers.Main.immediate){array(model.schoolRequest("/school/staff?limit=100&query=$suffix"))}
            return (0 until rows.length()).map(rows::getJSONObject)
        }
        fun named(name:String)=hasText(name,substring=true) and hasClickAction() and !hasSetTextAction()
        fun awaitRows(match:String,other:String,unfiltered:Boolean){
            compose.waitUntil(20_000){
                compose.onAllNodes(named(match)).fetchSemanticsNodes().size==1&&
                    compose.onAllNodes(named(other)).fetchSemanticsNodes().size==(if(unfiltered)1 else 0)
            }
        }
        try{
            compose.setContent {
                InterfaceLanguageProvider("de",{}) {
                    SchoolTheme(darkMode=false) {
                        Surface {
                            model.session?.takeIf{it.actor.persona==Persona.Admin}?.let{SchoolWorkspace(model,it,nav)}
                        }
                    }
                }
            }
            instrumentation.runOnMainSync{model.signIn(email("admin"),password)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            val baseline=authority("")
            val first=baseline.single{it.getString("accountId")==id("teacher-other")}
            val second=baseline.single{it.getString("accountId")==id("teacher")}
            val match=first.getString("displayName")
            val other=second.getString("displayName")
            assertEquals(listOf(first.getString("id")),authority(match).map{it.getString("id")})

            val admin=hasClickAction() and hasText("Admin",substring=false) and isEnabled() and !hasTestTag("workspace-role-switch")
            compose.waitUntil(25_000){compose.onAllNodes(admin).fetchSemanticsNodes().size==1}
            compose.onNode(admin).assertIsDisplayed().performTouchInput{click()}
            val link=hasClickAction() and hasText("Lehrkräfte und Verwaltung",substring=false)
            compose.waitUntil(25_000){compose.onAllNodes(link).fetchSemanticsNodes().size==1}
            compose.onNode(link).performScrollTo().assertIsDisplayed().performClick()
            compose.waitUntil(25_000){nav.page==WorkspacePage.Assignments()}
            val staffTab=compose.onNodeWithText("Lehrkräfte",substring=false)
            staffTab.assertIsSelected()
            awaitRows(match,other,unfiltered=true)
            val filter=compose.onNode(hasSetTextAction() and hasText("Nach Namen suchen",substring=false))
            val clearAction=hasContentDescription("Suche zurücksetzen",substring=false) and hasClickAction()
            filter.assertIsDisplayed().assertHeightIsAtLeast(56.dp).performTouchInput{click()}
            filter.performTextReplacement(match)
            // Compact directory updates the actual scoped search as entered.
            awaitRows(match,other,unfiltered=false)
            val clear=compose.onNode(clearAction,useUnmergedTree=true)
            clear.assertIsDisplayed().assertHeightIsAtLeast(48.dp).assertWidthIsAtLeast(48.dp)
            captureProfile("admin-de-staff-search-filtered",region=filter)
            clear.performTouchInput{click()}
            filter.assertIsFocused()
            assertEquals("",filter.fetchSemanticsNode().config[SemanticsProperties.EditableText].text)
            compose.onNode(clearAction,useUnmergedTree=true).assertDoesNotExist()
            // No second IME or button submit: Clear itself restores the real list.
            awaitRows(match,other,unfiltered=true)
            staffTab.assertIsSelected()
            captureProfile("admin-de-staff-search-restored",region=filter)
            compose.runOnIdle{assertEquals(actor,model.session?.actor);assertEquals(WorkspacePage.Assignments(),nav.page)}
            assertEquals(baseline.map{it.getString("id")},authority("").map{it.getString("id")})
        }finally{
            instrumentation.runOnMainSync{model.signOut(false)}
            compose.waitUntil(45_000){!model.pending}
            store.clear()
        }
    }

    @Test fun nativeAdminStaffCreationCancelPreservesStaff(){
        val nav=SchoolNavigation()
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun staff(query:String):Map<String,String>{
            val suffix=android.net.Uri.encode(query)
            val rows=runBlocking(Dispatchers.Main.immediate){array(model.schoolRequest("/school/staff?limit=100&query=$suffix"))}
            return (0 until rows.length()).map(rows::getJSONObject).associate{it.getString("id") to it.toString()}
        }
        val suffix=java.util.UUID.randomUUID().toString().replace("-","").take(12)
        val draft="QA Native Cancel $suffix"
        fun fill(label:String,value:String){
            val field=hasSetTextAction() and hasText(label,substring=false)
            compose.waitUntil(20_000){compose.onAllNodes(field).fetchSemanticsNodes().size==1}
            compose.onNode(field).performScrollTo().assertIsDisplayed().performTextReplacement(value)
        }
        try{
            compose.setContent {
                InterfaceLanguageProvider("de",{}) {
                    SchoolTheme(darkMode=false) {
                        Surface {
                            model.session?.takeIf{it.actor.persona==Persona.Admin}?.let{SchoolWorkspace(model,it,nav)}
                        }
                    }
                }
            }
            instrumentation.runOnMainSync{model.signIn(email("admin"),password)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            val baseline=staff("")
            assertTrue(baseline.isNotEmpty())
            assertTrue(staff(draft).isEmpty())

            val admin=hasClickAction() and hasText("Admin",substring=false) and isEnabled() and !hasTestTag("workspace-role-switch")
            compose.waitUntil(25_000){compose.onAllNodes(admin).fetchSemanticsNodes().size==1}
            compose.onNode(admin).assertIsDisplayed().performTouchInput{click()}
            val link=hasClickAction() and hasText("Lehrkräfte und Verwaltung",substring=false)
            compose.waitUntil(25_000){compose.onAllNodes(link).fetchSemanticsNodes().size==1}
            compose.onNode(link).performScrollTo().assertIsDisplayed().performTouchInput{click()}
            compose.waitUntil(25_000){nav.page==WorkspacePage.Assignments()}
            val staffTab=compose.onNodeWithText("Lehrkräfte",substring=false)
            val add=hasClickAction() and hasText("+ Hinzufügen",substring=false)
            compose.waitUntil(25_000){compose.onAllNodes(add).fetchSemanticsNodes().size==1}
            staffTab.assertIsSelected()
            compose.onNode(add).performScrollTo().assertIsDisplayed().performTouchInput{click()}
            fill("Dienstlicher Name",draft)
            fill("Dienstliche E-Mail","qa-native-cancel-$suffix@madrasty.invalid")
            fill("Passwort",password)
            fill("Neues Passwort bestätigen",password)
            awaitFocusedImeHidden()

            val primary=compose.onNodeWithTag("staff-create-submit")
            val cancel=compose.onNode(hasClickAction() and hasText("Abbrechen",substring=false))
            cancel.performScrollTo().assertIsDisplayed().assertIsEnabled()
            primary.assertIsDisplayed().assertIsEnabled()
            val primaryBounds=primary.fetchSemanticsNode().boundsInRoot
            val cancelBounds=cancel.fetchSemanticsNode().boundsInRoot
            val density=context.resources.displayMetrics.density
            val gap=(cancelBounds.top-primaryBounds.bottom)/density
            val height=cancelBounds.height/density
            // Crop to the secondary control so no fixture form fields or passwords appear.
            captureProfile("admin-de-staff-create-cancel-secondary",region=cancel)
            cancel.performTouchInput{click()}
            compose.waitUntil(25_000){compose.onAllNodesWithTag("staff-create-submit").fetchSemanticsNodes().isEmpty()}
            staffTab.performScrollTo().assertIsDisplayed().assertIsSelected()
            compose.onNode(add).performScrollTo().assertIsDisplayed().assertIsEnabled()
            compose.runOnIdle{assertEquals(actor,model.session?.actor);assertEquals(WorkspacePage.Assignments(),nav.page)}
            assertEquals(baseline,staff(""))
            assertTrue("Cancel must not provision the exact staged employee",staff(draft).isEmpty())
            captureProfile("admin-de-staff-create-cancel-returned",region=compose.onNode(add))
            assertTrue("Staff creation Cancel hit height is ${height}dp; expected at least 48dp",height>=48f)
            assertTrue("Staff creation hit-region gap is ${gap}dp; expected at least 12dp",gap>=12f)
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            store.clear()
        }
    }

    @Test fun nativeGuardianCleanBrowseFiltersSurviveDifferentTabRoundTrip(){
        val navigation=SchoolNavigation()
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun node(matcher:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(25_000){compose.onAllNodes(matcher).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher)
        }
        fun textAction(label:String)=hasClickAction() and hasText(label,substring=false) and isEnabled()
        fun tap(label:String)=node(textAction(label)).performScrollTo().assertIsDisplayed().performTouchInput{click()}
        fun tab(label:String)=node(textAction(label) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected))
        fun hasVisibleText(label:String)=compose.onAllNodesWithText(label,substring=false).fetchSemanticsNodes().any{
            it.boundsInRoot.width>0f&&it.boundsInRoot.height>0f
        }
        val failures=mutableListOf<String>()
        try{
            compose.setContent {
                InterfaceLanguageProvider("de",{}) {
                    SchoolTheme(darkMode=false) {
                        Surface {
                            model.session?.takeIf{it.actor.persona==Persona.Guardian}?.let{SchoolWorkspace(model,it,navigation)}
                        }
                    }
                }
            }
            instrumentation.runOnMainSync{model.signIn(email("guardian-de"),password)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            fun authorizedChildren()=runBlocking(Dispatchers.Main.immediate){childIds(model.schoolRequest("/me/children?limit=100"))}
            val child=id("ahmed")
            assertEquals(setOf(child),authorizedChildren())
            tab("Kinder").assertIsNotSelected().performTouchInput{click()}
            compose.waitUntil(25_000){navigation.child==child}
            fun roundTrip(stem:String,ready:()->SemanticsNodeInteraction,retained:()->Boolean){
                val detail=navigation.page
                assertTrue(detail!=WorkspacePage.Tabs&&navigation.hasTabCaller())
                tab("Kinder").assertIsDisplayed().assertIsSelected()
                captureProfile("guardian-de-browse-$stem-before",region=ready())
                tab("Kontakt").assertIsDisplayed().assertIsNotSelected().performTouchInput{click()}
                node(hasSetTextAction() and hasText("Nachrichten durchsuchen",substring=false)).assertIsDisplayed()
                tab("Kontakt").assertIsSelected()
                compose.runOnIdle{
                    assertEquals(WorkspacePage.Tabs,navigation.page)
                    assertEquals(SchoolTab.Messages,navigation.tab)
                    assertFalse(navigation.hasTabCaller())
                    assertEquals(actor,model.session?.actor)
                    assertEquals(child,navigation.child)
                }
                tab("Kinder").assertIsDisplayed().assertIsNotSelected().performTouchInput{click()}
                compose.waitUntil(25_000){navigation.page==detail}
                val resumed=ready()
                captureProfile("guardian-de-browse-$stem-after",region=resumed)
                tab("Kinder").assertIsSelected()
                compose.runOnIdle{
                    assertEquals(detail,navigation.page)
                    assertEquals(SchoolTab.Children,navigation.tab)
                    assertEquals(child,navigation.child)
                    assertEquals(actor,model.session?.actor)
                    assertTrue(navigation.hasTabCaller())
                }
                if(!retained())failures.add(stem)
                androidx.test.espresso.Espresso.pressBack()
                compose.waitUntil(25_000){navigation.page==WorkspacePage.Tabs&&!navigation.hasTabCaller()}
                tab("Kinder").assertIsSelected()
            }

            tap("Finanzen")
            compose.waitUntil(25_000){navigation.page is WorkspacePage.FinanceReport}
            waitForText("Offen")
            tap("Filter (optional)")
            val month=java.time.YearMonth.now()
            val monthText=month.format(java.time.format.DateTimeFormatter.ofPattern("LLLL yyyy",java.util.Locale.GERMAN))
            val monthButton=compose.onNodeWithTag("finance-month-open")
            monthButton.performScrollTo().assertIsDisplayed().performTouchInput{click()}
            compose.onNodeWithTag("finance-month-choice-"+month.monthValue).performScrollTo().assertIsDisplayed().performTouchInput{click()}
            if(!monthButton.isDisplayed())tap("Filter (optional)")
            waitForText(monthText)
            roundTrip("finance-month",{
                waitForText("Offen")
                if(!monthButton.isDisplayed())tap("Filter (optional)")
                monthButton.performScrollTo().assertIsDisplayed()
            }){hasVisibleText(monthText)}

            tap("Anwesenheitsverlauf")
            compose.waitUntil(25_000){navigation.page==WorkspacePage.AttendanceHistory(child=child)}
            tap("Dieser Monat ⌄")
            node(textAction("Alle")).assertIsDisplayed().performTouchInput{click()}
            waitForText("Alle ⌄")
            roundTrip("attendance-period",{
                node(hasClickAction() and (hasText("Dieser Monat ⌄",substring=false) or hasText("Alle ⌄",substring=false)))
                    .performScrollTo().assertIsDisplayed()
            }){hasVisibleText("Alle ⌄")}

            tap("Wochenplan")
            compose.waitUntil(25_000){navigation.page==WorkspacePage.Timetable(child)}
            val nextWeek=hasClickAction() and hasContentDescription("Nächste Woche",substring=false) and isEnabled()
            val prevWeek=hasClickAction() and hasContentDescription("Vorige Woche",substring=false) and isEnabled()
            val range=hasTestTag("guardian-timetable-week") and hasClickAction() and isEnabled()
            val weekReset=hasClickAction() and hasText("Diese Woche",substring=false)
            fun signedWeek(week:java.time.LocalDate?=null)=runBlocking(Dispatchers.Main.immediate){
                JSONObject(model.schoolRequest("/school/timetable?childId=$child"+(week?.let{"&weekOf=$it"}?:""))).getJSONObject("data")
            }
            val original=java.time.LocalDate.parse(signedWeek().getString("weekOf"))
            val locale=java.util.Locale.GERMAN
            fun rangeText(week:java.time.LocalDate)=de.madrasty.app.ui.formatSchoolDate(week.toString(),locale)+" – "+de.madrasty.app.ui.formatSchoolDate(week.plusDays(6).toString(),locale)
            fun actualWeek(week:java.time.LocalDate){
                val data=signedWeek(week)
                assertEquals(week.toString(),data.getString("weekOf"))
                node(range and hasText(rangeText(week),substring=true)).assertIsEnabled()
                val slots=data.getJSONArray("slots").let{array->(0 until array.length()).map(array::getJSONObject)}
                val days=slots.map{it.getString("date")}.toSet()
                for(offset in 0L..6L){
                    val date=week.plusDays(offset).toString()
                    compose.onAllNodesWithTag("guardian-timetable-day-$date",useUnmergedTree=true).assertCountEquals(if(date in days)1 else 0)
                }
                compose.onAllNodesWithTag("guardian-timetable-empty",useUnmergedTree=true).assertCountEquals(if(slots.isEmpty())1 else 0)
                slots.forEach{slot->
                    val row=hasTestTag("guardian-timetable-slot-${slot.getString("date")}-${slot.getString("id")}")
                    compose.onAllNodes(row,useUnmergedTree=true).assertCountEquals(1)
                    val inRow=hasAnyAncestor(row)
                    val time=de.madrasty.app.school.formatMinutes(slot.getInt("start"))+" – "+de.madrasty.app.school.formatMinutes(slot.getInt("end"))
                    compose.onAllNodes(inRow and hasText(time,substring=true),useUnmergedTree=true).assertCountEquals(1)
                    compose.onAllNodes(inRow and hasText(slot.getString("subjectNameDe"),substring=true),useUnmergedTree=true).assertCountEquals(1)
                    if(slot.getString("teacherName").isNotBlank())compose.onAllNodes(inRow and hasText(slot.getString("teacherName"),substring=true),useUnmergedTree=true).assertCountEquals(1)
                    val room=slot.getString("roomNameDe").ifBlank{slot.getString("roomCode")}
                    if(room.isNotBlank())compose.onAllNodes(inRow and hasText(room,substring=true),useUnmergedTree=true).assertCountEquals(1)
                    compose.onAllNodes(inRow and hasText("Vertretung",substring=false),useUnmergedTree=true).assertCountEquals(if(slot.getBoolean("substitute"))1 else 0)
                    compose.onAllNodes(inRow and hasText("Ferien oder unterrichtsfrei",substring=false),useUnmergedTree=true).assertCountEquals(if(slot.getBoolean("teaching"))0 else 1)
                }
                compose.onAllNodes(weekReset).assertCountEquals(0)
            }
            actualWeek(original)
            node(nextWeek).performScrollTo().assertIsDisplayed().performTouchInput{click()}
            val next=original.plusWeeks(1)
            actualWeek(next)
            // Real Material dialog, with current-week action only inside.
            node(range).performScrollTo().assertIsDisplayed().performTouchInput{click()}
            val inside=hasAnyAncestor(isDialog())
            node(weekReset and inside).assertIsEnabled().performTouchInput{click()}
            actualWeek(original)
            node(nextWeek).performScrollTo().assertIsDisplayed().performTouchInput{click()}
            actualWeek(next)
            node(prevWeek).performScrollTo().assertIsDisplayed().performTouchInput{click()}
            actualWeek(original)
            node(nextWeek).performScrollTo().assertIsDisplayed().performTouchInput{click()}
            actualWeek(next)
            roundTrip("timetable-week",{
                node(range and hasText(rangeText(next),substring=true)).performScrollTo().assertIsDisplayed()
            }){compose.onAllNodes(range and hasText(rangeText(next),substring=true)).fetchSemanticsNodes().size==1}
            assertEquals(setOf(child),authorizedChildren())
            assertTrue("Committed clean filter did not survive different-tab round trip: "+failures.joinToString(),failures.isEmpty())
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun nativeRoleProfileLoginMatrix()=runRoleProfileVisualMatrix(null,null)
    @Test fun nativeRoleProfileGuardianGerman()=runRoleProfileVisualMatrix("guardian-de","de")
    @Test fun nativeRoleProfileGuardianArabic()=runRoleProfileVisualMatrix("guardian-de","ar")
    @Test fun nativeRoleProfileTeacherGerman()=runRoleProfileVisualMatrix("teacher","de")
    @Test fun nativeRoleProfileTeacherArabic()=runRoleProfileVisualMatrix("teacher","ar")
    @Test fun nativeRoleProfileAdminGerman()=runRoleProfileVisualMatrix("admin","de")
    @Test fun nativeRoleProfileAdminArabic()=runRoleProfileVisualMatrix("admin","ar")

    @Test fun uiT0707_nativeProfileDiscardHasSafePriority()=runRoleProfileVisualMatrix("guardian-de","de",dialogPriority=true)

    private fun runRoleProfileVisualMatrix(selectedPrincipal:String?,selectedLanguage:String?,dialogPriority:Boolean=false){
        val editorVariant=InstrumentationRegistry.getArguments().getString("editorVariant")
        val systemProfileBack=editorVariant=="system-profile-back"
        val profilePending=editorVariant=="profile-pending"
        val rootReselect=editorVariant=="root-reselect"
        val detailReselect=editorVariant=="detail-reselect"
        val profileEdge=editorVariant=="profile-edge"
        val authenticatedHomePull=editorVariant=="home-pull-authenticated"
        val dirtyTaskPull=editorVariant=="profile-pull-dirty"
        val scopedLanguage=editorVariant=="scoped-draft-language"
        val preferencesPull=editorVariant=="preferences-draft-pull"
        assertTrue(editorVariant==null||((systemProfileBack||profilePending||rootReselect||detailReselect||profileEdge||authenticatedHomePull||dirtyTaskPull||scopedLanguage||preferencesPull)&&selectedPrincipal=="guardian-de"&&selectedLanguage=="de"))
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        val language=mutableStateOf("de")
        val dark=mutableStateOf(false)
        val nav=mutableStateOf(SchoolNavigation())
        fun click(label:String){val target=hasClickAction() and hasText(label,substring=false) and isEnabled();compose.waitUntil(30_000){compose.onAllNodes(target).fetchSemanticsNodes().size==1};val node=compose.onNode(target);if(!node.isDisplayed())node.performScrollTo();node.assertIsDisplayed().assertIsEnabled().performClick()}
        // The API may refresh model.session. Confine the test call to Main just
        // as a real UI coroutine would, rather than the instrumentation thread.
        fun read()=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest("/account/profile")).getJSONObject("data")}
        fun reset(lang:String,mode:Boolean,page:WorkspacePage?=null,tab:SchoolTab=SchoolTab.Home){
            compose.runOnIdle{
                language.value=lang;dark.value=mode
                nav.value=SchoolNavigation().apply{choose(tab);if(page!=null)open(page)}
            }
            compose.waitForIdle()
        }
        var phase="setup"
        try{
            compose.setContent {
                InterfaceLanguageProvider(language.value,{language.value=it}){
                    SchoolTheme(darkMode=dark.value){Surface{
                        val session=model.session
                        if(session==null)IdentityScreen(model,null){}
                        else key(session.actor,nav.value){SchoolWorkspace(model,session,nav.value)}
                    }}
                }
            }
            compose.waitUntil(30_000){!model.pending}
            // Blank real login forms only: never put credentials in PNGs.
            if(selectedPrincipal==null)for(lang in listOf("de","ar"))for(mode in listOf(false,true)){
                reset(lang,mode)
                waitForText(if(lang=="de")"Anmelden" else "تسجيل الدخول")
                captureProfile("login-"+lang+"-"+(if(mode)"dark" else "light"))
            }
            for((principal,persona) in listOf("guardian-de" to Persona.Guardian,"teacher" to Persona.Teacher,"admin" to Persona.Admin).filter{it.first==selectedPrincipal}){
                phase="$principal sign-in"
                reset("de",false)
                compose.runOnIdle{model.signIn(email(principal),password)}
                compose.waitUntil(45_000){!model.pending&&model.session!=null}
                assertEquals(persona,model.session?.actor?.persona)
                if(scopedLanguage||preferencesPull){
                    phase="$principal actual preferences draft"
                    fun preferences()=runBlocking(Dispatchers.Main.immediate){
                        JSONObject(model.schoolRequest("/account/preferences?locale=de")).getJSONObject("data")
                    }
                    fun settings(locale:String){
                        clickWorkflowControl("workspace-account-menu",if(locale=="de")"Profil" else "الملف الشخصي",description=true)
                        clickWorkflowControl("workspace-settings-open",if(locale=="de")"App-Einstellungen" else "إعدادات التطبيق",popup=true)
                    }
                    fun select(label:String,option:String){
                        click(label)
                        val choice=hasAnyAncestor(isPopup()) and hasClickAction() and hasText(option,substring=false)
                        compose.waitUntil(10_000){compose.onAllNodes(choice).fetchSemanticsNodes().size==1}
                        compose.onNode(choice).assertIsDisplayed().assertIsEnabled().performClick()
                    }
                    fun value(label:String,text:String){
                        val row=hasClickAction() and hasText(label,substring=false)
                        compose.waitUntil(15_000){compose.onAllNodes(row and hasText(text,substring=false)).fetchSemanticsNodes().size==1}
                        val node=compose.onNode(row)
                        if(!node.isDisplayed())node.performScrollTo()
                        node.assertIsDisplayed().assertTextContains(text,substring=false)
                    }
                    fun arabicTheme(theme:String)=when(theme){"dark"->"داكن";"light"->"فاتح";else->"حسب الجهاز"}
                    val state=nav.value
                    val actor=requireNotNull(model.session).actor
                    val authorized=read().getJSONArray("children")
                    val selected=(0 until authorized.length()).map(authorized::getJSONObject).first{it.getString("id")==id("ahmed")}
                    click("Kinder")
                    compose.runOnIdle{state.child=selected.getString("id")}
                    compose.waitUntil(20_000){compose.onAllNodesWithText(selected.getString("displayName"),substring=true).fetchSemanticsNodes().isNotEmpty()}
                    val original=preferences()
                    val staged=if(original.getString("theme")=="dark")"light" else "dark"
                    settings("de")
                    if(preferencesPull){
                        val scroll=compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange))
                        val indicator=SemanticsMatcher.keyIsDefined(SemanticsProperties.ProgressBarRangeInfo)
                        val density=context.resources.displayMetrics.density
                        val files=context.filesDir
                        fun marker(phase:String)=files.resolve("native-qa-prefs-"+phase)
                        fun beginPull(){
                            scroll.performTouchInput{
                                val p=Offset(width*.60f,24f*density)
                                assertTrue(p.y+210*density<height)
                                down(p)
                                repeat(12){i->
                                    advanceEventTime(32L)
                                    moveTo(p+Offset(0f,(i+1)*210f*density/12f))
                                }
                            }
                        }
                        val originalLabel=when(original.getString("theme")){"dark"->"Dunkel";"light"->"Hell";else->"Geräteeinstellung"}
                        val stagedLabel=if(staged=="dark")"Dunkel" else "Hell"
                        waitForText("Darstellung")
                        scroll.assertIsDisplayed()
                        assertTrue(marker("clean").createNewFile())
                        beginPull()
                        scroll.performTouchInput{up()}
                        compose.waitUntil(10_000){marker("ready").isFile}
                        value("Darstellung",originalLabel)
                        captureProfile("guardian-prefs-native-clean-held",fullWindow=true)
                        assertTrue(marker("release").createNewFile())
                        compose.waitUntil(10_000){compose.onAllNodes(indicator).fetchSemanticsNodes().isEmpty()}
                        marker("clean").delete()
                        select("Darstellung",stagedLabel)
                        value("Darstellung",stagedLabel)
                        assertTrue(marker("dirty").createNewFile())
                        beginPull()
                        var heldIndicator:Int
                        try{
                            compose.waitForIdle()
                            heldIndicator=compose.onAllNodes(indicator).fetchSemanticsNodes().size
                            captureProfile("guardian-prefs-native-dirty-touch",fullWindow=true)
                        }finally{scroll.performTouchInput{up()}}
                        compose.mainClock.advanceTimeBy(300)
                        compose.waitForIdle()
                        assertTrue(marker("finished").createNewFile())
                        assertEquals(0,heldIndicator)
                        value("Darstellung",stagedLabel)
                        assertEquals(actor,model.session?.actor)
                        assertEquals(original.getInt("revision"),preferences().getInt("revision"))
                        return
                    }
                    select("Darstellung",if(staged=="dark")"Dunkel" else "Hell")
                    value("Darstellung",if(staged=="dark")"Dunkel" else "Hell")
                    captureProfile("guardian-presentation-draft-before",fullWindow=true)
                    select("App-Sprache","العربية")
                    waitForText("إعدادات التطبيق")
                    value("لغة التطبيق","العربية")
                    value("المظهر",arabicTheme(staged))
                    compose.onNodeWithText("حفظ التفضيلات",substring=false).assertIsEnabled()
                    assertEquals(original.getInt("revision"),preferences().getInt("revision"))
                    assertEquals(original.getString("theme"),preferences().getString("theme"))
                    captureProfile("guardian-presentation-draft-localized",fullWindow=true)
                    androidx.test.espresso.Espresso.pressBack()
                    compose.waitUntil(15_000){state.page==WorkspacePage.Tabs}
                    compose.runOnIdle{
                        assertTrue(nav.value===state)
                        assertEquals(SchoolTab.Children,state.tab)
                        assertEquals(selected.getString("id"),state.child)
                        assertEquals(actor,model.session?.actor)
                    }
                    captureProfile("guardian-presentation-draft-returned",fullWindow=true)
                    compose.runOnIdle{model.signOut(false)}
                    compose.waitUntil(30_000){!model.pending&&model.session==null}
                    reset("ar",false)
                    compose.runOnIdle{model.signIn(email("guardian-other"),password)}
                    compose.waitUntil(45_000){!model.pending&&model.session!=null}
                    assertNotEquals(actor.accountId,model.session?.actor?.accountId)
                    assertNotEquals(selected.getString("id"),nav.value.child)
                    val distinct=preferences().getString("theme")
                    assertNotEquals(staged,distinct)
                    settings("ar")
                    value("المظهر",arabicTheme(distinct))
                    captureProfile("guardian-presentation-draft-distinct-account",fullWindow=true)
                    return
                }
                if(authenticatedHomePull){
                    phase="$principal authenticated Home native pull"
                    val actor=requireNotNull(model.session).actor
                    val original=nav.value
                    val name=read().getString("displayName")
                    assertTrue(name.isNotBlank())
                    val greeting=compose.onNodeWithText(name,substring=true)
                    compose.waitUntil(20_000){greeting.isDisplayed()}
                    val scroll=compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange))
                    val indicator=SemanticsMatcher.keyIsDefined(SemanticsProperties.ProgressBarRangeInfo)
                    val d=context.resources.displayMetrics.density
                    fun pull(distanceDp:Float){
                        scroll.performTouchInput{
                            val start=Offset(width*.62f,22f*d)
                            assertTrue(start.y+distanceDp*d<height)
                            down(start)
                            repeat(12){i->
                                advanceEventTime(32L)
                                moveTo(start+Offset(0f,(i+1)*distanceDp*d/12f))
                            }
                        }
                    }
                    fun progress():Float{
                        compose.waitUntil(3_000){compose.onAllNodes(indicator).fetchSemanticsNodes().size==1}
                        return compose.onNode(indicator).fetchSemanticsNode().config[SemanticsProperties.ProgressBarRangeInfo].current
                    }
                    fun idle(){compose.waitUntil(3_000){compose.onAllNodes(indicator).fetchSemanticsNodes().isEmpty()}}
                    fun retained(){
                        greeting.assertIsDisplayed()
                        compose.runOnIdle{
                            assertTrue(nav.value===original)
                            assertEquals(WorkspacePage.Tabs,original.page)
                            assertEquals(SchoolTab.Home,original.tab)
                            assertEquals(actor,model.session?.actor)
                        }
                    }
                    val armed=context.filesDir.resolve("native-qa-home-armed")
                    val ready=context.filesDir.resolve("native-qa-home-ready")
                    val release=context.filesDir.resolve("native-qa-home-release")
                    val finished=context.filesDir.resolve("native-qa-home-finished")
                    retained()
                    assertTrue(armed.createNewFile())
                    pull(120f)
                    assertTrue(progress() in .05f..0.99f)
                    scroll.performTouchInput{up()}
                    idle()
                    assertFalse(ready.isFile)
                    pull(210f)
                    assertTrue(progress()>=.99f)
                    scroll.performTouchInput{cancel()}
                    idle()
                    assertFalse(ready.isFile)
                    pull(210f)
                    assertTrue(progress()>=.99f)
                    assertFalse(ready.isFile)
                    scroll.performTouchInput{up()}
                    compose.waitUntil(7_500){ready.isFile}
                    retained()
                    pull(210f)
                    scroll.performTouchInput{up()}
                    retained()
                    captureProfile("guardian-de-light-home-pull-held",fullWindow=true)
                    assertTrue(release.createNewFile())
                    idle()
                    retained()
                    captureProfile("guardian-de-light-home-pull-settled",fullWindow=true)
                    assertTrue(finished.createNewFile())
                    return
                }
                if(detailReselect){
                    phase="$principal actual Kinder detail reselection"
                    val actor=requireNotNull(model.session).actor
                    val ids=runBlocking(Dispatchers.Main.immediate){childIds(model.schoolRequest("/me/children?limit=100"))}
                    assertEquals(setOf(id("ahmed")),ids)
                    val tab=compose.onNode(hasClickAction() and hasText("Kinder",substring=false))
                    tab.assertIsDisplayed().performTouchInput{click()}
                    waitForText("Prüfungen")
                    val original=nav.value
                    compose.waitUntil(20_000){original.child==id("ahmed")}
                    compose.onNodeWithText("Prüfungen",substring=false).performScrollTo().assertIsDisplayed().performTouchInput{click()}
                    waitForText("Anstehende Prüfungen")
                    compose.runOnIdle{
                        assertTrue(original.page is WorkspacePage.Exams)
                        assertTrue(original.hasTabCaller())
                    }
                    tab.assertIsDisplayed().assertIsSelected()
                    captureProfile("guardian-de-light-detail-reselect-before",fullWindow=true)
                    tab.performTouchInput{click()}
                    waitForText("Prüfungen")
                    compose.onNodeWithText("Anstehende Prüfungen",substring=false).assertDoesNotExist()
                    tab.assertIsSelected()
                    compose.runOnIdle{
                        assertTrue(nav.value===original)
                        assertEquals(WorkspacePage.Tabs,original.page)
                        assertEquals(SchoolTab.Children,original.tab)
                        assertEquals(id("ahmed"),original.child)
                        assertEquals(actor,model.session?.actor)
                        assertTrue(!original.hasTabCaller())
                    }
                    captureProfile("guardian-de-light-detail-reselect-after",fullWindow=true)
                    return
                }
                if(rootReselect){
                    phase="$principal clean Kinder root reselection"
                    val actor=requireNotNull(model.session).actor
                    val ids=runBlocking(Dispatchers.Main.immediate){childIds(model.schoolRequest("/me/children?limit=100"))}
                    assertEquals(setOf(id("ahmed")),ids)
                    val tab=compose.onNode(hasClickAction() and hasText("Kinder",substring=false))
                    tab.assertIsDisplayed().performTouchInput{click()}
                    waitForText("Prüfungen")
                    tab.assertIsDisplayed().assertIsSelected()
                    val original=nav.value
                    compose.waitUntil(20_000){original.child==id("ahmed")}
                    val scroll=compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange))
                    fun offset()=scroll.fetchSemanticsNode().config[SemanticsProperties.VerticalScrollAxisRange].value()
                    assertTrue(offset()<=1f)
                    scroll.performTouchInput{swipeUp()}
                    compose.waitUntil(10_000){offset()>35f}
                    captureProfile("guardian-de-light-clean-root-reselect-before",fullWindow=true)
                    tab.assertIsDisplayed().assertIsSelected().performTouchInput{click()}
                    compose.waitUntil(10_000){offset()<=1f}
                    tab.assertIsSelected()
                    compose.runOnIdle{
                        assertTrue(nav.value===original)
                        assertEquals(WorkspacePage.Tabs,original.page)
                        assertEquals(SchoolTab.Children,original.tab)
                        assertEquals(id("ahmed"),original.child)
                        assertEquals(actor,model.session?.actor)
                    }
                    captureProfile("guardian-de-light-clean-root-reselect-after",fullWindow=true)
                    return
                }
                phase="$principal edit/save/cancel"
                openProfileFromAccountMenu(teacher=true)
                waitForText("Mein Profil")
                val before=read()
                val section=if(persona==Persona.Guardian)"guardian" else "staff"
                val previous=before.getJSONObject(section).let{if(it.isNull("phone"))"" else it.getString("phone")}
                if(dialogPriority){
                    val actor=requireNotNull(model.session).actor
                    val original=before.getJSONObject(section)
                    val density=context.resources.displayMetrics.density
                    val dialog=compose.onNodeWithTag("profile-discard-dialog")
                    val safe=compose.onNodeWithTag("profile-discard-cancel")
                    val discard=compose.onNodeWithTag("profile-discard-confirm")
                    val staged="+491700009964"
                    assertTrue(previous!=staged)
                    fun unchanged(){
                        val actual=read().getJSONObject(section)
                        assertEquals(previous,if(actual.isNull("phone"))"" else actual.getString("phone"))
                        assertEquals(original.getInt("revision"),actual.getInt("revision"))
                        compose.runOnIdle{
                            assertEquals(actor,model.session?.actor)
                            assertEquals(WorkspacePage.Profile,nav.value.page)
                        }
                    }
                    data class PriorityIme(val roots:Int,val focused:Int,val owners:Int,val visible:Boolean?,val bottom:Int)
                    fun activePriorityIme():PriorityIme{
                        var result=PriorityIme(0,0,0,null,0)
                        instrumentation.runOnMainSync{
                            val shown=android.view.inspector.WindowInspector.getGlobalWindowViews().filter{it.isAttachedToWindow&&it.isShown}
                            val focused=shown.filter{it.hasWindowFocus()}
                            val owners=focused.mapNotNull{it.rootWindowInsets}
                            val ime=android.view.WindowInsets.Type.ime()
                            result=PriorityIme(shown.size,focused.size,owners.size,
                                if(owners.size==1)owners.single().isVisible(ime) else null,
                                owners.maxOfOrNull{it.getInsets(ime).bottom}?:0)
                        }
                        return result
                    }
                    fun expectStablePriorityIme(stage:String,expected:Boolean?=null):PriorityIme{
                        var candidate:PriorityIme?=null
                        var since=0L
                        try{
                            compose.waitUntil(10_000){
                                val found=activePriorityIme()
                                val now=android.os.SystemClock.elapsedRealtime()
                                val hasState=found.focused==1&&found.owners==1&&found.visible!=null&&
                                    (expected==null||expected==found.visible)&&
                                    (if(found.visible==true)found.bottom>0 else found.bottom==0)
                                if(!hasState){
                                    candidate=null
                                    false
                                }else{
                                    if(candidate!=found){candidate=found;since=now}
                                    now-since>=180L
                                }
                            }
                        }catch(problem:Throwable){
                            android.util.Log.e("MadrastyNativeQA","Profile priority IME stage=$stage timeout state=${activePriorityIme()}")
                            throw problem
                        }
                        val settled=requireNotNull(candidate)
                        android.util.Log.e("MadrastyNativeQA","Profile priority IME stage=$stage state=$settled")
                        return settled
                    }
                    for(locale in listOf("de","ar")){
                        val ar=locale=="ar"
                        compose.runOnIdle{language.value=locale}
                        val edit=if(ar)"تعديل" else "Bearbeiten"
                        val cancel=if(ar)"متابعة التعديل" else "Weiter bearbeiten"
                        val verb=if(ar)"تجاهل التغييرات" else "Änderungen verwerfen"
                        val prompt=if(ar)"تجاهل التعديلات غير المحفوظة؟" else "Nicht gespeicherte Änderungen verwerfen?"
                        val phone=compose.onNode(hasSetTextAction() and hasText(if(ar)"رقم الهاتف" else "Handynummer",substring=false))
                        phase="profile-priority-$locale"
                        click(edit)
                        phone.performScrollTo().performTouchInput{click()}
                        phone.performTextReplacement(staged)
                        if(context.resources.configuration.screenWidthDp==390&&android.os.Build.VERSION.SDK_INT>=30){
                            phone.assertIsFocused()
                            if(expectStablePriorityIme("$locale-editor").visible==true){
                                android.util.Log.e("MadrastyNativeQA","Profile priority sending one real IME Back locale=$locale")
                                instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
                            }
                            expectStablePriorityIme("$locale-hidden",expected=false)
                        }else awaitFocusedImeHidden()
                        phone.assertTextContains(staged)
                        val editorCancel=hasClickAction() and hasText(cancel,substring=false)
                        fun open(capture:Boolean=false){
                            val opener=compose.onNode(editorCancel)
                            if(!opener.isDisplayed())opener.performScrollTo()
                            opener.assertIsDisplayed().performTouchInput{click()}
                            compose.waitUntil(12_000){compose.onAllNodes(isDialog()).fetchSemanticsNodes().size==1}
                            // Preserve the actual dialog even when the installed baseline
                            // has the generic action label or wrong rendered geometry.
                            if(capture)captureProfile("guardian-profile-priority-$locale",fullWindow=true)
                            compose.onNode(hasText(prompt,substring=false) and hasAnyAncestor(isDialog())).assertIsDisplayed()
                            safe.assertIsDisplayed().assertIsEnabled().assertTextContains(cancel,substring=false)
                            discard.assertIsDisplayed().assertIsEnabled().assertTextContains(verb,substring=false)
                            val scopedSafeFocus=hasTestTag("profile-discard-cancel") and isFocused()
                            try{
                                compose.waitUntil(6_000){compose.onAllNodes(scopedSafeFocus).fetchSemanticsNodes().size==1}
                            }catch(problem:Throwable){
                                android.util.Log.e("MadrastyNativeQA","Profile priority dialog focus timeout locale=$locale")
                                throw problem
                            }
                            safe.assertIsFocused()
                            discard.assertIsNotFocused()
                        }
                        open(capture=true)
                        val a=safe.fetchSemanticsNode().boundsInWindow
                        val b=discard.fetchSemanticsNode().boundsInWindow
                        val gap=maxOf(b.left-a.right,a.left-b.right,b.top-a.bottom,a.top-b.bottom)/density
                        assertTrue("Independent Profile action gap must be at least 12dp: $gap",gap>=12f)
                        assertTrue(a.height/density>=48f&&b.height/density>=48f)
                        // Measure actual fitted corners rather than a shape token.
                        val bitmap=dialog.captureToImage().asAndroidBitmap()
                        try{
                            fun px(dp:Float)=kotlin.math.round(dp*density).toInt()
                            assertTrue(bitmap.height>px(48f)&&bitmap.width>px(140f))
                            val allCorners=(listOf(24f,28f)).any{radius->
                                listOf(true,false).all{top->listOf(true,false).all{left->
                                    listOf(3f,7f).all{scan->
                                        val y=if(top)px(scan) else bitmap.height-1-px(scan)
                                        val fill=bitmap.getPixel(bitmap.width/2,y)
                                        val first=(0 until px(36f)).firstOrNull{x->
                                            (0..2).all{k->bitmap.getPixel(if(left)x+k else bitmap.width-1-x-k,y)==fill}
                                        } ?: -1
                                        val expected=radius-kotlin.math.sqrt(2f*radius*scan-scan*scan)
                                        first>=0&&kotlin.math.abs(first/density-expected)<=2.0f
                                    }
                                }}
                            }
                            assertTrue("Rendered Profile discard card must use a 24dp or 28dp corner",allCorners)
                        }finally{bitmap.recycle()}
                        safe.performTouchInput{click()}
                        compose.onAllNodes(isDialog()).assertCountEquals(0)
                        phone.assertTextContains(staged)
                        unchanged()
                        open()
                        discard.performTouchInput{click()}
                        compose.onAllNodes(isDialog()).assertCountEquals(0)
                        compose.onNode(hasClickAction() and hasText(edit,substring=false)).assertExists()
                        phone.assertDoesNotExist()
                        unchanged()
                    }
                    return
                }
                if(dirtyTaskPull){
                    phase="$principal dirty Profile task excludes native Home pull"
                    val actor=requireNotNull(model.session).actor
                    val original=nav.value
                    val old=before.getJSONObject(section)
                    val staged="+491700009967"
                    val phone=compose.onNode(hasSetTextAction() and hasText("Handynummer",substring=false))
                    click("Bearbeiten")
                    phone.performScrollTo().performTouchInput{click()}
                    phone.performTextReplacement(staged)
                    // This is a dirty pull exclusion, not an IME Back case.
                    // An already hidden keyboard should not keep the real
                    // same-focus and same-scope touch probe from arming.
                    awaitFocusedImeHidden()
                    phone.assertTextContains(staged).assertIsFocused()
                    compose.runOnIdle{
                        assertTrue(nav.value===original)
                        assertEquals(WorkspacePage.Profile,original.page)
                        assertEquals(actor,model.session?.actor)
                    }
                    val scroll=compose.onNode(SemanticsMatcher.keyIsDefined(SemanticsProperties.VerticalScrollAxisRange))
                    scroll.performSemanticsAction(SemanticsActions.ScrollBy){it(0f,-1_000_000f)}
                    compose.waitUntil(7_500){scroll.fetchSemanticsNode().config[SemanticsProperties.VerticalScrollAxisRange].value()<=1f}
                    assertTrue(context.filesDir.resolve("native-qa-home-armed").createNewFile())
                    val density=context.resources.displayMetrics.density
                    scroll.performTouchInput{
                        val start=Offset(width*.62f,22f*density)
                        assertTrue(start.y+210f*density<height)
                        down(start)
                        repeat(12){i->
                            advanceEventTime(32L)
                            moveTo(start+Offset(0f,(i+1)*210f*density/12f))
                        }
                    }
                    val indicator=SemanticsMatcher.keyIsDefined(SemanticsProperties.ProgressBarRangeInfo)
                    compose.onNode(indicator).assertDoesNotExist()
                    scroll.performTouchInput{up()}
                    compose.onNode(indicator).assertDoesNotExist()
                    phone.assertTextContains(staged)
                    awaitFocusedImeHidden()
                    compose.runOnIdle{
                        assertTrue(nav.value===original)
                        assertEquals(WorkspacePage.Profile,original.page)
                        assertEquals(actor,model.session?.actor)
                    }
                    val stored=read().getJSONObject(section)
                    assertEquals(old.optString("phone"),stored.optString("phone"))
                    assertEquals(old.getInt("revision"),stored.getInt("revision"))
                    captureProfile("guardian-de-light-profile-pull-dirty",fullWindow=true)
                    assertTrue(context.filesDir.resolve("native-qa-home-finished").createNewFile())
                    return
                }
                if(profilePending){
                    phase="$principal actual pending Profile PATCH"
                    assertEquals("profile",InstrumentationRegistry.getArguments().getString("pendingExitGate"))
                    val actor=requireNotNull(model.session).actor
                    val original=before.getJSONObject(section)
                    val revision=original.getInt("revision")
                    val staged="+491700009969"
                    val phone=compose.onNode(hasSetTextAction() and hasText("Handynummer",substring=false))
                    click("Bearbeiten")
                    phone.performScrollTo().performTouchInput{click()}
                    phone.performTextReplacement(staged)
                    dismissVisibleImeUsingSystemBack{phone.assertTextContains(staged).assertIsFocused()}
                    click("Speichern")
                    guardedExit("profile"){
                        fun stillHeld(){
                            phone.assertTextContains(staged)
                            compose.onNodeWithText("Speichern",substring=false).assertIsNotEnabled()
                            compose.onNodeWithTag("profile-discard-cancel").assertDoesNotExist()
                            compose.onNodeWithTag("workspace-account-menu").assertDoesNotExist()
                            compose.runOnIdle{
                                assertEquals(WorkspacePage.Profile,nav.value.page)
                                assertEquals(actor,model.session?.actor)
                            }
                        }
                        stillHeld()
                        click("Zurück")
                        stillHeld()
                        androidx.test.espresso.Espresso.pressBack()
                        stillHeld()
                        click("Abbrechen")
                        stillHeld()
                        // This app repository serializes all requests for this
                        // session. Reading here would wait for the PATCH and
                        // turn a valid held operation into a client timeout.
                        // The isolated transport still has not forwarded it.
                        captureProfile("guardian-de-light-profile-save-held")
                    }
                    val edit=hasClickAction() and hasText("Bearbeiten",substring=false)
                    try{compose.waitUntil(25_000){compose.onAllNodes(edit).fetchSemanticsNodes().size==1}}
                    catch(problem:Throwable){
                        runCatching{captureProfile("guardian-de-light-profile-save-release-failure",fullWindow=true)}
                        throw problem
                    }
                    val saved=read().getJSONObject(section)
                    assertEquals(staged,saved.getString("phone"))
                    assertEquals(revision+1,saved.getInt("revision"))
                    click("Zurück")
                    compose.waitUntil(25_000){compose.onAllNodesWithTag("workspace-account-menu").fetchSemanticsNodes().size==1}
                    compose.runOnIdle{
                        assertEquals(WorkspacePage.Tabs,nav.value.page)
                        assertEquals(SchoolTab.Home,nav.value.tab)
                        assertEquals(actor,model.session?.actor)
                    }
                    captureProfile("guardian-de-light-profile-save-returned")
                    return
                }
                if(profileEdge){
                    phase="$principal actual OS edge on clean and dirty Profile"
                    assertTrue(android.os.Build.VERSION.SDK_INT>=34)
                    assertEquals(2,android.provider.Settings.Secure.getInt(context.contentResolver,"navigation_mode",-1))
                    val actor=requireNotNull(model.session).actor
                    val original=nav.value
                    val automation=instrumentation.uiAutomation
                    val screen=requireNotNull(automation.takeScreenshot())
                    val endX=screen.width*.37f
                    val y=screen.height*.53f
                    screen.recycle()
                    fun inject(down:Long,action:Int,x:Float){
                        val e=android.view.MotionEvent.obtain(down,android.os.SystemClock.uptimeMillis(),action,x,y,0)
                        e.source=android.view.InputDevice.SOURCE_TOUCHSCREEN
                        try{assertTrue(automation.injectInputEvent(e,true))}finally{e.recycle()}
                    }
                    fun start():Long{
                        val down=android.os.SystemClock.uptimeMillis()
                        inject(down,android.view.MotionEvent.ACTION_DOWN,2f)
                        repeat(14){i->
                            android.os.SystemClock.sleep(24)
                            inject(down,android.view.MotionEvent.ACTION_MOVE,2f+(i+1)*endX/14f)
                        }
                        return down
                    }
                    fun finish(down:Long,cancel:Boolean){
                        inject(down,if(cancel)android.view.MotionEvent.ACTION_CANCEL else android.view.MotionEvent.ACTION_UP,2f+endX)
                        instrumentation.waitForIdleSync()
                    }
                    fun unchangedProfile(){
                        compose.runOnIdle{
                            assertTrue(nav.value===original)
                            assertEquals(WorkspacePage.Profile,original.page)
                            assertEquals(actor,model.session?.actor)
                        }
                    }
                    val edit=hasClickAction() and hasText("Bearbeiten",substring=false)
                    val dialog=compose.onNodeWithTag("profile-discard-cancel")
                    compose.onNode(edit).assertIsDisplayed()
                    val canceled=start()
                    unchangedProfile()
                    captureProfile("guardian-de-light-profile-edge-held",fullWindow=true)
                    finish(canceled,cancel=true)
                    unchangedProfile()
                    compose.onNode(edit).assertIsDisplayed()
                    captureProfile("guardian-de-light-profile-edge-canceled",fullWindow=true)

                    click("Bearbeiten")
                    val phone=compose.onNode(hasSetTextAction() and hasText("Handynummer",substring=false))
                    val staged="+491700009968"
                    phone.performScrollTo().performTouchInput{click()}
                    phone.performTextReplacement(staged)
                    dismissVisibleImeUsingSystemBack{phone.assertTextContains(staged).assertIsFocused()}
                    val dirty=start()
                    unchangedProfile()
                    dialog.assertDoesNotExist()
                    finish(dirty,cancel=false)
                    compose.waitUntil(15_000){compose.onAllNodesWithTag("profile-discard-cancel").fetchSemanticsNodes().size==1}
                    dialog.assertIsDisplayed()
                    unchangedProfile()
                    captureProfile("guardian-de-light-profile-edge-guarded",fullWindow=true)
                    finish(start(),cancel=false)
                    compose.waitUntil(15_000){compose.onAllNodesWithTag("profile-discard-cancel").fetchSemanticsNodes().isEmpty()}
                    phone.assertTextContains(staged)
                    unchangedProfile()
                    awaitFocusedImeHidden()
                    click("Zurück")
                    compose.onNodeWithTag("profile-discard-confirm").assertIsDisplayed().assertIsEnabled().performClick()
                    compose.onNode(edit).assertIsDisplayed()
                    val actual=read().getJSONObject(section)
                    assertEquals(previous,if(actual.isNull("phone"))"" else actual.getString("phone"))
                    assertEquals(before.getJSONObject(section).getInt("revision"),actual.getInt("revision"))

                    val allowed=start()
                    unchangedProfile()
                    finish(allowed,cancel=false)
                    compose.waitUntil(15_000){compose.onAllNodesWithTag("workspace-account-menu").fetchSemanticsNodes().size==1}
                    compose.runOnIdle{
                        assertTrue(nav.value===original)
                        assertEquals(WorkspacePage.Tabs,original.page)
                        assertEquals(SchoolTab.Home,original.tab)
                        assertEquals(actor,model.session?.actor)
                    }
                    captureProfile("guardian-de-light-profile-edge-returned",fullWindow=true)
                    return
                }
                if(systemProfileBack){
                    phase="$principal dirty Profile system Back"
                    val actor=requireNotNull(model.session).actor
                    fun assertUnchanged(){
                        val now=read()
                        assertEquals(previous,now.getJSONObject(section).let{if(it.isNull("phone"))"" else it.getString("phone")})
                        assertEquals(before.getJSONObject(section).optInt("revision",-1),now.getJSONObject(section).optInt("revision",-1))
                        assertEquals(actor,model.session?.actor)
                    }
                    val edit=hasClickAction() and hasText("Bearbeiten",substring=false)
                    click("Bearbeiten")
                    val phone=compose.onNode(hasSetTextAction() and hasText("Handynummer",substring=false))
                    val staged="+491700009993"
                    assertTrue(previous!=staged)
                    phone.performScrollTo().performTouchInput{click()}
                    phone.performTextReplacement(staged)
                    phone.assertTextContains(staged).assertIsFocused()
                    compose.onNodeWithTag("workspace-account-menu").assertDoesNotExist()
                    dismissVisibleImeUsingSystemBack{
                        phone.assertTextContains(staged).assertIsFocused()
                        compose.onNodeWithTag("profile-discard-cancel").assertDoesNotExist()
                    }
                    androidx.test.espresso.Espresso.pressBack()
                    try{compose.waitUntil(15_000){compose.onAllNodesWithTag("profile-discard-cancel").fetchSemanticsNodes().size==1}}
                    catch(problem:Throwable){
                        runCatching{captureProfile("guardian-de-light-profile-second-back-failure",fullWindow=true)}
                        throw problem
                    }
                    compose.onNodeWithTag("profile-discard-cancel").assertIsDisplayed().assertTextContains("Weiter bearbeiten").performClick()
                    phone.performScrollTo().assertTextContains(staged).assertIsFocused()
                    assertUnchanged()
                    captureProfile("guardian-de-light-profile-system-back-kept")
                    awaitFocusedImeHidden()
                    click("Zurück")
                    compose.onNodeWithTag("profile-discard-confirm").assertIsDisplayed().assertIsEnabled().performClick()
                    compose.onNode(edit).assertIsDisplayed()
                    assertUnchanged()
                    instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
                    compose.waitUntil(15_000){compose.onAllNodesWithTag("workspace-account-menu").fetchSemanticsNodes().size==1}
                    compose.runOnIdle{
                        assertEquals(WorkspacePage.Tabs,nav.value.page)
                        assertEquals(SchoolTab.Home,nav.value.tab)
                        assertEquals(actor,model.session?.actor)
                    }
                    captureProfile("guardian-de-light-profile-system-back-caller")
                    return
                }
                click("Bearbeiten")
                // Capability-only/root Admin intentionally starts without a staff
                // record or personal display name. Populate the required name
                // through the actual editor; do not fabricate a staff grant.
                fun touchEditor(field:SemanticsNodeInteraction,value:String){
                    field.performScrollTo().assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
                    field.assertIsFocused()
                    field.performTextReplacement(value)
                    assertEquals(value,field.fetchSemanticsNode().config[SemanticsProperties.EditableText].text)
                }
                if(before.isNull("displayName")||before.optString("displayName").isBlank()){
                    touchEditor(compose.onNode(hasSetTextAction() and hasText("Name",substring=false)),"Synthetic QA administrator")
                }
                val phone=compose.onNode(hasSetTextAction() and hasText("Handynummer",substring=false))
                touchEditor(phone,"+491700009991")
                // Recheck the live focused window through IME transitions,
                // using actual touch focus before typing, not just semantics text.
                // Assess the controls once the real keyboard is hidden.
                phase="$principal hide Profile IME before cancel"
                try{
                    awaitFocusedImeHidden()
                }catch(problem:Throwable){
                    val focused=compose.onAllNodes(hasSetTextAction() and hasText("Handynummer",substring=false) and isFocused()).fetchSemanticsNodes().size
                    var rootsSummary=""
                    instrumentation.runOnMainSync{
                        val roots=android.view.inspector.WindowInspector.getGlobalWindowViews()
                        val own=roots.filter{it.context.packageName==context.packageName&&it.isAttachedToWindow&&it.isShown&&it.rootWindowInsets!=null}
                        rootsSummary="roots="+roots.size+"; allWindowFocused="+roots.count{it.hasWindowFocus()}+
                            "; ownFocused="+own.count{it.hasWindowFocus()}+"; ownHasFocusedView="+own.count{it.findFocus()!=null}
                    }
                    android.util.Log.e("MadrastyNativeQA","Profile editor IME: fieldFocused=$focused; "+rootsSummary)
                    runCatching{captureProfile("profile-"+principal+"-ime-cancel-failure",fullWindow=true)}
                    throw problem
                }
                phone.assertTextContains("+491700009991")
                compose.onNode(hasClickAction() and hasText("Abbrechen",substring=false)).assertIsDisplayed()
                compose.onNode(hasClickAction() and hasText("Speichern",substring=false)).assertIsDisplayed()
                phase="$principal Profile cancel and keep"
                click("Abbrechen")
                try{
                    compose.waitUntil(10000){compose.onAllNodesWithTag("profile-discard-cancel").fetchSemanticsNodes().size==1}
                }catch(failure:Throwable){
                    runCatching{captureProfile("profile-"+principal+"-discard-failure")}
                    throw AssertionError("Profile discard confirmation missing for "+principal+
                        "; editor still present="+compose.onAllNodes(hasSetTextAction() and hasText("Handynummer",substring=false)).fetchSemanticsNodes().size+
                        "; dialogs="+compose.onAllNodes(isDialog()).fetchSemanticsNodes().size,failure)
                }
                compose.onNodeWithTag("profile-discard-cancel").assertIsDisplayed().assertIsEnabled().assertTextContains("Weiter bearbeiten").performClick()
                fun tapProfileSave(expectedPhone:String){
                    awaitFocusedImeHidden()
                    assertEquals(expectedPhone,phone.fetchSemanticsNode().config[SemanticsProperties.EditableText].text)
                    val target=hasClickAction() and hasText("Speichern",substring=false) and isEnabled()
                    compose.waitUntil(15_000){compose.onAllNodes(target).fetchSemanticsNodes().size==1}
                    val save=compose.onNode(target)
                    // At compact heights the approved editor puts actions in the scroll flow.
                    if(!save.isDisplayed())save.performScrollTo()
                    save.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
                }
                phone.assertExists().assertTextContains("+491700009991")
                phase="$principal Profile confirm first save"
                tapProfileSave("+491700009991")
                try{
                    waitForText("Bearbeiten")
                }catch(failure:ComposeTimeoutException){
                    val editorPresent=compose.onAllNodes(hasSetTextAction() and hasText("Handynummer",substring=false)).fetchSemanticsNodes().isNotEmpty()
                    val saveAction=hasClickAction() and hasText("Speichern",substring=false) and isEnabled()
                    val saveEnabled=compose.onAllNodes(saveAction).fetchSemanticsNodes().isNotEmpty()
                    android.util.Log.e("MadrastyNativeQA","Profile first save: editorPresent=$editorPresent; saveEnabled=$saveEnabled; imeVisible=${focusedImeVisible()}")
                    runCatching{captureProfile("profile-"+principal+"-first-save-failure",fullWindow=true)}
                    throw failure
                }
                val saved=read().getJSONObject(section)
                assertEquals("+491700009991",saved.getString("phone"))
                assertTrue(saved.getInt("revision")>before.getJSONObject(section).getInt("revision"))
                if(persona==Persona.Guardian){
                    assertEquals(before.getJSONObject(section).opt("birthDate"),saved.opt("birthDate"))
                    assertEquals(before.optString("displayName"),read().optString("displayName"))
                    assertEquals(before.getJSONArray("children").toString(),read().getJSONArray("children").toString())
                }
                if(persona==Persona.Teacher){assertEquals(before.getJSONObject(section).opt("birthDate"),saved.opt("birthDate"));assertEquals(before.getJSONObject(section).opt("address"),saved.opt("address"))}
                compose.waitUntil(30_000){compose.onAllNodesWithText("+491700009991",substring=true).fetchSemanticsNodes().isNotEmpty()}
                click("Bearbeiten")
                assertEquals("+491700009991",phone.fetchSemanticsNode().config[SemanticsProperties.EditableText].text)
                touchEditor(phone,previous)
                phase="$principal Profile confirm restoration save"
                try{
                    tapProfileSave(previous)
                    compose.waitUntil(30_000){compose.onAllNodes(hasClickAction() and hasText("Bearbeiten",substring=false)).fetchSemanticsNodes().size==1}
                    assertEquals(previous,read().getJSONObject(section).let{if(it.isNull("phone"))"" else it.getString("phone")})
                }catch(problem:Throwable){
                    runCatching{captureProfile("profile-"+principal+"-restore-failure",fullWindow=true)}
                    throw problem
                }
                for(lang in listOf(requireNotNull(selectedLanguage)))for(mode in listOf(false,true)){
                    reset(lang,mode,WorkspacePage.Profile)
                    val ar=lang=="ar"
                    val prefix="matrix-"+principal+"-"+lang+"-"+(if(mode)"dark" else "light")
                    phase=prefix
                    waitForText(if(ar)"ملفي الشخصي" else "Mein Profil")
                    captureProfile(prefix+"-read")
                    val edit=if(ar)"تعديل" else "Bearbeiten"
                    val cancel=if(ar)"إلغاء" else "Abbrechen"
                    click(edit)
                    val nameEditor=hasSetTextAction() and hasText(if(ar)"الاسم" else "Name",substring=false)
                    if(persona==Persona.Guardian){
                        compose.onNode(nameEditor).assertDoesNotExist()
                        compose.onNode(hasSetTextAction() and hasText(if(ar)"تاريخ الميلاد" else "Geburtsdatum",substring=false)).assertDoesNotExist()
                    }else compose.onNode(nameEditor).performScrollTo().assertIsDisplayed()
                    compose.onNode(hasSetTextAction() and hasText(if(ar)"رقم الهاتف" else "Handynummer",substring=false)).performScrollTo().assertIsDisplayed()
                    captureProfile(prefix+"-edit")
                    click(cancel)
                    val signout=if(ar)"تسجيل الخروج" else "Abmelden"
                    val signoutAll=if(ar)"تسجيل الخروج من كل الأجهزة" else "Von allen Geräten abmelden"
                    compose.onNodeWithTag("settings-sign-out").assertExists()
                    compose.onNodeWithTag("settings-sign-out-all").assertExists()
                    compose.onNodeWithText(if(ar)"الإعدادات" else "Einstellungen",substring=false).assertExists()
                    profileSecurityButton(if(ar)"تغيير كلمة السر" else "Passwort ändern").assertIsDisplayed()
                    captureProfile(prefix+"-bottom")
                    if(persona==Persona.Guardian){
                        val child=before.getJSONArray("children").getJSONObject(0)
                        val childId=child.getString("id")
                        compose.onNode(hasClickAction() and hasText(child.getString("displayName"),substring=true)).assertDoesNotExist()
                        runBlocking(Dispatchers.Main.immediate){
                            denied(403){model.schoolRequest("/account/profile",JSONObject()
                                .put("kind","child").put("id",childId).put("revision",child.getInt("revision"))
                                .put("displayName",child.getString("displayName")+" QA").put("birthDate","2015-03-07"),"PATCH",java.util.UUID.randomUUID().toString())}
                        }
                        assertEquals(child.toString(),read().getJSONArray("children").getJSONObject(0).toString())
                        reset(lang,mode,tab=SchoolTab.Children)
                        compose.waitUntil(20_000){nav.value.child==childId}
                        val childName=compose.onNodeWithText(child.getString("displayName"),substring=true)
                        compose.waitUntil(20_000){childName.isDisplayed()}
                        childName.assertIsDisplayed()
                        compose.onAllNodes(hasSetTextAction()).assertCountEquals(0)
                        captureProfile(prefix+"-child")
                        reset(lang,mode,WorkspacePage.Profile)
                        waitForText(if(ar)"ملفي الشخصي" else "Mein Profil")
                    }
                    val emailLabel=if(ar)"تغيير البريد الإلكتروني" else "E-Mail-Adresse ändern"
                    val passLabel=if(ar)"تغيير كلمة السر" else "Passwort ändern"
                    val eye=if(ar)"إظهار كلمة السر" else "Passwort anzeigen"
                    profileSecurityButton(emailLabel).performClick()
                    compose.waitUntil(30_000){nav.value.page==WorkspacePage.Credential("email")}
                    compose.onNodeWithContentDescription(eye).performScrollTo().assertIsDisplayed()
                    captureProfile(prefix+"-email")
                    click(if(ar)"عودة" else "Zurück")
                    compose.waitUntil(30_000){nav.value.page==WorkspacePage.Profile}
                    waitForText(if(ar)"ملفي الشخصي" else "Mein Profil")
                    val eyeTags=listOf(R.string.password_current,R.string.password_new,R.string.password_repeat)
                    try{
                        val returnedEmail=hasClickAction() and hasText(emailLabel,substring=false)
                        val emailRow=compose.onNode(returnedEmail)
                        compose.waitUntil(30_000){emailRow.isDisplayed()&&compose.onAllNodes(returnedEmail and isFocused()).fetchSemanticsNodes().size==1}
                        profileSecurityButton(passLabel).performTouchInput{click()}
                        compose.waitUntil(30_000){nav.value.page==WorkspacePage.Credential("password")}
                        for(field in eyeTags){
                            val target=hasTestTag("password-toggle-$field") and hasContentDescription(eye)
                            compose.waitUntil(30_000){compose.onAllNodes(target).fetchSemanticsNodes().size==1}
                        }
                    }catch(failure:Throwable){
                        // No account field values in logs. Observe the actual
                        // focus/viewport and whether the scoped token is awaiting restoration.
                        val returning=hasClickAction() and hasText(emailLabel,substring=false)
                        val pending=nav.value.profileSecurityReturn(requireNotNull(model.session).actor)?.action
                        android.util.Log.e("MadrastyNativeQA","Profile credential return: pending="+pending+
                            "; visible="+runCatching{compose.onNode(returning).isDisplayed()}.getOrDefault(false)+
                            "; focused="+compose.onAllNodes(returning and isFocused()).fetchSemanticsNodes().size+
                            "; enabled="+compose.onAllNodes(returning and isEnabled()).fetchSemanticsNodes().size)
                        runCatching{captureProfile(prefix+"-password-entry-failure",fullWindow=true)}
                        throw failure
                    }
                    val newEye=compose.onNodeWithTag("password-toggle-${R.string.password_new}")
                    newEye.performScrollTo().assertIsDisplayed().assertIsEnabled().assertContentDescriptionEquals(eye).performClick()
                    val hide=if(ar)"إخفاء كلمة السر" else "Passwort verbergen"
                    compose.waitUntil(30_000){compose.onAllNodesWithContentDescription(hide).fetchSemanticsNodes().size==1}
                    if(!newEye.isDisplayed())newEye.performScrollTo()
                    newEye.assertIsDisplayed().assertContentDescriptionEquals(hide).performClick()
                    newEye.assertContentDescriptionEquals(eye)
                    compose.onNodeWithTag("password-toggle-${R.string.password_current}").assertContentDescriptionEquals(eye)
                    compose.onNodeWithTag("password-toggle-${R.string.password_repeat}").assertContentDescriptionEquals(eye)
                    captureProfile(prefix+"-password")
                    // Legacy settings route resolves into the same profile.
                    reset(lang,mode,WorkspacePage.Account)
                    compose.waitUntil(30_000){nav.value.page==WorkspacePage.Profile}
                    val languageLabel=if(ar)"لغة التطبيق" else "App-Sprache"
                    waitForText(languageLabel)
                    compose.onNode(hasClickAction() and hasText(languageLabel,substring=false)).performScrollTo().assertIsDisplayed()
                    captureProfile(prefix+"-settings")
                    val currentActor=model.session?.actor
                    val all=compose.onNodeWithTag("settings-sign-out-all")
                    if(!all.isDisplayed())all.performScrollTo()
                    all.assertIsDisplayed().assertTextContains(signoutAll)
                    val single=compose.onNodeWithTag("settings-sign-out")
                    single.assertIsDisplayed().assertTextContains(signout)
                    assertTrue(single.fetchSemanticsNode().boundsInRoot.top<all.fetchSemanticsNode().boundsInRoot.top)
                    captureProfile(prefix+"-settings-bottom")
                    for(tag in listOf("settings-sign-out","settings-sign-out-all")){
                        val row=compose.onNodeWithTag(tag)
                        if(!row.isDisplayed())row.performScrollTo()
                        row.assertIsEnabled().performClick()
                        compose.waitUntil(30_000){compose.onAllNodesWithTag("settings-sign-out-confirm").fetchSemanticsNodes().size==1}
                        val destructiveLabel=if(tag=="settings-sign-out-all")signoutAll else signout
                        compose.onNodeWithTag("settings-sign-out-confirm").assertIsDisplayed().assertIsEnabled().assertTextContains(destructiveLabel,substring=false)
                        compose.onNodeWithTag("settings-sign-out-cancel").assertIsDisplayed().assertTextContains(cancel).performClick()
                        compose.waitUntil(30_000){compose.onAllNodesWithTag("settings-sign-out-confirm").fetchSemanticsNodes().isEmpty()}
                        assertEquals(currentActor,model.session?.actor)
                    }
                }
                phase="$principal sign-out"
                compose.runOnIdle{model.signOut(false)}
                compose.waitUntil(30_000){!model.pending&&model.session==null}
                compose.waitForIdle()
            }
        }catch(failure:Throwable){
            android.util.Log.e("MadrastyNativeQA","Profile matrix phase: "+phase+"; "+failure.javaClass.name+" at "+failure.stackTrace.take(8).joinToString(" | "))
            throw failure
        }finally{
            if(model.session!=null){instrumentation.runOnMainSync{model.signOut(false)};compose.waitUntil(30_000){!model.pending}}
            compose.waitForIdle()
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun nativeNoticeInboxRefreshReadAndAuthorizedChildNavigation(){
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        val language=mutableStateOf("de")
        val dark=mutableStateOf(false)
        val nav=mutableStateOf(SchoolNavigation())
        val evidence=fixture.getJSONObject("notifications")
        val notice=evidence.getString("scheduled")
        val result=evidence.getString("resultNotice")
        val markAllNotice=evidence.getString("markAllNotice")
        val exam=evidence.getString("examId")
        val title="Native official exam"
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun signIn(principal:String){
            compose.runOnIdle{model.signIn(email(principal),password)}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            assertEquals(Persona.Guardian,model.session?.actor?.persona)
            assertNull(model.failure)
        }
        fun signOut(){
            compose.runOnIdle{model.signOut(false)}
            compose.waitUntil(45_000){!model.pending&&model.session==null}
            assertNull(model.failure)
        }
        fun objectAt(path:String,body:JSONObject?=null,method:String="GET")=
            runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path,body,method)).getJSONObject("data")}
        fun rows()=runBlocking(Dispatchers.Main.immediate){array(model.schoolRequest("/notifications?limit=100"))}
        fun unread(id:String):Boolean{
            val all=rows()
            val entry=(0 until all.length()).map(all::getJSONObject).first{it.getString("id")==id}
            return entry.isNull("readAt")
        }
        fun clickTag(tag:String){
            compose.waitUntil(30_000){compose.onAllNodesWithTag(tag).fetchSemanticsNodes().size==1}
            val button=compose.onNodeWithTag(tag)
            if(!button.isDisplayed())button.performScrollTo()
            button.assertIsDisplayed().assertIsEnabled().performClick()
        }
        fun clickText(label:String){
            val target=hasClickAction() and hasText(label,substring=false) and isEnabled()
            compose.waitUntil(30_000){compose.onAllNodes(target).fetchSemanticsNodes().size==1}
            val button=compose.onNode(target)
            if(!button.isDisplayed())button.performScrollTo()
            button.performClick()
        }
        try{
            compose.setContent{
                InterfaceLanguageProvider(language.value,{language.value=it}){
                    SchoolTheme(darkMode=dark.value){Surface{
                        val session=model.session
                        if(session!=null)key(session.actor,nav.value){SchoolWorkspace(model,session,nav.value)}
                    }}
                }
            }
            signIn("guardian-ar")
            assertTrue(unread(notice))
            assertTrue(unread(result))
            assertTrue(unread(markAllNotice))
            val before=objectAt("/notifications/count").getInt("unread")
            assertTrue(before>=3)
            clickTag("notice-bell")
            waitForText("Benachrichtigungen")
            for(lang in listOf("de","ar"))for(mode in listOf(false,true)){
                compose.runOnIdle{language.value=lang;dark.value=mode}
                compose.waitUntil(30_000){compose.onAllNodesWithTag("notice-open-"+notice).fetchSemanticsNodes().size==1}
                compose.onNodeWithTag("notice-open-"+notice).performScrollTo().assertIsDisplayed()
                captureProfile("notice-inbox-"+lang+"-"+(if(mode)"dark" else "light"))
            }
            compose.runOnIdle{language.value="de";dark.value=false}
            clickTag("notice-open-"+notice)
            val destination=objectAt("/notifications/"+notice+"?locale=de").getJSONArray("targets")
            assertEquals(2,destination.length())
            val childIndex=(0 until destination.length()).first{destination.getJSONObject(it).getString("childId")==id("ahmed")}
            compose.waitUntil(30_000){compose.onAllNodesWithTag("notice-target-"+childIndex).fetchSemanticsNodes().size==1}
            assertFalse(unread(notice))
            captureProfile("notice-child-selection-de")
            clickTag("notice-target-"+childIndex)
            compose.waitUntil(30_000){nav.value.page==WorkspacePage.Exams(id("ahmed"),exam)}
            assertEquals(SchoolTab.Children,nav.value.activeTab(Persona.Guardian))
            compose.waitUntil(30_000){compose.onAllNodesWithText(title,substring=true).fetchSemanticsNodes().isNotEmpty()}
            captureProfile("notice-exam-authorized-de")
            clickText("Zurück")
            compose.waitUntil(30_000){nav.value.page is WorkspacePage.Notifications}
            waitForText("Benachrichtigungen")
            // The approved compact inbox has one list. Read rows stay visible;
            // only unread rows expose their state description. Scroll by real
            // stable LazyColumn keys, not removed filter controls.
            val list=SemanticsMatcher.keyIsDefined(SemanticsActions.ScrollToIndex)
            val unreadState=SemanticsMatcher.expectValue(SemanticsProperties.StateDescription,"Ungelesen")
            fun noticeRow(id:String):SemanticsNodeInteraction{
                compose.waitUntil(30_000){compose.onAllNodes(list).fetchSemanticsNodes().size==1}
                compose.onNode(list).performScrollToKey(id)
                return compose.onNodeWithTag("notice-open-"+id).assertIsDisplayed()
            }
            compose.waitUntil(30_000){compose.onAllNodes(list).fetchSemanticsNodes().size==1}
            compose.onNode(list).performScrollToKey("controls")
            // Mark-all exists only once the authorized first page has loaded.
            waitForText("Alle als gelesen markieren")
            compose.onNodeWithTag("notice-filter-unread").assertDoesNotExist()
            noticeRow(notice).assert(!unreadState)
            noticeRow(result).assert(unreadState)
            // Simulate only the opaque foreground wake; use real API state and
            // actual Compose refresh, not a fake provider or fabricated notice.
            objectAt("/notifications/"+result,JSONObject().put("read",true),"PATCH")
            compose.runOnIdle{de.madrasty.app.comms.signalNoticeChanged()}
            compose.waitUntil(30_000){compose.onAllNodes(hasTestTag("notice-open-"+result) and !unreadState).fetchSemanticsNodes().size==1}
            noticeRow(result).assert(!unreadState)
            assertFalse(unread(result))
            assertTrue(objectAt("/notifications/count").getInt("unread")<=before-2)
            noticeRow(markAllNotice).assert(unreadState)
            val remaining=objectAt("/notifications/count").getInt("unread")
            assertTrue(remaining>=1)
            compose.onNode(list).performScrollToKey("controls")
            clickText("Alle als gelesen markieren")
            waitForText("$remaining Benachrichtigungen als gelesen markiert.")
            assertFalse(unread(markAllNotice))
            assertEquals(0,objectAt("/notifications/count").getInt("unread"))
            noticeRow(markAllNotice).assert(!unreadState)
            noticeRow(result).assert(!unreadState)
            noticeRow(notice).assert(!unreadState)
            captureProfile("notice-all-read-retained-de")
            signOut()
            compose.runOnIdle{nav.value=SchoolNavigation().apply{open(WorkspacePage.Notifications(notice))}}
            signIn("guardian-other")
            waitForText("Die Details sind für dein Konto derzeit nicht verfügbar.")
            assertEquals("unavailable",objectAt("/notifications/"+notice).getString("state"))
            compose.onAllNodesWithText(title,substring=true).assertCountEquals(0)
            captureProfile("notice-unavailable-de")
        }finally{
            if(model.session!=null){instrumentation.runOnMainSync{model.signOut(false)};compose.waitUntil(45_000){!model.pending}}
            compose.waitForIdle()
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun nativeGuardianCanonicalExamLinkReturnsToRealCaller(){
        val store=ViewModelStore()
        val navigation=mutableStateOf(SchoolNavigation())
        lateinit var model:IdentityViewModel
        val fixtureExam=fixture.getJSONObject("notifications").getString("examId")
        val title="Native official exam"
        val child=id("ahmed")
        val uri=android.net.Uri.parse(BuildConfig.API_ORIGIN.trimEnd('/')+"/de/open/exam/"+fixtureExam+"?child="+child)
        val canonical=requireNotNull(schoolResourceFromUri(uri))
        assertEquals(fixtureExam,canonical.id)
        assertEquals(child,canonical.childId)
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun signIn(principal:String){
            compose.runOnIdle{model.signIn(email(principal),password)}
            compose.waitUntil(45_000){!model.pending&&model.session!=null}
            assertEquals(Persona.Guardian,model.session?.actor?.persona)
            assertNull(model.failure)
        }
        fun signOut(){
            compose.runOnIdle{model.signOut(false)}
            compose.waitUntil(45_000){!model.pending&&model.session==null}
            assertNull(model.failure)
        }
        val contactTab=hasText("Kontakt",substring=false) and hasClickAction()
        val backButton=hasText("Zurück",substring=false) and hasClickAction()
        fun contactCaller(){
            compose.waitUntil(30_000){navigation.value.page==WorkspacePage.Tabs&&navigation.value.tab==SchoolTab.Messages}
            compose.waitUntil(30_000){compose.onAllNodesWithTag("contact-compose").fetchSemanticsNodes().size==1}
            compose.onNodeWithTag("contact-compose").assertIsDisplayed()
        }
        fun openCaller(){
            compose.waitUntil(25_000){compose.onAllNodes(contactTab).fetchSemanticsNodes().size==1}
            compose.onNode(contactTab).performTouchInput{click()}
            contactCaller()
        }
        fun goBack(){
            compose.onAllNodes(backButton).assertCountEquals(1)
            compose.onNode(backButton).assertIsDisplayed().performClick()
            contactCaller()
        }
        try{
            compose.setContent {
                InterfaceLanguageProvider("de",{}) {
                    SchoolTheme(darkMode=false) {
                        Surface {
                            model.session?.let{session->key(session.actor,navigation.value){SchoolWorkspace(model,session,navigation.value)}}
                        }
                    }
                }
            }
            signIn("guardian-ar")
            openCaller()
            val actor=requireNotNull(model.session).actor
            // Use the canonical production URI parser and shared model entry
            // called by MainActivity. OS link registration is a separate check.
            compose.runOnIdle{model.routeSchoolResource(canonical)}
            compose.waitUntil(30_000){navigation.value.page==WorkspacePage.Exams(child,fixtureExam)}
            assertEquals(SchoolTab.Children,navigation.value.activeTab(Persona.Guardian))
            val exam=compose.onAllNodesWithText(title,substring=true)
            compose.waitUntil(30_000){exam.fetchSemanticsNodes().isNotEmpty()}
            val renderedExam=exam.onFirst()
            renderedExam.assertIsDisplayed()
            captureProfile("guardian-de-canonical-exam-existing-detail",region=renderedExam)
            goBack()
            assertEquals(actor,model.session?.actor)

            signOut()
            compose.runOnIdle{navigation.value=SchoolNavigation()}
            signIn("guardian-other")
            openCaller()
            val other=requireNotNull(model.session).actor
            assertNotEquals(actor.accountId,other.accountId)
            compose.runOnIdle{model.routeSchoolResource(canonical)}
            compose.waitUntil(30_000){navigation.value.page is WorkspacePage.ResourceUnavailable}
            compose.onAllNodesWithText(title,substring=true).assertCountEquals(0)
            val denial=compose.onNodeWithText("Zurück",substring=false)
            denial.assertIsDisplayed()
            captureProfile("guardian-de-canonical-exam-safe-recovery",region=denial)
            goBack()
            assertEquals(other,model.session?.actor)
            compose.onAllNodesWithText(title,substring=true).assertCountEquals(0)
        }finally{
            if(model.session!=null)signOut()
            compose.waitForIdle()
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun germanLoginChildReportBackAndLogoutUseRealApis(){
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync {
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        try{
            compose.setContent {
                InterfaceLanguageProvider("de",{}) {
                    SchoolTheme(darkMode=false) { Surface { IdentityScreen(model,null){} } }
                }
            }
            compose.waitUntil(30_000){!model.pending}
            compose.onNodeWithText("Passwort zurücksetzen").performScrollTo().assertIsDisplayed()
            val fields=compose.onAllNodes(hasSetTextAction())
            fields[0].performTextInput(email("guardian-de"))
            fields[1].performTextInput("incorrect-qa-password")
            compose.onNodeWithContentDescription("Passwort anzeigen").performClick()
            compose.onNodeWithContentDescription("Passwort verbergen").assertIsDisplayed().performClick()
            compose.onNodeWithContentDescription("Passwort anzeigen").assertIsDisplayed()
            compose.onNode(hasClickAction() and hasText("Anmelden",substring=false)).performScrollTo().performClick()
            compose.waitUntil(30_000){!model.pending&&model.failure!=null}
            assertEquals(R.string.sign_in_failed,model.failure)
            assertNull(model.session)
            compose.onNodeWithText("Die Anmeldung ist fehlgeschlagen. Prüfen Sie E-Mail-Adresse und Passwort.").performScrollTo().assertIsDisplayed()
            fields[1].performTextInput(password)
            compose.onNode(hasClickAction() and hasText("Anmelden",substring=false)).performScrollTo().performClick()
            compose.waitUntil(30_000){!model.pending&&model.session!=null}
            assertEquals(Persona.Guardian,model.session?.actor?.persona)
            val actual=runBlocking { model.schoolRequest("/me/children?limit=100") }
            assertEquals(setOf(id("ahmed")),childIds(actual))
            val child=array(actual).getJSONObject(0).getString("displayName")
            compose.onNode(hasClickAction() and hasText("Kinder",substring=false)).performClick()
            waitForText("Prüfungen")
            captureProfile("guardian-de-light-kinder")
            compose.onAllNodesWithText("Lernbericht",substring=false).assertCountEquals(0)
            val schoolYears=runBlocking{array(model.schoolRequest("/academics/reports/students/"+id("ahmed")+"/years"))}
            assertTrue(schoolYears.length()>0)
            val year=(0 until schoolYears.length()).map(schoolYears::getJSONObject).first{it.optBoolean("current")}
            val report=runBlocking{JSONObject(model.schoolRequest("/academics/reports/students/"+id("ahmed")+"?yearId="+year.getString("id"))).getJSONObject("data")}
            assertEquals(id("ahmed"),report.getJSONObject("student").getString("id"))
            assertEquals(year.getString("startsOn"),report.getString("from"))
            openProfileFromAccountMenu(teacher=true)
            waitForText("Mein Profil")
            waitForText("Bearbeiten")
            captureProfile("guardian-de-light-profile")
            val original=runBlocking{JSONObject(model.schoolRequest("/account/profile")).getJSONObject("data").getJSONObject("guardian").let{if(it.isNull("phone"))"" else it.getString("phone")}}
            fun openConfirmedProfileEditor(){
                val target=hasClickAction() and hasText("Bearbeiten",substring=false) and isEnabled()
                // Confirmed content stays visible while Profile refreshes after saving,
                // but the Edit button may not accept input until the live read settles.
                compose.waitUntil(30_000){compose.onAllNodes(target).fetchSemanticsNodes().size==1}
                val button=compose.onNode(target)
                if(!button.isDisplayed())button.performScrollTo()
                button.assertIsDisplayed().assertIsEnabled().performClick()
            }
            openConfirmedProfileEditor()
            val phone=compose.onNode(hasSetTextAction() and hasText("Handynummer",substring=false))
            phone.performScrollTo().performTextReplacement("+491700000043")
            captureProfile("guardian-de-light-edit")
            awaitFocusedImeHidden()
            compose.onNodeWithText("Speichern",substring=false).let{save->
                if(!save.isDisplayed())save.performScrollTo()
                save.assertIsDisplayed().assertIsEnabled().performClick()
            }
            waitForText("Bearbeiten")
            assertEquals("+491700000043",runBlocking{JSONObject(model.schoolRequest("/account/profile")).getJSONObject("data").getJSONObject("guardian").getString("phone")})
            openConfirmedProfileEditor()
            compose.waitUntil(30_000){
                compose.onAllNodes(hasSetTextAction() and hasText("Handynummer",substring=false)).fetchSemanticsNodes().size==1
            }
            if(!phone.isDisplayed())phone.performScrollTo()
            phone.assertIsDisplayed()
            assertTrue("Reopened Profile editor must contain the confirmed update",
                phone.fetchSemanticsNode().config[SemanticsProperties.EditableText].text=="+491700000043")
            phone.performTextReplacement(original)
            assertTrue("Original phone must be staged before restoring Profile",
                phone.fetchSemanticsNode().config[SemanticsProperties.EditableText].text==original)
            awaitFocusedImeHidden()
            val restoreAction=hasClickAction() and hasText("Speichern",substring=false)
            compose.onAllNodes(restoreAction).assertCountEquals(1)
            val restore=compose.onNode(restoreAction)
            if(!restore.isDisplayed())restore.performScrollTo()
            restore.assertIsDisplayed()
            restore.assertIsEnabled()
            val actionBounds=restore.fetchSemanticsNode().boundsInRoot
            val rootBounds=compose.onRoot().fetchSemanticsNode().boundsInRoot
            assertTrue("Restoring Profile needs a real on-screen touch target",
                actionBounds.width>0f&&actionBounds.height>0f&&rootBounds.contains(actionBounds.center))
            restore.performTouchInput{click()}
            waitForText("Bearbeiten")
            val restored=runBlocking{JSONObject(model.schoolRequest("/account/profile")).getJSONObject("data").getJSONObject("guardian")}
            assertTrue("Authoritative Profile must contain the restored original phone",
                (if(restored.isNull("phone"))"" else restored.getString("phone"))==original)
            val profileActor=requireNotNull(model.session).actor
            profileSecurityButton("Passwort ändern").performTouchInput{click()}
            waitForText("Aktuelles Passwort")
            assertEquals(profileActor,model.session?.actor)
            captureProfile("guardian-de-light-password")
            // Confirm mismatch needs an explanation, not only a disabled action.
            val passwordInput=compose.onNode(hasSetTextAction() and hasText("Neues Passwort",substring=false))
            val repeatInput=compose.onNode(hasSetTextAction() and hasText("Neues Passwort bestätigen",substring=false))
            passwordInput.performScrollTo().performTextReplacement("Synthetic1!")
            repeatInput.performScrollTo().performTextReplacement("Synthetic2!")
            compose.onNodeWithText("Die Passwörter stimmen nicht überein.",substring=false).performScrollTo().assertIsDisplayed()
            compose.onNode(hasClickAction() and hasText("Passwort ändern",substring=false)).performScrollTo().assertIsNotEnabled()
            repeatInput.performScrollTo().performTextReplacement("Synthetic1!")
            compose.onNodeWithText("Die Passwörter stimmen nicht überein.",substring=false).assertDoesNotExist()
            repeatInput.performScrollTo().performTextReplacement("")
            passwordInput.performScrollTo().performTextReplacement("")
            val eyes=compose.onAllNodesWithContentDescription("Passwort anzeigen")
            assertEquals(3,eyes.fetchSemanticsNodes().size)
            eyes[0].performScrollTo().performClick()
            assertEquals(2,compose.onAllNodesWithContentDescription("Passwort anzeigen").fetchSemanticsNodes().size)
            compose.onNodeWithContentDescription("Passwort verbergen").performClick()
            awaitFocusedImeHidden()
            compose.onNodeWithText("Zurück",substring=false).let{back->if(!back.isDisplayed())back.performScrollTo();back.assertIsDisplayed().performClick()}
            waitForText("Mein Profil")
            fun assertCredentialReturn(label:String){
                // A credential return owns the exact visible focus anchor.
                // Wait for that real control, not an earlier Profile heading
                // while above-the-fold settings are still being measured.
                val target=hasClickAction() and hasText(label,substring=false) and isEnabled() and isFocused()
                compose.waitUntil(30_000){compose.onAllNodes(target).fetchSemanticsNodes().size==1&&compose.onNode(target).isDisplayed()}
                compose.onNode(target).assertIsDisplayed().assertIsFocused().assertIsEnabled()
                assertEquals(profileActor,model.session?.actor)
            }
            assertCredentialReturn("Passwort ändern")
            profileSecurityButton("E-Mail-Adresse ändern").performTouchInput{click()}
            waitForText("Aktuelles Passwort")
            assertEquals(profileActor,model.session?.actor)
            captureProfile("guardian-de-light-email")
            compose.onNodeWithText("Zurück",substring=false).let{back->if(!back.isDisplayed())back.performScrollTo();back.assertIsDisplayed().performClick()}
            waitForText("Mein Profil")
            assertCredentialReturn("E-Mail-Adresse ändern")
            compose.onNodeWithText("Zurück",substring=false).performClick()
            waitForText("Prüfungen")
            assertEquals(profileActor,model.session?.actor)
            assertEquals(setOf(id("ahmed")),childIds(runBlocking(Dispatchers.Main.immediate){model.schoolRequest("/me/children?limit=100")}))
            // Profile and app settings share the same live authenticated screen.
            openProfileFromAccountMenu(teacher=true)
            waitForText("Mein Profil")
            val signOut=compose.onNodeWithTag("settings-sign-out")
            compose.waitUntil(30_000){compose.onAllNodesWithTag("settings-sign-out").fetchSemanticsNodes().size==1}
            signOut.performScrollTo().assertIsDisplayed().assertIsEnabled().assertTextContains("Abmelden",substring=false).performTouchInput{click()}
            compose.waitUntil(30_000){compose.onAllNodesWithTag("settings-sign-out-confirm").fetchSemanticsNodes().size==1}
            val confirmSignOut=compose.onNodeWithTag("settings-sign-out-confirm")
            confirmSignOut.assertIsDisplayed().assertIsEnabled().assertTextContains("Abmelden",substring=false)
            // Lernbericht is intentionally retired; retain six genuine visual
            // states by recording the actual approved sign-out confirmation.
            captureProfile("guardian-de-light-sign-out-confirm",fullWindow=true)
            confirmSignOut.performClick()
            compose.waitUntil(30_000){model.session==null&&!model.pending}
            assertNull(model.failure)
            waitForText("Passwort zurücksetzen")
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(30_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun nativeGuardianReportRevocationDiscardsHeldAuthorizedRead(){
        val args=InstrumentationRegistry.getArguments()
        assertEquals("private-file",args.getString("fixtureMode"))
        assertEquals("report-revocation",args.getString("scopeVariant"))
        fun marker(stage:String)=context.filesDir.resolve("native-qa-report-revoke-"+stage)
        val stages=listOf("armed","old-ready","revoked","first","first-read","release","retry","retry-read","finished")
        for(stage in stages)assertFalse("Coordinator marker must start absent: "+stage,marker(stage).exists())
        val hostRule=(compose as? androidx.compose.ui.test.junit4.AndroidComposeTestRule<*,*>)?.activityRule
            as? androidx.test.ext.junit.rules.ActivityScenarioRule<*>
            ?: error("This observation requires the actual Compose ActivityScenario host")
        val scenario=hostRule.scenario
        lateinit var activity:android.app.Activity
        scenario.onActivity{activity=it}
        fun resumeSameActivity(){
            scenario.moveToState(androidx.lifecycle.Lifecycle.State.STARTED)
            assertEquals(androidx.lifecycle.Lifecycle.State.STARTED,scenario.state)
            scenario.onActivity{assertSame(activity,it)}
            scenario.moveToState(androidx.lifecycle.Lifecycle.State.RESUMED)
            assertEquals(androidx.lifecycle.Lifecycle.State.RESUMED,scenario.state)
            scenario.onActivity{assertSame(activity,it)}
        }
        val nav=SchoolNavigation()
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun links():Map<String,String>{
            val rows=runBlocking(Dispatchers.Main.immediate){array(model.schoolRequest("/me/children?limit=100"))}
            return (0 until rows.length()).map(rows::getJSONObject).associate{it.getString("id") to it.getString("displayName")}
        }
        fun tap(match:SemanticsMatcher,scroll:Boolean=false){
            compose.waitUntil(25_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            val node=compose.onNode(match)
            if(scroll)node.performScrollTo()
            node.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
        }
        fun sampleDrawnFrame(){
            val tick=java.util.concurrent.CountDownLatch(1)
            instrumentation.runOnMainSync{android.view.Choreographer.getInstance().postFrameCallback{tick.countDown()}}
            assertTrue("Active Report window did not produce a frame",tick.await(2,java.util.concurrent.TimeUnit.SECONDS))
        }
        try{
            compose.setContent {
                InterfaceLanguageProvider("de",{}) {
                    SchoolTheme(darkMode=false) {
                        Surface {
                            model.session?.takeIf{it.actor.persona==Persona.Guardian}?.let{SchoolWorkspace(model,it,nav)}
                        }
                    }
                }
            }
            instrumentation.runOnMainSync{model.signIn(email("guardian-ar"),password)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            val allowed=id("ahmed")
            val removed=id("omar")
            val before=links()
            assertEquals(setOf(allowed,removed),before.keys)
            val initiallyAllowedName=before.getValue(allowed)
            val removedName=before.getValue(removed)
            assertNotEquals(initiallyAllowedName,removedName)
            val radio=SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.RadioButton)
            val childrenTab=hasText("Kinder",substring=false) and hasClickAction() and
                SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected)
            tap(childrenTab)
            compose.waitUntil(25_000){nav.child in before.keys}
            if(nav.child!=removed){
                tap(hasClickAction() and hasText(initiallyAllowedName,substring=true),scroll=true)
                tap(radio and hasText(removedName,substring=true))
                compose.waitUntil(25_000){nav.child==removed}
            }
            // The guardian report presentation is retired even before a link is revoked.
            compose.onAllNodesWithText("Lernbericht",substring=false).assertCountEquals(0)
            compose.runOnIdle{nav.open(WorkspacePage.Report(removed))}
            val forbidden=compose.onNodeWithText("Dieser Inhalt ist für Ihr Konto nicht mehr verfügbar.",substring=false)
            waitForText("Dieser Inhalt ist für Ihr Konto nicht mehr verfügbar.")
            forbidden.performScrollTo().assertIsDisplayed()
            val oldIdentity=compose.onAllNodesWithText(removedName,substring=true,useUnmergedTree=true)
            val authorizedReportAction=compose.onAllNodesWithText("Bericht aktualisieren",substring=false)
            assertTrue(oldIdentity.fetchSemanticsNodes().isEmpty())
            assertTrue(authorizedReportAction.fetchSemanticsNodes().isEmpty())
            val detail=nav.page
            // Preserve the actual server ACL and delayed original response test without
            // mounting the retired UI: launch a signed read on the exact former endpoint.
            val year=runBlocking(Dispatchers.Main.immediate){
                array(model.schoolRequest("/academics/reports/students/"+removed+"/years"))
            }.let{rows->(0 until rows.length()).map(rows::getJSONObject).first{it.optBoolean("current")}.getString("id")}
            val executor=java.util.concurrent.Executors.newSingleThreadExecutor()
            try{
                assertTrue(marker("armed").createNewFile())
                val held=executor.submit<String>{runBlocking(Dispatchers.Main.immediate){
                    model.schoolRequest("/academics/reports/students/"+removed+"?yearId="+year)
                }}
                compose.waitUntil(25_000){marker("old-ready").isFile}
                compose.waitUntil(25_000){marker("revoked").isFile}
                assertFalse(marker("release").exists())
                assertTrue(marker("first").createNewFile())
                resumeSameActivity()
                assertEquals(setOf(allowed),links().keys)
                compose.waitUntil(25_000){marker("first-read").isFile}
                forbidden.assertIsDisplayed()
                assertTrue(oldIdentity.fetchSemanticsNodes().isEmpty())
                assertTrue(authorizedReportAction.fetchSemanticsNodes().isEmpty())
                compose.runOnIdle{assertEquals(actor,model.session?.actor);assertEquals(detail,nav.page)}
                captureProfile("guardian-de-report-revoke-before-release",region=forbidden)
                assertTrue(marker("release").createNewFile())
                val prior=JSONObject(held.get(25,java.util.concurrent.TimeUnit.SECONDS)).getJSONObject("data")
                assertEquals(removed,prior.getJSONObject("student").getString("id"))
                repeat(45){
                    sampleDrawnFrame()
                    assertTrue("Retired report identity appeared",oldIdentity.fetchSemanticsNodes().isEmpty())
                    assertTrue("Retired report action appeared",authorizedReportAction.fetchSemanticsNodes().isEmpty())
                }
                assertTrue(marker("retry").createNewFile())
                resumeSameActivity()
                assertEquals(setOf(allowed),links().keys)
                compose.waitUntil(25_000){marker("retry-read").isFile}
                try {
                    runBlocking(Dispatchers.Main.immediate){model.schoolRequest("/academics/reports/students/"+removed+"?yearId="+year)}
                    fail("Revoked child report must not be readable")
                } catch(error:HttpFailure){assertEquals(404,error.status)}
                forbidden.assertIsDisplayed()
                assertTrue(oldIdentity.fetchSemanticsNodes().isEmpty())
                assertTrue(authorizedReportAction.fetchSemanticsNodes().isEmpty())
                captureProfile("guardian-de-report-revoke-retried",region=forbidden)
                compose.runOnIdle{nav.back()}
                val choose=hasClickAction() and hasText("Kind auswählen",substring=true)
                if(compose.onAllNodes(choose).fetchSemanticsNodes().isNotEmpty()){
                    tap(choose,scroll=true);tap(radio and hasText(initiallyAllowedName,substring=true))
                }
                waitForText("Prüfungen")
                assertEquals(setOf(allowed),links().keys)
                compose.onAllNodesWithText("Lernbericht",substring=false).assertCountEquals(0)
                assertTrue(oldIdentity.fetchSemanticsNodes().isEmpty())
                val recovered=compose.onNodeWithText(initiallyAllowedName,substring=true)
                recovered.performScrollTo().assertIsDisplayed()
                assertEquals(actor,model.session?.actor)
                captureProfile("guardian-de-report-revoke-recovered",region=recovered)
            }finally{executor.shutdownNow()}
            assertTrue(marker("finished").createNewFile())
        }finally{
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun encryptedRestoreAndConcealedChildScope(){
        runBlocking{
            val drafts=AttendanceDraftStore(context)
            var repository=AuthRepository(context,drafts)
            try{
                val initial=repository.signIn(email("guardian-ar"),password)
                assertEquals(Persona.Guardian,initial.actor.persona)
                assertEquals(setOf(id("ahmed"),id("omar")),childIds(repository.request("/me/children?limit=100")))
                for(name in listOf("other","revoked"))denied(404){repository.request("/me/children/"+id(name))}
                repository=AuthRepository(context,drafts)
                val restored=checkNotNull(repository.restore(allowOffline=false))
                assertEquals(initial.actor,restored.actor)
                assertFalse(restored.offlineOnly)
                assertEquals(setOf(id("ahmed"),id("omar")),childIds(repository.request("/me/children?limit=100")))
                repository.signOut(false)
                assertNull(AuthRepository(context,drafts).restore(allowOffline=false))
                denied(401){repository.request("/me/children")}
            }finally{
                try{repository.signOut(false)}finally{drafts.close()}
            }
        }
        nativeGuardianChildScopeUsesRealAuthorizedChoices()
    }

    private fun nativeGuardianChildScopeUsesRealAuthorizedChoices(){
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        val nav=SchoolNavigation().apply{choose(SchoolTab.Children);child=id("ahmed")}
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun signIn(principal:String){
            compose.runOnIdle{model.signIn(email(principal),password)}
            compose.waitUntil(30_000){!model.pending&&model.session!=null}
            assertEquals(Persona.Guardian,model.session?.actor?.persona)
        }
        fun signOut(){
            compose.runOnIdle{model.signOut(false)}
            compose.waitUntil(30_000){!model.pending&&model.session==null}
        }
        fun children()=runBlocking(Dispatchers.Main.immediate){array(model.schoolRequest("/me/children?limit=100"))}.let{rows->
            (0 until rows.length()).map{rows.getJSONObject(it)}
        }
        val radio=SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.RadioButton)
        try{
            signIn("guardian-other")
            val foreign=children().single{it.getString("id")==id("other")}.getString("displayName")
            signOut()
            signIn("guardian-ar")
            val allowed=children().associateBy{it.getString("id")}
            assertEquals(setOf(id("ahmed"),id("omar")),allowed.keys)
            val first=allowed.getValue(id("ahmed"))
            val second=allowed.getValue(id("omar"))
            val firstName=first.getString("displayName")
            val secondName=second.getString("displayName")
            compose.setContent{
                InterfaceLanguageProvider("de",{}){
                    SchoolTheme(darkMode=true){
                        model.session?.let{session->SchoolWorkspace(model,session,nav)}
                    }
                }
            }
            fun trigger(label:String)=hasClickAction() and hasText(label,substring=true)
            fun row(label:String)=compose.onNode(radio and hasText(label,substring=true))
            fun open(label:String){
                compose.waitUntil(30_000){compose.onAllNodes(trigger(label)).fetchSemanticsNodes().size==1}
                compose.onNode(trigger(label)).assertHeightIsAtLeast(48.dp).performClick()
                compose.waitUntil(30_000){compose.onAllNodes(radio).fetchSemanticsNodes().size==2}
                compose.onAllNodes(radio).assertCountEquals(2)
                row(foreign).assertDoesNotExist()
            }
            open(firstName)
            row(firstName).assertIsDisplayed().assertHeightIsAtLeast(56.dp).assertIsSelected()
            row(secondName).assertIsDisplayed().assertHeightIsAtLeast(56.dp).assertIsNotSelected()
            captureProfile("guardian-real-scope-before",fullWindow=true)
            row(secondName).performClick()
            compose.waitUntil(30_000){nav.child==id("omar")&&compose.onAllNodes(radio).fetchSemanticsNodes().isEmpty()}
            compose.onNode(trigger(secondName)).assertIsDisplayed()
            second.optJSONObject("currentClass")?.let{room->
                compose.onNodeWithText(de.madrasty.app.ui.isolate(de.madrasty.app.school.classLabel(room,"de")),substring=false).assertIsDisplayed()
            }
            compose.onNodeWithText(second.getString("studentNumber"),substring=true).assertDoesNotExist()
            compose.onNode(trigger(foreign)).assertDoesNotExist()
            open(secondName)
            row(firstName).assertIsNotSelected()
            row(secondName).assertIsSelected()
            captureProfile("guardian-real-scope-reopened",fullWindow=true)
            assertEquals(id("omar"),nav.child)
        }finally{
            if(model.session!=null)signOut()
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun teacherAndDualPersonaUseActualScopedSessions(){
        runBlocking{
            val drafts=AttendanceDraftStore(context)
            val repository=AuthRepository(context,drafts)
            try{
                val teacher=repository.signIn(email("teacher"),password)
                assertEquals(Persona.Teacher,teacher.actor.persona)
                array(repository.request("/me/teaching"))
                denied(403){repository.request("/me/children/"+id("ahmed"))}
                repository.signOut(false)
                val dual=repository.signIn(email("dual-role"),password)
                assertEquals(setOf(Persona.Teacher,Persona.Guardian),dual.personas.toSet())
                val guardian=repository.switchPersona(Persona.Guardian)
                assertEquals(Persona.Guardian,guardian.actor.persona)
                assertEquals(dual.actor.accountId,guardian.actor.accountId)
                assertEquals(dual.actor.sessionId,guardian.actor.sessionId)
                assertEquals(setOf(id("ahmed")),childIds(repository.request("/me/children?limit=100")))
                val switched=repository.switchPersona(Persona.Teacher)
                assertEquals(Persona.Teacher,switched.actor.persona)
                array(repository.request("/me/teaching"))
            }finally{
                try{repository.signOut(false)}finally{drafts.close()}
            }
        }
        nativeTeacherOfferingScopeUsesActualExamList()
    }

    private fun nativeTeacherOfferingScopeUsesActualExamList(){
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        val expected=fixture.getJSONObject("academicScope")
        val allowed=expected.getJSONArray("allowed").let{values->(0 until values.length()).map(values::getString).toSet()}
        val nav=SchoolNavigation().apply{open(WorkspacePage.Exams())}
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        try{
            compose.runOnIdle{model.signIn(email("teacher"),password)}
            compose.waitUntil(30_000){!model.pending&&model.session!=null}
            assertEquals(Persona.Teacher,model.session?.actor?.persona)
            val actual=runBlocking(Dispatchers.Main.immediate){array(model.schoolRequest("/academics/offerings"))}
            val available=(0 until actual.length()).map(actual::getJSONObject).filter{
                it.optBoolean("canPlan")||it.optBoolean("canGrade")||it.optBoolean("canPublish")
            }
            assertEquals(allowed,available.map{it.getString("id")}.toSet())
            assertFalse(available.any{it.getString("id")==expected.getString("foreign")})
            compose.setContent{
                InterfaceLanguageProvider("de",{}){
                    SchoolTheme(darkMode=false){
                        model.session?.let{session->SchoolWorkspace(model,session,nav)}
                    }
                }
            }
            val radio=SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.RadioButton)
            val first=compose.onNode(radio and hasText(expected.getString("firstLabel"),substring=true))
            val second=compose.onNode(radio and hasText(expected.getString("alternateLabel"),substring=true))
            fun open(){
                val trigger=hasClickAction() and hasText("Auswahl ändern",substring=false)
                compose.waitUntil(30_000){compose.onAllNodes(trigger).fetchSemanticsNodes().size==1}
                compose.onNode(trigger).performClick()
                compose.waitUntil(30_000){compose.onAllNodes(radio).fetchSemanticsNodes().size==2}
                compose.onAllNodes(radio).assertCountEquals(2)
                compose.onNode(radio and hasText("QA_B",substring=true)).assertDoesNotExist()
            }
            open()
            first.assertHeightIsAtLeast(56.dp).performClick()
            val original=compose.onNodeWithText("Native official exam",substring=true)
            compose.waitUntil(30_000){compose.onAllNodesWithText("Native official exam",substring=true).fetchSemanticsNodes().isNotEmpty()}
            original.assertIsDisplayed()
            open()
            first.assertIsSelected()
            second.assertHeightIsAtLeast(56.dp).assertIsNotSelected()
            captureProfile("teacher-real-scope-before",fullWindow=true)
            second.performClick()
            val title=expected.getString("alternateTitle")
            compose.waitUntil(30_000){compose.onAllNodesWithText(title,substring=true).fetchSemanticsNodes().isNotEmpty()}
            compose.onNodeWithText(title,substring=true).assertIsDisplayed()
            original.assertDoesNotExist()
            open()
            first.assertIsNotSelected()
            second.assertIsSelected()
            captureProfile("teacher-real-scope-reopened",fullWindow=true)
        }finally{
            if(model.session!=null){
                compose.runOnIdle{model.signOut(false)}
                compose.waitUntil(30_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun rootAndDelegatedAdminSignInWithPasswordAndHaveDifferentManagementAuthority():Unit=runBlocking{
        val drafts=AttendanceDraftStore(context)
        val repository=AuthRepository(context,drafts)
        try{
            for(principal in listOf("admin","admin-two")){
                val first=repository.signIn(email(principal),password)
                assertEquals(Persona.Admin,first.actor.persona)
                assertEquals("aal1",first.assurance)
                val access=decodeSchoolCapabilityAccess(repository.request("/auth/capabilities"))
                assertEquals(principal=="admin",access.keys.contains("access.manage"))
                assertEquals(principal=="admin",access.mayManageStaffAccess)
                assertEquals(setOf("school.manage","students.manage","staff.invite","attendance.supervise","academics.supervise","comms.publish","finance.read","finance.issue","finance.post","finance.export","bank.configure"),access.keys.filter{it!="access.manage"}.toSet())
                repository.signOut(false)
            }
        }finally{
            try{repository.signOut(false)}finally{drafts.close()}
        }
    }

    @Test fun uiT0609NativeBankRequiresCurrentPasswordForExactChange(){
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertTrue(context.resources.configuration.screenWidthDp in setOf(320,390))
        val planned=fixture.getJSONObject("bankPasswordProof")
        val bank="/finance/bank"
        val original=planned.getString("original")
        val revised=planned.getString("revised")
        val nav=SchoolNavigation()
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        var phase="setup"
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun authority()=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(bank)).getJSONObject("data")}
        fun named(value:String)=hasText(value,substring=false)
        fun node(matcher:SemanticsMatcher):SemanticsNodeInteraction{
            compose.waitUntil(25_000){compose.onAllNodes(matcher).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher)
        }
        fun visible(matcher:SemanticsMatcher)=node(matcher).let{if(!it.isDisplayed())it.performScrollTo();it.assertIsDisplayed()}
        fun tap(label:String)=visible(named(label) and hasClickAction()).assertIsEnabled().performTouchInput{click()}
        fun readonly(label:String):SemanticsNodeInteraction{
            val value=SemanticsMatcher("exact rendered readonly synthetic Bank name"){n->
                SemanticsProperties.Text in n.config&&n.config[SemanticsProperties.Text].any{
                    it.text.replace(Regex("[\u061c\u200e\u200f\u2066-\u2069]"),"")==label
                }&&SemanticsActions.SetText !in n.config
            }
            return visible(value)
        }
        val applyMatch=named("Zahlungskonto freigeben") and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button)
        val passwordMatch=hasSetTextAction() and named("Aktuelles Passwort") and
            SemanticsMatcher.keyIsDefined(SemanticsProperties.Password)
        val success=hasText("Zahlungskonto aktualisiert",substring=true)
        fun enterPassword(value:String){
            val field=visible(passwordMatch).assertIsEnabled()
            field.performTouchInput{click()}
            field.performTextReplacement(value)
            // Do not assume the IME is visible on the hosted profile. If it
            // owns Back, dismiss only that positively observed keyboard.
            if(focusedImeVisible())dismissVisibleImeUsingSystemBack{
                field.assertIsFocused()
                compose.runOnIdle{assertEquals(WorkspacePage.Bank,nav.page)}
            }
        }
        try{
            compose.setContent{
                InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Surface{
                    model.session?.takeIf{it.actor.persona==Persona.Admin}?.let{SchoolWorkspace(model,it,nav)}
                }}}
            }
            instrumentation.runOnMainSync{model.signIn(email("admin"),password)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            val access=decodeSchoolCapabilityAccess(runBlocking(Dispatchers.Main.immediate){model.schoolRequest("/auth/capabilities")})
            assertTrue(access.keys.contains("bank.configure"))
            val before=authority()
            val old=before.getJSONObject("active")
            assertEquals(planned.getInt("revision"),before.getInt("revision"))
            assertTrue(old.getString("versionId")==planned.getString("version"))
            assertTrue(old.getString("beneficiary")==original)
            phase="actual-bank"
            visible(hasClickAction() and named("Admin") and !hasTestTag("workspace-role-switch")).performTouchInput{click()}
            tap("Einstellungen")
            compose.waitUntil(25_000){nav.page==WorkspacePage.FeeSettings()}
            tap("Zahlungskonto")
            compose.waitUntil(25_000){nav.page==WorkspacePage.Bank}
            val actualOld=readonly(original)
            captureProfile("bank-de-password-old-readonly",region=actualOld)
            val edit=visible(hasSetTextAction() and named("Name des Zahlungsempfängers"))
            edit.performTouchInput{click()}
            edit.performTextReplacement(revised)
            if(focusedImeVisible())dismissVisibleImeUsingSystemBack{edit.assertIsFocused()}
            tap("Daten prüfen")
            phase="review-empty-inert"
            val reviewValue=hasText("Name des Zahlungsempfängers",substring=true) and hasText(revised,substring=true)
            visible(reviewValue)
            readonly(original)
            visible(passwordMatch)
            val empty=visible(applyMatch).assertIsNotEnabled()
            empty.performTouchInput{click()}
            visible(applyMatch).assertIsNotEnabled()
            compose.onAllNodes(success).assertCountEquals(0)
            assertTrue("Empty password must not alter signed Bank authority",authority().toString()==before.toString())
            captureProfile("bank-de-password-empty-inert",region=visible(applyMatch))
            phase="real-wrong-password"
            enterPassword("InvalidSyntheticBank-"+java.util.UUID.randomUUID())
            visible(applyMatch).assertIsEnabled().performTouchInput{click()}
            val rejection=visible(named("Das Passwort ist falsch."))
            visible(applyMatch).assertIsNotEnabled()
            readonly(original)
            compose.onAllNodes(success).assertCountEquals(0)
            assertTrue("Wrong password must not alter signed Bank authority",authority().toString()==before.toString())
            captureProfile("bank-de-password-wrong-no-change",region=rejection.let{visible(named("Das Passwort ist falsch."))})
            phase="real-correct-password"
            enterPassword(password)
            visible(applyMatch).assertIsEnabled().performTouchInput{click()}
            visible(success)
            val actualNew=readonly(revised)
            compose.onAllNodes(applyMatch).assertCountEquals(0)
            val after=authority()
            val now=after.getJSONObject("active")
            assertEquals(before.getInt("revision")+1,after.getInt("revision"))
            assertTrue(now.getString("beneficiary")==revised&&now.getString("iban")==old.getString("iban"))
            assertTrue(now.getString("versionId")!=old.getString("versionId"))
            compose.runOnIdle{assertEquals(actor,model.session?.actor);assertEquals(WorkspacePage.Bank,nav.page)}
            captureProfile("bank-de-password-confirmed",region=actualNew)
        }catch(failure:Throwable){
            val line=failure.stackTrace.firstOrNull{it.className.startsWith(AuthenticatedJourneyTest::class.java.name)}?.lineNumber?:-1
            android.util.Log.e("MadrastyNativeQA","Native Bank password phase=$phase sourceLine=$line type=${failure.javaClass.simpleName}")
            throw failure
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(30_000){!model.pending&&model.session==null}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun nativeAdminBankBeneficiaryDraftGuardsBackToFeeSettings(){
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        val nav=SchoolNavigation()
        val bankPath="/finance/bank"
        val staged="QA Unsaved Bank Beneficiary"
        val dialogTitle="Ungespeicherte Änderungen verwerfen?"
        val beneficiary=hasSetTextAction() and hasText("Name des Zahlungsempfängers",substring=false)
        val adminTab=hasClickAction() and hasText("Admin",substring=false) and !hasTestTag("workspace-role-switch")
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun readBank()=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(bankPath)).getJSONObject("data")}
        fun click(label:String,inDialog:Boolean=false){
            val enabled=hasClickAction() and hasText(label,substring=false) and isEnabled()
            val target=if(inDialog)enabled and hasAnyAncestor(isDialog()) else enabled
            compose.waitUntil(25_000){compose.onAllNodes(target).fetchSemanticsNodes().size==1}
            val node=compose.onNode(target)
            if(!inDialog&&!node.isDisplayed())node.performScrollTo()
            node.assertIsDisplayed().performClick()
        }
        fun caller(){
            compose.waitUntil(25_000){nav.page==WorkspacePage.FeeSettings()}
            waitForText("Tarife")
            compose.onNodeWithText("Zahlungskonto",substring=false).assertIsDisplayed()
        }
        fun enterBank(){
            click("Zahlungskonto")
            compose.waitUntil(25_000){nav.page==WorkspacePage.Bank}
            waitForText("Neues Zahlungskonto")
            compose.waitUntil(25_000){compose.onAllNodes(beneficiary).fetchSemanticsNodes().size==1}
            compose.onNode(beneficiary).performScrollTo().assertIsDisplayed()
        }
        try{
            assertNull(InstrumentationRegistry.getArguments().getString("pendingExitGate"))
            compose.setContent {
                InterfaceLanguageProvider("de",{}) {
                    SchoolTheme(darkMode=false) {
                        Surface {
                            model.session?.takeIf{it.actor.persona==Persona.Admin}?.let{SchoolWorkspace(model,it,nav)}
                        }
                    }
                }
            }
            instrumentation.runOnMainSync{model.signIn(email("admin"),password)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Admin,actor.persona)
            val access=decodeSchoolCapabilityAccess(runBlocking(Dispatchers.Main.immediate){model.schoolRequest("/auth/capabilities")})
            assertTrue(access.keys.containsAll(listOf("finance.issue","bank.configure")))
            val before=readBank()
            val initial=before.optJSONObject("active")?.optString("beneficiary").orEmpty()
            fun assertAuthority(){
                assertEquals(actor,model.session?.actor)
                // Report mismatch without printing the bank payload or IBAN.
                assertTrue("Authoritative bank record changed without confirmation",before.toString()==readBank().toString())
            }
            compose.waitUntil(25_000){compose.onAllNodes(adminTab).fetchSemanticsNodes().size==1}
            compose.onNode(adminTab).assertIsDisplayed().performTouchInput{click()}
            compose.onNode(adminTab).assertIsSelected()
            click("Einstellungen")
            caller()
            enterBank()
            // Positive control: normal system Back reaches the exact caller
            // on this emulator when no IME or staged edit owns the action.
            androidx.test.espresso.Espresso.pressBack()
            caller()
            compose.onNodeWithText(dialogTitle,substring=false).assertDoesNotExist()

            enterBank()
            val input=compose.onNode(beneficiary)
            assertNotEquals(initial,staged)
            input.performTouchInput{click()}
            input.performTextReplacement(staged)
            dismissVisibleImeUsingSystemBack{
                input.assertTextContains(staged).assertIsFocused()
                compose.runOnIdle{assertEquals(WorkspacePage.Bank,nav.page)}
                compose.onNodeWithText(dialogTitle,substring=false).assertDoesNotExist()
            }
            captureProfile("bank-de-light-beneficiary-staged",region=input)
            try{
                // This is the application-level system Back, not only a
                // keyboard dismissal or the operation's submit control.
                androidx.test.espresso.Espresso.pressBack()
                compose.runOnIdle{assertEquals("Bank closed before explicit discard",WorkspacePage.Bank,nav.page)}
                waitForText(dialogTitle)
                captureProfile("bank-de-light-beneficiary-confirm",region=compose.onNodeWithText(dialogTitle,substring=false))
                click("Abbrechen",inDialog=true)
                input.assertTextContains(staged).assertIsFocused()
                compose.runOnIdle{assertEquals(WorkspacePage.Bank,nav.page)}
                assertAuthority()
                captureProfile("bank-de-light-beneficiary-kept",region=input)
                click("Zurück")
                waitForText(dialogTitle)
                click("Änderungen verwerfen",inDialog=true)
                caller()
                enterBank()
                val restored=compose.onNode(beneficiary).fetchSemanticsNode().config[SemanticsProperties.EditableText].text
                assertTrue("Reopened beneficiary did not match the authorized baseline",restored==initial)
                compose.onNodeWithText("Aktuelles Passwort",substring=false).assertDoesNotExist()
            }finally{assertAuthority()}
        }finally{
            instrumentation.runOnMainSync{if(model.session!=null)model.signOut(false)}
            compose.waitUntil(35_000){!model.pending}
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    // Exercise the actual production Compose write controls and authenticated
    // API client. Direct component entry supplies a deterministic class/date;
    // shell tab navigation is covered separately by native visual and login tests.
    @Test fun nativeAttendanceExcuseAndApprovalPersistAcrossRoles(){
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        val editorVariant=InstrumentationRegistry.getArguments().getString("editorVariant")
        assertTrue(editorVariant==null||editorVariant in listOf("dirty-editors","individual-grade","system-grade-back"))
        val individualGrade=editorVariant=="individual-grade"
        val systemGradeBack=editorVariant=="system-grade-back"
        val dirtyEditors=editorVariant=="dirty-editors"||individualGrade||systemGradeBack
        val editorNavigation=SchoolNavigation()
        val attendance=fixture.getJSONObject("attendance")
        val classroom=attendance.getString("classId")
        val date=attendance.getString("date")
        val path="/attendance/classes/$classroom/days/$date"
        val child=id("ahmed")
        val excuse="/children/$child/attendance/excuses"
        val history="/children/$child/attendance?from=$date&to=$date"
        val reason="Synthetische QA-Entschuldigung"
        val showHistory=mutableStateOf(false)
        var receiptTarget:Pair<String,String>?=null
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun signIn(principal:String,persona:Persona){
            instrumentation.runOnMainSync{model.signIn(email(principal),password)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            assertEquals(persona,model.session?.actor?.persona)
        }
        fun signOut(){
            instrumentation.runOnMainSync{model.signOut(false)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            assertNull(model.session)
        }
        fun read(path:String)=runBlocking{JSONObject(model.schoolRequest(path)).getJSONObject("data")}
        fun click(label:String,dialog:Boolean=false,opensDialog:Boolean=false){
            val enabled=hasClickAction() and hasText(label,substring=false) and isEnabled()
            val target=if(dialog)enabled and hasAnyAncestor(isDialog()) else enabled
            fun diagnostics():String {
                val matches=compose.onAllNodes(hasText(label,substring=false)).fetchSemanticsNodes()
                val dialogs=compose.onAllNodes(isDialog()).fetchSemanticsNodes()
                val windows=compose.runOnIdle {
                    if(android.os.Build.VERSION.SDK_INT>=29)
                        android.view.inspector.WindowInspector.getGlobalWindowViews().joinToString { view ->
                            view.javaClass.simpleName+":focus="+view.hasWindowFocus()+":shown="+view.isShown
                        }
                    else "unavailable"
                }
                return "label=$label matches="+matches.map{it.boundsInRoot}+
                    " dialogCount="+dialogs.size+" enabledCount="+compose.onAllNodes(target).fetchSemanticsNodes().size+
                    " windows="+windows+
                    " dialogSemantics="+compose.onAllNodes(hasAnyAncestor(isDialog()),useUnmergedTree=true).fetchSemanticsNodes().map{
                        it.config.toString().take(250)
                    }.take(12)
            }
            try{
                if(dialog)compose.waitUntil(30_000){compose.onAllNodes(isDialog()).fetchSemanticsNodes().size==1}
                compose.waitUntil(30_000){compose.onAllNodes(target).fetchSemanticsNodes().size==1}
                val control=compose.onNode(target)
                // isDisplayed() also accepts partial visibility. Scroll list
                // controls fully into view before input; dialogs are not list rows.
                if(!dialog)control.performScrollTo()
                control.assertIsDisplayed().assertIsEnabled()
                val before=diagnostics()
                control.performClick()
                if(opensDialog){
                    try{compose.waitUntil(5_000){compose.onAllNodes(isDialog()).fetchSemanticsNodes().size==1}}
                    catch(error:AssertionError){throw AssertionError("Expected confirmation after one click; before: "+before,error)}
                    catch(error:Exception){throw AssertionError("Expected confirmation after one click; before: "+before,error)}
                }
            }catch(error:Throwable){
                throw AssertionError("Attendance input diagnostic: "+diagnostics(),error)
            }
        }
        fun row(sheet:JSONObject,student:String):JSONObject{
            val rows=sheet.getJSONArray("rows")
            return (0 until rows.length()).map(rows::getJSONObject).single{it.getString("studentId")==student}
        }
        try{
            compose.setContent {
                InterfaceLanguageProvider("de",{}) {
                    SchoolTheme(darkMode=false) {
                        Surface {
                            when(model.session?.actor?.persona){
                                Persona.Teacher -> if(dirtyEditors)model.session?.let{SchoolWorkspace(model,it,editorNavigation)}
                                else DailySheetScreen(model,initialClass=classroom,initialDate=date,openHistory={_,_->})
                                Persona.Guardian -> if(showHistory.value) AttendanceHistoryScreen(model,child,null,null,{targetChild,targetDate->receiptTarget=targetChild to targetDate},{},{})
                                    else FamilyExcuseScreen(model,child,date,{})
                                else -> Unit
                            }
                        }
                    }
                }
            }
            signIn("teacher",Persona.Teacher)
            if(dirtyEditors){
                val offerings=runBlocking{array(model.schoolRequest("/academics/offerings"))}
                val offering=(0 until offerings.length()).map(offerings::getJSONObject).first{
                    it.getString("classId")==classroom&&it.optBoolean("canGrade")
                }
                val title="Native QA dirty gradebook"
                val posted=runBlocking{
                    JSONObject(model.schoolRequest("/academics/homework",
                        JSONObject().put("offeringId",offering.getString("id")).put("title",title)
                            .put("instructions","Synthetic local grade guard").put("lessonId",JSONObject.NULL)
                            .put("issuedOn",date).put("dueOn",date),"POST",java.util.UUID.randomUUID().toString())).getJSONObject("data")
                }
                val work=posted.getString("id")
                val gradePath="/academics/homework/$work/grades"
                fun gradeRows():List<JSONObject>{
                    val rows=runBlocking{array(model.schoolRequest(gradePath))}
                    return (0 until rows.length()).map(rows::getJSONObject)
                }
                val ungraded=gradeRows()
                assertEquals(2,ungraded.size)
                assertTrue(ungraded.all{it.isNull("score")})
                val targetNumber=ungraded.single{it.getString("studentId")==child}.getString("studentNumber")
                val scoreMatcher=hasSetTextAction() and hasContentDescription(de.madrasty.app.ui.isolate(targetNumber),substring=false)
                val rootTab=hasClickAction() and hasText("Kontakt",substring=false)
                if(systemGradeBack){
                    compose.waitUntil(20_000){compose.onAllNodes(rootTab).fetchSemanticsNodes().size==1}
                    compose.onNode(rootTab).assertIsDisplayed()
                    compose.onNodeWithTag("workspace-account-menu").assertIsDisplayed()
                }
                instrumentation.runOnMainSync{
                    editorNavigation.choose(SchoolTab.More)
                    editorNavigation.open(WorkspacePage.Gradebook(work))
                }
                waitForText("Bewertungsliste")
                if(systemGradeBack){
                    // The title can precede the real roster. Establish the
                    // exact loaded grade row and actual focused, IME-hidden
                    // Activity before sending one system key (no nav shortcut).
                    compose.waitUntil(25_000){compose.onAllNodes(scoreMatcher).fetchSemanticsNodes().size==1}
                    compose.onNode(scoreMatcher).performScrollTo().assertIsDisplayed()
                    awaitFocusedImeHidden()
                    assertFalse(focusedImeVisible())
                    instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
                    waitForText("Hausaufgaben korrigieren")
                    val callerRow=hasClickAction() and hasText(title,substring=true)
                    compose.waitUntil(20_000){compose.onAllNodes(callerRow).fetchSemanticsNodes().size==1}
                    compose.onNode(callerRow).performScrollTo().assertIsEnabled().performClick()
                    waitForText("Bewertungsliste")
                }
                if(individualGrade){
                    val launch=hasClickAction() and hasText("Einzelbewertung",substring=false)
                    compose.waitUntil(25_000){compose.onAllNodes(launch).fetchSemanticsNodes().size==2}
                    compose.onAllNodes(launch).onFirst().performScrollTo().assertIsEnabled().performClick()
                    val editable=hasSetTextAction() and hasText("Rückmeldung",substring=false)
                    compose.waitUntil(15_000){compose.onAllNodes(editable).fetchSemanticsNodes().size==1}
                    val field=compose.onNode(editable)
                    val staged="Keep synthetic individual feedback"
                    field.performScrollTo().performClick()
                    field.performTextInput(staged)
                    field.assertTextContains(staged).assertIsFocused()
                    awaitFocusedImeHidden()
                    val back=compose.onNode(hasClickAction() and hasText("Zurück",substring=false))
                    for(keep in listOf(true,false)){
                        back.assertIsDisplayed().assertIsEnabled().performClick()
                        waitForText("Ungespeicherte Änderungen verwerfen?")
                        if(keep){
                            click("Abbrechen",dialog=true)
                            field.performScrollTo().assertTextContains(staged).assertIsFocused()
                            captureProfile("teacher-de-light-individual-grade-kept")
                        }else click("Änderungen verwerfen",dialog=true)
                    }
                    waitForText("Hausaufgaben korrigieren")
                    assertTrue(gradeRows().all{it.isNull("feedback")&&it.isNull("score")})
                    signOut()
                    return
                }
                compose.waitUntil(25_000){compose.onAllNodes(scoreMatcher).fetchSemanticsNodes().size==1}
                val score=compose.onNode(scoreMatcher)
                score.performScrollTo()
                if(systemGradeBack)score.performTouchInput{click()} else score.performClick()
                score.assertIsFocused()
                score.performTextInput("7")
                score.assertTextContains("7")
                val bulk=compose.onNode(hasClickAction() and hasText("Ausgewählte Punkte speichern",substring=false))
                bulk.assertIsDisplayed().assertIsEnabled()
                val gradeBack=compose.onNode(hasClickAction() and hasText("Zurück",substring=false))
                val confirm=hasText("Ungespeicherte Änderungen verwerfen?",substring=false) and hasAnyAncestor(isDialog())
                if(systemGradeBack) dismissVisibleImeUsingSystemBack{
                    score.assertTextContains("7").assertIsFocused()
                    compose.onNode(confirm,useUnmergedTree=true).assertDoesNotExist()
                }else awaitFocusedImeHidden()
                fun expectGradeGuard(){
                    if(systemGradeBack){
                        compose.onNode(rootTab).assertDoesNotExist()
                        compose.onNodeWithTag("workspace-account-menu").assertDoesNotExist()
                        if(focusedImeVisible())dismissVisibleImeUsingSystemBack{
                            score.assertTextContains("7")
                            compose.onNode(confirm,useUnmergedTree=true).assertDoesNotExist()
                        }
                        androidx.test.espresso.Espresso.pressBack()
                    }else{
                        awaitFocusedImeHidden()
                        gradeBack.assertIsDisplayed().assertIsEnabled()
                        val hit=gradeBack.fetchSemanticsNode()
                        assertTrue("Actual Gradebook Back touch must lie inside its focused root",hit.boundsInRoot.width>0f&&hit.boundsInRoot.height>0f)
                        try{gradeBack.performTouchInput{click()}}
                        catch(problem:Throwable){
                            runCatching{captureProfile("teacher-de-light-gradebook-guard-touch-failure",fullWindow=true)}
                            throw AssertionError("Gradebook actual Back touch dispatch; exception="+problem.javaClass.simpleName,problem)
                        }
                    }
                    try{
                        compose.waitUntil(7_500){compose.onAllNodes(confirm,useUnmergedTree=true).fetchSemanticsNodes().size==1}
                    }catch(problem:Throwable){
                        runCatching{captureProfile("teacher-de-light-gradebook-guard-failure",fullWindow=true)}
                        throw AssertionError("Gradebook Back after enabled bulk draft: editor="+
                            compose.onAllNodes(scoreMatcher).fetchSemanticsNodes().size+
                            ", dialogs="+compose.onAllNodes(isDialog()).fetchSemanticsNodes().size,problem)
                    }
                }
                captureProfile("teacher-de-light-gradebook-before-exit")
                expectGradeGuard()
                captureProfile("teacher-de-light-gradebook-dirty-dialog",fullWindow=true)
                click("Abbrechen",dialog=true)
                score.performScrollTo().assertTextContains("7")
                if(systemGradeBack){
                    score.assertIsFocused()
                    compose.runOnIdle{assertEquals(WorkspacePage.Gradebook(work),editorNavigation.page)}
                    assertTrue(gradeRows().all{it.isNull("feedback")&&it.isNull("score")})
                }
                captureProfile("teacher-de-light-gradebook-dirty-kept")
                expectGradeGuard()
                click("Änderungen verwerfen",dialog=true)
                waitForText("Hausaufgaben korrigieren")
                assertTrue(gradeRows().all{it.isNull("score")})
                if(systemGradeBack){
                    assertTrue(gradeRows().all{it.isNull("feedback")})
                    androidx.test.espresso.Espresso.pressBack()
                    compose.waitUntil(15_000){compose.onAllNodes(rootTab).fetchSemanticsNodes().size==1}
                    compose.onNode(rootTab).assertIsDisplayed()
                    compose.runOnIdle{
                        assertEquals(WorkspacePage.Tabs,editorNavigation.page)
                        assertEquals(SchoolTab.More,editorNavigation.tab)
                    }
                    captureProfile("teacher-de-light-gradebook-system-back-caller")
                    signOut()
                    return
                }

                instrumentation.runOnMainSync{
                    editorNavigation.switchRoot(SchoolTab.Attendance)
                    editorNavigation.attendanceClass=classroom
                    editorNavigation.attendanceDate=date
                }
                click("Anwesenheitsliste öffnen")
                waitForText("Anwesenheitsentwurf")
                val mark=hasClickAction() and hasText("Anwesend",substring=false) and isEnabled()
                compose.waitUntil(25_000){compose.onAllNodes(mark).fetchSemanticsNodes().size==2}
                val selected=compose.onAllNodes(mark).onFirst()
                selected.performScrollTo().performClick().assertIsSelected()
                compose.onNode(hasClickAction() and hasText("Entwurf speichern",substring=false)).assertIsEnabled()
                instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
                compose.runOnIdle{
                    assertEquals(WorkspacePage.Tabs,editorNavigation.page)
                    assertEquals(SchoolTab.Attendance,editorNavigation.tab)
                }
                selected.assertIsSelected()
                assertEquals(2,read(path).getJSONObject("counts").getInt("unmarked"))
                captureProfile("teacher-de-light-attendance-dirty-kept")
                signOut()
                return
            }
            click("Anwesenheitsliste öffnen")
            waitForText("Anwesenheitsentwurf")
            val opened=read(path)
            assertEquals("open",opened.getString("state"))
            assertEquals(2,opened.getJSONArray("rows").length())
            assertEquals(2,opened.getJSONObject("counts").getInt("unmarked"))
            signOut()

            signIn("guardian-de",Persona.Guardian)
            waitForText("Grund der Abwesenheit")
            val authorizedDays=read("/children/$child/attendance/excuses?date=$date").getJSONArray("lessonDates")
            assertTrue((0 until authorizedDays.length()).map(authorizedDays::getString).contains(date))
            val german=java.util.Locale.GERMAN
            val localizedDate=de.madrasty.app.ui.isolate(java.time.LocalDate.parse(date).dayOfWeek.getDisplayName(java.time.format.TextStyle.FULL,german)+", "+de.madrasty.app.ui.formatSchoolDate(date,german))
            compose.onNodeWithText(de.madrasty.app.ui.isolate(date),substring=false,useUnmergedTree=true).assertDoesNotExist()
            val dayPicker=hasClickAction() and hasText("Tag der Abwesenheit · $localizedDate ⌄",substring=false)
            compose.onNode(dayPicker).assertIsDisplayed().assertIsEnabled().performClick()
            val exactDay=hasClickAction() and hasText(localizedDate,substring=false)
            compose.onNode(exactDay).assertIsDisplayed().assertIsEnabled().performClick()
            compose.onNode(dayPicker).assertIsDisplayed()
            compose.onNodeWithText("YYYY-MM-DD",substring=true,useUnmergedTree=true).assertDoesNotExist()
            captureProfile("guardian-de-light-excuse-edit")
            val reasonField=compose.onNode(hasSetTextAction() and hasText("Grund der Abwesenheit",substring=false))
            reasonField.performScrollTo().performTextInput(reason)
            // Finish IME dismissal on the live editor window before the
            // submit scroll; do not make a one-shot request to a transient root.
            try{awaitFocusedImeHidden()}
            catch(failure:AssertionError){
                runCatching{captureProfile("guardian-de-light-excuse-ime-failure",fullWindow=true)}
                throw failure
            }
            reasonField.assertTextContains(reason)
            try{
                click("Entschuldigung an die Schule senden")
                waitForText("Entschuldigung eingegangen")
            }
            catch(failure:Throwable){
                runCatching{captureProfile("guardian-de-light-excuse-send-failure")}
                throw failure
            }
            compose.onNodeWithText("Entschuldigung eingegangen").performScrollTo().assertIsDisplayed()
            compose.onNodeWithText("Entschuldigung an die Schule senden").assertDoesNotExist()
            val receipt=read("$excuse?date=$date").getJSONArray("receipts")
            assertEquals(1,receipt.length())
            assertEquals("pending",receipt.getJSONObject(0).getString("state"))
            assertEquals(reason,receipt.getJSONObject(0).getString("reason"))
            assertEquals(child,receipt.getJSONObject(0).getString("studentId"))
            assertEquals(date,receipt.getJSONObject(0).getString("schoolDate"))
            val preliminary=read(history)
            assertEquals(0,preliminary.getJSONArray("entries").length())
            assertEquals(1,preliminary.getJSONArray("ownPreliminary").length())
            val pendingRecord=preliminary.getJSONArray("ownPreliminary").getJSONObject(0)
            assertEquals(date,pendingRecord.getString("schoolDate"))
            assertEquals(receipt.getJSONObject(0).getString("id"),pendingRecord.getString("id"))
            instrumentation.runOnMainSync{showHistory.value=true}
            // The preliminary date is read-only. The receipt is a separate
            // existing action, unlike the clickable approved attendance rows.
            waitForText("Eingegangene Entschuldigungen vor Freigabe")
            // The picker shows weekday + date; the compact history row shows
            // only the same localized medium date, isolated for bidirectionality.
            val preliminaryDate=de.madrasty.app.ui.isolate(de.madrasty.app.ui.formatSchoolDate(pendingRecord.getString("schoolDate"),german))
            val pendingLabel=hasText(preliminaryDate,substring=false) and !hasClickAction()
            compose.waitUntil(25_000){compose.onAllNodes(pendingLabel).fetchSemanticsNodes().size==1}
            val pendingDate=compose.onNode(pendingLabel)
            if(!pendingDate.isDisplayed())pendingDate.performScrollTo()
            pendingDate.assertIsDisplayed()
            val receiptAction=compose.onNode(hasClickAction() and hasText("Entschuldigungsbeleg anzeigen",substring=false))
            if(!receiptAction.isDisplayed())receiptAction.performScrollTo()
            receiptAction.assertIsDisplayed().assertIsEnabled().performClick()
            compose.runOnIdle{assertEquals(child to date,receiptTarget)}
            compose.onNodeWithText(de.madrasty.app.ui.isolate(date),substring=false,useUnmergedTree=true).assertDoesNotExist()
            captureProfile("guardian-de-light-attendance-preliminary")
            runBlocking{denied(404){model.schoolRequest("/children/"+id("other")+"/attendance?from=$date&to=$date")}}
            signOut()

            signIn("teacher",Persona.Teacher)
            waitForText("Der Status ist durch eine Entschuldigung gesperrt.")
            compose.onNodeWithText("Der Status ist durch eine Entschuldigung gesperrt.").performScrollTo().assertIsDisplayed()
            val locked=row(read(path),child)
            assertTrue(locked.getBoolean("locked"))
            assertEquals("absent_excused",locked.getString("status"))
            click("Alle ohne Eintrag als anwesend markieren",opensDialog=true)
            click("Sammelerfassung bestätigen",dialog=true)
            waitForText("Anwesend · 1")
            val marked=read(path)
            assertEquals("absent_excused",row(marked,child).getString("status"))
            assertEquals(locked.getInt("revision"),row(marked,child).getInt("revision"))
            assertEquals("present",row(marked,id("omar")).getString("status"))
            click("Anwesenheit freigeben",opensDialog=true)
            click("Endgültige Anwesenheit bestätigen",dialog=true)
            waitForText("Liste bestätigt")
            val approved=read(path)
            assertEquals(opened.getString("id"),approved.getString("id"))
            assertEquals("approved",approved.getString("state"))
            assertEquals(1,approved.getJSONObject("counts").getInt("present"))
            assertEquals(1,approved.getJSONObject("counts").getInt("absent_excused"))
            signOut()

            // A fresh authenticated guardian session reads the actual approved
            // history, not data retained from the earlier excuse screen.
            instrumentation.runOnMainSync{showHistory.value=true}
            signIn("guardian-de",Persona.Guardian)
            waitForText("Entschuldigt abwesend")
            compose.onNodeWithText("Entschuldigt abwesend",substring=false).performScrollTo().assertIsDisplayed()
            captureProfile("guardian-de-light-attendance-approved")
            val persisted=read(history)
            assertEquals(0,persisted.getJSONArray("ownPreliminary").length())
            val entries=persisted.getJSONArray("entries")
            assertEquals(1,entries.length())
            assertEquals(child,entries.getJSONObject(0).getString("studentId"))
            assertEquals(date,entries.getJSONObject(0).getString("schoolDate"))
            assertEquals("absent_excused",entries.getJSONObject(0).getString("status"))
            signOut()
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }


    @Test fun nativeW05ReceiptRecoveryAfterProcessDeath(){
        val phase=InstrumentationRegistry.getArguments().getString("receiptRecoveryPhase")
        assertTrue(phase in setOf("commit","recover"))
        val data=fixture.getJSONObject("finance")
        val invoiceId=data.getString("invoiceId")
        val otherId=data.getString("secondInvoiceId")
        val initial=data.getLong("amountMinor")
        val invoicePath="/finance/invoices/$invoiceId"
        val marker=context.filesDir.resolve("native-qa-w05-old-pid")
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        val target=mutableStateOf(if(phase=="commit")invoiceId else otherId)
        val opened=mutableStateOf<String?>(null)
        fun read(path:String)=runBlocking{JSONObject(model.schoolRequest(path)).getJSONObject("data")}
        fun click(label:String){
            val match=hasClickAction() and hasText(label,substring=false) and isEnabled()
            compose.waitUntil(30_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            val action=compose.onNode(match)
            if(!action.isDisplayed())action.performScrollTo()
            action.assertIsDisplayed().assertIsEnabled().performClick()
        }
        fun signIn(principal:String){
            instrumentation.runOnMainSync{model.signIn(email(principal),password)}
            compose.waitUntil(45_000){!model.pending};assertNull(model.failure);assertEquals(Persona.Admin,model.session?.actor?.persona)
        }
        fun signOut(){
            instrumentation.runOnMainSync{model.signOut(false)}
            compose.waitUntil(45_000){!model.pending};assertNull(model.failure);assertNull(model.session)
        }
        try{
            compose.setContent{
                InterfaceLanguageProvider("de",{}){SchoolTheme(darkMode=false){Surface{
                    if(model.session?.actor?.persona==Persona.Admin) androidx.compose.runtime.key(target.value){
                        RecordPayment(model,target.value,{opened.value=it},{},{})
                    }
                }}}
            }
            if(phase=="commit"){
                assertFalse(marker.exists())
                signIn("finance")
                val actor=checkNotNull(model.session).actor
                val scopes=de.madrasty.app.finance.recoveryScopes(actor,invoiceId)
                val recovery=de.madrasty.app.finance.receiptRecoveryStore(context)
                assertNull(recovery.pending(scopes))
                val before=read(invoicePath);assertEquals(initial,before.getLong("balanceMinor"));assertEquals(0,before.getJSONArray("receiptIds").length())
                assertTrue(initial>4000L)
                waitForText("Erhaltener Betrag")
                val amount=compose.onNode(hasSetTextAction() and hasText("Erhaltener Betrag",substring=false))
                amount.performScrollTo().performClick().performTextReplacement("40,00")
                if(focusedImeVisible())dismissVisibleImeUsingSystemBack{amount.assertTextContains("40,00")}
                click(context.createConfigurationContext(android.content.res.Configuration(context.resources.configuration).apply{setLocale(java.util.Locale.GERMAN)}).getString(R.string.receipt_confirm_payment))
                val retry=context.createConfigurationContext(android.content.res.Configuration(context.resources.configuration).apply{setLocale(java.util.Locale.GERMAN)}).getString(R.string.receipt_retry_same_payment)
                waitForText(retry)
                compose.onNodeWithText("Beleg erfasst",substring=false).assertDoesNotExist()
                val current=read(invoicePath)
                assertEquals(initial-4000,current.getLong("balanceMinor"));assertEquals(before.getInt("revision")+1,current.getInt("revision"));assertEquals(1,current.getJSONArray("receiptIds").length())
                assertNotNull(recovery.pending(scopes));assertNull(opened.value)
                // No token, key, invoice identifier, or financial body in the
                // host marker. Only establish that stage two is a new process.
                marker.writeText(android.os.Process.myPid().toString())
                captureProfile("finance-de-w05-committed-response-lost")
                return // Do not sign out: genuine encrypted session must survive force-stop.
            }
            assertTrue(marker.exists());assertNotEquals(marker.readText().trim().toInt(),android.os.Process.myPid())
            instrumentation.runOnMainSync{model.open(null)}
            compose.waitUntil(45_000){!model.pending};assertNull(model.failure)
            val actor=checkNotNull(model.session).actor;assertEquals(Persona.Admin,actor.persona)
            val scopes=de.madrasty.app.finance.recoveryScopes(actor,invoiceId)
            val recovery=de.madrasty.app.finance.receiptRecoveryStore(context)
            val pending=checkNotNull(recovery.pending(scopes))
            val before=read(invoicePath);assertEquals(initial-4000,before.getLong("balanceMinor"));assertEquals(1,before.getJSONArray("receiptIds").length())
            val expectedReceipt=before.getJSONArray("receiptIds").getString(0)
            waitForText("Die vorherige Zahlung konnte nicht bestätigt werden. Prüfe den Zahlungsverlauf vor einer weiteren Buchung.")
            compose.onNodeWithText("Erhaltener Betrag",substring=false).assertDoesNotExist()
            compose.onNode(hasClickAction() and hasText("Zahlung bestätigen",substring=false)).assertDoesNotExist()
            captureProfile("finance-de-w05-other-invoice-locked")
            compose.runOnIdle{target.value=invoiceId}
            waitForText("Vorherige Zahlung bestätigt")
            compose.onNodeWithText("Erhaltener Betrag",substring=false).assertDoesNotExist()
            click("Beleg öffnen")
            compose.runOnIdle{assertEquals(expectedReceipt,opened.value)}
            val after=read(invoicePath);assertEquals(before.getLong("balanceMinor"),after.getLong("balanceMinor"));assertEquals(before.getInt("revision"),after.getInt("revision"));assertEquals(1,after.getJSONArray("receiptIds").length());assertEquals(expectedReceipt,after.getJSONArray("receiptIds").getString(0))
            assertNull(recovery.pending(scopes))
            captureProfile("finance-de-w05-recovered-on-restart")
            signOut();signIn("admin")
            val different=checkNotNull(model.session).actor;assertNotEquals(actor,different)
            try{runBlocking{model.schoolRequest("/finance/receipts/recovery",null,"GET",pending.key)};fail("Wrong authenticated actor recovered a private receipt")}
            catch(error:HttpFailure){assertEquals(404,error.status)}
            signOut();marker.delete()
        }finally{instrumentation.runOnMainSync{store.clear()}}
    }

    // Actual delegated finance authorization, native form validation and
    // mutation, followed by a fresh payer session and unauthorized read.
    @Test fun nativeFinancePaymentPersistsAndPayerReadsReceipt(){
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        val data=fixture.getJSONObject("finance")
        val paymentVariant=InstrumentationRegistry.getArguments().getString("paymentVariant")
        val busyArgs=InstrumentationRegistry.getArguments()
        val busyLocale=busyArgs.getString("paymentBusyLocale")
        val appLanguage=busyLocale?:"de"
        var requestedScale:Float?=null
        if(busyLocale!=null){
            assertEquals("payment-retry",paymentVariant)
            assertTrue(busyLocale in setOf("de","ar"))
            assertTrue(context.resources.configuration.screenWidthDp in setOf(320,390))
            val scale=requireNotNull(busyArgs.getString("paymentBusyScale")).toFloat()
            assertTrue(scale in setOf(1f,2f))
            requestedScale=scale
            assertEquals(scale,android.provider.Settings.System.getFloat(context.contentResolver,
                android.provider.Settings.System.FONT_SCALE,1f),.001f)
        }
        val strings=context.createConfigurationContext(android.content.res.Configuration(context.resources.configuration).apply{
            setLocale(java.util.Locale.forLanguageTag(appLanguage))
        })
        fun label(res:Int)=strings.getString(res)
        val financeQuickShell=paymentVariant=="finance-quick-shell"
        // Both actual Finance entry points must restore a user-selected,
        // next-period filter rather than happen to match the initial month.
        val financeTaskShell=paymentVariant=="finance-task-shell"||financeQuickShell
        val invoiceId=data.getString(if(financeTaskShell)"secondInvoiceId" else "invoiceId")
        val original=data.getLong("amountMinor")
        val payment=data.getLong("paymentMinor")
        val invoicePath="/finance/invoices/$invoiceId"
        val receiptId=mutableStateOf<String?>(null)
        val paymentExitCount=mutableStateOf(0)
        val dirtyReview=paymentVariant=="dirty-payment-review"
        val dirtyPayment=paymentVariant=="dirty-payment"||dirtyReview
        val showInvoice=mutableStateOf(false)
        val guardianNav=SchoolNavigation()
        val financeNav=SchoolNavigation()
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun signIn(principal:String,persona:Persona){
            instrumentation.runOnMainSync{model.signIn(email(principal),password)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure);assertEquals(persona,model.session?.actor?.persona)
        }
        fun signOut(){
            instrumentation.runOnMainSync{model.signOut(false)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure);assertNull(model.session)
        }
        fun read(path:String)=runBlocking{JSONObject(model.schoolRequest(path)).getJSONObject("data")}
        fun click(label:String){
            val target=hasClickAction() and hasText(label,substring=false) and isEnabled()
            compose.waitUntil(30_000){compose.onAllNodes(target).fetchSemanticsNodes().size==1}
            val action=compose.onNode(target)
            if(!action.isDisplayed())action.performScrollTo()
            action.assertIsDisplayed().assertIsEnabled().performClick()
        }
        var mountedConfigurationScale=0f
        var mountedDensityScale=0f
        try{
            compose.setContent {
                InterfaceLanguageProvider(appLanguage,{}) {
                    if(busyLocale!=null){
                        val config=androidx.compose.ui.platform.LocalConfiguration.current.fontScale
                        val densityScale=androidx.compose.ui.platform.LocalDensity.current.fontScale
                        androidx.compose.runtime.SideEffect{
                            mountedConfigurationScale=config
                            mountedDensityScale=densityScale
                        }
                    }
                    SchoolTheme(darkMode=false) {
                        Surface {
                            val session=model.session
                            val receipt=receiptId.value
                            if(session?.actor?.persona==Persona.Admin ||
                                session?.actor?.persona==Persona.Guardian){
                                if(session.actor.persona==Persona.Admin&&financeTaskShell)SchoolWorkspace(model,session,financeNav)
                                else if(session.actor.persona==Persona.Guardian&&showInvoice.value)SchoolWorkspace(model,session,guardianNav)
                                else if(showInvoice.value) InvoiceDetails(model,invoiceId,null,null,{}, {},{receiptId.value=it;showInvoice.value=false},null,{})
                                else if(receipt!=null) ReceiptDetails(model,receipt,{showInvoice.value=true},{showInvoice.value=true})
                                else if(session?.actor?.persona==Persona.Admin) RecordPayment(model,invoiceId,{receiptId.value=it},{},{
                                    paymentExitCount.value++
                                    if(dirtyPayment)showInvoice.value=true
                                })
                            }
                        }
                    }
                }
            }
            requestedScale?.let{expected->
                compose.runOnIdle{
                    assertEquals("Actual mounted payment configuration fontScale",expected,mountedConfigurationScale,.001f)
                    assertEquals("Actual mounted payment drawing fontScale",expected,mountedDensityScale,.001f)
                }
            }
            signIn("finance",Persona.Admin)
            assertEquals("aal1",model.session?.assurance)
            assertNull(model.failure);assertEquals("aal1",model.session?.assurance)
            val access=decodeSchoolCapabilityAccess(runBlocking{model.schoolRequest("/auth/capabilities")})
            assertTrue(access.keys.containsAll(listOf("finance.read","finance.post")))
            assertFalse(access.mayManageStaffAccess)
            val initial=read(invoicePath)
            assertEquals(original,initial.getLong("balanceMinor"))
            assertEquals(0,initial.getJSONArray("receiptIds").length())
            if(financeTaskShell){
                assertNull(InstrumentationRegistry.getArguments().getString("pendingExitGate"))
                val actor=requireNotNull(model.session).actor
                val browseTab=hasClickAction() and hasText("Admin",substring=false)
                val period=initial.getString("period")
                val number=initial.getString("invoiceNumber")
                val month=hasSetTextAction() and hasText("Abrechnungsmonat (YYYY-MM)",substring=false)
                val invoiceRow=hasClickAction() and hasText(number,substring=true)
                val pay=hasClickAction() and hasText("Zahlung erfassen",substring=false)
                val input=compose.onNode(hasSetTextAction() and hasText("Erhaltener Betrag",substring=false))
                val other=read("/finance/invoices/"+data.getString("invoiceId"))
                assertTrue(period!=other.getString("period"))
                val otherNumber=other.getString("invoiceNumber")
                fun assertCaller(){
                    compose.waitUntil(25_000){compose.onAllNodes(pay).fetchSemanticsNodes().size==1}
                    compose.onNode(browseTab).assertIsDisplayed().assertIsSelected()
                    compose.runOnIdle{
                        if(financeQuickShell){
                            val caller=financeNav.page as WorkspacePage.Invoices
                            assertNull(caller.id)
                            assertTrue(caller.all)
                        }else assertEquals(WorkspacePage.Invoices(id=invoiceId),financeNav.page)
                        assertEquals(actor,model.session?.actor)
                    }
                    if(financeQuickShell){
                        compose.onNode(month).assertTextContains(period)
                        compose.waitUntil(25_000){compose.onAllNodes(invoiceRow).fetchSemanticsNodes().size==1}
                        compose.onNode(invoiceRow).assertExists()
                        compose.onNode(hasClickAction() and hasText(otherNumber,substring=true)).assertDoesNotExist()
                    }
                    val unchanged=read(invoicePath)
                    assertEquals(original,unchanged.getLong("balanceMinor"))
                    assertEquals(0,unchanged.getJSONArray("receiptIds").length())
                }
                fun openPayment(){
                    compose.onNode(pay).performScrollTo().assertIsDisplayed().performClick()
                    waitForText("Erhaltener Betrag")
                    compose.runOnIdle{assertEquals(WorkspacePage.Payment(invoiceId),financeNav.page)}
                    compose.onNode(browseTab).assertDoesNotExist()
                    compose.onAllNodes(hasText("Zurück",substring=false) and hasClickAction()).assertCountEquals(1)
                    compose.onNode(hasClickAction() and hasText("Finanzübersicht",substring=false)).assertDoesNotExist()
                }
                compose.waitUntil(25_000){compose.onAllNodes(browseTab).fetchSemanticsNodes().size==1}
                // This is the actual fixed navigation bar, not a row within
                // the scrollable management body.
                compose.onNode(browseTab).assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
                compose.onNode(browseTab).assertIsSelected()
                click("Rechnungen")
                // The approved Admin root groups invoices by family; its
                // actual flat-list action owns the billing-period editor.
                click("Alle Rechnungen")
                compose.waitUntil(20_000){(financeNav.page as? WorkspacePage.Invoices)?.all==true}
                compose.waitUntil(25_000){compose.onAllNodes(month).fetchSemanticsNodes().size==1}
                val periodInput=compose.onNode(month)
                periodInput.assertTextContains(other.getString("period"))
                periodInput.performScrollTo().assertIsDisplayed().performTouchInput{click()}
                periodInput.assertIsFocused()
                periodInput.performTextReplacement(period)
                periodInput.assertTextContains(period)
                compose.waitUntil(25_000){compose.onAllNodes(invoiceRow).fetchSemanticsNodes().size==1}
                fun keepPeriodCaller(){
                    periodInput.assertTextContains(period)
                    compose.runOnIdle{assertTrue((financeNav.page as? WorkspacePage.Invoices)?.all==true)}
                    compose.onNode(hasClickAction() and hasText(otherNumber,substring=true)).assertDoesNotExist()
                }
                // The caller's period may use a hardware-input profile and
                // already have no soft keyboard. Do not send an unnecessary
                // app Back in that case; the amount editor's real IME Back
                // and all draft/return checks below remain mandatory.
                if(focusedImeVisible())dismissVisibleImeUsingSystemBack{keepPeriodCaller()}
                else{awaitFocusedImeHidden();keepPeriodCaller()}
                if(!financeQuickShell)compose.onNode(invoiceRow).performScrollTo().assertIsDisplayed().performClick()
                assertCaller()
                openPayment()
                click("Zurück")
                assertCaller()
                openPayment()
                input.performScrollTo().performClick().performTextReplacement("12,34")
                dismissVisibleImeUsingSystemBack{
                    input.assertTextContains("12,34")
                    compose.runOnIdle{assertEquals(WorkspacePage.Payment(invoiceId),financeNav.page)}
                }
                click("Zurück")
                waitForText("Ungespeicherte Änderungen verwerfen?")
                captureProfile(if(financeQuickShell)"finance-de-light-quick-task-discard" else "finance-de-light-shell-task-discard",fullWindow=true)
                click("Abbrechen")
                input.assertTextContains("12,34")
                compose.onNode(browseTab).assertDoesNotExist()
                click("Zurück")
                waitForText("Ungespeicherte Änderungen verwerfen?")
                click("Änderungen verwerfen")
                assertCaller()
                if(financeQuickShell){
                    val field=compose.onNode(month)
                    if(!field.isDisplayed())field.performScrollTo()
                    captureProfile("finance-de-light-quick-period-restored")
                    signOut()
                    return
                }
                captureProfile("finance-de-light-shell-invoice-restored")
                click("Zurück")
                compose.waitUntil(25_000){compose.onAllNodes(month).fetchSemanticsNodes().size==1}
                // Verify the exact selected Finance caller as well as the
                // invoice page; an empty input loses the applied period.
                compose.onNode(month).assertTextContains(period)
                compose.waitUntil(25_000){compose.onAllNodes(invoiceRow).fetchSemanticsNodes().size==1}
                compose.onNode(invoiceRow).assertExists()
                captureProfile("finance-de-light-shell-period-restored")
                compose.onNode(hasClickAction() and hasText(otherNumber,substring=true)).assertDoesNotExist()
                assertEquals(0,read(invoicePath).getJSONArray("receiptIds").length())
                signOut()
                return
            }
            val amountLabel=label(R.string.receipt_received_amount)
            waitForText(amountLabel)
            val amount=compose.onNode(hasSetTextAction() and hasText(amountLabel,substring=false))
            if(paymentVariant in listOf("payment-retry","advanced-payment-retry")){
                val advancedRetry=paymentVariant=="advanced-payment-retry"
                val capturePrefix=if(advancedRetry)"finance-de-advanced-payment-retry" else "finance-$appLanguage-payment-retry"
                val args=InstrumentationRegistry.getArguments()
                assertEquals("private-file",args.getString("fixtureMode"))
                assertEquals("payment-retry",args.getString("paymentRetryGate"))
                assertNull(args.getString("pendingExitGate"))
                fun marker(stage:String)=context.filesDir.resolve("native-qa-payment-retry-"+stage)
                for(stage in listOf("armed","held","reject","provider-ready","deliver","finished"))assertFalse(marker(stage).exists())
                val actor=requireNotNull(model.session).actor
                val retryMinor=1234L
                val options=read("/finance/receipt-options")
                assertTrue(options.getBoolean("cashEnabled"))
                assertEquals(initial.getString("currency"),options.getString("currency"))
                val firstMinor=if(advancedRetry)736L else retryMinor
                val secondMinor=retryMinor-firstMinor
                val secondId=data.getString("secondInvoiceId")
                val secondPath="/finance/invoices/$secondId"
                val secondInitial=if(advancedRetry)read(secondPath) else null
                val confirmLabel=if(advancedRetry)"Bestätigen" else label(R.string.receipt_confirm_payment)
                val successLabel=if(advancedRetry)"Vollständig zugeordnet" else label(R.string.receipt_recorded)
                val openLabel=label(R.string.receipt_open)
                val confirm=compose.onNode(hasClickAction() and hasText(confirmLabel,substring=false))
                val success=compose.onNodeWithText(successLabel,substring=advancedRetry)
                val edit=compose.onNode(hasClickAction() and hasText("Bearbeitung fortsetzen",substring=false))
                fun staged(){
                    if(!advancedRetry){amount.assertTextContains("12,34");return}
                    compose.onNodeWithText(de.madrasty.app.ui.isolate("7,36"),substring=false).assertExists()
                    compose.onNodeWithText(de.madrasty.app.ui.isolate("4,98"),substring=false).assertExists()
                    val total=de.madrasty.app.ui.isolate(de.madrasty.app.finance.financeMoney(retryMinor,initial.getString("currency")))
                    compose.onNodeWithText(total,substring=false).assertExists()
                }
                fun activate(enabled:Boolean){
                    if(!confirm.isDisplayed())confirm.performScrollTo()
                    confirm.assertIsDisplayed()
                    if(enabled)confirm.assertIsEnabled() else confirm.assertIsNotEnabled()
                    confirm.performTouchInput{click()}
                }
                fun pending(){
                    success.assertDoesNotExist()
                    compose.onNodeWithText(openLabel,substring=false).assertDoesNotExist()
                    staged()
                    confirm.assertIsNotEnabled()
                    if(advancedRetry){
                        confirm.assert(SemanticsMatcher.expectValue(SemanticsProperties.StateDescription,"Wird gespeichert"))
                        edit.assertIsNotEnabled()
                    }
                    compose.runOnIdle{
                        assertEquals(actor,model.session?.actor)
                        assertEquals(0,paymentExitCount.value)
                        assertNull(receiptId.value)
                    }
                }
                val busyTrace=JSONArray()
                fun completelyVisible(target:SemanticsNodeInteraction,stage:String?=null):Boolean{
                    val node=target.fetchSemanticsNode()
                    // Compare the same node coordinates in rendered pixels. Context
                    // resource density can disagree with the actual Compose root.
                    val left=node.positionInRoot.x
                    val top=node.positionInRoot.y
                    val right=left+node.size.width
                    val bottom=top+node.size.height
                    val clipped=node.boundsInRoot
                    val full=clipped.width>0f&&clipped.height>0f&&
                        kotlin.math.abs(clipped.left-left)<=1f&&kotlin.math.abs(clipped.right-right)<=1f&&
                        kotlin.math.abs(clipped.top-top)<=1f&&kotlin.math.abs(clipped.bottom-bottom)<=1f
                    if(!full&&stage!=null)android.util.Log.e("MadrastyNativeQA",
                        "Native Payment busy full-view stage=$stage actualPx=$clipped nominalPx=[$left,$top,$right,$bottom]")
                    return full
                }
                fun busyInk()=compose.onNode(hasText(confirmLabel,substring=false) and
                    SemanticsMatcher.keyIsDefined(SemanticsActions.GetTextLayoutResult),useUnmergedTree=true)
                // Establish the requested idle viewport after the real IME has
                // settled. Never scroll or repair a viewport during the held
                // or recovered geometry measurements.
                fun awaitBusyViewport(stage:String){
                    fun ready()=runCatching{
                        confirm.isDisplayed()&&completelyVisible(confirm)&&
                            busyInk().isDisplayed()&&completelyVisible(busyInk())
                    }.getOrDefault(false)
                    compose.waitForIdle()
                    if(!ready())confirm.performScrollTo()
                    try{compose.waitUntil(8_000){ready()}}
                    catch(problem:Throwable){
                        runCatching{completelyVisible(confirm,stage)}
                        runCatching{completelyVisible(busyInk(),stage)}
                        runCatching{captureProfile("$capturePrefix-$stage-unsettled",fullWindow=true)}
                        throw problem
                    }
                }
                data class BusyGeometry(val coordinates:List<Float>,val lineEnds:List<Int>)
                fun measureBusy(stage:String,held:Boolean):BusyGeometry{
                    // Read the same uncorrected real button and visible labeled text.
                    // Do not scroll, refocus or take a second enabled path in this oracle.
                    confirm.assertIsDisplayed()
                    assertTrue("$stage: actual payment button must be entirely visible before reading paint",completelyVisible(confirm,stage))
                    if(held)confirm.assertIsNotEnabled() else confirm.assertIsEnabled()
                    val loading=SemanticsMatcher.expectValue(SemanticsProperties.StateDescription,label(R.string.pending))
                    val expectedRole=SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button)
                    confirm.assert(expectedRole and hasText(confirmLabel,substring=false))
                    val pendingNodes=compose.onAllNodes(hasText(confirmLabel,substring=false) and loading).fetchSemanticsNodes()
                    assertEquals(if(held)1 else 0,pendingNodes.size)
                    val progress=SemanticsMatcher.keyIsDefined(SemanticsProperties.ProgressBarRangeInfo)
                    compose.onNode(progress and hasAnyAncestor(expectedRole and hasText(confirmLabel,substring=false))).assertDoesNotExist()
                    val ink=busyInk()
                    ink.assertIsDisplayed()
                    assertTrue("$stage: actual payment label must be entirely visible",completelyVisible(ink,stage))
                    val layouts=mutableListOf<androidx.compose.ui.text.TextLayoutResult>()
                    ink.performSemanticsAction(SemanticsActions.GetTextLayoutResult){assertTrue(it(layouts))}
                    val laid=layouts.single()
                    assertEquals(confirmLabel,laid.layoutInput.text.text)
                    assertFalse(laid.didOverflowHeight)
                    assertEquals(confirmLabel.length,laid.getLineEnd(laid.lineCount-1,visibleEnd=true))
                    val bounds=confirm.getUnclippedBoundsInRoot()
                    val textBox=ink.getUnclippedBoundsInRoot()
                    val buttonWidth=bounds.right-bounds.left
                    val buttonHeight=bounds.bottom-bounds.top
                    val textWidth=textBox.right-textBox.left
                    val textHeight=textBox.bottom-textBox.top
                    assertTrue(buttonWidth>=48.dp&&buttonHeight>=48.dp)
                    assertTrue(textBox.left>=bounds.left&&textBox.right<=bounds.right&&textBox.top>=bounds.top&&textBox.bottom<=bounds.bottom)
                    val textPx=ink.fetchSemanticsNode().boundsInRoot
                    val buttonPx=confirm.fetchSemanticsNode().boundsInRoot
                    // The already verified R14 owner demonstrates that the semantic
                    // MultiParagraph re-layout of Text(String) can use raw max
                    // constraints and wrong RTL alignment. Reconstruct the actual
                    // single Paragraph from the measured node width and resolved
                    // live style, then independently compare its ink to the
                    // same visible composited label. No clipping is accepted.
                    val input=laid.layoutInput
                    val measured=ink.fetchSemanticsNode().size
                    assertEquals(laid.size,measured)
                    assertTrue(input.softWrap&&input.placeholders.isEmpty())
                    assertEquals(TextOverflow.Clip,input.overflow)
                    val paragraph=Paragraph(text=confirmLabel,style=resolveDefaults(input.style,input.layoutDirection),
                        constraints=Constraints(maxWidth=measured.width),density=input.density,
                        fontFamilyResolver=input.fontFamilyResolver,maxLines=input.maxLines,overflow=TextOverflow.Clip)
                    android.util.Log.i("MadrastyNativeQA","Native Payment label geometry stage=$stage direction=${input.layoutDirection} semanticWidth=${laid.multiParagraph.width} measured=$measured paragraph=${paragraph.width}x${paragraph.height} textClip=$textPx buttonClip=$buttonPx")
                    assertFalse(paragraph.didExceedMaxLines)
                    assertEquals(laid.lineCount,paragraph.lineCount)
                    assertEquals(confirmLabel.length,paragraph.getLineEnd(paragraph.lineCount-1,visibleEnd=true))
                    for(line in 0 until paragraph.lineCount){
                        assertFalse(paragraph.isLineEllipsized(line))
                        assertTrue(textPx.left+paragraph.getLineLeft(line)>=maxOf(textPx.left,buttonPx.left)-.01f)
                        assertTrue("$stage line $line: real paragraph right edge",textPx.left+paragraph.getLineRight(line)<=minOf(textPx.right,buttonPx.right)+.01f)
                        assertTrue(textPx.top+paragraph.getLineTop(line)>=maxOf(textPx.top,buttonPx.top)-.01f)
                        assertTrue(textPx.top+paragraph.getLineBottom(line)<=minOf(textPx.bottom,buttonPx.bottom)+.01f)
                    }
                    val expectedImage=ImageBitmap(measured.width,kotlin.math.ceil(paragraph.height).toInt())
                    paragraph.paint(canvas=Canvas(expectedImage),color=androidx.compose.ui.graphics.Color.White)
                    val expected=expectedImage.asAndroidBitmap()
                    val raster=ink.captureToImage().asAndroidBitmap()
                    try{
                        assertTrue(kotlin.math.abs(raster.width-textPx.width)<=2f&&kotlin.math.abs(raster.height-textPx.height)<=2f)
                        val colors=IntArray(raster.width*raster.height)
                        raster.getPixels(colors,0,raster.width,0,0,raster.width,raster.height)
                        val bg=colors.asIterable().groupingBy{it}.eachCount().maxBy{it.value}.key
                        fun colorDistance(a:Int,b:Int)=listOf(0,8,16).sumOf{shift->kotlin.math.abs(((a shr shift) and 255)-((b shr shift) and 255))}
                        fun captured(x:Int,y:Int):Boolean{
                            if(x !in 0 until raster.width||y !in 0 until raster.height)return false
                            val pixel=raster.getPixel(x,y)
                            return android.graphics.Color.alpha(pixel)>=225&&colorDistance(pixel,bg)>=24
                        }
                        val byLine=(0 until paragraph.lineCount).map{line->
                            val top=kotlin.math.floor(paragraph.getLineTop(line)).toInt().coerceIn(0,expected.height)
                            val end=kotlin.math.ceil(paragraph.getLineBottom(line)).toInt().coerceIn(top,expected.height)
                            buildList{
                                for(y in top until end)for(x in 0 until expected.width)
                                    if(android.graphics.Color.alpha(expected.getPixel(x,y))>=245)add(x to y)
                            }
                        }
                        assertTrue("$stage: every actual label line has strong reference ink",byLine.all{it.size>=20})
                        val points=byLine.flatten()
                        val shift=(-2..2).flatMap{x->(-2..2).map{y->x to y}}.maxByOrNull{(dx,dy)->
                            points.count{(x,y)->captured(x+dx,y+dy)}
                        }!!
                        for((line,area) in byLine.withIndex()){
                            val left=area.minOf{it.first}
                            val span=area.maxOf{it.first}-left+1
                            val thirds=area.groupBy{(x,_)->minOf(2,(x-left)*3/span)}
                            assertEquals(setOf(0,1,2),thirds.keys)
                            for((part,region) in thirds){
                                val matches=region.count{(x,y)->(-1..1).any{dx->(-1..1).any{dy->
                                    captured(x+shift.first+dx,y+shift.second+dy)
                                }}}
                                assertTrue("$stage line $line third $part: actual label ink ${100*matches/region.size}%",100*matches/region.size>=97)
                            }
                        }
                    }finally{expected.recycle();raster.recycle()}
                    val density=context.resources.displayMetrics.density
                    val spinnerSize=20f*density
                    val gap=8f*density
                    val x=if(appLanguage=="de")textPx.left-buttonPx.left-gap-spinnerSize else textPx.right-buttonPx.left+gap
                    val y=(textPx.top+textPx.bottom)/2-buttonPx.top-spinnerSize/2
                    // Positive renderer witness in the reserved leading 20dp box.
                    // Inspect the inset of the real cropped button; idle fill varies
                    // with Material state and must not be used as the held palette.
                    val visibleSpinnerInk=(0 until 3).map {
                        // Capture a non-empty window root, then sample the button's
                        // real positioned reserve. Do not rely on vendor node crop.
                        val root=compose.onRoot()
                        val windowOrigin=root.fetchSemanticsNode().boundsInWindow
                        val windowButton=confirm.fetchSemanticsNode().boundsInWindow
                        val originX=kotlin.math.round(windowButton.left-windowOrigin.left)
                        val originY=kotlin.math.round(windowButton.top-windowOrigin.top)
                        val image=root.captureToImage().asAndroidBitmap()
                        try{
                            val left=kotlin.math.ceil(originX+x+2*density).toInt()
                            val right=kotlin.math.floor(originX+x+spinnerSize-2*density).toInt()
                            val top=kotlin.math.ceil(originY+y+2*density).toInt()
                            val bottom=kotlin.math.floor(originY+y+spinnerSize-2*density).toInt()
                            assertTrue(left>=0&&top>=0&&left<right&&top<bottom&&right<=image.width&&bottom<=image.height)
                            val values=(top until bottom).flatMap{py->(left until right).map{px->image.getPixel(px,py)}}
                            val bg=values.groupingBy{it}.eachCount().maxBy{it.value}.key
                            fun delta(a:Int,b:Int)=listOf(0,8,16).sumOf{shift->kotlin.math.abs(((a shr shift) and 255)-((b shr shift) and 255))}
                            values.count{delta(it,bg)>=24}
                        }finally{image.recycle()}
                    }.max()
                    assertTrue("$stage: spinner ink $visibleSpinnerInk",if(held)visibleSpinnerInk>=6 else visibleSpinnerInk==0)
                    val box=listOf(bounds.left.value,bounds.top.value,buttonWidth.value,buttonHeight.value,
                        textBox.left.value,textBox.top.value,textWidth.value,textHeight.value)
                    busyTrace.put(JSONObject().put("stage",stage).put("atMillis",android.os.SystemClock.elapsedRealtime())
                        .put("box",JSONArray(box)).put("wrapLines",paragraph.lineCount).put("busyNodes",pendingNodes.size)
                        .put("reserveDp",20).put("gapDp",8).put("spinnerInk",visibleSpinnerInk))
                    return BusyGeometry(box,(0 until paragraph.lineCount).map{paragraph.getLineEnd(it)})
                }
                fun unchanged(path:String,before:JSONObject){
                    val actual=read(path)
                    assertTrue(before.getString("id")==actual.getString("id"))
                    assertEquals(before.getString("state"),actual.getString("state"))
                    assertEquals(before.getInt("revision"),actual.getInt("revision"))
                    assertEquals(before.getLong("balanceMinor"),actual.getLong("balanceMinor"))
                    assertEquals(before.getLong("allocatedMinor"),actual.getLong("allocatedMinor"))
                    assertEquals(0,actual.getJSONArray("receiptIds").length())
                }
                if(advancedRetry){
                    val other=checkNotNull(secondInitial)
                    assertTrue(other.getString("id")!=initial.getString("id"))
                    assertEquals(initial.getString("currency"),other.getString("currency"))
                    assertEquals(0,other.getJSONArray("receiptIds").length())
                    click("Mehrere Rechnungen bezahlen")
                    waitForText("Zuordnungsbetrag")
                    click("Weitere Rechnungen desselben Zahlers")
                    val pick=hasClickAction() and hasText("Rechnung auswählen",substring=false)
                    // The production payer-anchored list excludes the first
                    // invoice. Require the exact second seeded number before
                    // touching its single real authorized picker row.
                    val number=hasText(other.getString("invoiceNumber"),substring=true)
                    compose.waitUntil(20_000){compose.onAllNodes(number).fetchSemanticsNodes().isNotEmpty()}
                    if(compose.onAllNodes(pick).fetchSemanticsNodes().size!=1){
                        val search=compose.onNode(hasSetTextAction() and hasText("Name des Zahlers, Schülers oder Rechnungsnummer",substring=false))
                        search.performScrollTo().performTextReplacement(other.getString("invoiceNumber"))
                        awaitFocusedImeHidden()
                        click("Suchen")
                    }
                    compose.waitUntil(20_000){
                        compose.onAllNodes(pick).fetchSemanticsNodes().size==1&&
                            compose.onAllNodes(number).fetchSemanticsNodes().isNotEmpty()
                    }
                    compose.onNode(pick).performScrollTo().assertIsEnabled().performTouchInput{click()}
                    val allocation=hasSetTextAction() and hasText("Zuordnungsbetrag",substring=false)
                    compose.waitUntil(20_000){compose.onAllNodes(allocation).fetchSemanticsNodes().size==2}
                    val values=listOf("7,36","4,98")
                    for((index,draft) in values.withIndex()){
                        val field=compose.onAllNodes(allocation)[index].performScrollTo().assertIsDisplayed()
                        field.performTextReplacement(draft)
                        field.assertTextContains(draft)
                    }
                    awaitFocusedImeHidden()
                    click("Externen Geldeingang bestätigt")
                    click("Vorschau")
                    staged()
                    for(numberText in listOf(initial.getString("invoiceNumber"),other.getString("invoiceNumber"))){
                        compose.onNodeWithText(numberText,substring=true).assertExists()
                    }
                }else{
                    amount.performScrollTo().performTextReplacement("12,34")
                    amount.assertTextContains("12,34")
                }
                // The busy oracle compares the same settled viewport, not the
                // separately tested focused-field/IME dismissal transition.
                // Finish editing via the real existing Done action (which clears
                // focus) before any idle measurement or scroll into view.
                if(busyLocale!=null&&!advancedRetry){
                    amount.performImeAction()
                    amount.assertIsNotFocused()
                }
                awaitFocusedImeHidden()
                val busyBaseline=busyLocale?.let{
                    awaitBusyViewport("idle")
                    captureProfile("$capturePrefix-idle",fullWindow=true)
                    measureBusy("idle",false)
                }
                fun verifyBusy(stage:String,held:Boolean,reference:BusyGeometry?=busyBaseline){
                    reference?.let{before->
                        val actual=measureBusy(stage,held)
                        assertEquals(before.lineEnds,actual.lineEnds)
                        before.coordinates.zip(actual.coordinates).forEachIndexed{index,(base,value)->
                            val stable=kotlin.math.abs(base-value)<=1f
                            if(!stable)android.util.Log.e("MadrastyNativeQA","Native Payment busy actual drift stage=$stage coordinate=$index baselineDp=$base actualDp=$value")
                            assertTrue("$stage coordinate $index drift $base -> $value dp",stable)
                        }
                    }
                }
                assertTrue(marker("armed").createNewFile())
                activate(enabled=true)
                compose.waitUntil(25_000){marker("held").isFile}
                pending()
                if(busyLocale!=null)captureProfile("$capturePrefix-held",fullWindow=true)
                verifyBusy("held",true)
                activate(enabled=false)
                pending()
                // The exact independent host session already verified the
                // unchanged invoice before posting the "held" marker.
                if(busyLocale==null)captureProfile("$capturePrefix-held",fullWindow=true)
                assertTrue(marker("reject").createNewFile())
                val error=label(R.string.generic_error)
                waitForText(error)
                verifyBusy("recovered",false)
                compose.onNodeWithText(error,substring=false).performScrollTo().assertIsDisplayed()
                staged()
                if(advancedRetry)edit.assertIsEnabled()
                confirm.assertIsEnabled()
                success.assertDoesNotExist()
                unchanged(invoicePath,initial)
                secondInitial?.let{unchanged(secondPath,it)}
                captureProfile("$capturePrefix-rejected",fullWindow=true)

                val retryBaseline=busyLocale?.let{
                    // The preceding legacy error check may scroll. Pair the second
                    // hold with the actual new visible viewport before its touch.
                    awaitBusyViewport("retry-idle")
                    measureBusy("retry-idle",false)
                }
                activate(enabled=true)
                compose.waitUntil(25_000){marker("provider-ready").isFile}
                pending()
                verifyBusy("committed-undelivered",true,retryBaseline)
                activate(enabled=false)
                // Host finished the same authoritative invoice GET after
                // upstream 201 and BEFORE posting "provider-ready". Reading
                // through this ViewModel here would wait on the held POST's
                // AuthRepository mutex and starve the API response.
                assertTrue(marker("deliver").createNewFile())
                try{
                    if(advancedRetry)compose.waitUntil(30_000){
                        compose.onAllNodesWithText(successLabel,substring=true).fetchSemanticsNodes().size==1
                    } else waitForText(successLabel)
                }catch(problem:Throwable){
                    runCatching{captureProfile("$capturePrefix-delivery-failed",fullWindow=true)}
                    throw problem
                }
                val committed=read(invoicePath)
                assertEquals(initial.getInt("revision")+1,committed.getInt("revision"))
                assertEquals("partial",committed.getString("state"))
                assertEquals(original-firstMinor,committed.getLong("balanceMinor"))
                assertEquals(initial.getLong("allocatedMinor")+firstMinor,committed.getLong("allocatedMinor"))
                val confirmedReceipts=committed.getJSONArray("receiptIds")
                assertEquals(1,confirmedReceipts.length())
                val storedId=confirmedReceipts.getString(0)
                secondInitial?.let{before->
                    val settled=read(secondPath)
                    assertEquals(before.getInt("revision")+1,settled.getInt("revision"))
                    assertEquals("partial",settled.getString("state"))
                    assertEquals(before.getLong("balanceMinor")-secondMinor,settled.getLong("balanceMinor"))
                    assertEquals(before.getLong("allocatedMinor")+secondMinor,settled.getLong("allocatedMinor"))
                    assertTrue(settled.getJSONArray("receiptIds").length()==1&&settled.getJSONArray("receiptIds").getString(0)==storedId)
                }
                success.performScrollTo().assertIsDisplayed()
                compose.onNodeWithText(error,substring=false).assertDoesNotExist()
                confirm.assertDoesNotExist()
                captureProfile("$capturePrefix-confirmed",fullWindow=true)
                click(openLabel)
                compose.waitUntil(30_000){receiptId.value==storedId}
                val receipt=read("/finance/receipts/$storedId")
                assertEquals("staff",receipt.getString("scope"))
                assertEquals("cash",receipt.getString("method"))
                assertEquals(options.getString("schoolDate"),receipt.getString("receivedDate"))
                assertEquals(initial.getString("currency"),receipt.getString("currency"))
                assertEquals(retryMinor,receipt.getLong("amountMinor"))
                assertEquals(retryMinor,receipt.getLong("appliedMinor"))
                val allocations=receipt.getJSONArray("allocations")
                assertEquals(if(advancedRetry)2 else 1,allocations.length())
                val allocated=(0 until allocations.length()).map(allocations::getJSONObject).associateBy{it.getString("invoiceId")}
                assertTrue(allocated.keys==if(advancedRetry)setOf(invoiceId,secondId) else setOf(invoiceId))
                val firstAllocation=allocated.getValue(invoiceId)
                assertEquals(firstMinor,firstAllocation.getLong("amountMinor"))
                assertEquals(original-firstMinor,firstAllocation.getLong("invoiceBalanceMinor"))
                secondInitial?.let{before->
                    val secondAllocation=allocated.getValue(secondId)
                    assertEquals(secondMinor,secondAllocation.getLong("amountMinor"))
                    assertEquals(before.getLong("balanceMinor")-secondMinor,secondAllocation.getLong("invoiceBalanceMinor"))
                    assertEquals(confirmedReceipts.toString(),read(secondPath).getJSONArray("receiptIds").toString())
                }
                assertEquals(confirmedReceipts.toString(),read(invoicePath).getJSONArray("receiptIds").toString())
                if(busyLocale!=null)context.filesDir.resolve("native-qa-payment-busy-geometry.json").writeText(
                    JSONObject().put("locale",busyLocale).put("scale",context.resources.configuration.fontScale)
                        .put("stages",busyTrace).toString())
                assertTrue(marker("finished").createNewFile())
                signOut()
                return
            }
            if(dirtyPayment){
                assertNull(InstrumentationRegistry.getArguments().getString("pendingExitGate"))
                if(dirtyReview){
                    // Actual advanced path from a clean invoice form. Review
                    // is real local state, not an already submitted receipt.
                    click("Mehrere Rechnungen bezahlen")
                    waitForText("Zuordnungsbetrag")
                    val allocation=compose.onNode(hasSetTextAction() and hasText("Zuordnungsbetrag",substring=false))
                    allocation.performScrollTo().performTextReplacement("20.00")
                    click("Externen Geldeingang bestätigt")
                    click("Vorschau")
                    waitForText("Bestätigen")
                    awaitFocusedImeHidden()
                }else{
                    amount.performScrollTo().performClick()
                    amount.performTextReplacement("12,34")
                    amount.assertTextContains("12,34").assertIsFocused()
                    awaitFocusedImeHidden()
                }
                val back=compose.onNode(hasClickAction() and hasText("Zurück",substring=false))
                fun remainInDraft(){
                    compose.runOnIdle{assertEquals(0,paymentExitCount.value);assertNull(receiptId.value)}
                    waitForText("Ungespeicherte Änderungen verwerfen?")
                }
                back.assertIsDisplayed().performClick()
                captureProfile("finance-de-light-dirty-payment-exit-probe",fullWindow=true)
                remainInDraft()
                compose.onNode(hasClickAction() and hasText("Weiter bearbeiten",substring=false)).assertIsDisplayed().performClick()
                if(dirtyReview){
                    compose.onNode(hasClickAction() and hasText("Bestätigen",substring=false)).assertIsDisplayed().assertIsEnabled()
                    // The row is an isolated raw allocation, separate from the
                    // localized total. Never count substring matches across both.
                    compose.onNodeWithText(de.madrasty.app.ui.isolate("20.00"),substring=false).assertIsDisplayed()
                    compose.onNode(hasClickAction() and hasText("Bearbeitung fortsetzen",substring=false)).assertIsEnabled()
                    awaitFocusedImeHidden()
                }else amount.performScrollTo().assertTextContains("12,34")
                assertEquals(original,read(invoicePath).getLong("balanceMinor"))
                captureProfile("finance-de-light-dirty-payment-kept",fullWindow=true)
                instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
                remainInDraft()
                compose.onNode(hasClickAction() and hasText("Änderungen verwerfen",substring=false)).assertIsDisplayed().performClick()
                compose.waitUntil(20_000){showInvoice.value}
                compose.runOnIdle{assertEquals(1,paymentExitCount.value);assertNull(receiptId.value)}
                val unchanged=read(invoicePath)
                assertEquals(original,unchanged.getLong("balanceMinor"))
                assertEquals(0,unchanged.getJSONArray("receiptIds").length())
                signOut()
                return
            }
            val pristineAmount=amount.fetchSemanticsNode().config[SemanticsProperties.EditableText].text
            amount.performScrollTo().performTextReplacement("0")
            compose.onNode(hasClickAction() and hasText("Zahlung bestätigen",substring=false)).assertIsNotEnabled()
            assertEquals(original,read(invoicePath).getLong("balanceMinor"))
            assertTrue(paymentVariant==null||paymentVariant=="advanced-payment")
            val advanced=paymentVariant=="advanced-payment"
            if(advanced){
                assertEquals("payment",InstrumentationRegistry.getArguments().getString("pendingExitGate"))
                // The invalid zero check above stays; start the distinct
                // advanced pending test from the approved clean caller.
                amount.performScrollTo().performTextReplacement(pristineAmount)
                click("Mehrere Rechnungen bezahlen")
                waitForText("Zuordnungsbetrag")
                val allocation=compose.onNode(hasSetTextAction() and hasText("Zuordnungsbetrag",substring=false))
                allocation.performScrollTo().performTextReplacement("20.00")
                click("Externen Geldeingang bestätigt")
                click("Vorschau")
                click("Bestätigen")
            }else{
                val options=read("/finance/receipt-options")
                assertTrue("Actual cash payment fixture",options.getBoolean("cashEnabled"))
                amount.performScrollTo().performTextReplacement("20.00")
                amount.assertTextContains("20.00")
                amount.performImeAction()
                awaitFocusedImeHidden()
                compose.waitForIdle()
                val confirm=compose.onNode(hasClickAction() and hasText("Zahlung bestätigen",substring=false) and isEnabled())
                confirm.performScrollTo().assertIsDisplayed().assertIsEnabled().performClick()
            }
            try{guardedExit("payment"){
                val back=compose.onNode(hasClickAction() and hasText("Zurück",substring=false))
                back.assertIsDisplayed().performClick()
                // Dispatch the same platform Back key without Espresso's waiting
                // for the previously focused numeric keyboard window.
                instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
                compose.runOnIdle{assertEquals(0,paymentExitCount.value);assertNull(receiptId.value)}
                if(advanced)compose.onNode(hasClickAction() and hasText("Bearbeitung fortsetzen",substring=false)).assertIsNotEnabled()
                // Initial zero receipts and final exactly one are both checked by
                // the authorized read; the proxy proves no POST forwarded yet.
                captureProfile(if(advanced)"finance-de-light-advanced-payment-exit-held" else "finance-de-light-payment-exit-held",fullWindow=true)
            }}catch(failure:Throwable){
                runCatching{captureProfile("finance-de-light-payment-hold-not-reached",fullWindow=true)}
                val pending=compose.onAllNodes(SemanticsMatcher.keyIsDefined(SemanticsProperties.StateDescription)).fetchSemanticsNodes().isNotEmpty()
                val uncertain=compose.onAllNodesWithText(label(R.string.receipt_uncertain_info),substring=false).fetchSemanticsNodes().isNotEmpty()
                val conflict=compose.onAllNodesWithText(label(R.string.conflict),substring=false).fetchSemanticsNodes().isNotEmpty()
                throw AssertionError("Real payment transport hold not reached; pendingSemantics=$pending; uncertain=$uncertain; conflict=$conflict",failure)
            }
            try{
                waitForText(if(advanced)"Beleg öffnen" else "Beleg erfasst")
            }catch(failure:Throwable){
                runCatching{captureProfile("finance-de-light-payment-proof-failure",fullWindow=true)}
                val mismatch=compose.onAllNodesWithText("Der Beleg stimmt nicht mit der Zahlung überein.",substring=true).fetchSemanticsNodes().isNotEmpty()
                val retry=compose.onAllNodesWithText("Die Zahlung wurde gesendet, der Beleg ist aber noch nicht bestätigt.",substring=true).fetchSemanticsNodes().isNotEmpty()
                throw AssertionError("Native payment outcome unavailable; proofMismatch=$mismatch; proofRetry=$retry",failure)
            }
            if(InstrumentationRegistry.getArguments().getString("pendingExitGate")=="payment"){
                compose.onNode(hasClickAction() and hasText("Zurück",substring=false)).assertIsDisplayed().performClick()
                compose.runOnIdle{assertEquals(1,paymentExitCount.value)}
            }
            val after=read(invoicePath)
            assertEquals("partial",after.getString("state"))
            assertEquals(original-payment,after.getLong("balanceMinor"))
            assertEquals(payment,after.getLong("allocatedMinor"))
            assertEquals(1,after.getJSONArray("receiptIds").length())
            val storedId=after.getJSONArray("receiptIds").getString(0)
            click("Beleg öffnen")
            compose.waitUntil(30_000){receiptId.value==storedId}
            val receipt=read("/finance/receipts/$storedId")
            assertEquals("staff",receipt.getString("scope"))
            assertEquals(payment,receipt.getLong("amountMinor"))
            assertEquals(payment,receipt.getLong("appliedMinor"))
            assertEquals(invoiceId,receipt.getJSONArray("allocations").getJSONObject(0).getString("invoiceId"))
            compose.waitUntil(30_000){compose.onAllNodesWithText(receipt.getString("receiptNumber"),substring=true).fetchSemanticsNodes().isNotEmpty()}
            signOut()

            instrumentation.runOnMainSync{showInvoice.value=true;receiptId.value=null;guardianNav.choose(SchoolTab.Children);guardianNav.open(WorkspacePage.FinanceReport())}
            signIn("guardian-ar",Persona.Guardian)
            val summary=read("/finance/reports/summary")
            assertEquals("payer",summary.getString("scope"))
            val totals=summary.getJSONArray("totals").getJSONObject(0)
            assertEquals(9000L,totals.getLong("collectibleMinor"))
            assertEquals(2000L,totals.getLong("appliedMinor"))
            assertEquals(7000L,totals.getLong("outstandingMinor"))
            val secondId=data.getString("secondInvoiceId")
            val secondInvoice=read("/finance/invoices/"+secondId)
            assertEquals(4500L,secondInvoice.getLong("balanceMinor"))
            assertEquals(id("omar"),secondInvoice.getString("studentId"))
            assertEquals(id("ahmed"),initial.getString("studentId"))
            for((child,expected) in listOf(id("ahmed") to listOf(4500L,2000L,2500L),id("omar") to listOf(4500L,0L,4500L))){
                val scoped=read("/finance/reports/summary?studentId="+child).getJSONArray("totals").getJSONObject(0)
                assertEquals(expected,listOf(scoped.getLong("collectibleMinor"),scoped.getLong("appliedMinor"),scoped.getLong("outstandingMinor")))
            }
            compose.waitUntil(30_000){compose.onAllNodesWithTag("finance-outstanding").fetchSemanticsNodes().size==1}
            compose.onNodeWithTag("finance-outstanding").assertTextContains("70,00",substring=true)
            compose.onNodeWithTag("finance-collectible").assertTextContains("90,00",substring=true)
            compose.onNodeWithTag("finance-applied").assertTextContains("20,00",substring=true)
            val partialRow=hasClickAction() and hasText(initial.getString("invoiceNumber"),substring=true)
            val secondRow=hasClickAction() and hasText(read("/finance/invoices/"+data.getString("secondInvoiceId")).getString("invoiceNumber"),substring=true)
            compose.waitUntil(30_000){compose.onAllNodes(partialRow).fetchSemanticsNodes().size==1&&compose.onAllNodes(secondRow).fetchSemanticsNodes().size==1}
            compose.onAllNodesWithTag("payer-invoice-total",useUnmergedTree=true).assertCountEquals(2)
            compose.onAllNodesWithTag("payer-invoice-remainder",useUnmergedTree=true).assertCountEquals(1)
            compose.onNodeWithTag("payer-invoice-remainder",useUnmergedTree=true).assertTextContains("25,00",substring=true)
            compose.onNode(partialRow).assertTextContains("45,00",substring=true)
            compose.onNode(secondRow).assertTextContains("45,00",substring=true)
            captureProfile("guardian-de-light-finance-exact")
            click("Verlauf");waitForText("Keine bezahlten oder stornierten Rechnungen.");compose.onNode(partialRow).assertDoesNotExist();compose.onNode(secondRow).assertDoesNotExist()
            click("Offen");compose.waitUntil(30_000){compose.onAllNodes(partialRow).fetchSemanticsNodes().size==1&&compose.onAllNodes(secondRow).fetchSemanticsNodes().size==1}
            // Select the real second payer child from the optional account-wide filter.
            click("Filter (optional)")
            click("Geltungsbereich")
            val childChoice=hasClickAction() and SemanticsMatcher.keyIsDefined(SemanticsProperties.Selected) and hasText(secondInvoice.getString("studentName"),substring=true)
            compose.waitUntil(30_000){compose.onAllNodes(childChoice).fetchSemanticsNodes().size==1}
            compose.onNode(childChoice).performScrollTo().performClick()
            compose.waitUntil(30_000){
                compose.onAllNodes(hasTestTag("finance-outstanding") and hasText("45,00",substring=true)).fetchSemanticsNodes().size==1 &&
                    compose.onAllNodes(secondRow).fetchSemanticsNodes().size==1 &&
                    compose.onAllNodes(partialRow).fetchSemanticsNodes().isEmpty()
            }
            assertEquals(SchoolTab.Children,guardianNav.activeTab(Persona.Guardian))
            compose.onNode(hasText("Kinder",substring=false) and isSelected()).assertIsDisplayed()
            captureProfile("guardian-de-light-finance-second-child")
            if(compose.onAllNodesWithText("Geltungsbereich",substring=false).fetchSemanticsNodes().isEmpty())click("Filter (optional)")
            click("Geltungsbereich")
            click("Alle meine Kinder")
            compose.waitUntil(30_000){
                compose.onAllNodes(hasTestTag("finance-outstanding") and hasText("70,00",substring=true)).fetchSemanticsNodes().size==1 &&
                    compose.onAllNodes(partialRow).fetchSemanticsNodes().size==1 &&
                    compose.onAllNodes(secondRow).fetchSemanticsNodes().size==1
            }
            compose.onNode(partialRow).performScrollTo().assertIsDisplayed().performClick()
            compose.waitUntil(30_000){guardianNav.page==WorkspacePage.Invoices(id=invoiceId)}
            waitForText("Teilbezahlt")
            compose.onNodeWithText("Teilbezahlt",substring=false).performScrollTo().assertIsDisplayed()
            compose.onNodeWithText("Zahlung bestätigen",substring=false).assertDoesNotExist()
            assertEquals(SchoolTab.Children,guardianNav.activeTab(Persona.Guardian))
            compose.onNode(hasText("Kinder",substring=false) and isSelected()).assertIsDisplayed()
            compose.onNodeWithText("Rechnung als PDF",substring=false).performScrollTo().assertIsDisplayed()
            captureProfile("guardian-de-light-invoice-partial")
            compose.onNodeWithText("Rechnungsinformationen",substring=false).performScrollTo().assertIsDisplayed()
            captureProfile("guardian-de-light-invoice-information")
            val payerInvoice=read(invoicePath)
            assertEquals(original-payment,payerInvoice.getLong("balanceMinor"))
            assertEquals(1,payerInvoice.getJSONArray("receiptIds").length())
            val payerReceiptId=payerInvoice.getJSONArray("receiptIds").getString(0)
            assertNotEquals(storedId,payerReceiptId)
            runBlocking{denied(404){model.schoolRequest("/finance/receipts/$storedId")}}
            click("Beleg öffnen 1")
            compose.waitUntil(30_000){guardianNav.page==WorkspacePage.Receipts(id=payerReceiptId)}
            assertEquals(SchoolTab.Children,guardianNav.activeTab(Persona.Guardian))
            compose.onNode(hasText("Kinder",substring=false) and isSelected()).assertIsDisplayed()
            val payerReceipt=read("/finance/receipts/$payerReceiptId")
            assertEquals("payer",payerReceipt.getString("scope"))
            assertEquals(payment,payerReceipt.getLong("appliedMinor"))
            assertFalse(payerReceipt.has("externalReceiptRef"))
            assertFalse(payerReceipt.has("history"))
            assertEquals(payerReceiptId,payerReceipt.getString("id"))
            assertEquals(invoiceId,payerReceipt.getJSONArray("allocations").getJSONObject(0).getString("invoiceId"))
            assertEquals(payment,payerReceipt.getJSONArray("allocations").getJSONObject(0).getLong("amountMinor"))
            compose.waitUntil(30_000){compose.onAllNodesWithText(payerReceipt.getString("receiptNumber"),substring=true).fetchSemanticsNodes().isNotEmpty()}
            captureProfile("guardian-de-light-receipt")
            signOut()

            // The unrelated guardian receives neither document, even with IDs.
            instrumentation.runOnMainSync{receiptId.value=null;showInvoice.value=false}
            for(principal in listOf("guardian-other","guardian-de")){
                signIn(principal,Persona.Guardian)
                runBlocking{
                    denied(404){model.schoolRequest(invoicePath)}
                    denied(404){model.schoolRequest("/finance/invoices/$secondId")}
                    denied(404){model.schoolRequest("/finance/receipts/$storedId")}
                    denied(404){model.schoolRequest("/finance/receipts/$payerReceiptId")}
                }
                signOut()
            }
        }catch(failure:Throwable){
            // Preserve the original failure location even if Activity teardown
            // later encounters a Compose runtime exception. No fixture values.
            android.util.Log.e("MadrastyNativeQA", "nativeFinancePaymentPersistsAndPayerReadsReceipt: "+failure.javaClass.name+" at "+failure.stackTrace.take(8).joinToString(" | "))
            throw failure
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            // Let the signed-out composition finish before cancelling its model.
            compose.waitForIdle()
            instrumentation.runOnMainSync{store.clear()}
        }
    }


    @Test fun nativeCalendarDraftExitAndPublicationPersistAcrossRoles(){
        val args=InstrumentationRegistry.getArguments()
        val publicationPending=args.getString("editorVariant")=="publication-pending"
        val publicationRetry=args.getString("editorVariant")=="publication-retry"
        fun retryMarker(stage:String)=context.filesDir.resolve("native-qa-publication-retry-"+stage)
        if(publicationRetry){
            assertEquals("private-file",args.getString("fixtureMode"))
            assertEquals("publication-retry",args.getString("publicationRetryGate"))
            for(stage in listOf("armed","held","reject","finished"))assertFalse(retryMarker(stage).exists())
        }
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        val classroom=fixture.getJSONObject("attendance").getString("classId")
        val title="Native QA Elternabend "+classroom.take(8)
        val discarded="Native QA unsaved "+classroom.take(8)
        val message="Synthetische Veranstaltung für die berechtigte Klasse."
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun signIn(principal:String,persona:Persona){
            instrumentation.runOnMainSync{model.signIn(email(principal),password)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure);assertEquals(persona,model.session?.actor?.persona)
        }
        fun signOut(){
            instrumentation.runOnMainSync{model.signOut(false)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure);assertNull(model.session)
        }
        fun read(path:String)=runBlocking{JSONObject(model.schoolRequest(path)).getJSONObject("data")}
        fun rows(path:String)=runBlocking{array(model.schoolRequest(path))}.let{value->(0 until value.length()).map(value::getJSONObject)}
        fun click(label:String,dialog:Boolean=false,touch:Boolean=false){
            val target=hasClickAction() and hasText(label,substring=false) and isEnabled()
            val selector=if(dialog)target and hasAnyAncestor(isDialog()) else target
            compose.waitUntil(30_000){compose.onAllNodes(selector).fetchSemanticsNodes().size==1}
            val node=compose.onNode(selector)
            if(!dialog)node.performScrollTo()
            node.assertIsDisplayed().assertIsEnabled()
            if(touch)node.performTouchInput{click()} else node.performClick()
        }
        fun field(label:String)=compose.onNode(hasSetTextAction() and hasText(label,substring=false))
        fun enterField(label:String,value:String){
            val target=hasSetTextAction() and hasText(label,substring=false) and isEnabled()
            compose.waitUntil(30_000){compose.onAllNodes(target).fetchSemanticsNodes().size==1}
            val editor=compose.onNode(target).performScrollTo().assertIsDisplayed().assertIsEnabled()
            // Focus the actual input by touch, not a semantics-only edit which
            // can leave the Android keyboard owning focus without an editor.
            editor.performTouchInput{click()};editor.assertIsFocused()
            editor.performTextReplacement(value);editor.assertTextContains(value,substring=false)
        }
        // Test-only bounded diagnostics: no fixture text, account, token or window dump.
        // Read actual app-window/IME metadata; never change focus or dispatch an extra Back.
        fun calendarBackDiagnostic(stage:String){
            var windowState="unavailable"
            instrumentation.runOnMainSync{
                val ime=android.view.WindowInsets.Type.ime()
                val own=android.view.inspector.WindowInspector.getGlobalWindowViews().filter{
                    it.context.packageName==context.packageName&&it.isAttachedToWindow&&it.isShown&&it.windowToken!=null
                }
                val focused=own.filter{it.hasWindowFocus()}
                val owner=focused.singleOrNull()
                val manager=owner?.context?.getSystemService(android.view.inputmethod.InputMethodManager::class.java)
                windowState="own="+own.size+"; focused="+focused.size+
                    "; imeVisible="+owner?.rootWindowInsets?.isVisible(ime)+
                    "; imeBottom="+owner?.rootWindowInsets?.getInsets(ime)?.bottom+
                    "; rootId="+owner?.let{System.identityHashCode(it)}+
                    "; focusClass="+owner?.findFocus()?.javaClass?.simpleName+
                    "; inputActive="+manager?.isActive+
                    "; acceptingText="+manager?.isAcceptingText
            }
            // Shell output can contain private fixture details: extract fixed booleans
            // only in the isolated emulator, and never print or retain raw output.
            val input=runCatching{
                android.os.ParcelFileDescriptor.AutoCloseInputStream(
                    instrumentation.uiAutomation.executeShellCommand("dumpsys input_method")
                ).bufferedReader().use{reader->
                    val state=reader.readText()
                    fun flag(name:String)=Regex("\\b"+name+"=(true|false)\\b").find(state)?.groupValues?.get(1)?:"unknown"
                    "inputShown="+flag("mInputShown")+"; showRequested="+flag("mShowRequested")
                }
            }.getOrDefault("inputMethodState=unavailable")
            android.util.Log.e("MadrastyNativeQA","Calendar Back diagnostic "+stage+"; "+windowState+"; "+input)
        }
        var phase="initial composition"
        try{
            compose.setContent {
                InterfaceLanguageProvider("de",{}) {
                    SchoolTheme(darkMode=false) {
                        Surface {
                            if(model.session!=null)SchoolPublicationScreen(model,PublicationSection.Events,null,{})
                        }
                    }
                }
            }
            phase="admin authentication and calendar feed"
            signIn("admin",Persona.Admin)
            val options=read("/school/publishing-options")
            val choices=options.getJSONArray("classes")
            assertTrue((0 until choices.length()).map(choices::getJSONObject).any{it.getString("id")==classroom&&it.getBoolean("canWrite")})
            val day=options.getString("schoolDate")
            val month=day.take(7)
            val managed="/events?view=managed&month=$month&classId=$classroom&limit=100"
            fun matches(value:JSONObject,label:String)=value.getJSONObject("copy").optJSONObject("de")?.optString("title")==label
            if(!publicationPending&&!publicationRetry){
                phase="create local unsaved event"
                click("+ Neue Veranstaltung")
                waitForText("Titel")
                compose.onAllNodes(hasText("Zurück",substring=false) and hasClickAction()).assertCountEquals(1)
                enterField("Titel",discarded)
                try{awaitFocusedImeHidden(stableMillis=350)}catch(failure:AssertionError){
                    runCatching{captureProfile("calendar-draft-ime-failure",fullWindow=true)}
                    throw failure
                }
                click("Zurück")
                waitForText("Ungespeicherte Änderungen verwerfen?")
                click("Weiter bearbeiten",dialog=true)
                field("Titel").assertTextContains(discarded)
                // The actual Android Back must exercise the same live draft guard.
                // Ensure the modal is gone and the currently focused window has
                // completed IME dismissal. Do not retain the pre-dialog root.
                compose.waitUntil(30_000){compose.onAllNodes(isDialog()).fetchSemanticsNodes().isEmpty()}
                phase="wait for focused window and IME"
                awaitFocusedImeHidden()
                // Touch mode need not give the Back button keyboard focus,
                // but the original text editor must no longer own text input.
                phase="check draft released text input after modal close"
                field("Titel").assertIsNotFocused()
                compose.onNode(hasClickAction() and hasText("Zurück",substring=false)).assertIsDisplayed()
                phase="system Back draft guard"
                // The insets can briefly report hidden while the keyboard window
                // is still being restored. Require a settled owner after layout.
                awaitFocusedImeHidden(stableMillis=350)
                assertFalse(focusedImeVisible())
                calendarBackDiagnostic("before-key")
                runCatching{captureProfile("calendar-system-back-before",fullWindow=true)}
                // Recheck the same real window after capturing evidence. Inject exactly
                // one actual Android Back, never the dispatcher or toolbar substitute.
                awaitFocusedImeHidden(stableMillis=350)
                assertFalse(focusedImeVisible())
                instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
                calendarBackDiagnostic("after-key")
                try{waitForText("Ungespeicherte Änderungen verwerfen?")}
                catch(failure:ComposeTimeoutException){
                    val fieldRetained=compose.onAllNodes(hasSetTextAction() and hasText("Titel",substring=false)).fetchSemanticsNodes().isNotEmpty()
                    val callerRetained=compose.onAllNodes(hasClickAction() and hasText("+ Neue Veranstaltung",substring=false)).fetchSemanticsNodes().isNotEmpty()
                    val dialogPresent=compose.onAllNodes(isDialog()).fetchSemanticsNodes().isNotEmpty()
                    // Fixed synthetic-fixture booleans only. Preserve the failing
                    // phase even if the CI deadline interrupts artifact upload.
                    calendarBackDiagnostic("timeout")
                    android.util.Log.e("MadrastyNativeQA","Calendar Back state: editorRetained=$fieldRetained; callerRetained=$callerRetained; dialogPresent=$dialogPresent")
                    runCatching{captureProfile("calendar-system-back-draft-failure",fullWindow=true)}
                    throw AssertionError("Calendar system Back did not show draft guard; editorRetained=$fieldRetained",failure)
                }
                click("Änderungen verwerfen",dialog=true)
                waitForText("+ Neue Veranstaltung")
                assertFalse(rows(managed).any{matches(it,discarded)})
                compose.onNodeWithText("Ungespeicherte Änderungen verwerfen?").assertDoesNotExist()
            }
            click("+ Neue Veranstaltung")
            waitForText("Titel")
            phase="class selection and direct publication"
            val classChoice=hasClickAction() and hasText("Klasse A",substring=true)
            compose.waitUntil(30_000){compose.onAllNodes(classChoice).fetchSemanticsNodes().size==1}
            compose.onNode(classChoice).performScrollTo().assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
            compose.onNode(classChoice).assertIsSelected()
            phase="publication title entry"
            enterField("Titel",title)
            awaitFocusedImeHidden(stableMillis=350)
            phase="publication body entry"
            enterField("Text der Mitteilung",message)
            awaitFocusedImeHidden(stableMillis=350)
            field("Titel").assertTextContains(title,substring=false)
            field("Text der Mitteilung").assertTextContains(message,substring=false)
            phase="exact publication preview"
            click("Vorschau",touch=true)
            // Prove the actual immutable preview replaced the editor before
            // looking for its publish action; do not mistake a validation
            // error or lost input for a missing button.
            val previewHeading=hasText("Vorschau",substring=false) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)
            compose.waitUntil(30_000){compose.onAllNodes(previewHeading).fetchSemanticsNodes().size==1}
            compose.onNode(previewHeading).performScrollTo().assertIsDisplayed()
            compose.onNodeWithText(de.madrasty.app.ui.isolate(title),substring=false).performScrollTo().assertIsDisplayed()
            compose.onNodeWithText(de.madrasty.app.ui.isolate(message),substring=false).performScrollTo().assertIsDisplayed()
            compose.onNodeWithText("Klasse A",substring=false).performScrollTo().assertIsDisplayed()
            field("Titel").assertDoesNotExist()
            field("Text der Mitteilung").assertDoesNotExist()
            awaitFocusedImeHidden(stableMillis=350)
            phase="one exact publication action"
            val exactPublish=hasClickAction() and hasText("Veröffentlichen",substring=false) and isEnabled()
            compose.waitUntil(30_000){compose.onAllNodes(exactPublish).fetchSemanticsNodes().size==1}
            compose.onNode(exactPublish).performScrollTo().assertIsDisplayed().assertIsEnabled()
            captureProfile("calendar-direct-publication-preview-action",fullWindow=true)
            compose.onNode(exactPublish).assertIsDisplayed().assertIsEnabled()
            assertFalse(rows(managed).any{matches(it,title)})
            compose.onNodeWithText("Speichern",substring=false).assertDoesNotExist()
            compose.onNodeWithText("Entwurf",substring=false).assertDoesNotExist()
            if(publicationPending){
                val actor=requireNotNull(model.session).actor
                awaitFocusedImeHidden()
                click("Veröffentlichen",touch=true)
                assertEquals("publication",InstrumentationRegistry.getArguments().getString("pendingExitGate"))
                guardedExit("publication"){
                    val publish=compose.onNodeWithText("Veröffentlichen",substring=false)
                    val back=compose.onNode(hasClickAction() and hasText("Zurück",substring=false))
                    fun retained(){
                        publish.assertIsNotEnabled()
                        compose.onNodeWithText(title,substring=true).assertExists()
                        compose.onNodeWithText("Ungespeicherte Änderungen verwerfen?").assertDoesNotExist()
                        compose.onNodeWithText("+ Neue Veranstaltung",substring=false).assertDoesNotExist()
                        compose.onNodeWithText("Veröffentlicht.",substring=false).assertDoesNotExist()
                        assertEquals(actor,model.session?.actor)
                        assertFalse(rows(managed).any{matches(it,title)})
                    }
                    retained()
                    back.assertIsDisplayed()
                    if(back.fetchSemanticsNode().config.contains(SemanticsActions.OnClick)
                        && !back.fetchSemanticsNode().config.contains(SemanticsProperties.Disabled))
                        back.performTouchInput{click()}
                    retained()
                    instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
                    retained()
                    captureProfile("admin-de-light-calendar-create-held",fullWindow=true)
                }
            }else if(publicationRetry){
                phase="real Calendar direct publication held then rejected"
                val actor=requireNotNull(model.session).actor
                assertEquals(classroom,java.util.UUID.fromString(classroom).toString())
                retryMarker("armed").writeText(classroom)
                awaitFocusedImeHidden()
                click("Veröffentlichen",touch=true)
                compose.waitUntil(25_000){retryMarker("held").isFile}
                val publish=compose.onNode(hasClickAction() and hasText("Veröffentlichen",substring=false))
                fun stillUnpublished(){
                    assertFalse(rows(managed).any{matches(it,title)})
                    compose.onNodeWithText("Veröffentlicht.",substring=false).assertDoesNotExist()
                    compose.onNodeWithText("Entwurf",substring=false).assertDoesNotExist()
                    compose.onNodeWithText(title,substring=true).assertExists()
                    compose.runOnIdle{assertEquals(actor,model.session?.actor)}
                }
                assertFalse(retryMarker("reject").exists())
                publish.assertIsDisplayed().assertIsNotEnabled().performTouchInput{click()}
                stillUnpublished()
                captureProfile("admin-de-calendar-publish-held",fullWindow=true)
                assertTrue(retryMarker("reject").createNewFile())
                val rejected="Die Bestätigung fehlt. Wiederhole denselben Vorgang ohne einen weiteren Beitrag."
                waitForText(rejected)
                compose.onNodeWithText(rejected,substring=false).performScrollTo().assertIsDisplayed()
                stillUnpublished()
                captureProfile("admin-de-calendar-publish-rejected",fullWindow=true)
                phase="real Calendar direct publication retry"
                click("Veröffentlichung erneut bestätigen",touch=true)
            }else click("Veröffentlichen",touch=true)
            phase="verify one authoritative direct event"
            waitForText("Veröffentlicht.")
            waitForText("+ Neue Veranstaltung")
            val published=rows(managed).single{matches(it,title)}
            val eventId=published.getString("id")
            assertEquals("published",published.getString("state"))
            assertTrue(published.getString("publishedAt").isNotBlank())
            assertEquals(classroom,published.getJSONObject("audience").getString("classId"))
            assertEquals(day,published.getJSONObject("timing").getJSONObject("start").getString("date"))
            assertEquals(message,published.getJSONObject("copy").getJSONObject("de").getString("body"))
            assertEquals(published.getInt("revision"),read("/events/$eventId").getInt("revision"))
            compose.onNodeWithText("Ungespeicherte Änderungen verwerfen?").assertDoesNotExist()
            if(publicationPending){
                captureProfile("admin-de-light-calendar-draft-returned",fullWindow=true)
                return
            }
            if(publicationRetry){
                compose.onNodeWithText("Veröffentlicht.",substring=false).performScrollTo().assertIsDisplayed()
                compose.onNode(hasClickAction() and hasText("Veröffentlichen",substring=false)).assertDoesNotExist()
                compose.onNodeWithText("Die Bestätigung fehlt. Wiederhole denselben Vorgang ohne einen weiteren Beitrag.",substring=false).assertDoesNotExist()
                captureProfile("admin-de-calendar-publish-retried",fullWindow=true)
            }
            signOut()

            phase="authorized teacher compact calendar read-only"
            signIn("teacher",Persona.Teacher)
            val teacherEvent=read("/events/$eventId")
            assertEquals("published",teacherEvent.getString("state"))
            assertFalse(teacherEvent.getBoolean("canEdit"))
            assertEquals(published.getInt("revision"),teacherEvent.getInt("revision"))
            // Select the actual signed event day, then inspect the day agenda rather than a timetable.
            click("Heute")
            val teacherRow=hasText(title,substring=true) and hasClickAction()
            compose.waitUntil(30_000){compose.onAllNodes(teacherRow).fetchSemanticsNodes().size==1}
            compose.onNode(teacherRow).performScrollTo().assertIsDisplayed()
            for(label in listOf("+ Neue Veranstaltung","Beiträge verwalten","Veröffentlichte Beiträge","Alle Klassen","Entwurf"))
                compose.onNodeWithText(label,substring=false).assertDoesNotExist()
            compose.onNode(teacherRow).performClick()
            waitForText(de.madrasty.app.ui.isolate(message))
            compose.onNodeWithText(de.madrasty.app.ui.isolate(message),substring=false).performScrollTo().assertIsDisplayed()
            compose.onNodeWithText("Bearbeiten",substring=false).assertDoesNotExist()
            compose.onNodeWithText("Veröffentlicht",substring=false).assertDoesNotExist()
            captureProfile("teacher-de-calendar-read-only",fullWindow=true)
            assertEquals(published.getInt("revision"),read("/events/$eventId").getInt("revision"))
            signOut()

            phase="authorized guardian visibility"
            signIn("guardian-de",Persona.Guardian)
            val actual=read("/events/$eventId")
            assertEquals("published",actual.getString("state"))
            assertFalse(actual.getBoolean("canEdit"))
            assertTrue(rows("/events?view=feed&month=$month&classId=$classroom&limit=100").any{it.getString("id")==eventId})
            compose.waitUntil(30_000){compose.onAllNodesWithText(title,substring=true).fetchSemanticsNodes().isNotEmpty()}
            compose.onNodeWithText(title,substring=true).performScrollTo().assertIsDisplayed()
            compose.onNodeWithText("+ Neue Veranstaltung",substring=false).assertDoesNotExist()
            signOut()
            phase="unrelated guardian denial"
            signIn("guardian-other",Persona.Guardian)
            runBlocking{denied(404){model.schoolRequest("/events/$eventId")}}
            signOut()
            if(publicationRetry)assertTrue(retryMarker("finished").createNewFile())
        }catch(failure:Throwable){
            // Fixed stage and source locations only; do not dump fixture/UI data.
            android.util.Log.e("MadrastyNativeQA","Calendar phase: "+phase+"; "+failure.javaClass.name+" at "+failure.stackTrace.take(8).joinToString(" | "))
            throw failure
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }


    @Test fun nativeContactTextRetryAndReactionUsesOneClientId(){
        val args=InstrumentationRegistry.getArguments()
        assertEquals("private-file",args.getString("fixtureMode"))
        assertEquals("contact-text-retry",args.getString("contactTextRetryGate"))
        val stages=listOf("armed","held","held-frame","reject","rejected-frame","retry-held","submit","reaction-target","finished")
        fun marker(stage:String)=context.filesDir.resolve("native-qa-text-retry-"+stage)
        for(stage in stages)assertFalse(marker(stage).exists())
        val chat=fixture.getJSONObject("chat")
        val thread=chat.getString("thread")
        val greeting=chat.getString("greeting")
        val text="Synthetische Nachricht für die Wiederholung im Android-Test."
        val messages="/threads/$thread/messages?limit=30"
        val nav=SchoolNavigation()
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun list():List<JSONObject>{
            val rows=runBlocking(Dispatchers.Main.immediate){array(model.schoolRequest(messages))}
            return (0 until rows.length()).map(rows::getJSONObject)
        }
        fun tap(match:SemanticsMatcher,scroll:Boolean=false){
            compose.waitUntil(25_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
            val control=compose.onNode(match)
            if(scroll)control.performScrollTo()
            control.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
        }
        try{
            compose.setContent {
                InterfaceLanguageProvider("de",{}) {
                    SchoolTheme(darkMode=false) {
                        Surface {
                            model.session?.takeIf{it.actor.persona==Persona.Guardian}?.let{SchoolWorkspace(model,it,nav)}
                        }
                    }
                }
            }
            instrumentation.runOnMainSync{model.signIn(email("guardian-ar"),password)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure)
            val actor=requireNotNull(model.session).actor
            assertEquals(Persona.Guardian,actor.persona)
            tap(hasClickAction() and hasText("Kontakt",substring=false))
            tap(hasClickAction() and hasText(greeting,substring=true))
            compose.waitUntil(25_000){nav.page==WorkspacePage.Thread(thread)}
            val initial=list()
            val prior=initial.single{it.optString("body")==greeting}
            assertTrue(initial.none{it.optString("body")==text})
            val input=compose.onNodeWithTag("chat-input")
            val send=compose.onNodeWithTag("chat-send-action")
            val pendingLabel=compose.onNodeWithText("Wird gesendet",substring=false)
            val failureLabel=compose.onNodeWithText("Nachricht konnte nicht gesendet werden. Der Entwurf ist hier verfügbar.",substring=false)
            val live=runBlocking(Dispatchers.Main.immediate){
                JSONObject(model.schoolRequest("/threads/$thread")).getJSONObject("data")
            }
            assertEquals(thread,live.getString("id"))
            assertTrue("The synthetic actor must have real reply authority",live.getBoolean("canReply"))
            val renderedGreeting=hasAnyAncestor(hasTestTag("chat-timeline-viewport")) and hasText(greeting,substring=true)
            val editable=hasTestTag("chat-input") and hasSetTextAction() and isEnabled()
            var inputPhase="wait-live-renderer"
            try{
                compose.waitUntil(25_000){
                    compose.onAllNodes(renderedGreeting).fetchSemanticsNodes().size==1&&
                        compose.onAllNodes(editable).fetchSemanticsNodes().size==1&&compose.onNode(editable).isDisplayed()
                }
                compose.onNode(renderedGreeting).assertIsDisplayed()
                inputPhase="enter-text"
                val emptyDraft=input.assertIsDisplayed().assertIsEnabled().fetchSemanticsNode().config[SemanticsProperties.EditableText]
                assertTrue("Retry starts with a blank composer",emptyDraft.text.isEmpty())
                input.performTextInput(text)
                input.assertTextContains(text)
                compose.runOnIdle{assertEquals(text,nav.chatDrafts.read(thread)?.body)}
                inputPhase="focused-ime-hidden"
                awaitFocusedImeHidden()
            }catch(problem:Throwable){
                val diagnostic=runCatching{
                    val messages=compose.onAllNodes(renderedGreeting).fetchSemanticsNodes().size
                    val editors=compose.onAllNodes(editable).fetchSemanticsNodes().size
                    val visible=editors==1&&compose.onNode(editable).isDisplayed()
                    "greeting="+messages+" editors="+editors+" visible="+(if(visible)1 else 0)
                }.getOrDefault("bounded-observation-unavailable")
                android.util.Log.e("MadrastyNativeQA","Contact text input failed phase=$inputPhase $diagnostic")
                throw problem
            }
            assertTrue(marker("armed").createNewFile())
            send.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
            compose.waitUntil(25_000){marker("held").isFile}
            val client=requireNotNull(compose.runOnIdle{nav.chatDrafts.read(thread)?.requestId})
            assertEquals(client,java.util.UUID.fromString(client).toString())
            fun stillPending(){
                pendingLabel.assertIsDisplayed()
                failureLabel.assertDoesNotExist()
                input.assertTextContains(text).assertIsNotEnabled()
                send.assertIsDisplayed().assertIsNotEnabled()
                compose.runOnIdle {
                    assertEquals(WorkspacePage.Thread(thread),nav.page)
                    assertEquals(actor,model.session?.actor)
                    assertEquals(client,nav.chatDrafts.read(thread)?.requestId)
                }
            }
            stillPending()
            send.performTouchInput{click()}
            // The host checks real unchanged provider rows in a separate
            // signed Guardian session before "held". A request via this
            // IdentityViewModel would block behind its held POST mutex.
            stillPending()
            assertFalse(marker("reject").exists())
            captureProfile("guardian-de-contact-text-retry-held",fullWindow=true)
            stillPending()
            assertTrue(marker("held-frame").createNewFile())
            assertTrue(marker("reject").createNewFile())
            waitForText("Nachricht konnte nicht gesendet werden. Der Entwurf ist hier verfügbar.")
            failureLabel.assertIsDisplayed()
            pendingLabel.assertDoesNotExist()
            input.assertTextContains(text).assertIsEnabled()
            val retry=hasClickAction() and hasContentDescription("Erneut senden",substring=false)
            compose.onNode(retry).assertIsDisplayed().assertIsEnabled()
            compose.runOnIdle {
                assertEquals(client,nav.chatDrafts.read(thread)?.requestId)
                assertEquals(client,nav.chatDrafts.read(thread)?.retry?.id)
            }
            assertTrue(list().none{it.optString("body")==text||it.optString("clientMessageId")==client})
            failureLabel.assertIsDisplayed()
            pendingLabel.assertDoesNotExist()
            captureProfile("guardian-de-contact-text-retry-rejected",fullWindow=true)
            failureLabel.assertIsDisplayed()
            pendingLabel.assertDoesNotExist()
            assertTrue(marker("rejected-frame").createNewFile())

            tap(retry)
            compose.waitUntil(25_000){marker("retry-held").isFile}
            stillPending()
            assertTrue(marker("submit").createNewFile())
            compose.waitUntil(25_000){compose.onAllNodesWithText("Wird gesendet",substring=false).fetchSemanticsNodes().isEmpty()}
            failureLabel.assertDoesNotExist()
            compose.runOnIdle{assertNull(nav.chatDrafts.read(thread))}
            val sent=list().single{it.optString("body")==text}
            assertTrue(sent.getBoolean("own"))
            assertEquals(client,sent.getString("clientMessageId"))
            assertEquals(0,sent.getJSONArray("attachments").length())
            val messageId=sent.getString("id")
            assertEquals(messageId,java.util.UUID.fromString(messageId).toString())
            val bubble=hasTestTag("chat-bubble-"+messageId)
            val timestamp=hasTestTag("chat-message-timestamp-actions") and hasAnyAncestor(bubble)
            val sentStatus=(hasContentDescription("Gesendet",substring=false) or hasContentDescription("Zugestellt",substring=false)) and hasAnyAncestor(bubble)
            compose.waitUntil(25_000){compose.onAllNodes(sentStatus,useUnmergedTree=true).fetchSemanticsNodes().size==1}
            compose.onNode(hasContentDescription("Gelesen",substring=false) and hasAnyAncestor(bubble),useUnmergedTree=true).assertDoesNotExist()
            marker("reaction-target").writeText(messageId)
            tap(timestamp)
            tap(hasClickAction() and hasText("Reaktionen",substring=false))
            tap(hasClickAction() and hasText("👍",substring=false))
            val reacted=hasText("👍 1",substring=false) and hasAnyAncestor(bubble)
            compose.waitUntil(25_000){compose.onAllNodes(reacted).fetchSemanticsNodes().size==1}
            compose.onNode(reacted).assertIsDisplayed().assertIsSelected()
            val final=list()
            assertEquals(initial.size+1,final.size)
            assertEquals(prior.getJSONArray("reactions").toString(),final.single{it.getString("id")==prior.getString("id")}.getJSONArray("reactions").toString())
            val reactions=final.single{it.getString("id")==messageId&&it.getString("clientMessageId")==client}.getJSONArray("reactions")
            assertEquals(1,reactions.length())
            reactions.getJSONObject(0).let{reaction->
                assertEquals("👍",reaction.getString("emoji"))
                assertEquals(1,reaction.getInt("count"))
                assertTrue(reaction.getBoolean("mine"))
            }
            captureProfile("guardian-de-contact-text-retry-reacted",fullWindow=true)
            assertTrue(marker("finished").createNewFile())
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun nativeW30UploadAndSendRetryRecipientPlayback(){
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        val chat=fixture.getJSONObject("chat")
        val thread=chat.getString("thread")
        val greeting=chat.getString("greeting")
        val root="/threads/$thread"
        val navigation=mutableStateOf(SchoolNavigation())
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun signIn(principal:String,persona:Persona){
            instrumentation.runOnMainSync{model.signIn(email(principal),password)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure);assertEquals(persona,model.session?.actor?.persona)
        }
        fun signOut(){
            instrumentation.runOnMainSync{model.signOut(false)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure);assertNull(model.session)
            compose.runOnIdle{navigation.value=SchoolNavigation()}
        }
        fun rows(path:String)=runBlocking(Dispatchers.Main.immediate){array(model.schoolRequest(path))}.let{value->(0 until value.length()).map(value::getJSONObject)}
        fun read(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).getJSONObject("data")}
        fun textNode(label:String,substring:Boolean=false):SemanticsNodeInteraction{
            val matcher=hasClickAction() and hasText(label,substring=substring) and isEnabled()
            compose.waitUntil(30_000){compose.onAllNodes(matcher).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher)
        }
        fun clickText(label:String,substring:Boolean=false){
            val node=textNode(label,substring)
            if(!node.isDisplayed())node.performScrollTo()
            node.assertIsDisplayed().assertIsEnabled().performClick()
        }
        fun clickIcon(label:String){
            val matcher=hasContentDescription(label,substring=false) and hasClickAction() and isEnabled()
            compose.waitUntil(30_000){compose.onAllNodes(matcher).fetchSemanticsNodes().size==1}
            compose.onNode(matcher).assertIsDisplayed().performClick()
        }
        fun waitVoice(){
            compose.waitUntil(30_000){compose.onAllNodesWithTag("chat-voice-action").fetchSemanticsNodes().size==1}
            compose.onNodeWithTag("chat-voice-action").assertIsDisplayed().assertIsEnabled()
        }
        fun elapsed(){
            val timer=hasText("Aufnahme läuft",substring=true) and
                (hasText("0:01",substring=true) or hasText("0:02",substring=true) or hasText("0:03",substring=true) or hasText("0:04",substring=true))
            compose.waitUntil(20_000){compose.onAllNodes(timer).fetchSemanticsNodes().isNotEmpty()}
        }
        fun openContact(preview:String){
            clickText("Kontakt")
            clickText(preview,true)
            compose.waitUntil(30_000){navigation.value.page==WorkspacePage.Thread(thread)}
        }
        try{
            compose.setContent {
                InterfaceLanguageProvider("de",{}) {
                    SchoolTheme(darkMode=true) {
                        Surface { model.session?.let{SchoolWorkspace(model,it,navigation.value)} }
                    }
                }
            }
            signIn("guardian-ar",Persona.Guardian)
            openContact(greeting)
            waitVoice()
            val before=rows(root+"/messages?mediaOnly=true&limit=100").map{it.getString("id")}.toSet()
            instrumentation.uiAutomation.grantRuntimePermission(context.packageName,android.Manifest.permission.RECORD_AUDIO)
            compose.onNodeWithTag("chat-voice-action").performClick()
            elapsed()
            clickIcon("Senden")
            waitForText("Der Anhang konnte nicht hochgeladen werden. Du kannst es erneut versuchen.")
            assertEquals(before,rows(root+"/messages?mediaOnly=true&limit=100").map{it.getString("id")}.toSet())
            captureProfile("guardian-de-w30-voice-upload-failed")
            clickText("Erneut versuchen")
            waitForText("Nachricht konnte nicht gesendet werden. Der Entwurf ist hier verfügbar.")
            waitForText("Anhang ist sendebereit")
            assertEquals(before,rows(root+"/messages?mediaOnly=true&limit=100").map{it.getString("id")}.toSet())
            captureProfile("guardian-de-w30-voice-send-failed")
            // The ready voice draft occupies the scrollable 200dp composer.
            // Reveal the exact actual retry control, then tap it only when visible.
            val retryMatcher=hasTestTag("chat-send-action") and
                hasContentDescription("Erneut senden",substring=false) and hasClickAction() and isEnabled()
            compose.waitUntil(30_000){compose.onAllNodes(retryMatcher).fetchSemanticsNodes().size==1}
            val retry=compose.onNode(retryMatcher)
            if(!retry.isDisplayed())retry.performScrollTo()
            retry.assertIsDisplayed().assertIsEnabled()
            captureProfile("guardian-de-w30-voice-retry-visible")
            retry.performClick()
            waitVoice()
            val delivered=rows(root+"/messages?mediaOnly=true&limit=100").filter{it.getString("id") !in before}
            assertEquals(1,delivered.size)
            val message=delivered.single()
            assertTrue(message.getBoolean("own"))
            val attachments=message.getJSONArray("attachments")
            assertEquals(1,attachments.length())
            val media=attachments.getJSONObject(0)
            assertEquals("voice",media.getString("kind"))
            assertEquals("audio/wav",media.getString("contentType"))
            assertTrue(media.getInt("durationMs")>0)
            assertTrue(media.getInt("bytes")>44)
            captureProfile("guardian-de-w30-voice-sent")
            signOut()
            signIn("teacher",Persona.Teacher)
            val voice=rows(root+"/messages?limit=30").single{it.getString("id")==message.getString("id")}
            assertFalse(voice.getBoolean("own"))
            val received=voice.getJSONArray("attachments").getJSONObject(0)
            assertEquals(media.getString("id"),received.getString("id"))
            assertEquals(media.getInt("bytes"),received.getInt("bytes"))
            assertEquals(media.getInt("durationMs"),received.getInt("durationMs"))
            openContact(read(root).getString("contactName"))
            val bytes=runBlocking(Dispatchers.Main.immediate){model.schoolPrivateMedia(root+"/media/"+media.getString("id"),"audio/wav",10*1024*1024)}
            assertEquals(media.getInt("bytes"),bytes.size)
            assertEquals("RIFF",String(bytes.copyOfRange(0,4),Charsets.US_ASCII))
            clickText("Sprachnachricht öffnen")
            textNode("Audio abspielen").assertIsDisplayed()
            clickText("Audio abspielen")
            textNode("Audio stoppen").assertIsDisplayed()
            captureProfile("teacher-de-w30-real-playback")
            textNode("Audio abspielen").assertIsDisplayed()
            compose.onNodeWithText("Der Anhang konnte nicht geöffnet werden.").assertDoesNotExist()
            signOut()
            signIn("guardian-other",Persona.Guardian)
            runBlocking{denied(404){model.schoolRequest(root+"/media/"+media.getString("id"))}}
            signOut()
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun nativeContactVoiceDeliveryAndRecipientPlayback(){
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        val inboxVariant=InstrumentationRegistry.getArguments().getString("inboxVariant")
        val inboxIme=inboxVariant=="inbox-pull-ime"
        val inboxPull=inboxVariant=="inbox-pull"||inboxIme
        val voiceVariant=InstrumentationRegistry.getArguments().getString("voiceVariant")
        assertTrue(voiceVariant==null||voiceVariant in listOf("wide-voice","voice-discard","voice-expiry","voice-contact-overlay"))
        val contactOverlay=voiceVariant=="voice-contact-overlay"
        val wideVoice=voiceVariant=="wide-voice"
        val discardVoice=voiceVariant=="voice-discard"
        val expireVoice=voiceVariant=="voice-expiry"
        val chat=fixture.getJSONObject("chat")
        val sibling=if(wideVoice)chat.getJSONObject("splitSibling") else null
        val thread=chat.getString("thread")
        val greeting=chat.getString("greeting")
        val initial=chat.getString("initial")
        val root="/threads/$thread"
        val navigation=mutableStateOf(SchoolNavigation())
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun signIn(principal:String,persona:Persona){
            instrumentation.runOnMainSync{model.signIn(email(principal),password)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure);assertEquals(persona,model.session?.actor?.persona)
        }
        fun signOut(){
            instrumentation.runOnMainSync{model.signOut(false)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure);assertNull(model.session)
            compose.runOnIdle{navigation.value=SchoolNavigation()}
        }
        fun rows(path:String)=runBlocking(Dispatchers.Main.immediate){array(model.schoolRequest(path))}.let{value->(0 until value.length()).map(value::getJSONObject)}
        fun read(path:String)=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest(path)).getJSONObject("data")}
        fun textNode(label:String,substring:Boolean=false):SemanticsNodeInteraction{
            val matcher=hasClickAction() and hasText(label,substring=substring) and isEnabled()
            compose.waitUntil(30_000){compose.onAllNodes(matcher).fetchSemanticsNodes().size==1}
            return compose.onNode(matcher)
        }
        fun clickText(label:String,substring:Boolean=false){
            val node=textNode(label,substring)
            if(!node.isDisplayed())node.performScrollTo()
            node.assertIsDisplayed().assertIsEnabled().performClick()
        }
        fun iconNode(label:String):SemanticsNodeInteraction{
            val matcher=hasContentDescription(label,substring=false) and hasClickAction() and isEnabled()
            compose.waitUntil(30_000){compose.onAllNodes(matcher).fetchSemanticsNodes().size==1}
            val node=compose.onNode(matcher)
            if(!node.isDisplayed())node.performScrollTo()
            return node.assertIsDisplayed().assertIsEnabled()
        }
        fun clickIcon(label:String){iconNode(label).performClick()}
        fun waitVoice(){
            compose.waitUntil(30_000){compose.onAllNodesWithTag("chat-voice-action").fetchSemanticsNodes().size==1}
            compose.onNodeWithTag("chat-voice-action").assertIsDisplayed().assertIsEnabled()
        }
        fun recordingSeconds():Int?=compose.onAllNodes(hasText("Aufnahme läuft",substring=true)).fetchSemanticsNodes()
            .firstNotNullOfOrNull{node->
                if(SemanticsProperties.Text !in node.config)null else node.config[SemanticsProperties.Text].firstNotNullOfOrNull{text->
                    Regex("([0-9]+):([0-9]{2})").find(text.text)?.let{match->match.groupValues[1].toInt()*60+match.groupValues[2].toInt()}
                }
            }
        fun elapsed(minimum:Int=1){compose.waitUntil(20_000){(recordingSeconds()?:-1)>=minimum}}
        fun assertFullscreen(){
            compose.onAllNodes(hasText("Kinder",substring=false) and hasClickAction()).assertCountEquals(0)
            compose.onAllNodes(hasText("Start",substring=false) and hasClickAction()).assertCountEquals(0)
            assertEquals(WorkspacePage.Thread(thread),navigation.value.page)
        }
        fun assertWideExitBlocked(){
            if(!wideVoice)return
            // The real split pane exposes a directory exit that compact chat
            // does not. It must not bypass the active composer guard.
            clickText("+")
            assertFullscreen()
            clickText(requireNotNull(sibling).getString("preview"),true)
            assertFullscreen()
        }
        fun openContact(preview:String){
            clickText("Kontakt")
            clickText(preview,true)
            compose.waitUntil(30_000){navigation.value.page==WorkspacePage.Thread(thread)}
            assertFullscreen()
        }
        try{
            if(expireVoice){
                compose.setContent {
                    InterfaceLanguageProvider("de",{}) {
                        SchoolTheme(darkMode=true) { Surface { IdentityScreen(model,null){} } }
                    }
                }
                waitForText("Anmelden")
                compose.waitUntil(30_000){!model.pending}
                signIn("guardian-ar",Persona.Guardian)
                clickText("Kontakt")
                clickText(greeting,true)
                waitVoice()
                val original=rows(root+"/messages?mediaOnly=true&limit=100").map{it.getString("id")}.toSet()
                val sessionId=requireNotNull(model.session).actor.sessionId
                val expiryRequest=context.filesDir.resolve("native-qa-expiry-session")
                assertTrue(expiryRequest.createNewFile())
                expiryRequest.writeText(sessionId)
                // Keep the existing isolated audio prerequisite in this
                // distinct test path; no claim about permission-denial UX.
                instrumentation.uiAutomation.grantRuntimePermission(context.packageName,android.Manifest.permission.RECORD_AUDIO)
                compose.onNodeWithTag("chat-voice-action").performClick()
                elapsed()
                clickIcon("Senden")
                guardedExit("voice"){
                    val expired=context.filesDir.resolve("native-qa-session-expired")
                    compose.waitUntil(15_000){expired.isFile}
                    // Same production callback as ON_RESUME without sending
                    // the activity to background, which independently cancels media.
                    instrumentation.runOnMainSync{model.refreshSessionOnResume()}
                    compose.waitUntil(20_000){model.session==null}
                    waitForText("Anmelden")
                    compose.onAllNodesWithTag("chat-timeline-viewport").assertCountEquals(0)
                    compose.onAllNodesWithText(greeting,substring=true).assertCountEquals(0)
                    captureProfile("guardian-de-dark-voice-expired-signed-out",fullWindow=true)
                }
                signIn("guardian-ar",Persona.Guardian)
                assertEquals(original,rows(root+"/messages?mediaOnly=true&limit=100").map{it.getString("id")}.toSet())
                signOut()
                return
            }
            compose.setContent {
                InterfaceLanguageProvider("de",{}) {
                    SchoolTheme(darkMode=true) {
                        Surface { model.session?.let{SchoolWorkspace(model,it,navigation.value)} }
                    }
                }
            }
            signIn("guardian-ar",Persona.Guardian)
            clickText("Kontakt")
            textNode(greeting,true).assertIsDisplayed()
            if(inboxPull){
                assertNull(InstrumentationRegistry.getArguments().getString("pendingExitGate"))
                val state=navigation.value.inbox
                val list=compose.onNode(hasScrollAction())
                list.assertIsDisplayed()
                val original=compose.runOnIdle{
                    assertEquals(0,state.list.firstVisibleItemIndex)
                    assertEquals(0,state.list.firstVisibleItemScrollOffset)
                    state.countRevision
                }
                val progress=SemanticsMatcher.keyIsDefined(SemanticsProperties.ProgressBarRangeInfo)
                val density=context.resources.displayMetrics.density
                fun beginPull(distanceDp:Float){
                    list.performTouchInput{
                        val start=Offset(width*.62f,20f*density)
                        assertTrue(start.y+distanceDp*density<height)
                        down(start)
                        repeat(12){i->
                            advanceEventTime(32L)
                            moveTo(start+Offset(0f,(i+1)*distanceDp*density/12f))
                        }
                    }
                }
                fun pullProgress():Float{
                    compose.waitUntil(3_000){compose.onAllNodes(progress).fetchSemanticsNodes().size==1}
                    return compose.onNode(progress).fetchSemanticsNode().config[SemanticsProperties.ProgressBarRangeInfo].current
                }
                fun unchanged(){
                    compose.runOnIdle{
                        assertEquals(original,state.countRevision)
                        assertEquals(SchoolTab.Messages,navigation.value.tab)
                    }
                }
                if(inboxIme){
                    val search=compose.onNode(hasSetTextAction() and hasText("Nachrichten durchsuchen",substring=false))
                    search.assertIsDisplayed().performTouchInput{click()}
                    compose.waitUntil(15_000){focusedImeVisible()}
                    search.assertIsFocused()
                    captureProfile("guardian-de-dark-inbox-ime-before",fullWindow=true)
                    assertTrue(context.filesDir.resolve("native-qa-inbox-armed").createNewFile())
                    beginPull(210f)
                    unchanged()
                    list.performTouchInput{up()}
                    compose.waitUntil(3_000){compose.onAllNodes(progress).fetchSemanticsNodes().isEmpty()}
                    captureProfile("guardian-de-dark-inbox-ime-after",fullWindow=true)
                    assertTrue(context.filesDir.resolve("native-qa-inbox-finished").createNewFile())
                    assertTrue(focusedImeVisible())
                    search.assertIsFocused()
                    unchanged()
                    textNode(greeting,true).assertIsDisplayed()
                    dismissVisibleImeUsingSystemBack { search.assertIsFocused() }
                    signOut()
                    return
                }
                // Compare native Material positions; never apply the web
                // controller's 144 CSS px threshold to the Compose owner.
                beginPull(120f)
                assertTrue(pullProgress() in .05f..0.99f)
                captureProfile("guardian-de-dark-inbox-native-before-threshold")
                list.performTouchInput{up()}
                unchanged()
                compose.waitUntil(3_000){compose.onAllNodes(progress).fetchSemanticsNodes().isEmpty()}
                beginPull(210f)
                assertTrue(pullProgress()>=.99f)
                unchanged()
                list.performTouchInput{cancel()}
                unchanged()
                compose.waitUntil(3_000){compose.onAllNodes(progress).fetchSemanticsNodes().isEmpty()}
                beginPull(210f)
                assertTrue(pullProgress()>=.99f)
                captureProfile("guardian-de-dark-inbox-native-above-threshold")
                unchanged()
                assertTrue(context.filesDir.resolve("native-qa-inbox-armed").createNewFile())
                list.performTouchInput{up()}
                compose.waitUntil(5_000){context.filesDir.resolve("native-qa-inbox-observed").isFile}
                compose.waitUntil(3_000){compose.onAllNodes(progress).fetchSemanticsNodes().isEmpty()}
                assertTrue(context.filesDir.resolve("native-qa-inbox-finished").createNewFile())
                textNode(greeting,true).assertIsDisplayed()
                compose.runOnIdle{
                    assertEquals(original+1,state.countRevision)
                    assertEquals(0,state.list.firstVisibleItemIndex)
                    assertEquals(0,state.list.firstVisibleItemScrollOffset)
                    assertEquals(SchoolTab.Messages,navigation.value.tab)
                }
                signOut()
                return
            }
            captureProfile("guardian-de-dark-contact-populated")
            clickText(greeting,true)
            compose.waitUntil(30_000){navigation.value.page==WorkspacePage.Thread(thread)}
            assertFullscreen()
            if(contactOverlay){
                val actor=requireNotNull(model.session).actor
                val name=read(root).getString("contactName")
                val before=rows(root+"/messages?mediaOnly=true&limit=100").map{it.getString("id")}.toSet()
                val info=compose.onNodeWithText("Kontaktinformationen",substring=false)
                fun contactThenClose(stage:String){
                    clickText(name,true)
                    try{
                        compose.waitUntil(5_000){info.isDisplayed()}
                        // Synchronize the Material sheet animation before
                        // recording the active native window at compact size.
                        compose.mainClock.advanceTimeBy(600)
                        compose.waitForIdle()
                        if(context.resources.configuration.screenWidthDp<=350&&context.resources.configuration.fontScale<=1.05f){
                            val layout=mutableListOf<androidx.compose.ui.text.TextLayoutResult>()
                            info.performSemanticsAction(SemanticsActions.GetTextLayoutResult){it(layout)}
                            assertEquals(1,layout.single().lineCount)
                        }
                    }
                    finally{captureProfile("guardian-de-dark-voice-contact-"+stage,fullWindow=true)}
                    info.assertIsDisplayed()
                    assertFullscreen()
                    assertEquals(actor,model.session?.actor)
                    clickText("Schließen")
                    compose.waitUntil(15_000){compose.onAllNodesWithText("Kontaktinformationen",substring=false).fetchSemanticsNodes().isEmpty()}
                    assertFullscreen()
                }
                instrumentation.uiAutomation.grantRuntimePermission(context.packageName,android.Manifest.permission.RECORD_AUDIO)
                waitVoice()
                compose.onNodeWithTag("chat-voice-action").performClick()
                elapsed()
                contactThenClose("recording")
                compose.onNodeWithText("Aufnahme läuft",substring=true).assertIsDisplayed()
                clickIcon("Senden")
                assertEquals("voice",InstrumentationRegistry.getArguments().getString("pendingExitGate"))
                guardedExit("voice"){
                    contactThenClose("held")
                    val discard=textNode("Anhang aus Entwurf entfernen")
                    discard.performScrollTo().assertIsDisplayed().assertIsEnabled()
                    assertEquals(before,rows(root+"/messages?mediaOnly=true&limit=100").map{it.getString("id")}.toSet())
                }
                waitVoice()
                val delivered=rows(root+"/messages?mediaOnly=true&limit=100").filter{it.getString("id") !in before && it.getBoolean("own")}
                assertEquals(1,delivered.size)
                val attachment=delivered.single().getJSONArray("attachments")
                assertEquals(1,attachment.length())
                val voice=attachment.getJSONObject(0)
                assertEquals("voice",voice.getString("kind"))
                assertTrue(voice.getInt("durationMs")>0)
                assertTrue(voice.getInt("bytes")>44)
                assertEquals(actor,model.session?.actor)
                assertFullscreen()
                captureProfile("guardian-de-dark-voice-contact-delivered",fullWindow=true)
                signOut()
                return
            }
            val timeline=hasAnyAncestor(hasTestTag("chat-timeline-viewport"))
            val timelineGreeting=timeline and hasText(greeting,substring=true)
            // The wide inbox legitimately shows the same greeting as the row
            // preview. Assertions and long-press must use the actual bubble.
            compose.waitUntil(30_000){compose.onAllNodes(timeline and hasText(initial,substring=true)).fetchSemanticsNodes().isNotEmpty()}
            if(wideVoice)captureProfile("guardian-de-dark-voice-wide-thread-boundary")
            compose.onNode(timelineGreeting).assertIsDisplayed()
            waitVoice()
            val viewport=compose.onNodeWithTag("chat-timeline-viewport").fetchSemanticsNode().boundsInRoot
            val lastMessage=compose.onNode(timelineGreeting).fetchSemanticsNode().boundsInRoot
            assertTrue("Short chat must anchor to the composer",viewport.bottom-lastMessage.bottom in 0f..(viewport.height*.35f))
            captureProfile("guardian-de-dark-conversation-populated")
            val timestamps=compose.onAllNodesWithTag("chat-message-timestamp-actions")
            timestamps.assertCountEquals(2)
            // Neither the saved split-inbox menu nor the conversation's own
            // toolbar is a per-message bubble action. Assert inside the timeline.
            compose.onAllNodes(timeline and hasText("⋯",substring=false)).assertCountEquals(0)
            val greetingRecord=rows("$root/messages?limit=30&timeline=true").single{it.optString("body")==greeting}
            assertTrue(greetingRecord.getBoolean("replyable"))
            val greetingTimestamp=hasTestTag("chat-message-timestamp-actions") and
                hasAnyAncestor(hasTestTag("chat-bubble-"+greetingRecord.getString("id")))
            val replyItem=hasTestTag("chat-action-reply") and hasClickAction() and hasAnyAncestor(isPopup())
            fun assertReplyMenu(){
                compose.waitUntil(30_000){compose.onAllNodes(replyItem).fetchSemanticsNodes().size==1}
                compose.onNode(replyItem).assertIsDisplayed().assertIsEnabled().assertTextContains("Antworten",substring=false)
            }
            fun dismissReplyMenu(){
                // The focusable Compose popup is an actual Android subwindow.
                // Prove it owns the key, rather than asking Espresso for a
                // current Activity while this new window is opening.
                if(wideVoice){
                    compose.waitUntil(15_000){
                        var focusablePopup=false
                        instrumentation.runOnMainSync{
                            val visibleIme=android.view.WindowInsets.Type.ime()
                            focusablePopup=android.view.inspector.WindowInspector.getGlobalWindowViews().any{window->
                                val type=(window.layoutParams as? android.view.WindowManager.LayoutParams)?.type
                                window.hasWindowFocus()&&window.isAttachedToWindow&&type!=null&&
                                    type in android.view.WindowManager.LayoutParams.FIRST_SUB_WINDOW..android.view.WindowManager.LayoutParams.LAST_SUB_WINDOW&&
                                    window.rootWindowInsets?.isVisible(visibleIme)==false
                            }
                        }
                        focusablePopup
                    }
                    instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
                }else androidx.test.espresso.Espresso.pressBack()
                compose.waitUntil(15_000){compose.onAllNodes(replyItem).fetchSemanticsNodes().isEmpty()}
                assertFullscreen()
            }
            compose.onNode(greetingTimestamp).assertIsDisplayed().assertIsEnabled().performClick()
            assertReplyMenu()
            dismissReplyMenu()
            compose.onNode(timelineGreeting).performTouchInput { longClick() }
            assertReplyMenu()
            dismissReplyMenu()
            val reply="Native QA actual Android reply"
            compose.onNodeWithTag("chat-input").performTextInput(reply)
            compose.onNodeWithTag("chat-send-action").assertIsEnabled().performClick()
            waitVoice()
            val sent=rows(root+"/messages?limit=30").single{it.optString("body")==reply}
            assertTrue(sent.getBoolean("own"))
            // Exercise the real AudioRecord permission boundary, not a fake recorder.
            instrumentation.uiAutomation.grantRuntimePermission(context.packageName,android.Manifest.permission.RECORD_AUDIO)
            val before=rows(root+"/messages?mediaOnly=true&limit=100").map{it.getString("id")}.toSet()
            compose.onNodeWithTag("chat-voice-action").performClick()
            elapsed()
            clickIcon("Zurück")
            assertFullscreen()
            compose.onNodeWithText("Aufnahme läuft",substring=true).assertIsDisplayed()
            androidx.test.espresso.Espresso.pressBack()
            assertFullscreen()
            if(discardVoice){
                clickIcon("Senden")
                guardedExit("voice"){
                    val discard=textNode("Anhang aus Entwurf entfernen")
                    discard.performScrollTo().assertIsDisplayed().assertIsEnabled()
                    captureProfile("guardian-de-dark-voice-held-upload-discard")
                    discard.performClick()
                    waitVoice()
                    compose.onNodeWithText("Anhang aus Entwurf entfernen",substring=false).assertDoesNotExist()
                    assertEquals(before,rows(root+"/messages?mediaOnly=true&limit=100").map{it.getString("id")}.toSet())
                    captureProfile("guardian-de-dark-voice-upload-discarded")
                }
                // Do not unmount the real composer before its authorized
                // cancellation reaches the provider. The host writes only an
                // acknowledgement after observing the exact disposable row.
                val acknowledged=context.filesDir.resolve("native-qa-cancel-observed")
                compose.waitUntil(20_000){acknowledged.isFile}
                clickIcon("Zurück")
                compose.waitUntil(15_000){navigation.value.page==WorkspacePage.Tabs}
                assertEquals(SchoolTab.Messages,navigation.value.tab)
                signOut()
                return
            }
            assertWideExitBlocked()
            compose.onNodeWithText("Aufnahme läuft",substring=true).assertIsDisplayed()
            captureProfile("guardian-de-dark-voice-recording")
            val firstPauseAt=requireNotNull(recordingSeconds())
            clickIcon("Pause")
            // Paused recorder preview is intentionally icon-only; the recipient
            // player below still has its original text actions. Do not send
            // anything merely because the owner pauses or previews audio.
            iconNode("Audio abspielen")
            iconNode("Fortsetzen")
            compose.onAllNodes(hasText("Audio abspielen",substring=false) and hasClickAction()).assertCountEquals(0)
            assertEquals(before,rows(root+"/messages?mediaOnly=true&limit=100").map{it.getString("id")}.toSet())
            captureProfile("guardian-de-dark-voice-paused")
            clickIcon("Audio abspielen")
            iconNode("Audio stoppen")
            clickIcon("Fortsetzen")
            elapsed(firstPauseAt+1)
            clickIcon("Aufnahme verwerfen")
            waitVoice()
            assertEquals(before,rows(root+"/messages?mediaOnly=true&limit=100").map{it.getString("id")}.toSet())
            compose.onNodeWithTag("chat-voice-action").performClick()
            elapsed()
            val secondPauseAt=requireNotNull(recordingSeconds())
            clickIcon("Pause")
            iconNode("Audio abspielen")
            iconNode("Fortsetzen")
            assertEquals(before,rows(root+"/messages?mediaOnly=true&limit=100").map{it.getString("id")}.toSet())
            clickIcon("Fortsetzen")
            elapsed(secondPauseAt+1)
            val resumedSeconds=requireNotNull(recordingSeconds())
            clickIcon("Senden")
            guardedExit("voice"){
                clickIcon("Zurück")
                assertFullscreen()
                androidx.test.espresso.Espresso.pressBack()
                assertFullscreen()
                assertWideExitBlocked()
                assertEquals(before,rows(root+"/messages?mediaOnly=true&limit=100").map{it.getString("id")}.toSet())
                captureProfile(if(wideVoice)"guardian-de-dark-voice-wide-upload-exit-held" else "guardian-de-dark-voice-upload-exit-held")
            }
            waitVoice()
            val delivered=rows(root+"/messages?mediaOnly=true&limit=100").filter{it.getString("id") !in before && it.getBoolean("own")}
            assertEquals(1,delivered.size)
            val message=delivered.single()
            val attachments=message.getJSONArray("attachments")
            assertEquals(1,attachments.length())
            val media=attachments.getJSONObject(0)
            assertEquals("voice",media.getString("kind"))
            assertEquals("audio/wav",media.getString("contentType"))
            assertTrue("Resumed PCM belongs to the same recording",media.getInt("durationMs")>=resumedSeconds*1000)
            assertTrue(media.getInt("bytes")>44)
            captureProfile("guardian-de-dark-voice-delivered")
            if(wideVoice){
                val alternate=requireNotNull(sibling)
                val originalContact=read(root).getString("contactName")
                clickText(alternate.getString("preview"),true)
                compose.waitUntil(15_000){navigation.value.page==WorkspacePage.Thread(alternate.getString("thread"))}
                clickText(originalContact,true)
                compose.waitUntil(15_000){navigation.value.page==WorkspacePage.Thread(thread)}
                clickText("+")
                compose.waitUntil(15_000){navigation.value.page==WorkspacePage.Directory}
                clickText("Zurück")
                compose.waitUntil(15_000){navigation.value.page==WorkspacePage.Thread(thread)}
            }
            clickIcon("Zurück")
            compose.waitUntil(15_000){navigation.value.page==WorkspacePage.Tabs}
            assertEquals(SchoolTab.Messages,navigation.value.tab)
            signOut()

            signIn("teacher",Persona.Teacher)
            val incoming=rows(root+"/messages?limit=30")
            val text=incoming.single{it.getString("id")==sent.getString("id")}
            assertFalse(text.getBoolean("own"));assertEquals(reply,text.getString("body"))
            val voice=incoming.single{it.getString("id")==message.getString("id")}
            assertFalse(voice.getBoolean("own"))
            assertEquals(media.getString("id"),voice.getJSONArray("attachments").getJSONObject(0).getString("id"))
            val name=read(root).getString("contactName")
            openContact(name)
            val bytes=runBlocking(Dispatchers.Main.immediate){model.schoolPrivateMedia(root+"/media/"+media.getString("id"),"audio/wav",10*1024*1024)}
            assertEquals(media.getInt("bytes"),bytes.size)
            assertEquals("RIFF",String(bytes.copyOfRange(0,4),Charsets.US_ASCII))
            clickText("Sprachnachricht öffnen")
            try{textNode("Audio abspielen").assertIsDisplayed()}catch(problem:Throwable){
                captureProfile("teacher-de-dark-voice-read-failure")
                throw problem
            }
            captureProfile("teacher-de-dark-voice-received")
            val seek=compose.onNodeWithTag("voice-preview-seek")
            compose.waitUntil(30_000){compose.onAllNodesWithTag("voice-preview-seek").fetchSemanticsNodes().size==1}
            seek.assertIsDisplayed().performSemanticsAction(SemanticsActions.SetProgress){it(0.25f)}
            compose.waitUntil(5_000){
                val range=seek.fetchSemanticsNode().config[SemanticsProperties.ProgressBarRangeInfo]
                range.current in 0.23f..0.27f
            }
            captureProfile("teacher-de-dark-voice-seek")
            clickText("Audio abspielen")
            textNode("Audio stoppen").assertIsDisplayed()
            textNode("Audio abspielen").assertIsDisplayed() // completion, not a stubbed player
            compose.onNodeWithText("Der Anhang konnte nicht geöffnet werden.").assertDoesNotExist()
            captureProfile("teacher-de-dark-voice-played")
            signOut()
            signIn("guardian-other",Persona.Guardian)
            runBlocking{denied(404){model.schoolRequest(root+"/media/"+media.getString("id"))}}
            signOut()
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun supervisorAttendanceShowsOnlyApprovedRecordsAndNoPrivateActions(){
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        val fixtureData=fixture.getJSONObject("monitorAttendance")
        val classroom=fixtureData.getString("classId")
        val other=fixtureData.getString("otherClassId")
        val date=fixtureData.getString("date")
        val row=fixtureData.getString("rowId")
        val names=fixtureData.getJSONArray("names")
        val direct=mutableStateOf(false)
        val supervisorCaller=mutableStateOf<String?>(classroom)
        val academicMonitor=mutableStateOf(false)
        val navigation=SchoolNavigation()
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        try{
            compose.setContent {
                InterfaceLanguageProvider("de",{}) {
                    SchoolTheme(darkMode=false) {
                        Surface {
                            if(model.session?.actor?.persona==Persona.Admin){
                                if(academicMonitor.value)SchoolWorkspace(model,checkNotNull(model.session),navigation)
                                else if(direct.value)AttendanceHistoryScreen(model,null,classroom,row,{_,_->},{},{},initialDate=date)
                                // The direct scope's Back exits its actual caller. Recreate
                                // this isolated browse route as SchoolWorkspace does when
                                // leaving a scoped task; do not retain the old detail's remember state.
                                else key(supervisorCaller.value){
                                    SupervisorAttendanceScreen(model,initialClass=supervisorCaller.value,initialDate=date,close={supervisorCaller.value=null})
                                }
                            }
                        }
                    }
                }
            }
            instrumentation.runOnMainSync{model.signIn(email("supervisor"),password)}
            compose.waitUntil(45_000){!model.pending}
            assertEquals(Persona.Admin,model.session?.actor?.persona)
            assertEquals("aal1",model.session?.assurance)
            assertNull(model.failure)
            assertEquals("aal1",model.session?.assurance)
            fun assertApprovedOnly(){
                waitForText("Anwesenheitsverlauf")
                for(i in 0 until names.length()){
                    val name=names.getString(i)
                    compose.waitUntil(30_000){compose.onAllNodesWithText(name,substring=true).fetchSemanticsNodes().isNotEmpty()}
                    compose.onNodeWithText(name,substring=true).performScrollTo().assertIsDisplayed()
                }
                compose.onNodeWithText("Bestätigung und Korrekturen").assertDoesNotExist()
                compose.onNodeWithText("Listen zur Freigabe").assertDoesNotExist()
                compose.onNodeWithText("Anwesenheit freigeben").assertDoesNotExist()
                compose.onNodeWithText("Anwesenheitsliste öffnen").assertDoesNotExist()
            }
            assertApprovedOnly()
            runBlocking{
                denied(403){model.schoolRequest("/attendance/rows/$row/history")}
                denied(403){model.schoolRequest("/attendance/sheets?date=$date")}
                denied(403){model.schoolRequest("/attendance/classes/$other/days/$date")}
                assertEquals(0,array(model.schoolRequest("/attendance/history?classId=$other&from=$date&to=$date")).length())
            }
            compose.onNode(hasClickAction() and hasText("Zurück",substring=false)).performScrollTo().performClick()
            compose.waitUntil(25_000){supervisorCaller.value==null}
            waitForText("Anwesenheit prüfen")
            // The caller route now remounts and performs its actual scoped
            // class read. Wait for the authoritative returned class, not the
            // first paint of the heading while that lease is still pending.
            val choices=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest("/attendance/classes?date=$date")).getJSONObject("data")}
            assertEquals(date,choices.getString("date"))
            val otherChoice=(0 until choices.getJSONArray("classes").length()).map(choices.getJSONArray("classes")::getJSONObject).single{it.getString("id")==other}
            val otherLabel=de.madrasty.app.school.classLabel(otherChoice,"de")
            val otherTarget=hasClickAction() and hasText(otherLabel,substring=false) and isEnabled()
            compose.waitUntil(30_000){compose.onAllNodes(otherTarget).fetchSemanticsNodes().size==1}
            compose.onNode(otherTarget).performScrollTo().assertIsDisplayed().assertIsEnabled().performClick()
            // The supervisor opens StaffAttendanceHistoryList with a class
            // filter, so an empty result uses the shared filtered state.
            waitForText("Bestätigte Anwesenheit")
            waitForText("Keine Treffer für diese Suche")
            val empty=compose.onNodeWithText("Keine Treffer für diese Suche",substring=false)
            if(!empty.isDisplayed())empty.performScrollTo()
            empty.assertIsDisplayed()
            compose.onNodeWithText("Listen zur Freigabe").assertDoesNotExist()
            compose.onNodeWithText("Anwesenheitsentwurf").assertDoesNotExist()
            instrumentation.runOnMainSync{direct.value=true}
            assertApprovedOnly()
            // The duplicate Klassenübersicht was retired by owner. The
            // supervisor may still read exact authorized class/pupil details,
            // even without Klassen editing rights.
            val year=runBlocking(Dispatchers.Main.immediate){
                JSONObject(model.schoolRequest("/school/monitor/classes/$classroom")).getJSONObject("data")
                    .getJSONObject("classroom").getString("yearId")
            }
            instrumentation.runOnMainSync{
                navigation.choose(SchoolTab.More)
                academicMonitor.value=true
            }
            compose.onNodeWithText("Klassenübersicht",substring=false).assertDoesNotExist()
            instrumentation.runOnMainSync{navigation.open(WorkspacePage.ClassMonitor(year,classroom))}
            compose.waitUntil(30_000){navigation.page==WorkspacePage.ClassMonitor(year,classroom)}
            fun clickMonitor(label:String,substring:Boolean=false){
                val matcher=hasClickAction() and hasText(label,substring=substring)
                compose.waitUntil(30_000){compose.onAllNodes(matcher).fetchSemanticsNodes().size==1}
                compose.onNode(matcher).performScrollTo().assertIsDisplayed().performClick()
            }
            fun openMonitorSection(field:String,label:String){
                val matcher=hasTestTag("monitor-section-$field") and hasClickAction()
                compose.waitUntil(30_000){
                    compose.onAllNodes(matcher).fetchSemanticsNodes().size==1
                }
                val action=compose.onNode(matcher)
                action.performScrollTo().assertIsDisplayed().assertIsEnabled().assertTextContains(label).performClick()
                compose.waitUntil(30_000){
                    compose.onAllNodes(matcher and isSelected()).fetchSemanticsNodes().size==1
                }
            }
            openMonitorSection("exams","Prüfungen und Noten")
            compose.waitUntil(30_000){compose.onAllNodesWithText("Native official exam",substring=true).fetchSemanticsNodes().isNotEmpty()}
            compose.onNodeWithText("Native official exam",substring=true).performScrollTo().assertIsDisplayed()
            compose.onNodeWithText("Native private draft exam",substring=true).assertDoesNotExist()
            compose.onNodeWithText("16,5 / 20",substring=true).performScrollTo().assertIsDisplayed()
            openMonitorSection("students","Schüler")
            val targetName=fixture.getString("monitorStudent")
            val monitorPupil=runBlocking(Dispatchers.Main.immediate){
                val students=JSONObject(model.schoolRequest("/school/monitor/classes/$classroom")).getJSONObject("data").getJSONArray("students")
                val target=(0 until students.length()).map(students::getJSONObject).single{it.getString("name")==targetName}
                val id=target.getString("studentId")
                val pupil=JSONObject(model.schoolRequest("/school/monitor/classes/$classroom/students/$id")).getJSONObject("data").getJSONObject("student")
                assertEquals(id,pupil.getString("studentId"));assertEquals(classroom,pupil.getString("classId"));assertEquals(year,pupil.getString("yearId"));assertEquals(targetName,pupil.getString("name"))
                pupil
            }
            clickMonitor(targetName,true)
            // Actual read-only monitor uses Schülerakte, not the separate
            // editable family admission Schülerprofil screen.
            waitForText("Schülerakte")
            val pupilHeading=hasText(de.madrasty.app.ui.isolate(monitorPupil.getString("name")),substring=false) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)
            compose.waitUntil(30_000){compose.onAllNodes(pupilHeading).fetchSemanticsNodes().size==1}
            compose.onNode(pupilHeading).performScrollTo().assertIsDisplayed()
            openMonitorSection("exams","Prüfungen und Noten")
            compose.waitUntil(30_000){compose.onAllNodesWithText("Native official exam",substring=true).fetchSemanticsNodes().isNotEmpty()}
            compose.onNodeWithText("Native official exam",substring=true).performScrollTo().assertIsDisplayed()
            compose.onNodeWithText("16,5 / 20",substring=true).performScrollTo().assertIsDisplayed()
            clickMonitor("Zurück")
            waitForText("Unterricht & Leistungen")
            val currentClass=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest("/school/monitor/classes/$classroom")).getJSONObject("data").getJSONObject("classroom")}
            assertEquals(classroom,currentClass.getString("classId"));assertEquals(year,currentClass.getString("yearId"))
            val classHeading=hasText(de.madrasty.app.school.classLabel(currentClass,"de"),substring=false) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)
            compose.waitUntil(30_000){compose.onAllNodes(classHeading).fetchSemanticsNodes().size==1}
            compose.onNode(classHeading).performScrollTo().assertIsDisplayed()
            assertEquals(WorkspacePage.ClassMonitor(year,classroom),navigation.page)
            clickMonitor("Zurück")
            compose.waitUntil(30_000){navigation.page==WorkspacePage.Tabs&&navigation.tab==SchoolTab.More}
            instrumentation.runOnMainSync{navigation.open(WorkspacePage.ClassMonitor(year,other))}
            compose.waitUntil(30_000){navigation.page==WorkspacePage.ClassMonitor(year,other)}
            openMonitorSection("exams","Prüfungen und Noten")
            waitForText("Noch nichts veröffentlicht")
            compose.onNodeWithText("Native official exam",substring=true).assertDoesNotExist()
            compose.onNodeWithText("Native private draft exam",substring=true).assertDoesNotExist()
            // The old academic route redirects to Klassen, respecting its
            // separate capability. It cannot reopen the retired duplicate root
            // or present a Teacher editor under the supervisor persona.
            instrumentation.runOnMainSync{navigation.open(WorkspacePage.Exams())}
            compose.waitUntil(30_000){navigation.page==WorkspacePage.Enrollment()}
            compose.onNodeWithText("Klassenübersicht",substring=false).assertDoesNotExist()
            compose.onNodeWithText("Prüfung hinzufügen",substring=false).assertDoesNotExist()
        }catch(failure:Throwable){
            // Preserve the original failure location even if Activity teardown
            // later encounters a Compose runtime exception. No fixture values.
            android.util.Log.e("MadrastyNativeQA", "supervisorAttendanceShowsOnlyApprovedRecordsAndNoPrivateActions: "+failure.javaClass.name+" at "+failure.stackTrace.take(8).joinToString(" | "))
            throw failure
        }finally{
            if(model.session!=null){
                instrumentation.runOnMainSync{model.signOut(false)}
                compose.waitUntil(45_000){!model.pending}
            }
            // Let the signed-out composition finish before cancelling its model.
            compose.waitForIdle()
            instrumentation.runOnMainSync{store.clear()}
        }
    }


    // Select the actual control rather than its editable value, another
    // same-labelled control, or an adjacent modal title. A unique tag is
    // diagnostic identity only: the rendered translation, enabled state,
    // visibility, physical click, route and server outcomes are all asserted.
    private fun clickWorkflowControl(tag:String,label:String,description:Boolean=false,scroll:Boolean=false,popup:Boolean=false,dialog:Boolean=false){
        val tagged=hasTestTag(tag)
        val rootScope=when{
            popup->hasAnyAncestor(isPopup())
            dialog->hasAnyAncestor(isDialog())
            else->null
        }
        val target=(if(rootScope==null)tagged else tagged and rootScope) and hasClickAction()
        try{
            compose.waitUntil(30_000){compose.onAllNodes(target).fetchSemanticsNodes().size==1}
            val node=compose.onNode(target)
            if(description)node.assertContentDescriptionContains(label,substring=false)
            else node.assertTextContains(label,substring=true)
            if(scroll)node.performScrollTo()
            node.assertIsDisplayed().assertIsEnabled().performClick()
        }catch(error:Throwable){
            // Deliberately do not dump account fields or arbitrary
            // private text. These counts distinguish absent window, wrong
            // selector, duplicate nodes and a present but disabled control.
            val labelled=if(description)hasContentDescription(label) else hasText(label,substring=true)
            val detail="tag=$tag tagged="+compose.onAllNodes(tagged,useUnmergedTree=true).fetchSemanticsNodes().size+
                " action="+compose.onAllNodes(target).fetchSemanticsNodes().size+
                " labelled="+compose.onAllNodes(labelled,useUnmergedTree=true).fetchSemanticsNodes().size+
                " popups="+compose.onAllNodes(isPopup()).fetchSemanticsNodes().size+
                " dialogs="+compose.onAllNodes(isDialog()).fetchSemanticsNodes().size+
                " bounds="+compose.onAllNodes(tagged,useUnmergedTree=true).fetchSemanticsNodes().map{it.boundsInRoot}
            throw AssertionError("Native workflow input: "+detail,error)
        }
    }

    private fun captureWorkflowMatrix(name:String,language:MutableState<String>,dark:MutableState<Boolean>,deMarker:String,arMarker:String,anchorTag:String?=null,scroll:Boolean=false,exactMarker:Boolean=false){
        val originalLanguage=language.value
        val originalDark=dark.value
        try{
            for(lang in listOf("de","ar"))for(mode in listOf(false,true)){
                compose.runOnIdle{language.value=lang;dark.value=mode}
                val marker=hasText(if(lang=="de")deMarker else arMarker,substring=!exactMarker)
                compose.waitUntil(30_000){compose.onAllNodes(marker).fetchSemanticsNodes().isNotEmpty()}
                val anchor=if(anchorTag==null)marker else hasTestTag(anchorTag)
                if(scroll){
                    compose.waitUntil(30_000){compose.onAllNodes(anchor).fetchSemanticsNodes().size==1}
                    // A locale/theme update may remeasure the scroll container.
                    // Do not move an already-visible target, and check its actual
                    // visibility after the new layout has settled.
                    compose.waitForIdle()
                    val node=compose.onNode(anchor)
                    if(!node.isDisplayed())node.performScrollTo()
                    compose.waitForIdle()
                    if(!node.isDisplayed())node.performScrollTo()
                    compose.waitUntil(30_000){node.isDisplayed()}
                    node.assertIsDisplayed()
                }
                captureProfile("$name-$lang-"+if(mode)"dark" else "light")
            }
        }finally{
            compose.runOnIdle{language.value=originalLanguage;dark.value=originalDark}
            compose.waitForIdle()
        }
    }

    @Test fun nativeAdminCustomFamilyInvoiceAndSchedule() = nativeAdminCustomFamilyInvoice(reviewEditOnly=false)

    @Test fun uiT0606NativeCustomInvoiceReviewEditRestoresDraft() = nativeAdminCustomFamilyInvoice(reviewEditOnly=true)

    private fun nativeAdminCustomFamilyInvoice(reviewEditOnly:Boolean){
        val store=ViewModelStore()
        val language=mutableStateOf("de")
        val dark=mutableStateOf(false)
        lateinit var model:IdentityViewModel
        val nav=mutableStateOf(SchoolNavigation().apply{open(WorkspacePage.Invoices(families=true))})
        val fixtureData=fixture.getJSONObject("customFinance")
        val family=fixtureData.getString("family")
        val familyName=fixtureData.getString("familyName")
        val child=fixtureData.getString("child")
        val childName=fixtureData.getString("childName")
        val month=fixtureData.getString("month")
        val nextMonth=fixtureData.getString("nextMonth")
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun signIn(principal:String,persona:Persona){
            instrumentation.runOnMainSync{model.signIn(email(principal),password)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure);assertEquals(persona,model.session?.actor?.persona)
        }
        fun signOut(){
            instrumentation.runOnMainSync{model.signOut(false)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure);assertNull(model.session)
        }
        fun request(path:String,body:JSONObject?=null,method:String="GET")=runBlocking(Dispatchers.Main.immediate){
            model.schoolRequest(path,body,method,if(method=="GET")null else java.util.UUID.randomUUID().toString())
        }
        fun read(path:String)=JSONObject(request(path)).getJSONObject("data")
        fun rows(path:String)=array(request(path)).let{items->(0 until items.length()).map(items::getJSONObject)}
        fun click(label:String,substring:Boolean=false){
            val target=hasClickAction() and hasText(label,substring=substring) and isEnabled()
            compose.waitUntil(30_000){compose.onAllNodes(target).fetchSemanticsNodes().size==1}
            val node=compose.onNode(target)
            // The year arrows are fixed in the month sheet header and have
            // no scroll ancestor. Scroll only an actually offscreen control.
            if(!node.isDisplayed())node.performScrollTo()
            node.assertIsDisplayed().assertIsEnabled().performClick()
        }
        fun field(label:String)=compose.onNode(hasSetTextAction() and hasText(label,substring=false))
        fun fill(label:String,value:String){
            val target=hasSetTextAction() and hasText(label,substring=false)
            compose.waitUntil(30_000){compose.onAllNodes(target).fetchSemanticsNodes().size==1}
            val input=field(label)
            // Actual editor touch/focus first; semantics-only replacement
            // previously left the isolated device's app window unfocused.
            input.performScrollTo().assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
            input.assertIsFocused()
            input.performTextReplacement(value)
            assertEquals(value,input.fetchSemanticsNode().config[SemanticsProperties.EditableText].text)
            try{
                awaitFocusedImeHidden()
                assertEquals(value,input.fetchSemanticsNode().config[SemanticsProperties.EditableText].text)
            }catch(problem:Throwable){
                val focused=compose.onAllNodes(target and isFocused()).fetchSemanticsNodes().size
                var rootSummary=""
                instrumentation.runOnMainSync{
                    val roots=android.view.inspector.WindowInspector.getGlobalWindowViews()
                    val own=roots.filter{it.context.packageName==context.packageName&&it.isAttachedToWindow&&it.isShown&&it.rootWindowInsets!=null}
                    rootSummary="roots="+roots.size+"; allWindowFocused="+roots.count{it.hasWindowFocus()}+
                        "; ownFocused="+own.count{it.hasWindowFocus()}+"; ownHasFocusedView="+own.count{it.findFocus()!=null}
                }
                // Synthetic fixture only; log booleans/counts, never pupil or finance values.
                android.util.Log.e("MadrastyNativeQA","Family invoice editor IME: fieldFocused=$focused; "+rootSummary)
                runCatching{captureProfile("admin-family-invoice-ime-failure",fullWindow=true)}
                throw problem
            }
        }
        var originalSchedule:JSONObject?=null
        try{
            compose.setContent {
                InterfaceLanguageProvider(language.value,{language.value=it}){
                    SchoolTheme(darkMode=dark.value){Surface{
                        val session=model.session
                        if(session==null)IdentityScreen(model,null){}
                        else key(session.actor,nav.value){SchoolWorkspace(model,session,nav.value)}
                    }}
                }
            }
            compose.waitUntil(30_000){!model.pending}
            signIn("admin",Persona.Admin)
            assertNull(model.failure)
            val searchLabel="Familie, Schüler oder Erziehungsberechtigte suchen"
            waitForText("Familienrechnungen")
            fun assertBillingMonth(period:String){
                val label=java.time.YearMonth.parse(period).format(java.time.format.DateTimeFormatter.ofPattern("LLLL yyyy",java.util.Locale.GERMAN))
                compose.onNodeWithTag("finance-month-open").assertTextContains(label)
            }
            fun chooseBillingMonth(from:String,to:String){
                val current=java.time.YearMonth.parse(from)
                val desired=java.time.YearMonth.parse(to)
                val picker="finance-month-open"
                clickWorkflowControl(picker,"Monat auswählen",scroll=true)
                val years=desired.year-current.year
                repeat(kotlin.math.abs(years)){offset->
                    val direction=if(years>0)1 else -1
                    click(if(direction>0)"+" else "−")
                    waitForText((current.year+(offset+1)*direction).toString())
                }
                val short=desired.month.getDisplayName(java.time.format.TextStyle.SHORT,java.util.Locale.GERMAN)
                clickWorkflowControl("finance-month-choice-"+desired.monthValue,short,scroll=true)
                assertBillingMonth(to)
            }
            if(!reviewEditOnly){
            chooseBillingMonth(month,nextMonth)
            fill(searchLabel,familyName)
            click("Suchen")
            captureWorkflowMatrix("admin-family-list",language,dark,"Familienrechnungen","فواتير العائلات","finance-family-$family",true)
            clickWorkflowControl("finance-family-$family",familyName,scroll=true)
            compose.waitUntil(30_000){nav.value.page is WorkspacePage.Invoices&&(nav.value.page as WorkspacePage.Invoices).family==family}
            assertEquals(nextMonth,(nav.value.page as WorkspacePage.Invoices).period)
            click("Zurück")
            compose.waitUntil(30_000){compose.onAllNodes(hasSetTextAction() and hasText(searchLabel,substring=false)).fetchSemanticsNodes().size==1}
            assertBillingMonth(nextMonth)
            field(searchLabel).assertTextContains(familyName,substring=true)
            chooseBillingMonth(nextMonth,month)
            clickWorkflowControl("finance-family-$family",familyName,scroll=true)
            compose.waitUntil(30_000){nav.value.page is WorkspacePage.Invoices&&(nav.value.page as WorkspacePage.Invoices).family==family}
            assertEquals(month,(nav.value.page as WorkspacePage.Invoices).period)
            compose.waitUntil(30_000){compose.onAllNodesWithText(childName,substring=true).fetchSemanticsNodes().isNotEmpty()}
            val detail=read("/finance/families/$family?period=$month")
            val children=detail.getJSONArray("children")
            assertEquals(2,children.length())
            val childIndex=(0 until children.length()).single{children.getJSONObject(it).getString("id")==child}
            assertFalse(children.getJSONObject(childIndex).getBoolean("enrolled"))
            compose.onAllNodesWithText(fixtureData.getString("siblingName"),substring=true).assertCountEquals(1)
            captureWorkflowMatrix("admin-family-custom-detail",language,dark,"Familienrechnungen","فواتير العائلات","finance-family-issue-$child",true)
            click("Zurück")
            compose.waitUntil(30_000){compose.onAllNodes(hasSetTextAction() and hasText(searchLabel,substring=false)).fetchSemanticsNodes().size==1}
            field(searchLabel).assertTextContains(familyName,substring=true)
            clickWorkflowControl("finance-family-$family",familyName,scroll=true)
            }else{
                // This clean caller has not selected a year/month yet.
                chooseBillingMonth(month,month)
                fill(searchLabel,familyName)
                click("Suchen")
                clickWorkflowControl("finance-family-$family",familyName,scroll=true)
                compose.waitUntil(30_000){(nav.value.page as? WorkspacePage.Invoices)?.family==family}
                assertEquals(month,(nav.value.page as WorkspacePage.Invoices).period)
            }
            val issue=hasClickAction() and hasText("Rechnungen ausstellen",substring=false) and isEnabled()
            compose.waitUntil(30_000){compose.onAllNodes(issue).fetchSemanticsNodes().size==2}
            clickWorkflowControl("finance-family-issue-$child","Rechnungen ausstellen",scroll=true)
            compose.waitUntil(30_000){nav.value.page is WorkspacePage.IssueInvoices}
            val issueRoute=nav.value.page as WorkspacePage.IssueInvoices
            assertEquals(child,issueRoute.student);assertEquals(month,issueRoute.period);assertTrue(issueRoute.custom)
            waitForText("Individuelle Monatsgebühr")
            val dueLabel="Fälligkeitsdatum (YYYY-MM-DD)"
            val dueDay=java.time.LocalDate.parse("$month-25")
            val dueDisplay=dueDay.format(java.time.format.DateTimeFormatter.ofLocalizedDate(java.time.format.FormatStyle.MEDIUM).withLocale(java.util.Locale.GERMAN))
            val monthDisplay=java.time.YearMonth.parse(month).format(java.time.format.DateTimeFormatter.ofPattern("LLLL yyyy",java.util.Locale.GERMAN))
            val dueControl=hasClickAction() and hasText(dueLabel,substring=false)
            val lineAr="رسوم شهرية خاصة"
            val lineDe="Native individuelle Monatsgebühr"
            val pupilInvoiceRead="/finance/invoices?limit=25&studentId=$child&period=$month"
            val familyRead="/finance/families/$family?period=$month"
            val initialFamily=read(familyRead).toString()
            assertTrue("The synthetic pupil has no invoice before preview",rows(pupilInvoiceRead).isEmpty())
            val dueChooser=compose.onNode(dueControl)
            if(!dueChooser.isDisplayed())dueChooser.performScrollTo()
            dueChooser.assertIsDisplayed().assertIsEnabled().performClick()
            val inPicker=hasAnyAncestor(isDialog())
            val dueInput=inPicker and hasSetTextAction()
            val modeToggle=inPicker and hasClickAction() and isEnabled() and hasContentDescription("In den Texteingabemodus wechseln")
            try{
                compose.waitUntil(30_000){
                    compose.onAllNodes(dueInput).fetchSemanticsNodes().size==1||
                        compose.onAllNodes(modeToggle).fetchSemanticsNodes().size==1
                }
                if(compose.onAllNodes(dueInput).fetchSemanticsNodes().isEmpty()){
                    // On wide screens open the real Material3 text-entry mode
                    // from the visible calendar; do not guess hidden grid semantics.
                    compose.onNode(modeToggle).assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
                    compose.waitUntil(30_000){compose.onAllNodes(dueInput).fetchSemanticsNodes().size==1}
                }
                val digits=dueDay.format(java.time.format.DateTimeFormatter.ofPattern("ddMMyyyy",java.util.Locale.GERMAN))
                compose.onNode(dueInput).performTextReplacement(digits)
                awaitFocusedImeHidden()
            }catch(failure:Throwable){
                runCatching{captureProfile("admin-family-custom-due-selector-failure",fullWindow=true)}
                throw failure
            }
            val dueConfirm=inPicker and hasClickAction() and hasText("Auswählen",substring=false) and isEnabled()
            compose.waitUntil(30_000){compose.onAllNodes(dueConfirm).fetchSemanticsNodes().size==1}
            compose.onNode(dueConfirm).assertIsDisplayed().performClick()
            dueChooser.assertTextContains(dueDisplay)
            fill("Position auf Arabisch",lineAr)
            fill("Position auf Deutsch",lineDe)
            fill("Betrag","45.00")
            run{
                var previewBoundary="fields"
                try{
                    dueChooser.assertTextContains(dueDisplay)
                    field("Position auf Arabisch").assertTextContains(lineAr)
                    field("Position auf Deutsch").assertTextContains(lineDe)
                    field("Betrag").assertTextContains("45.00")
                    compose.onNodeWithText("Ausgewählt: 1",substring=false).assertExists()
                    assertEquals(issueRoute,nav.value.page)
                    awaitFocusedImeHidden()
                    previewBoundary="visible"
                    val preview=hasClickAction() and hasText("Vorschau",substring=false) and isEnabled()
                    val button=compose.onNode(preview)
                    if(!button.isDisplayed())button.performScrollTo()
                    var previous:Pair<Int,androidx.compose.ui.geometry.Rect>?=null
                    var stable=0
                    compose.waitUntil(5_000){
                        val node=compose.onAllNodes(preview).fetchSemanticsNodes().singleOrNull()
                        val bounds=node?.boundsInWindow
                        val now=if(node!=null&&bounds!=null&&bounds.width>0f&&bounds.height>0f&&
                            button.isDisplayed()&&!focusedImeVisible())node.id to bounds else null
                        stable=if(now!=null&&now==previous)stable+1 else 0
                        previous=now
                        stable>=2
                    }
                    previewBoundary="touch"
                    button.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
                    previewBoundary="ready"
                    waitForText("Bereit zur Ausstellung")
                }catch(problem:Throwable){
                    android.util.Log.e("MadrastyNativeQA","Native invoice first preview boundary: $previewBoundary; reviewEditOnly=$reviewEditOnly")
                    runCatching{captureProfile("finance-custom-first-preview-diagnostic",fullWindow=true)}
                    throw problem
                }
            }
            if(reviewEditOnly){
                fun visible(match:SemanticsMatcher):SemanticsNodeInteraction{
                    compose.waitUntil(30_000){compose.onAllNodes(match).fetchSemanticsNodes().size==1}
                    val node=compose.onNode(match)
                    if(!node.isDisplayed())node.performScrollTo()
                    return node.assertIsDisplayed()
                }
                fun assertNoIssue(){
                    assertTrue("A preview must never issue an invoice",rows(pupilInvoiceRead).isEmpty())
                    assertEquals("Family invoice scope changed before confirmation",initialFamily,read(familyRead).toString())
                }
                fun assertReview(minor:String,stage:String){
                    assertEquals(issueRoute,nav.value.page)
                    visible(hasText("Vorschau",substring=true) and hasText(month,substring=true))
                    visible(hasText(childName,substring=true))
                    visible(hasText(dueLabel,substring=true) and hasText("$month-25",substring=true))
                    visible(hasText(lineDe,substring=true))
                    val total=hasText("Gesamt",substring=true) and hasText(minor,substring=true)
                    // Both the aggregate review and selected pupil expose the
                    // same total for this exact one-pupil preview. Check each
                    // real rendering independently, never an arbitrary first.
                    visible(hasTestTag("finance-preview-summary-total-EUR") and total)
                    visible(hasTestTag("finance-preview-pupil-total-$child") and total)
                    visible(hasText("Bereit zur Ausstellung")).let{captureProfile("finance-custom-review-edit-"+stage,region=it)}
                    assertNoIssue()
                    visible(hasClickAction() and hasText("Ausstellung bestätigen")).assertIsEnabled()
                }
                assertReview("45.00 EUR","first-ready")
                visible(hasClickAction() and hasText("Bearbeitung fortsetzen")).assertIsEnabled().performTouchInput{click()}
                visible(hasTestTag("finance-month-open") and hasClickAction()).assertTextContains(monthDisplay)
                visible(dueControl).assertTextContains(dueDisplay)
                visible(hasText("Ausgewählt: 1"))
                visible(hasText(childName,substring=true) and isSelected())
                visible(hasSetTextAction() and hasText("Position auf Arabisch")).assertTextContains(lineAr)
                visible(hasSetTextAction() and hasText("Position auf Deutsch")).assertTextContains(lineDe)
                visible(hasSetTextAction() and hasText("Betrag")).assertTextContains("45.00")
                compose.onAllNodesWithText("Ausstellung bestätigen").assertCountEquals(0)
                assertNoIssue()
                fill("Betrag","46.23")
                visible(hasClickAction() and hasText("Vorschau")).assertIsEnabled().performTouchInput{click()}
                waitForText("Bereit zur Ausstellung")
                assertReview("46.23 EUR","fresh-ready")
                compose.onAllNodes(hasText("Gesamt",substring=true) and hasText("45.00 EUR",substring=true)).assertCountEquals(0)
                // The exact scoped empty provider baseline has passed; arm
                // only the upcoming visible confirmation, never the previews.
                val approval=context.filesDir.resolve("native-qa-invoice-revised-confirmation-armed")
                assertTrue(approval.createNewFile())
                val save=visible(hasClickAction() and hasText("Ausstellung bestätigen",substring=false))
                save.assertIsEnabled().performTouchInput{click()}
                val ready=context.filesDir.resolve("native-qa-final-finance-ready")
                val release=context.filesDir.resolve("native-qa-final-finance-release")
                compose.waitUntil(20_000){ready.isFile}
                try{
                    save.assertIsDisplayed().assertIsNotEnabled()
                    compose.onNodeWithText("Ausgestellt: 1 · Vorhanden: 0 · Übersprungen: 0").assertDoesNotExist()
                    save.performTouchInput{click()}
                    save.assertIsNotEnabled()
                    compose.onNodeWithText("Ausgestellt: 1 · Vorhanden: 0 · Übersprungen: 0").assertDoesNotExist()
                    captureProfile("finance-custom-review-edit-held",region=save)
                }finally{
                    assertTrue(release.createNewFile())
                }
                val receipt=visible(hasText("Ausgestellt: 1 · Vorhanden: 0 · Übersprungen: 0",substring=false))
                assertEquals(issueRoute,nav.value.page)
                val scoped=rows(pupilInvoiceRead).single()
                val issuedId=scoped.getString("id")
                val confirmed=read("/finance/invoices/$issuedId")
                assertEquals(child,confirmed.getString("studentId"))
                assertEquals(month,confirmed.getString("period"))
                assertEquals("$month-25",confirmed.getString("dueDate"))
                assertEquals("monthly",confirmed.getString("kind"))
                assertEquals("custom_monthly",confirmed.getString("pricingSource"))
                assertEquals("EUR",confirmed.getString("currency"))
                assertEquals(4623L,confirmed.getLong("totalMinor"))
                assertEquals(4623L,confirmed.getLong("balanceMinor"))
                assertEquals(0L,confirmed.getLong("allocatedMinor"))
                assertEquals("unpaid",confirmed.getString("state"))
                assertEquals(0,confirmed.getJSONArray("receiptIds").length())
                val lines=confirmed.getJSONArray("lines")
                assertEquals(1,lines.length())
                val line=lines.getJSONObject(0)
                assertEquals(4623L,line.getLong("amountMinor"))
                assertEquals(lineAr,line.getString("titleAr"))
                assertEquals(lineDe,line.getString("titleDe"))
                val currentFamily=read(familyRead)
                assertEquals(JSONObject(checkNotNull(initialFamily)).getJSONArray("children").toString(),
                    currentFamily.getJSONArray("children").toString())
                val total=currentFamily.getJSONArray("totals").getJSONObject(0)
                assertEquals(4623L,total.getLong("issuedMinor"))
                assertEquals(4623L,total.getLong("balanceMinor"))
                assertEquals(0L,total.getLong("allocatedMinor"))
                captureProfile("finance-custom-review-edit-issued",region=receipt)
                click("Zurück")
                compose.waitUntil(30_000){
                    (nav.value.page as? WorkspacePage.Invoices)?.let{it.id==null&&it.family==family&&it.period==month}==true
                }
                val familyControl=visible(hasTestTag("finance-family-issue-$child") and hasClickAction())
                captureProfile("finance-custom-review-edit-returned",region=familyControl)
                assertEquals(issuedId,rows(pupilInvoiceRead).single().getString("id"))
                assertTrue(context.filesDir.resolve("native-qa-invoice-revised-confirmation-verified").createNewFile())
                return
            }
            captureWorkflowMatrix("admin-family-custom-review",language,dark,"Bereit zur Ausstellung","جاهزة للإصدار",anchorTag="finance-preview-pupil-total-$child",scroll=true)
            assertTrue("Preview can never issue the invoice",rows(pupilInvoiceRead).isEmpty())
            assertEquals("Family scope unchanged until explicit confirmation",initialFamily,read(familyRead).toString())
            compose.onNode(hasClickAction() and hasText("Ausstellung bestätigen",substring=false)).performScrollTo().assertIsDisplayed().assertIsEnabled()
            click("Ausstellung bestätigen")
            waitForText("Ausgestellt: 1 · Vorhanden: 0 · Übersprungen: 0")
            val created=rows("/finance/invoices?limit=25&studentId=$child&period=$month").single()
            val invoiceId=created.getString("id")
            val invoice=read("/finance/invoices/$invoiceId")
            assertEquals(4500L,invoice.getLong("totalMinor"));assertEquals("custom_monthly",invoice.getString("pricingSource"))
            captureWorkflowMatrix("admin-family-custom-issued",language,dark,"Ausgestellt:","اتصدرت",scroll=true)
            click("Zurück")
            compose.waitUntil(30_000){nav.value.page is WorkspacePage.Invoices&&(nav.value.page as WorkspacePage.Invoices).family==family}
            val afterIssue=read("/finance/families/$family?period=$month")
            val total=afterIssue.getJSONArray("totals").getJSONObject(0)
            assertEquals(4500L,total.getLong("issuedMinor"));assertEquals(4500L,total.getLong("balanceMinor"))
            captureWorkflowMatrix("admin-family-open-invoice",language,dark,"Familienrechnungen","فواتير العائلات","finance-family-issue-$child",true)
            click("Zurück")
            compose.waitUntil(30_000){compose.onAllNodes(hasSetTextAction() and hasText(searchLabel,substring=false)).fetchSemanticsNodes().size==1}
            field(searchLabel).assertTextContains(familyName,substring=true)
            assertBillingMonth(month)
            // Preserve the actual school schedule and use a future start.
            // Begin at 08:00, then choose 09:00 through the real Material3
            // clock dial, rather than merely confirming the existing time.
            originalSchedule=read("/finance/automatic-billing")
            val prior=checkNotNull(originalSchedule)
            request("/finance/automatic-billing",JSONObject().put("enabled",false).put("startMonth",nextMonth)
                .put("issueDay",1).put("issueTime","08:00").put("revision",prior.getInt("revision")),"PUT")
            click("Automatische Monatsrechnungen")
            compose.waitUntil(30_000){nav.value.page is WorkspacePage.FeeSettings}
            waitForText("Automatische Monatsrechnungen")
            clickWorkflowControl("automatic-billing-edit","Automatische Rechnungsausstellung bearbeiten",scroll=true)
            fill("Ausstellungstag","20")
            clickWorkflowControl("automatic-issue-time","Uhrzeit (HH:mm)",scroll=true)
            // Material3 ClockText exposes a 24-hour content description.
            // Resolve its localized resource in the two possible window
            // contexts; restrict the actual click to this open dialog.
            val hourResource=context.resources.getIdentifier("m3c_time_picker_hour_24h_suffix","string",context.packageName)
            assertNotEquals(0,hourResource)
            val german=android.content.res.Configuration(context.resources.configuration).apply{setLocale(java.util.Locale.GERMAN)}
            val germanResources=context.createConfigurationContext(german).resources
            val hourLabel=context.getString(hourResource,9)
            val germanHourLabel=germanResources.getString(hourResource,9)
            val nine=(hasContentDescription(hourLabel) or hasContentDescription(germanHourLabel)) and hasClickAction() and hasAnyAncestor(isDialog())
            compose.waitUntil(30_000){compose.onAllNodes(nine).fetchSemanticsNodes().size==1}
            compose.onNode(nine).assertIsDisplayed().assertIsEnabled().performClick()
            clickWorkflowControl("automatic-issue-time-confirm","Auswählen",dialog=true)
            compose.onNodeWithTag("automatic-issue-time").assertTextContains("09:00",substring=true)
            click("Automatisch ausstellen")
            clickWorkflowControl("automatic-billing-save","Speichern",scroll=true)
            compose.waitUntil(30_000){compose.onAllNodesWithText("Nächste geplante Ausstellung:",substring=true).fetchSemanticsNodes().isNotEmpty()}
            val configured=read("/finance/automatic-billing")
            assertTrue(configured.getBoolean("enabled"));assertEquals(20,configured.getInt("issueDay"))
            assertEquals("09:00",configured.getString("issueTime"));assertEquals(nextMonth,configured.getString("startMonth"))
            assertFalse(configured.isNull("nextIssueAt"))
            captureWorkflowMatrix("admin-automatic-schedule",language,dark,"Nächste geplante Ausstellung:","موعد الإصدار التالي المخطط:",scroll=true)
            request("/finance/automatic-billing",JSONObject().put("enabled",prior.getBoolean("enabled")).put("startMonth",prior.getString("startMonth"))
                .put("issueDay",prior.getInt("issueDay")).put("issueTime",prior.getString("issueTime")).put("revision",configured.getInt("revision")),"PUT")
            originalSchedule=null
            signOut()
            compose.runOnIdle{nav.value=SchoolNavigation().apply{open(WorkspacePage.Invoices(invoiceId))}}
            signIn("guardian-race",Persona.Guardian)
            assertEquals(4500L,read("/finance/invoices/$invoiceId").getLong("totalMinor"))
            compose.waitUntil(30_000){compose.onAllNodesWithText("45,00",substring=true).fetchSemanticsNodes().isNotEmpty()}
            captureWorkflowMatrix("payer-custom-invoice",language,dark,"Rechnungsdetails","تفاصيل الفاتورة",exactMarker=true)
            signOut()
            signIn("guardian-other",Persona.Guardian)
            runBlocking(Dispatchers.Main.immediate){denied(404){model.schoolRequest("/finance/invoices/$invoiceId")}}
        }finally{
            originalSchedule?.let{prior->
                if(model.session?.actor?.persona==Persona.Admin){
                    val actual=read("/finance/automatic-billing")
                    if(actual.getInt("revision")!=prior.getInt("revision"))
                        request("/finance/automatic-billing",JSONObject().put("enabled",prior.getBoolean("enabled")).put("startMonth",prior.getString("startMonth"))
                            .put("issueDay",prior.getInt("issueDay")).put("issueTime",prior.getString("issueTime")).put("revision",actual.getInt("revision")),"PUT")
                }
            }
            if(model.session!=null){instrumentation.runOnMainSync{model.signOut(false)};compose.waitUntil(45_000){!model.pending}}
            compose.waitForIdle()
            instrumentation.runOnMainSync{store.clear()}
        }
    }

    @Test fun nativeAdminContactBroadcastBothCohorts(){
        val store=ViewModelStore()
        val language=mutableStateOf("de")
        val dark=mutableStateOf(false)
        lateinit var model:IdentityViewModel
        val nav=mutableStateOf(SchoolNavigation().apply{choose(SchoolTab.Messages)})
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun signIn(principal:String,persona:Persona){
            instrumentation.runOnMainSync{model.signIn(email(principal),password)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure);assertEquals(persona,model.session?.actor?.persona)
        }
        fun signOut(){
            instrumentation.runOnMainSync{model.signOut(false)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure);assertNull(model.session)
        }
        fun click(label:String,substring:Boolean=false){
            val target=hasClickAction() and hasText(label,substring=substring) and isEnabled()
            compose.waitUntil(30_000){compose.onAllNodes(target).fetchSemanticsNodes().size==1}
            val node=compose.onNode(target)
            if(!node.isDisplayed())node.performScrollTo()
            node.assertIsDisplayed().assertIsEnabled().performClick()
        }
        fun fill(label:String,value:String){
            val target=hasSetTextAction() and hasText(label,substring=false)
            compose.waitUntil(30_000){compose.onAllNodes(target).fetchSemanticsNodes().size==1}
            val field=compose.onNode(target)
            // Real editor focus before typing, rather than a semantics-only
            // replacement that may leave the emulator window unfocused.
            // No submission, Back key, duplicate write or IME waiver.
            field.performScrollTo().assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
            field.assertIsFocused()
            field.performTextReplacement(value)
            field.assertTextContains(value,substring=false)
            try{
                awaitFocusedImeHidden()
                field.assertTextContains(value,substring=false)
            }catch(problem:Throwable){
                val focused=compose.onAllNodes(target and isFocused()).fetchSemanticsNodes().size
                var rootSummary=""
                instrumentation.runOnMainSync{
                    val roots=android.view.inspector.WindowInspector.getGlobalWindowViews()
                    val own=roots.filter{it.context.packageName==context.packageName&&it.isAttachedToWindow&&it.isShown&&it.rootWindowInsets!=null}
                    rootSummary="roots="+roots.size+"; allWindowFocused="+roots.count{it.hasWindowFocus()}+
                        "; ownFocused="+own.count{it.hasWindowFocus()}+"; ownHasFocusedView="+own.count{it.findFocus()!=null}
                }
                android.util.Log.e("MadrastyNativeQA","Broadcast editor IME: fieldFocused=$focused; "+rootSummary)
                runCatching{captureProfile("admin-broadcast-ime-field-failure",fullWindow=true)}
                throw problem
            }
        }
        fun rows(path:String)=runBlocking(Dispatchers.Main.immediate){array(model.schoolRequest(path))}.let{value->(0 until value.length()).map(value::getJSONObject)}
        val publications=mutableMapOf<String,String>()
        try{
            compose.setContent {
                InterfaceLanguageProvider(language.value,{language.value=it}){
                    SchoolTheme(darkMode=dark.value){Surface{
                        val session=model.session
                        if(session==null)IdentityScreen(model,null){}
                        else key(session.actor,nav.value){SchoolWorkspace(model,session,nav.value)}
                    }}
                }
            }
            compose.waitUntil(30_000){!model.pending}
            signIn("admin",Persona.Admin)
            assertNull(model.failure)
            for((kind,label) in listOf("all_guardians" to "Alle Sorgeberechtigten","all_teachers" to "Alle Lehrkräfte")){
                compose.runOnIdle{nav.value=SchoolNavigation().apply{choose(SchoolTab.Messages)}}
                compose.onAllNodesWithTag("contact-compose-broadcast").assertCountEquals(0)
                compose.runOnIdle{nav.value.open(WorkspacePage.Broadcasts())}
                compose.waitUntil(30_000){nav.value.page is WorkspacePage.Broadcasts}
                assertNull((nav.value.page as WorkspacePage.Broadcasts).announcement)
                click(label)
                val title="Native QA $kind "+id("ahmed").take(8)
                val message="Synthetische Mitteilung $kind"
                fill("Titel",title)
                fill("Text der Mitteilung",message)
                val preview=compose.onNode(hasClickAction() and hasText("Vorschau erstellen",substring=false))
                if(!preview.isDisplayed())preview.performScrollTo()
                preview.assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
                try{waitForText("Veröffentlichung bestätigen")}
                catch(failure:ComposeTimeoutException){
                    runCatching{captureProfile("admin-broadcast-$kind-preview-failure",fullWindow=true)}
                    throw failure
                }
                captureWorkflowMatrix("admin-broadcast-$kind-preview",language,dark,"Veröffentlichung bestätigen","تأكيد النشر",scroll=true,exactMarker=true)
                click("Veröffentlichung bestätigen")
                compose.waitUntil(30_000){compose.onAllNodesWithText("Mitteilung veröffentlicht",substring=true).fetchSemanticsNodes().isNotEmpty()}
                val record=rows("/broadcasts?limit=100").single{it.getJSONObject("copy").getJSONObject("de").getString("title")==title}
                assertEquals(kind,record.getJSONObject("audience").getString("kind"))
                assertEquals(message,record.getJSONObject("copy").getJSONObject("ar").getString("body"))
                assertTrue(record.getInt("recipientCount")>0)
                publications[kind]=record.getString("id")
            }
            signOut()
            val guardianPublication=publications.getValue("all_guardians")
            val teacherPublication=publications.getValue("all_teachers")
            val deliveredThreads=mutableSetOf<String>()
            for((principal,persona,pub) in listOf(Triple("guardian-ar",Persona.Guardian,guardianPublication),Triple("teacher",Persona.Teacher,teacherPublication))){
                compose.runOnIdle{nav.value=SchoolNavigation().apply{open(WorkspacePage.Broadcasts(pub))}}
                signIn(principal,persona)
                val cohort=if(persona==Persona.Guardian)"all_guardians" else "all_teachers"
                val title="Native QA "+cohort+" "+id("ahmed").take(8)
                compose.waitUntil(45_000){nav.value.page is WorkspacePage.Thread}
                val thread=(nav.value.page as WorkspacePage.Thread).id
                val entry=runBlocking(Dispatchers.Main.immediate){JSONObject(model.schoolRequest("/broadcasts/inbox/$pub")).getJSONObject("data")}
                assertEquals(entry.getString("threadId"),thread)
                for(other in deliveredThreads)runBlocking(Dispatchers.Main.immediate){denied(404){model.schoolRequest("/threads/$other")}}
                assertTrue("Recipients must have separate private threads",deliveredThreads.add(thread))
                val message=rows("/threads/$thread/messages?limit=100").single{it.getString("id")==entry.getString("messageId")}
                assertEquals("Synthetische Mitteilung $cohort",message.getString("body"))
                compose.waitUntil(30_000){compose.onAllNodesWithText(title,substring=true).fetchSemanticsNodes().isNotEmpty()}
                compose.onNodeWithText("Synthetische Mitteilung $cohort",substring=true).assertExists()
                waitForText("Broadcast")
                captureWorkflowMatrix("received-broadcast-$principal",language,dark,"Broadcast","رسالة جماعية")
                val excluded=if(persona==Persona.Guardian)teacherPublication else guardianPublication
                runBlocking(Dispatchers.Main.immediate){denied(404){model.schoolRequest("/broadcasts/inbox/$excluded")}}
                signOut()
            }
        }finally{
            if(model.session!=null){instrumentation.runOnMainSync{model.signOut(false)};compose.waitUntil(45_000){!model.pending}}
            compose.waitForIdle()
            instrumentation.runOnMainSync{store.clear()}
        }
    }


    @Test fun nativePromotedTeacherSwitchesAdminAndReturnsToTeaching(){
        val scopeVariant=InstrumentationRegistry.getArguments().getString("scopeVariant")
        val heldScopeRead=scopeVariant=="held-teacher-read"
        val dirtyRoleProfile=scopeVariant=="dirty-role-profile"
        assertTrue(scopeVariant==null||heldScopeRead||dirtyRoleProfile)
        val store=ViewModelStore()
        val language=mutableStateOf("de")
        val dark=mutableStateOf(false)
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(context.applicationContext as Application))[IdentityViewModel::class.java]
        }
        fun signIn(principal:String,persona:Persona){
            instrumentation.runOnMainSync{model.signIn(email(principal),password)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure);assertEquals(persona,model.session?.actor?.persona)
        }
        fun signOut(){
            instrumentation.runOnMainSync{model.signOut(false)}
            compose.waitUntil(45_000){!model.pending}
            assertNull(model.failure);assertNull(model.session)
        }
        fun root(){
            signIn("admin",Persona.Admin)
            assertNull(model.failure)
        }
        fun click(label:String){
            val target=hasClickAction() and hasText(label,substring=false) and isEnabled()
            compose.waitUntil(30_000){compose.onAllNodes(target).fetchSemanticsNodes().size==1}
            val node=compose.onNode(target)
            if(!node.isDisplayed())node.performScrollTo()
            node.assertIsDisplayed().assertIsEnabled().performClick()
        }
        fun request(path:String,body:JSONObject?=null,method:String="GET")=runBlocking(Dispatchers.Main.immediate){
            model.schoolRequest(path,body,method,if(method=="GET")null else java.util.UUID.randomUUID().toString())
        }
        val account=id("teacher-other")
        val membership="/staff/$account/admin-membership"
        var promotedRevision:Int?=null
        try{
            compose.setContent {
                InterfaceLanguageProvider(language.value,{language.value=it}){
                    SchoolTheme(darkMode=dark.value){Surface{IdentityScreen(model,null){}}}
                }
            }
            compose.waitUntil(30_000){!model.pending}
            root()
            val candidate=array(request("/staff/admin-candidates?q="+android.net.Uri.encode(email("teacher-other")))).getJSONObject(0)
            assertEquals(account,candidate.getString("accountId"))
            val promoted=JSONObject(request(membership,JSONObject().put("enabled",true).put("revision",candidate.getInt("revision")),"PATCH")).getJSONObject("data")
            promotedRevision=promoted.getInt("revision")
            assertEquals(account,promoted.getString("accountId"))
            signOut()
            signIn("teacher-other",Persona.Teacher)
            val teacherActor=checkNotNull(model.session).actor
            assertEquals(account,teacherActor.accountId)
            val teaching=array(request("/me/teaching"))
            assertTrue("The promoted teacher must retain actual teaching assignments",teaching.length()>0)
            val before=teaching.toString()
            assertTrue(checkNotNull(model.session).personas.contains(Persona.Admin))
            if(dirtyRoleProfile){
                val role=compose.onNodeWithTag("workspace-role-switch")
                openAccountMenu()
                role.assertIsDisplayed().assertTextContains("Ansicht wechseln")
                instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
                compose.waitUntil(10_000){compose.onAllNodesWithTag("workspace-role-switch").fetchSemanticsNodes().isEmpty()}
                openProfileFromAccountMenu(teacher=true)
                waitForText("Mein Profil")
                val original=JSONObject(request("/account/profile")).getJSONObject("data").getJSONObject("staff")
                val staged="+491700009961"
                val phone=compose.onNode(hasSetTextAction() and hasText("Handynummer",substring=false))
                click("Bearbeiten")
                phone.performScrollTo().performTouchInput{click()}
                phone.performTextReplacement(staged)
                dismissVisibleImeUsingSystemBack{phone.assertTextContains(staged).assertIsFocused()}
                compose.onNodeWithTag("workspace-account-menu").assertDoesNotExist()
                role.assertDoesNotExist()
                click("Zurück")
                val keep=compose.onNodeWithTag("profile-discard-cancel")
                keep.assertIsDisplayed().assertTextContains("Weiter bearbeiten").performClick()
                phone.performScrollTo().assertTextContains(staged).assertIsFocused()
                assertEquals(teacherActor,model.session?.actor)
                role.assertDoesNotExist()
                captureProfile("teacher-de-light-dirty-profile-role-kept",fullWindow=true)
                awaitFocusedImeHidden()
                click("Zurück")
                compose.onNodeWithTag("profile-discard-confirm").assertIsDisplayed().performClick()
                waitForText("Bearbeiten")
                val current=JSONObject(request("/account/profile")).getJSONObject("data").getJSONObject("staff")
                assertEquals(original.optString("phone"),current.optString("phone"))
                assertEquals(original.getInt("revision"),current.getInt("revision"))
                click("Zurück")
                openAccountMenu()
                clickWorkflowControl("workspace-role-switch","Ansicht wechseln",popup=true)
                compose.waitUntil(35_000){!model.pending&&model.session?.actor?.persona==Persona.Admin}
                val adminActor=checkNotNull(model.session).actor
                assertEquals(teacherActor.accountId,adminActor.accountId)
                assertEquals(teacherActor.sessionId,adminActor.sessionId)
                val admin=hasClickAction() and hasText("Admin",substring=false) and isEnabled()
                compose.waitUntil(20_000){compose.onAllNodes(admin).fetchSemanticsNodes().size==1}
                captureProfile("teacher-de-light-dirty-profile-role-returned",fullWindow=true)
                signOut()
                return
            }
            if(heldScopeRead){
                assertEquals("private-file",InstrumentationRegistry.getArguments().getString("fixtureMode"))
                waitForText("Meine Einsätze")
                val oldSurface=compose.onNodeWithText("Meine Einsätze",substring=false)
                oldSurface.assertIsDisplayed()
                captureProfile("teacher-home-before-old-read",fullWindow=true)
                val armed=context.filesDir.resolve("native-qa-scope-armed")
                val ready=context.filesDir.resolve("native-qa-scope-ready")
                val masked=context.filesDir.resolve("native-qa-scope-masked")
                val release=context.filesDir.resolve("native-qa-scope-release")
                val released=context.filesDir.resolve("native-qa-scope-released")
                click("Mehr")
                waitForText("Unterricht")
                assertTrue(armed.createNewFile())
                click("Start")
                // The host signals ready only after the actual authorized
                // teaching endpoint returns 200, before its body delivery.
                compose.waitUntil(25_000){ready.isFile}
                assertFalse(release.exists())
                // The repository serializes the real role POST behind the
                // old authorized GET. Observe the app's transition first;
                // do not spend the remaining hold budget polling a label.
                fun pendingTransition()=
                    model.pending&&model.switchingPersona==Persona.Admin&&model.session?.actor==teacherActor
                fun activeAdmin()=model.session?.actor?.persona==Persona.Admin&&!model.pending
                val oldHeading=hasText("Meine Einsätze",substring=false)
                fun localizedTitle(lang:String):String{
                    val configuration=android.content.res.Configuration(context.resources.configuration)
                    configuration.setLocale(java.util.Locale.forLanguageTag(lang))
                    val localized=context.createConfigurationContext(configuration)
                    return localized.getString(R.string.nav_role_switch_loading,
                        localized.getString(R.string.nav_teacher_role),localized.getString(R.string.nav_admin))
                }
                val dialogTitle=hasText(localizedTitle("de"),substring=false)
                fun titleCount()=compose.onAllNodes(dialogTitle,useUnmergedTree=true).fetchSemanticsNodes().size
                fun dialogCount()=compose.onAllNodes(isDialog(),useUnmergedTree=true).fetchSemanticsNodes().size
                fun assertMasked(){
                    // Clearing semantics removes accessible descendants from
                    // the merged tree; the debug unmerged tree may retain
                    // children behind a clearing node and is not a leak oracle.
                    compose.onNode(oldHeading).assertDoesNotExist()
                    compose.onNodeWithTag("workspace-account-menu").assertDoesNotExist()
                    assertFalse("The held response was released before the real mask",release.exists()||released.exists())
                    compose.runOnIdle{assertTrue("Actual Teacher→Admin transition must still be pending",pendingTransition())}
                }
                try{
                    openAccountMenu()
                    clickWorkflowControl("workspace-role-switch","Ansicht wechseln",popup=true)
                    compose.waitUntil(1_500){pendingTransition()||activeAdmin()}
                    assertFalse("Admin was already active before the held response could be deliberately released",activeAdmin())
                    assertTrue("Role action did not enter the real pending Teacher→Admin state",pendingTransition())
                    // Save the real renderer sample before any title polling
                    // so a separate dialog matcher error cannot lose the image.
                    captureProfile("teacher-to-admin-pending-old-read",fullWindow=true)
                    assertMasked()
                    // A platform dialog uses a separate Compose owner and
                    // need not expose the heading as a descendant in the
                    // merged tree. Still require real localized heading,
                    // visible to the user, and one real dialog semantics root.
                    compose.waitUntil(1_500){activeAdmin()||titleCount()==1&&dialogCount()==1}
                    assertMasked()
                    compose.onNode(dialogTitle,useUnmergedTree=true).assertIsDisplayed()
                    assertEquals("Expected one real pending-role dialog root",1,dialogCount())
                    assertMasked()
                }catch(problem:Throwable){
                    runCatching{captureProfile("teacher-to-admin-pending-diagnostic",fullWindow=true)}
                    val detail=runCatching{
                        val arTitle=hasText(localizedTitle("ar"),substring=false)
                        "pending="+model.pending+",target="+model.switchingPersona+
                            ",persona="+model.session?.actor?.persona+",titleDE="+titleCount()+
                            ",titleAR="+compose.onAllNodes(arTitle,useUnmergedTree=true).fetchSemanticsNodes().size+
                            ",dialogs="+dialogCount()+",oldHeading="+
                            compose.onAllNodes(oldHeading,useUnmergedTree=true).fetchSemanticsNodes().size+
                            ",released="+released.exists()
                    }.getOrDefault("renderer diagnostic unavailable")
                    android.util.Log.e("MadrastyNativeQA","Held Teacher transition: "+detail)
                    throw AssertionError("Held Teacher transition: "+detail,problem)
                }
                assertTrue(masked.createNewFile())
                assertTrue(release.createNewFile())
                compose.waitUntil(20_000){released.isFile&&released.length()>0}
                assertTrue(released.readText().trim() in setOf("forwarded","aborted"))
                compose.waitUntil(30_000){!model.pending&&model.session?.actor?.persona==Persona.Admin}
                val adminActor=checkNotNull(model.session).actor
                assertEquals(teacherActor.accountId,adminActor.accountId)
                assertEquals(teacherActor.sessionId,adminActor.sessionId)
                oldSurface.assertDoesNotExist()
                val adminRoot=hasClickAction() and hasText("Admin",substring=false) and isEnabled() and !hasTestTag("workspace-role-switch")
                compose.waitUntil(20_000){compose.onAllNodes(adminRoot).fetchSemanticsNodes().size==1}
                oldSurface.assertDoesNotExist()
                captureProfile("admin-home-after-old-read-release",fullWindow=true)
                compose.onNode(adminRoot).assertIsDisplayed().performClick()
                waitForText("Finanzen")
                click("Finanzen")
                waitForText("Finanzübersicht")
                click("Rechnungen")
                waitForText("Rechnungen")
                oldSurface.assertDoesNotExist()
                click("Zurück")
                waitForText("Finanzübersicht")
                click("Zurück")
                waitForText("Finanzen")
                openAccountMenu()
                clickWorkflowControl("workspace-role-switch","Ansicht wechseln",popup=true)
                compose.waitUntil(30_000){!model.pending&&model.session?.actor?.persona==Persona.Teacher}
                assertEquals(teacherActor,model.session?.actor)
                waitForText("Meine Einsätze")
                assertEquals(before,array(request("/me/teaching")).toString())
                signOut()
                return
            }
            click("Mehr")
            waitForText("Unterricht")
            openAccountMenu()
            clickWorkflowControl("workspace-role-switch","Ansicht wechseln",popup=true)
            compose.waitUntil(45_000){!model.pending&&model.session?.actor?.persona==Persona.Admin}
            assertEquals(teacherActor.accountId,model.session?.actor?.accountId)
            assertEquals(teacherActor.sessionId,model.session?.actor?.sessionId)
            assertNull(model.failure)
            val rights=decodeSchoolCapabilityAccess(request("/auth/capabilities"))
            assertTrue(rights.keys.containsAll(listOf("school.manage","students.manage","finance.issue","comms.publish")))
            assertFalse(rights.mayManageStaffAccess)
            val operational=hasClickAction() and hasText("Admin",substring=false) and isEnabled() and !hasTestTag("workspace-role-switch")
            compose.waitUntil(30_000){compose.onAllNodes(operational).fetchSemanticsNodes().size==1}
            compose.onNode(operational).assertIsDisplayed().assertIsEnabled().performClick()
            waitForText("Finanzen")
            compose.onNode(hasClickAction() and hasText("Rechnungen",substring=false)).assertDoesNotExist()
            captureWorkflowMatrix("teacher-admin-operational-menu",language,dark,"Finanzen","الرسوم والمدفوعات",scroll=true,exactMarker=true)
            // Finance functionality remains operational for an ordinary Admin;
            // it is now reached through the single finance destination.
            click("Finanzen")
            waitForText("Finanzübersicht")
            click("Rechnungen")
            val invoiceHeading=hasText("Rechnungen",substring=false) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)
            compose.waitUntil(30_000){compose.onAllNodes(invoiceHeading).fetchSemanticsNodes().size==1}
            compose.onNode(invoiceHeading).assertIsDisplayed()
            assertEquals(teacherActor.accountId,model.session?.actor?.accountId)
            assertEquals(teacherActor.sessionId,model.session?.actor?.sessionId)
            click("Zurück")
            waitForText("Finanzübersicht")
            click("Zurück")
            waitForText("Finanzen")
            // Staff creation is direct Auth provisioning; guardian invitations live only on the exact guardian profile.
            compose.onNodeWithText("Einladungen",substring=false).assertDoesNotExist()
            compose.onNodeWithText("Lehrkraft einladen",substring=false).assertDoesNotExist()
            click("Lehrkräfte und Verwaltung")
            waitForText("Lehrkräfte")
            // Ordinary Admin can provision Teacher but cannot add Admin.
            click("Admins")
            compose.onNodeWithTag("staff-create-admin-role").assertDoesNotExist()
            click("Lehrkräfte")
            click("+ Hinzufügen")
            waitForText("Konto erstellen")
            compose.onNodeWithTag("staff-create-admin-role").assertDoesNotExist()
            val suffix=java.util.UUID.randomUUID().toString().replace("-","").take(12)
            val staffName="QA Native Direct $suffix"
            val staffEmail=email("teacher-other").substringBefore(".")+".native-direct-$suffix@madrasty.invalid"
            val filledStaffFields=mutableListOf<Triple<String,String?,Boolean>>()
            fun staffField(label:String)=hasSetTextAction() and hasText(label,substring=false)
            fun assertStaffField(label:String,value:String?,secret:Boolean){
                val field=compose.onNode(staffField(label))
                if(secret)field.assert(SemanticsMatcher.keyIsDefined(SemanticsProperties.Password))
                else assertEquals(value,field.fetchSemanticsNode().config[SemanticsProperties.EditableText].text)
            }
            fun fillStaff(label:String,value:String,secret:Boolean=false){
                val target=staffField(label)
                compose.waitUntil(30_000){compose.onAllNodes(target).fetchSemanticsNodes().size==1}
                val field=compose.onNode(target)
                // Type through actual user-facing touch targets. Do not force
                // the OS keyboard to close and reopen between every field.
                field.performScrollTo().assertIsDisplayed().assertIsEnabled().performTouchInput{click()}
                field.assertIsFocused()
                if(secret)field.assert(SemanticsMatcher.keyIsDefined(SemanticsProperties.Password))
                field.performTextReplacement(value)
                assertStaffField(label,if(secret)null else value,secret)
                // Never retain raw password in the diagnostic/verification list.
                filledStaffFields.add(Triple(label,if(secret)null else value,secret))
            }
            fillStaff("Dienstlicher Name",staffName)
            fillStaff("Dienstliche E-Mail",staffEmail)
            fillStaff("Passwort",password,secret=true)
            fillStaff("Neues Passwort bestätigen",password,secret=true)
            // Finish the continuous editing flow at the actual non-action title.
            // An ordinary touch can return the Android app window from the IME;
            // it cannot submit, navigate, dismiss a dialog or modify a field.
            val editorTitle=hasText("Konto erstellen",substring=false) and SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading) and !hasClickAction()
            compose.waitUntil(30_000){compose.onAllNodes(editorTitle).fetchSemanticsNodes().size==1}
            compose.onNode(editorTitle).performScrollTo().assertIsDisplayed().performTouchInput{click()}
            try{
                awaitFocusedImeHidden()
                filledStaffFields.forEach{(label,value,secret)->assertStaffField(label,value,secret)}
            }catch(problem:Throwable){
                var rootsSummary=""
                instrumentation.runOnMainSync{
                    val roots=android.view.inspector.WindowInspector.getGlobalWindowViews()
                    val own=roots.filter{it.context.packageName==context.packageName&&it.isAttachedToWindow&&it.isShown&&it.rootWindowInsets!=null}
                    rootsSummary="roots="+roots.size+"; allWindowFocused="+roots.count{it.hasWindowFocus()}+
                        "; ownFocused="+own.count{it.hasWindowFocus()}+"; ownHasFocusedView="+own.count{it.findFocus()!=null}
                }
                android.util.Log.e("MadrastyNativeQA","Staff editor final IME: "+rootsSummary)
                // Password-field screenshot and credential values intentionally omitted.
                throw problem
            }
            clickWorkflowControl("staff-create-submit","Konto erstellen",scroll=true)
            compose.waitUntil(45_000){compose.onAllNodesWithTag("staff-create-submit").fetchSemanticsNodes().isEmpty()}
            val provisioned=array(request("/school/staff?limit=20&query="+android.net.Uri.encode(staffName)))
            val created=(0 until provisioned.length()).map(provisioned::getJSONObject).single{it.getString("displayName")==staffName}
            assertEquals("teacher",created.getString("role"))
            assertEquals(staffEmail,created.getString("workEmail"))
            assertFalse(created.isNull("accountId"))
            compose.waitUntil(30_000){compose.onAllNodesWithTag("staff-provision-confirmed-name").fetchSemanticsNodes().size==1}
            compose.onNodeWithTag("staff-provision-confirmed-name").performScrollTo().assertTextContains(staffName,substring=true)
            val noInvite=hasText("Es wurde keine Einladung gesendet.",substring=true)
            compose.onAllNodes(noInvite).assertCountEquals(0)
            fun followButton(label:String){
                val target=hasText(label,substring=true) and hasClickAction() and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button) and isEnabled()
                compose.waitUntil(30_000){compose.onAllNodes(target).fetchSemanticsNodes().size==1}
                compose.onNode(target).performScrollTo().assertIsEnabled().performClick()
            }
            fun chooseRow(label:String){
                val target=hasText(label,substring=true) and hasClickAction() and isEnabled() and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.RadioButton)
                compose.waitUntil(30_000){compose.onAllNodes(target).fetchSemanticsNodes().size==1}
                compose.onNode(target).assertIsEnabled().performClick()
            }
            val yearRows=array(request("/school/years"))
            val activeYear=(0 until yearRows.length()).map(yearRows::getJSONObject).single{it.getString("state")=="active"}
            val yearId=activeYear.getString("id")
            val candidates=array(request("/school/classes?yearId="+yearId+"&limit=100"))
            val authorizedPrior=(0 until teaching.length()).map{teaching.getJSONObject(it).getString("classId")}.toSet()
            val target=(0 until candidates.length()).map(candidates::getJSONObject).first{it.getString("id") in authorizedPrior}
            val assignmentPath="/school/classes/"+target.getString("id")+"/assignments"
            val beforeFollow=array(request(assignmentPath)).toString()
            followButton("Zuordnung vervollständigen")
            val displayYear=de.madrasty.app.ui.formatSchoolDate(activeYear.getString("startsOn"),java.util.Locale.GERMAN)+" – "+de.madrasty.app.ui.formatSchoolDate(activeYear.getString("endsExclusive"),java.util.Locale.GERMAN)
            // Exactly one active year is now preselected; its visible control
            // still opens the authorized year options and preserves the choice.
            followButton(displayYear)
            chooseRow(displayYear)
            followButton("Klasse auswählen")
            chooseRow(target.getString("code"))
            followButton("Lehrkraft zuordnen")
            // The exact newly created teacher is the preselected action label,
            // not a same-name or first-list-row fallback. Opening does not write.
            val preferred=hasText(staffName,substring=true) and hasClickAction() and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button)
            compose.waitUntil(30_000){compose.onAllNodes(preferred).fetchSemanticsNodes().size==1}
            compose.onNode(preferred).performScrollTo().assertIsEnabled().performClick()
            val selectedStaff=hasText(staffName,substring=true) and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.RadioButton) and isSelected()
            compose.waitUntil(30_000){compose.onAllNodes(selectedStaff).fetchSemanticsNodes().size==1}
            compose.onNode(selectedStaff).assertIsSelected()
            // The unique signed account matched by ID/role/email is the selected radio, not just displayed text.
            androidx.test.espresso.Espresso.pressBack()
            compose.waitUntil(30_000){compose.onAllNodes(preferred).fetchSemanticsNodes().size==1}
            // The exact approved assignment form has a separate required
            // subject and defaults to the signed current eligible date bounds.
            // Merely opening these controls must not assign or provision again.
            val options=JSONObject(request("/school/publishing-options")).getJSONObject("data")
            val expectedFrom=maxOf(options.getString("schoolDate"),activeYear.getString("startsOn"),created.getString("activeFrom"))
            val expectedUntil=minOf(activeYear.getString("endsExclusive"),if(created.isNull("activeUntil"))activeYear.getString("endsExclusive") else created.getString("activeUntil"))
            fun assertDateField(label:String,value:String){
                val field=hasSetTextAction() and hasText(label,substring=false)
                compose.waitUntil(30_000){compose.onAllNodes(field).fetchSemanticsNodes().size==1}
                compose.onNode(field).performScrollTo().assertIsDisplayed().assertTextContains(value,substring=false)
            }
            assertDateField("Gültig ab (YYYY-MM-DD)",expectedFrom)
            assertDateField("Gültig bis (ausschließlich, YYYY-MM-DD)",expectedUntil)
            val subjects=array(request("/school/subjects"))
            val subject=(0 until subjects.length()).map(subjects::getJSONObject).single{it.getString("code")=="FIQH"}
            followButton("Fachunterricht")
            val subjectRow=hasText(subject.getString("nameDe"),substring=true) and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.RadioButton)
            compose.waitUntil(30_000){compose.onAllNodes(subjectRow).fetchSemanticsNodes().size==1}
            val subjectOption=compose.onNode(subjectRow)
            if(!subjectOption.isDisplayed())subjectOption.performScrollTo()
            subjectOption.assertIsDisplayed().assertIsNotSelected()
            androidx.test.espresso.Espresso.pressBack()
            val requiredSave=hasClickAction() and hasText("Speichern",substring=false) and SemanticsMatcher.expectValue(SemanticsProperties.Role,Role.Button)
            compose.waitUntil(30_000){compose.onAllNodes(requiredSave).fetchSemanticsNodes().size==1}
            compose.onNode(requiredSave).performScrollTo().assertIsDisplayed().assertIsNotEnabled()
            assertEquals(beforeFollow,array(request(assignmentPath)).toString())
            assertEquals(1,array(request("/school/staff?limit=20&query="+android.net.Uri.encode(staffName))).length())
            // Assignment is owned by the exact teacher profile, not a direct
            // Admin-root page. Follow the actual visible Back chain.
            click("Zurück")
            compose.waitUntil(30_000){compose.onAllNodesWithTag("staff-provision-confirmed-name").fetchSemanticsNodes().size==1}
            compose.onNodeWithTag("staff-provision-confirmed-name").performScrollTo().assertIsDisplayed().assertTextContains(staffName,substring=true)
            assertEquals(beforeFollow,array(request(assignmentPath)).toString())
            click("Zurück")
            val teacherTab=hasText("Lehrkräfte",substring=false) and hasClickAction() and isSelected()
            compose.waitUntil(30_000){compose.onAllNodes(teacherTab).fetchSemanticsNodes().size==1}
            compose.onNode(teacherTab).performScrollTo().assertIsDisplayed().assertIsSelected()
            compose.onNodeWithTag("staff-provision-confirmed-name").assertDoesNotExist()
            click("Zurück")
            waitForText("Finanzen")
            openAccountMenu()
            clickWorkflowControl("workspace-role-switch","Ansicht wechseln",popup=true)
            compose.waitUntil(45_000){!model.pending&&model.session?.actor?.persona==Persona.Teacher}
            assertEquals(teacherActor,model.session?.actor)
            waitForText("Unterricht")
            assertEquals(before,array(request("/me/teaching")).toString())
            captureWorkflowMatrix("teacher-admin-return-teacher",language,dark,"Unterricht","الدرس")
            signOut()
        }finally{
            if(model.session!=null){instrumentation.runOnMainSync{model.signOut(false)};compose.waitUntil(45_000){!model.pending}}
            try{
                promotedRevision?.let{revision->
                    root()
                    val revoked=JSONObject(request(membership,JSONObject().put("enabled",false).put("revision",revision),"PATCH")).getJSONObject("data")
                    assertFalse((0 until revoked.getJSONArray("personas").length()).any{revoked.getJSONArray("personas").getString(it)=="admin"})
                    signOut()
                }
            }finally{
                if(model.session!=null){instrumentation.runOnMainSync{model.signOut(false)};compose.waitUntil(45_000){!model.pending}}
                compose.waitForIdle()
                instrumentation.runOnMainSync{store.clear()}
            }
        }
    }
}
