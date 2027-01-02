package de.madrasty.app.comms

import android.app.Application
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.res.Configuration
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import androidx.activity.compose.LocalActivityResultRegistryOwner
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.text.TextLayoutResult
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.test.platform.app.InstrumentationRegistry
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.FirstContactMessage
import de.madrasty.app.identity.FirstContactViewport
import androidx.compose.ui.platform.testTag
import org.json.JSONArray
import org.json.JSONObject
import de.madrasty.app.R
import de.madrasty.app.qa.withWindowDiagnostics
import de.madrasty.app.ui.SchoolTheme
import de.madrasty.app.ui.SchoolWorkspaceTheme
import de.madrasty.app.ui.SchoolShell
import de.madrasty.app.ui.SchoolPartition
import de.madrasty.app.ui.SchoolTab
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.InterfaceLanguageProvider
import androidx.compose.foundation.lazy.rememberLazyListState
import kotlinx.coroutines.launch
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import java.util.Locale
import java.time.LocalDate
import java.time.YearMonth

/** On-device production bubble layout evidence; no network or real school data. */
class CommunicationVisualTest {
    @get:Rule val compose=createComposeRule()
    @Test fun calendarIsAnIndependentMainDestinationForEachPersona(){
        val persona=mutableStateOf(Persona.Admin)
        val current=mutableStateOf(SchoolTab.Messages)
        compose.setContent {
            InterfaceLanguageProvider("de",{}) {
                SchoolTheme(darkMode=false) {
                    SchoolShell(SchoolPartition("qa-account","qa-session",persona.value),current.value,{current.value=it}){tab->
                        Text("QA destination "+tab.name)
                    }
                }
            }
        }
        for(role in listOf(Persona.Admin,Persona.Teacher,Persona.Guardian)){
            compose.runOnIdle{persona.value=role;current.value=SchoolTab.Messages}
            compose.onNodeWithText("QA destination Messages").assertIsDisplayed()
            compose.onNodeWithText("Kalender",substring=false).performClick()
            compose.onNodeWithText("QA destination Calendar").assertIsDisplayed()
            compose.onNodeWithText("Kontakt",substring=false).performClick()
            compose.onNodeWithText("QA destination Messages").assertIsDisplayed()
        }
    }
    @Test fun calendarIsIndependentPrimaryDestination(){
        compose.setContent{
            var active by remember{mutableStateOf(SchoolTab.Messages)}
            InterfaceLanguageProvider("de",{}){
                SchoolTheme(darkMode=false){
                    SchoolShell(SchoolPartition("qa-account","qa-session",Persona.Guardian),active,{active=it}){
                        Text("QA destination: "+it.name)
                    }
                }
            }
        }
        compose.onNodeWithText("QA destination: Messages").assertIsDisplayed()
        compose.onNode(hasText("Kalender",substring=false) and hasClickAction()).performClick()
        compose.onNodeWithText("QA destination: Calendar").assertIsDisplayed()
        compose.onNode(hasText("Kontakt",substring=false) and hasClickAction()).performClick()
        compose.onNodeWithText("QA destination: Messages").assertIsDisplayed()
    }
    @Test fun calendarDatesRemainSelectableWithoutSummary(){
        val month=YearMonth.of(2028,2)
        val today=month.atDay(10)
        val guardian=mutableStateOf(false)
        val days=JSONArray().put(JSONObject().put("date","2028-02-11").put("teaching",false).put("events",1))
        compose.setContent{
            var selectedDay by remember{mutableStateOf<LocalDate?>(null)}
            InterfaceLanguageProvider("de",{}){
                SchoolTheme(darkMode=false){
                    Column(Modifier.widthIn(max=320.dp).fillMaxWidth()){
                        MonthGrid(Locale.GERMAN,month,selectedDay,today,if(guardian.value)days else null,guardianEvents=guardian.value){selectedDay=it}
                        Text("Selected: "+selectedDay)
                    }
                }
            }
        }
        compose.onNodeWithText("29",substring=false).assertIsDisplayed().performClick()
        compose.onNodeWithText("Selected: 2028-02-29").assertIsDisplayed()
        // Same actual MonthGrid, now the guardian-only presentation. A normal
        // 320dp grid remains directly touch-selectable without a second date field.
        compose.runOnIdle{guardian.value=true}
        compose.onNodeWithText("Anwesenheitstag (YYYY-MM-DD)",substring=false).assertDoesNotExist()
        compose.onNodeWithText("11",substring=false).assertIsDisplayed().performClick()
        compose.onNodeWithText("Selected: 2028-02-11").assertIsDisplayed()
        compose.onNodeWithText("12",substring=false).assertIsDisplayed().performClick()
        compose.onNodeWithText("Selected: 2028-02-12").assertIsDisplayed()
    }
    @Test fun inboxRowsAreLazyAndOpenTheCorrectThread(){
        val rows=(1..100).map{JSONObject().put("id","qa-$it").put("contactName","QA Person $it").put("latestPreview","QA Preview $it").put("unread",if(it==1)2 else 0)}
        var selected=""
        compose.setContent{
            SchoolTheme(darkMode=false){
                ThreadRows(rows,rememberLazyListState(),Modifier.fillMaxSize()){selected=it}
            }
        }
        compose.onNodeWithText(de.madrasty.app.ui.isolate("QA Person 1"),substring=false).assertIsDisplayed().performClick()
        compose.runOnIdle{assertTrue(selected=="qa-1")}
        compose.onNodeWithText(de.madrasty.app.ui.isolate("QA Person 100"),substring=false).assertDoesNotExist()
    }
    @Test fun nativeArchivedInboxRowKeepsLocalizedStatusAndExplicitRestore(){
        val locale=mutableStateOf("de")
        val archived=JSONObject().put("id","qa-archived").put("contactName","QA Archived")
            .put("latestPreview",("QA synthetic archived Nachricht مرحبا ".repeat(7)).trim().take(140))
            .put("activityAt","2026-01-02T13:15:00Z").put("pinned",true).put("muted",true)
            .put("archived",true).put("unread",2)
        val active=JSONObject().put("id","qa-active").put("contactName","QA Active").put("archived",false)
        val writes=mutableListOf<Triple<String,String,Boolean>>()
        val opens=mutableListOf<String>()
        compose.setContent {
            InterfaceLanguageProvider(locale.value,{}) {
                SchoolTheme(darkMode=false){
                    ThreadRows(listOf(archived,active),rememberLazyListState(),Modifier.fillMaxSize(),
                        actions={row,field,next->writes.add(Triple(row.getString("id"),field,next))}){opens.add(it)}
                }
            }
        }
        val directions=listOf(
            listOf("de","Angeheftet","Stumm","Für dich archiviert","Chat-Aktionen","Nicht mehr anheften",
                "Stummschaltung aufheben","In Unterhaltungen zurückholen"),
            listOf("ar","مثبتة","مكتومة","مؤرشفة عندك","خيارات المحادثة","إلغاء التثبيت","إلغاء الكتم","إرجاع للمحادثات"),
        )
        for(labels in directions){
            compose.runOnIdle{locale.value=labels[0]}
            val title=de.madrasty.app.ui.isolate("QA Archived")
            val archivedRow=compose.onNode(hasClickAction() and hasText(title,substring=false))
                .assertIsDisplayed().assertHeightIsAtLeast(80.dp)
            compose.onNodeWithTag("thread-row-avatar-qa-archived",useUnmergedTree=true)
                .assertIsDisplayed().assertWidthIsEqualTo(48.dp).assertHeightIsEqualTo(48.dp)
            fun layout(tag:String):TextLayoutResult {
                val results=mutableListOf<TextLayoutResult>()
                compose.onNodeWithTag(tag,useUnmergedTree=true).assertIsDisplayed()
                    .performSemanticsAction(SemanticsActions.GetTextLayoutResult){get->assertTrue(get(results))}
                return results.single()
            }
            val preview=layout("thread-row-preview-qa-archived")
            assertTrue(preview.layoutInput.maxLines==2 && preview.lineCount==2 && preview.isLineEllipsized(1))
            assertTrue(layout("thread-row-time-qa-archived").layoutInput.style.fontSize==12.sp)
            compose.onNodeWithText(de.madrasty.app.ui.isolate("QA Active"),useUnmergedTree=true).assertIsDisplayed()
            val unread=if(labels[0]=="de")"Ungelesene Nachrichten 2" else "رسائل غير مقروءة 2"
            compose.onNodeWithContentDescription(unread,useUnmergedTree=true)
                .assertIsDisplayed().assertWidthIsAtLeast(20.dp).assertHeightIsAtLeast(20.dp)
            compose.onAllNodesWithContentDescription(unread.substringBeforeLast(' '),substring=true,useUnmergedTree=true)
                .assertCountEquals(1)
            val bounds=labels.subList(1,4).map{label->
                compose.onNodeWithContentDescription(label,useUnmergedTree=true)
                    .assertIsDisplayed().assertWidthIsEqualTo(16.dp).assertHeightIsEqualTo(16.dp)
                    .getUnclippedBoundsInRoot()
            }.sortedBy{it.left.value}
            for((a,b) in bounds.zipWithNext()){
                assertTrue(kotlin.math.abs((b.left-a.right).value-4f)<1f)
            }
            assertTrue((bounds.last().right-bounds.first().left).value<=60f)
            val bitmap=archivedRow.captureToImage().asAndroidBitmap()
            val resolver=InstrumentationRegistry.getInstrumentation().targetContext.contentResolver
            val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
                put(MediaStore.MediaColumns.DISPLAY_NAME,"native-archive-row-${labels[0]}.png")
                put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
                put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-inbox-archive-qa")
                put(MediaStore.MediaColumns.IS_PENDING,1)
            }))
            try{
                requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
                resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
            }finally{bitmap.recycle()}
            val menuButtons=compose.onAllNodes(hasContentDescription(labels[4]) and hasClickAction())
            menuButtons.assertCountEquals(2)
            val archivedTrigger=hasTestTag("thread-row-actions-qa-archived") and
                hasContentDescription(labels[4]) and hasClickAction()
            compose.onNode(archivedTrigger).assertIsDisplayed().assertHeightIsAtLeast(48.dp).performTouchInput{click()}
            val popupAction=hasAnyAncestor(isPopup()) and hasClickAction()
            fun localizedAction(label:String)=compose.onNode(popupAction and hasText(label,substring=false))
            for(action in labels.subList(5,8))localizedAction(action).assertIsDisplayed().assertIsEnabled()
            compose.runOnIdle{assertTrue(writes.isEmpty()&&opens.isEmpty())}
            if(labels[0]=="de"){
                // Close via the normal platform action, not selection.
                InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
                localizedAction(labels[7]).assertDoesNotExist()
            }else{
                localizedAction(labels[7]).performTouchInput{click()}
                compose.runOnIdle{assertTrue(writes==listOf(Triple("qa-archived","archived",false))&&opens.isEmpty())}
            }
        }
    }
    @Test fun nativeInboxSwipeRevealsActionsWithoutMutatingUntilChosen(){
        val row=JSONObject().put("id","qa-swipe").put("contactName","QA Swipe").put("latestPreview","QA Preview")
        var selected=""
        lateinit var pin:String
        compose.setContent{
            pin=stringResource(R.string.chat_pin)
            SchoolTheme(darkMode=false){ThreadRows(listOf(row),rememberLazyListState(),Modifier.fillMaxSize(),actions={_,field,next->selected="$field:$next"}){}}
        }
        compose.onNodeWithText(de.madrasty.app.ui.isolate("QA Swipe"),substring=false).performTouchInput{swipeLeft()}
        compose.waitUntil(5000){compose.onAllNodesWithText(pin,substring=false).fetchSemanticsNodes().isNotEmpty()}
        compose.runOnIdle{assertTrue(selected=="")}
        compose.onNodeWithText(pin,substring=false).performClick()
        compose.runOnIdle{assertTrue(selected=="pinned:true")}
    }
    @Test fun nativeDraftsKeepThreadsSeparateAndDoNotEraseEditedText(){
        val drafts=NativeChatDrafts()
        drafts.write("one",NativeChatDraft("Private",requestId="request"))
        drafts.write("two",NativeChatDraft("Other",openMedia=true))
        drafts.write("one",NativeChatDraft("Edited"))
        drafts.acknowledge("one","request")
        assertTrue(drafts.read("one")?.body=="Edited")
        assertTrue(drafts.read("two")?.openMedia==true)
        drafts.remove("one")
        assertTrue(drafts.read("one")==null)
    }
    @Test fun firstContactComposerStaysAtBottomInNormalAndReducedViewport(){
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val app=instrumentation.targetContext.applicationContext as Application
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        val contact=JSONObject().put("id","qa-first-contact").put("displayName","QA Teacher")
            .put("titleDe","Lehrkraft").put("titleAr","مدرس")
        var reduced by mutableStateOf(false)
        lateinit var attachLabel:String
        try{
            compose.setContent{
                attachLabel=stringResource(R.string.comms_first_media)
                SchoolTheme(darkMode=false){
                    Surface(Modifier.fillMaxSize()){
                        Box(Modifier.fillMaxWidth().then(if(reduced)Modifier.height(260.dp) else Modifier.fillMaxHeight())){
                            FirstContactViewport {
                                FirstContactMessage(model,contact,"de",{},{_,_,_->},{})
                            }
                        }
                    }
                }
            }
            compose.onNodeWithTag("chat-voice-action").assertIsDisplayed().assertIsEnabled()
            compose.onNode(hasSetTextAction()).performTextInput("QA draft")
            compose.onNodeWithTag("chat-voice-action").assertDoesNotExist()
            compose.onNodeWithTag("chat-send-action").assertIsDisplayed().assertIsEnabled()
            compose.onNode(hasSetTextAction()).performTextClearance()
            compose.onNodeWithTag("chat-voice-action").assertIsDisplayed()
            for(short in listOf(false,true)){
                compose.runOnIdle{reduced=short}
                val viewport=compose.onNodeWithTag("directory-viewport").fetchSemanticsNode().boundsInRoot
                val attach=compose.onNodeWithContentDescription(attachLabel).assertIsDisplayed().fetchSemanticsNode().boundsInRoot
                assertTrue("First-message attachment control must remain at the bottom",viewport.bottom-attach.bottom in 0f..(viewport.height*.2f))
            }
        }finally{instrumentation.runOnMainSync{store.clear()}}
    }
    @Test fun germanLight()=capture("de",false)
    @Test fun arabicDark()=capture("ar",true)
    @Test fun nativeLongPressOpensActionsAndCopiesMessage(){
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val app=instrumentation.targetContext.applicationContext as Application
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        val body="Diese Nachricht soll kopiert werden."
        val thread=JSONObject().put("id","qa-thread").put("canReply",true)
        val message=JSONObject().put("id","qa-message").put("own",true).put("body",body)
            .put("source","human").put("createdAt","2026-01-01T10:00:00Z").put("replyable",true)
            .put("attachments",JSONArray()).put("reactions",JSONArray().put(JSONObject().put("emoji","👍").put("count",1).put("mine",false)))
        lateinit var hostView:android.view.View
        try{
            compose.setContent{
                val view=LocalView.current
                SideEffect{hostView=view}
                val context=LocalContext.current
                val localized=remember(context){context.createConfigurationContext(Configuration(context.resources.configuration).apply{setLocale(Locale.GERMAN)})}
                CompositionLocalProvider(LocalContext provides localized,LocalConfiguration provides localized.resources.configuration,
                    LocalLayoutDirection provides LayoutDirection.Ltr){
                    SchoolTheme(darkMode=false){
                        Surface{
                            Column(Modifier.fillMaxSize().padding(16.dp)){
                                ChatMessageItem(model,thread,message,false,{},{},{},{})
                            }
                        }
                    }
                }
            }
            compose.onNodeWithText("👍 1").assertIsDisplayed()
            compose.onNodeWithText("Antworten").assertDoesNotExist()
            val clipboard=app.getSystemService(ClipboardManager::class.java)
            withWindowDiagnostics("clipboard before copy") {
                // Material's menu has its own focusable popup window. Prove a
                // clean clipboard on the Activity before opening that window.
                compose.waitUntil(timeoutMillis=10_000){compose.runOnIdle{hostView.hasWindowFocus()}}
                compose.runOnIdle {
                    clipboard.clearPrimaryClip()
                    assertTrue("Clipboard must be empty before opening message actions", !clipboard.hasPrimaryClip())
                }
            }
            compose.onNodeWithText(body,substring=true).performTouchInput{longClick()}
            compose.onNodeWithText("Antworten").assertIsDisplayed()
            compose.onNodeWithText("Text kopieren").performClick()
            // Android restricts clipboard reads to the focused application.
            // Verify the UI action completed and read on the main thread only
            // while the actual Compose host owns window focus.
            compose.onNodeWithText("Text kopieren").assertDoesNotExist()
            withWindowDiagnostics("clipboard after copy") {
                compose.waitUntil(timeoutMillis=10_000) {
                    compose.runOnIdle{hostView.hasWindowFocus()&&clipboard.primaryClip?.getItemAt(0)?.text?.toString()==body}
                }
            }
            compose.runOnIdle{
                assertTrue("Copied message must equal the complete original", clipboard.primaryClip?.getItemAt(0)?.text?.toString()==body)
                clipboard.clearPrimaryClip()
            }
        }finally{instrumentation.runOnMainSync{store.clear()}}
    }
    @Test fun nativeInboxAndMessageHoldCancelOnInterruptedIntent() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val app = instrumentation.targetContext.applicationContext as Application
        val store = ViewModelStore()
        lateinit var model: IdentityViewModel
        instrumentation.runOnMainSync {
            model = ViewModelProvider(store, ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        val title = "QA Inbox Interaction"
        val body = "QA message with actions and sufficient width"
        val row = JSONObject().put("id", "qa-thread").put("contactName", title).put("latestPreview", body.take(12))
        val thread = JSONObject().put("id", "qa-thread").put("canReply", true)
        val message = JSONObject().put("id", "qa-msg").put("own", true).put("body", body)
            .put("source", "human").put("createdAt", "2026-01-01T10:00:00Z").put("replyable", true)
            .put("attachments", JSONArray()).put("reactions", JSONArray())
        val locale = mutableStateOf("de")
        val filler=(1..9).map { JSONObject().put("id","qa-other-$it").put("contactName","QA Other $it") }
        var opens=0
        var writes=0
        var replies=0
        var phase="setup"
        lateinit var hostView:android.view.View
        lateinit var inboxState:androidx.compose.foundation.lazy.LazyListState
        lateinit var inboxScope:kotlinx.coroutines.CoroutineScope
        var holdMillis = 0L
        var density = 0f
        var inboxOpener = ""
        var inboxActions = emptyList<String>()
        var messageActions = emptyList<String>()
        try {
            compose.setContent {
                InterfaceLanguageProvider(locale.value, {}) {
                    SchoolTheme(darkMode = false) {
                        val timeout = androidx.compose.ui.platform.LocalViewConfiguration.current.longPressTimeoutMillis
                        val scale = androidx.compose.ui.platform.LocalDensity.current.density
                        val view=LocalView.current
                        val list=rememberLazyListState()
                        val scope=rememberCoroutineScope()
                        val opener = stringResource(R.string.chat_actions)
                        val inbox = listOf(stringResource(R.string.chat_pin), stringResource(R.string.chat_mute), stringResource(R.string.chat_archive))
                        val bubble = listOf(stringResource(R.string.chat_reply), stringResource(R.string.chat_copy_text),
                            stringResource(R.string.chat_reactions), stringResource(R.string.chat_report_message))
                        SideEffect {
                            hostView=view
                            inboxState=list
                            inboxScope=scope
                            holdMillis = timeout
                            density = scale
                            inboxOpener = opener
                            inboxActions = inbox
                            messageActions = bubble
                        }
                        Surface {
                            Column(Modifier.fillMaxSize().padding(12.dp)) {
                                ThreadRows(listOf(row)+filler, list, Modifier.height(180.dp),
                                    actions = { _, _, _ -> writes++ }) { opens++ }
                                ChatMessageItem(model, thread, message, false, { replies++ }, {}, {}, {})
                                Spacer(Modifier.weight(1f).fillMaxWidth().testTag("qa-hold-outside"))
                            }
                        }
                    }
                }
            }

            val appPopup = hasAnyAncestor(isPopup()) and hasClickAction()
            fun actions(labels: List<String>, visible: Boolean) {
                for (label in labels) {
                    val matches = compose.onAllNodes(appPopup and hasText(label, substring = false))
                    matches.assertCountEquals(if (visible) 1 else 0)
                    if (visible) matches.onFirst().assertIsDisplayed().assertIsEnabled()
                }
                compose.onAllNodes(isPopup()).assertCountEquals(if (visible) 1 else 0)
                compose.runOnIdle {
                    assertTrue("Interrupted input selected an action at $phase (opens=$opens writes=$writes replies=$replies)",
                        opens==0 && writes==0 && replies==0)
                }
            }
            fun dismiss(labels: List<String>) {
                // Use the popup's normal system Back. The host's bottom
                // spacer need not be outside a separate Material window.
                instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
                compose.waitUntil(5_000){compose.onAllNodes(isPopup()).fetchSemanticsNodes().isEmpty()}
                actions(labels, false)
            }
            fun rawTouch(down:Long,action:Int,vararg points:Pair<Int,androidx.compose.ui.geometry.Offset>){
                val props=points.map { point -> android.view.MotionEvent.PointerProperties().apply {
                    id=point.first; toolType=android.view.MotionEvent.TOOL_TYPE_FINGER
                }}.toTypedArray()
                val coords=points.map { point -> android.view.MotionEvent.PointerCoords().apply {
                    x=point.second.x; y=point.second.y; pressure=1f; size=1f
                }}.toTypedArray()
                val event=android.view.MotionEvent.obtain(down,android.os.SystemClock.uptimeMillis(),action,
                    points.size,props,coords,0,0,1f,1f,0,0,android.view.InputDevice.SOURCE_TOUCHSCREEN,0)
                try{assertTrue("Could not inject actual touch event for $phase",instrumentation.uiAutomation.injectInputEvent(event,true))}
                finally{event.recycle()}
            }
            fun onScreen(node:SemanticsNodeInteraction):androidx.compose.ui.geometry.Offset {
                val point=node.fetchSemanticsNode().boundsInWindow.center
                return compose.runOnIdle{
                    val screen=IntArray(2); val window=IntArray(2)
                    hostView.getLocationOnScreen(screen); hostView.getLocationInWindow(window)
                    point+androidx.compose.ui.geometry.Offset((screen[0]-window[0]).toFloat(),(screen[1]-window[1]).toFloat())
                }
            }
            fun checkOwner(lang:String,isInbox:Boolean,owner: SemanticsNodeInteraction, explicit: SemanticsNodeInteraction, labels: List<String>) {
                val surface=if(isInbox)"inbox" else "message"
                owner.assertIsDisplayed()
                explicit.assertIsDisplayed().assert(hasClickAction())
                actions(labels, false)
                val movement = androidx.compose.ui.geometry.Offset(12f * density, 0f)
                for (kind in listOf("move", "second", "cancel", "vertical")) {
                    phase="$lang/$surface/$kind/start"
                    val start=onScreen(owner)
                    var point=start
                    var active=true
                    var hasSecond=false
                    val second=start-movement
                    val before=compose.runOnIdle{inboxState.firstVisibleItemIndex to inboxState.firstVisibleItemScrollOffset}
                    val down=android.os.SystemClock.uptimeMillis()
                    rawTouch(down,android.view.MotionEvent.ACTION_DOWN,0 to point)
                    try{
                        android.os.SystemClock.sleep(30)
                        when(kind){
                            "move"->{ point=start+movement;rawTouch(down,android.view.MotionEvent.ACTION_MOVE,0 to point) }
                            "second"->{
                                rawTouch(down,android.view.MotionEvent.ACTION_POINTER_DOWN or (1 shl android.view.MotionEvent.ACTION_POINTER_INDEX_SHIFT),0 to point,1 to second)
                                hasSecond=true
                            }
                            "cancel"->{ rawTouch(down,android.view.MotionEvent.ACTION_CANCEL,0 to point);active=false }
                            else->{
                                for(step in 1..6){
                                    point=start-androidx.compose.ui.geometry.Offset(0f,(if(isInbox)36f else 12f)*density*step/6f)
                                    rawTouch(down,android.view.MotionEvent.ACTION_MOVE,0 to point)
                                    android.os.SystemClock.sleep(16)
                                }
                            }
                        }
                        val remaining=down+holdMillis+80-android.os.SystemClock.uptimeMillis()
                        if(remaining>0)android.os.SystemClock.sleep(remaining)
                        phase="$lang/$surface/$kind/before-release"
                        actions(labels,false)
                        if(isInbox&&kind=="vertical"){
                            val after=compose.runOnIdle{inboxState.firstVisibleItemIndex to inboxState.firstVisibleItemScrollOffset}
                            assertTrue("Real vertical motion must scroll the Inbox",after.first>before.first||after.second>before.second)
                        }
                        if(active){
                            if(hasSecond){
                                rawTouch(down,android.view.MotionEvent.ACTION_POINTER_UP or (1 shl android.view.MotionEvent.ACTION_POINTER_INDEX_SHIFT),0 to point,1 to second)
                                hasSecond=false
                            }
                            rawTouch(down,android.view.MotionEvent.ACTION_UP,0 to point)
                            active=false
                        }
                        phase="$lang/$surface/$kind/after-release"
                        actions(labels,false)
                    }finally{
                        if(active)runCatching {
                            if(hasSecond)rawTouch(down,android.view.MotionEvent.ACTION_CANCEL,0 to point,1 to second)
                            else rawTouch(down,android.view.MotionEvent.ACTION_CANCEL,0 to point)
                        }
                    }
                    if(isInbox&&kind=="vertical"){
                        compose.runOnIdle{inboxScope.launch{inboxState.scrollToItem(0)}}
                        compose.waitUntil(5_000){inboxState.firstVisibleItemIndex==0 && inboxState.firstVisibleItemScrollOffset==0}
                    }
                }
                phase="$lang/$surface/valid-hold"
                owner.performTouchInput { longClick(durationMillis = holdMillis + 80) }
                actions(labels, true)
                dismiss(labels)
                explicit.performTouchInput { click() }
                actions(labels, true)
                dismiss(labels)
                explicit.performClick() // Actual semantics action, not the long-press gesture.
                actions(labels, true)
                dismiss(labels)
                if(isInbox){
                    phase="$lang/$surface/single-tap"
                    val tap=onScreen(owner)
                    val down=android.os.SystemClock.uptimeMillis()
                    rawTouch(down,android.view.MotionEvent.ACTION_DOWN,0 to tap)
                    android.os.SystemClock.sleep(45)
                    rawTouch(down,android.view.MotionEvent.ACTION_UP,0 to tap)
                    compose.runOnIdle{
                        assertTrue("The next independent ordinary tap must open exactly one thread at $phase",
                            opens==1 && writes==0 && replies==0)
                        opens=0
                    }
                    actions(labels,false)
                }
            }
            for (tag in listOf("de", "ar")) {
                compose.runOnIdle { locale.value = tag }
                compose.waitForIdle()
                assertTrue("Actual platform hold configuration expected", holdMillis in 200L..2000L && density > 0f)
                val rowTitle = de.madrasty.app.ui.isolate(title)
                checkOwner(tag,true,
                    compose.onNode(hasText(rowTitle, substring = false) and hasClickAction()),
                    compose.onNode(hasTestTag("thread-row-actions-qa-thread") and hasContentDescription(inboxOpener) and hasClickAction()),
                    inboxActions,
                )
                checkOwner(tag,false,
                    compose.onNodeWithText(body, substring = true),
                    compose.onNodeWithTag("chat-message-timestamp-actions"),
                    messageActions,
                )
            }
        } finally {
            instrumentation.runOnMainSync { store.clear() }
        }
    }

    @Test fun nativeAttachmentActionsUseCompactMaterialMenu(){
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val app=instrumentation.targetContext.applicationContext as Application
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        lateinit var actions:List<String>
        lateinit var attachLabel:String
        lateinit var voiceMenuLabel:String
        try{
            compose.setContent{
                // Material3 bottom sheet uses the real Activity window.
                val context=LocalContext.current
                actions=listOf(R.string.chat_media_gallery,R.string.chat_media_camera).map{context.getString(it)}
                attachLabel=context.getString(R.string.comms_first_media)
                voiceMenuLabel=context.getString(R.string.chat_media_record)
                SchoolTheme(darkMode=false){
                    Surface{
                        Column(Modifier.fillMaxSize().padding(16.dp)){
                            var typed by remember{mutableStateOf("")}
                            MediaComposer(model,"qa-thread",locked=false,consumed=null,onReady={},onBusy={}){recordVoice->
                                ChatInputField(typed,true,tonal=true){typed=it}
                                ChatSendAction(typed.isNotBlank(),false,onRecord=recordVoice.takeIf{typed.isBlank()}){}
                            }
                        }
                    }
                }
            }
            compose.waitForIdle()
            compose.onNodeWithTag("chat-voice-action").assertIsDisplayed().assertIsEnabled()
            compose.onNode(hasSetTextAction()).performTextInput("QA draft")
            compose.onNodeWithTag("chat-voice-action").assertDoesNotExist()
            compose.onNodeWithTag("chat-send-action").assertIsDisplayed().assertIsEnabled()
            compose.onNode(hasSetTextAction()).performTextClearance()
            compose.onNodeWithTag("chat-voice-action").assertIsDisplayed()
            val attach=compose.onNodeWithContentDescription(attachLabel)
            attach.assertIsDisplayed()
            actions.forEach{compose.onNodeWithText(it,substring=false).assertDoesNotExist()}
            compose.onNodeWithContentDescription(actions[1]).assertIsDisplayed().assertIsEnabled()
            attach.performClick()
            compose.waitUntil(timeoutMillis=5000){actions.all{compose.onAllNodesWithText(it,substring=false).fetchSemanticsNodes().isNotEmpty()}}
            actions.forEach{compose.onNodeWithText(it,substring=false).assertIsDisplayed()}
            compose.onNodeWithText(voiceMenuLabel,substring=false).assertDoesNotExist()
        }finally{instrumentation.runOnMainSync{store.clear()}}
    }
    @OptIn(ExperimentalTestApi::class)
    private fun capture(language:String,dark:Boolean){
        val ar=language=="ar"
        val outgoing=if(ar)"شكرًا، وصلني الإعلان الجديد." else "Vielen Dank für die Nachricht."
        val incoming=if(ar)"مرحبًا، موعد اللقاء يوم السبت الساعة العاشرة." else "Guten Tag, wir treffen uns am Samstag um 10 Uhr."
        val instrumentation=InstrumentationRegistry.getInstrumentation()
        val app=instrumentation.targetContext.applicationContext as Application
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        val thread=JSONObject().put("id","qa-thread").put("canReply",true)
        fun message(id:String,own:Boolean,body:String)=JSONObject()
            .put("id",id).put("own",own).put("body",body)
            .put("source","human").put("createdAt","2026-01-01T10:00:00Z").put("replyable",true)
            .put("authorName",if(ar)"مدرس الفصل" else "Lehrkraft")
            .put("attachments",JSONArray())
            .put("reactions",if(own)JSONArray().put(JSONObject().put("emoji","👍").put("count",1).put("mine",false)) else JSONArray())
        try{
        compose.setContent {
            val context=LocalContext.current
            val registryOwner=requireNotNull(LocalActivityResultRegistryOwner.current)
            val localized=remember(context,language){context.createConfigurationContext(Configuration(context.resources.configuration).apply{setLocale(Locale.forLanguageTag(language))})}
            CompositionLocalProvider(LocalContext provides localized,LocalConfiguration provides localized.resources.configuration,
                LocalActivityResultRegistryOwner provides registryOwner,LocalLayoutDirection provides if(ar)LayoutDirection.Rtl else LayoutDirection.Ltr){
                SchoolTheme(darkMode=dark){
                  SchoolWorkspaceTheme {
                    Surface(color=MaterialTheme.colorScheme.background){
                        Column(Modifier.fillMaxSize().padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                            Text(if(ar)"المحادثات" else "Chats",style=MaterialTheme.typography.headlineSmall)
                            ChatMessageItem(model,thread,message("qa-incoming",false,incoming),false,{},{},{},{})
                            ChatMessageItem(model,thread,message("qa-outgoing",true,outgoing),false,{},{},{},{})
                            Spacer(Modifier.weight(1f))
                            var typed by remember{mutableStateOf("")}
                            MediaComposer(model,"qa-thread",locked=false,consumed=null,onReady={},onBusy={}){recordVoice->
                                ChatInputField(typed,true){typed=it}
                                ChatSendAction(typed.isNotBlank(),false,onRecord=recordVoice.takeIf{typed.isBlank()}){}
                            }
                        }
                    }
                  }
                }
            }
        }
        compose.onNodeWithText(incoming,substring=true).assertIsDisplayed()
        compose.onNodeWithText(outgoing,substring=true).assertIsDisplayed()
        compose.onNodeWithText("👍 1").assertIsDisplayed()
        compose.waitForIdle()
        val bitmap=compose.onRoot().captureToImage().asAndroidBitmap()
        assertTrue(bitmap.width>=640&&bitmap.height>=1000)
        val expectedBackground=if(dark) 0xFF121212.toInt() else 0xFFF7F8FA.toInt()
        assertTrue("Role-themed chat background must match the Parent/Teacher workspace",bitmap.getPixel(2,bitmap.height/2)==expectedBackground)
        val resolver=InstrumentationRegistry.getInstrumentation().targetContext.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,"communication-native-$language-${if(dark)"dark" else "light"}.png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-comms-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
        resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        bitmap.recycle()
        }finally{instrumentation.runOnMainSync{store.clear()}}
    }
}
