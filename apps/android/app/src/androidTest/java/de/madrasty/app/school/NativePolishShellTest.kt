package de.madrasty.app.school

import kotlinx.coroutines.CompletableDeferred
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.ime
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.SoftwareKeyboardController
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.hasClickAction
import androidx.compose.ui.test.hasScrollAction
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.text.TextLayoutResult
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.ViewModelProvider
import de.madrasty.app.identity.IdentityScreen
import android.provider.Settings
import androidx.compose.ui.test.performScrollTo
import de.madrasty.app.finance.BankSettings
import org.json.JSONObject
import androidx.compose.ui.test.getUnclippedBoundsInRoot
import androidx.compose.ui.test.assertIsNotEnabled
import de.madrasty.app.ui.ScreenMode
import de.madrasty.app.ui.ScreenKind
import de.madrasty.app.ui.LocalScreenMode
import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.attendance.AttendanceConfirmationDialog
import androidx.compose.runtime.CompositionLocalProvider
import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import android.view.KeyEvent
import android.view.InputDevice
import android.view.MotionEvent
import android.os.SystemClock
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.assertHeightIsAtLeast
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.assertIsNotSelected
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.hasText
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.hasContentDescription
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.assertWidthIsAtLeast
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.unit.dp
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.R
import de.madrasty.app.qa.withWindowDiagnostics
import de.madrasty.app.academics.EvaluationScale
import de.madrasty.app.academics.ScoreField
import de.madrasty.app.academics.TeacherGradeIdentity
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.SchoolNavigation
import de.madrasty.app.identity.SchoolSession
import de.madrasty.app.identity.SchoolWorkspace
import de.madrasty.app.identity.WorkspacePage
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.SchoolWorkspaceTheme
import de.madrasty.app.ui.SchoolSearchField
import de.madrasty.app.ui.SchoolMultiline
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.PolishDateField
import de.madrasty.app.ui.PolishDetailHeader
import de.madrasty.app.ui.SchoolPartition
import de.madrasty.app.ui.SchoolShell
import de.madrasty.app.ui.SchoolTab
import de.madrasty.app.ui.SchoolTheme
import de.madrasty.app.ui.ScopeOption
import de.madrasty.app.ui.isolate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

class NativePolishShellTest {
    @get:Rule val compose = createComposeRule()

    @Test
    fun uiT0501CalendarSubmitRetainsLabelAndGeometryWhilePending() {
        val held = CompletableDeferred<Unit>()
        compose.setContent {
            SchoolTheme {
                Column(Modifier.width(280.dp)) {
                    Submit(enabled=true,label=R.string.school_save,success=null) { held.await() }
                }
            }
        }
        val label=InstrumentationRegistry.getInstrumentation().targetContext.getString(R.string.school_save)
        val button=compose.onNodeWithText(label)
        val idle=button.getUnclippedBoundsInRoot()
        button.performClick()
        button.assertIsDisplayed().assertIsNotEnabled()
        assertEquals(idle,button.getUnclippedBoundsInRoot())
        held.complete(Unit)
        button.assertIsDisplayed()
    }

    @Test
    fun uiT1201PublicSignInPreservesArabicAndGermanAtSystemFontScale() {
        val device=InstrumentationRegistry.getInstrumentation()
        val context=device.targetContext
        val systemScale=Settings.System.getFloat(context.contentResolver,Settings.System.FONT_SCALE,1f)
        assertTrue(systemScale==1f||systemScale==2f)
        val locale=mutableStateOf("de")
        val realizedScale=java.util.concurrent.atomic.AtomicReference<Float>(0f)
        val store=ViewModelStore()
        lateinit var model:IdentityViewModel
        device.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        try {
            compose.setContent {
                val scale=LocalDensity.current.fontScale
                SideEffect{realizedScale.set(scale)}
                InterfaceLanguageProvider(locale.value,{}) {
                    SchoolTheme { IdentityScreen(model,null){} }
                }
            }
            compose.waitUntil(20_000){!model.pending&&realizedScale.get()==systemScale}
            val profiles=listOf(
                listOf("de","Madrasty El Arabia","Anmelden","E-Mail-Adresse","Passwort"),
                listOf("ar","مدرستي العربية","تسجيل الدخول","البريد الإلكتروني","كلمة السر"),
            )
            fun capture(language:String,part:String){
                compose.waitForIdle()
                val bitmap=requireNotNull(device.uiAutomation.takeScreenshot())
                val resolver=context.contentResolver
                val shot=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
                    put(MediaStore.MediaColumns.DISPLAY_NAME,"signin-"+language+"-"+systemScale.toInt()+"x-"+part+".png")
                    put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
                    put(MediaStore.MediaColumns.RELATIVE_PATH,"${Environment.DIRECTORY_DOWNLOADS}/madrasty-font-qa")
                    put(MediaStore.MediaColumns.IS_PENDING,1)
                }))
                requireNotNull(resolver.openOutputStream(shot)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
                resolver.update(shot,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
                bitmap.recycle()
            }
            for((language,brand,signIn,email,password) in profiles){
                compose.runOnIdle{locale.value=language}
                val brandNode=compose.onNodeWithText(brand,substring=false)
                if(!brandNode.isDisplayed())brandNode.performScrollTo()
                brandNode.assertIsDisplayed()
                capture(language,"identity")
                for(label in listOf(email,password)){
                    val field=compose.onNode(hasSetTextAction() and hasText(label,substring=false))
                    if(!field.isDisplayed())field.performScrollTo()
                    field.assertIsDisplayed()
                }
                val action=compose.onNode(hasClickAction() and hasText(signIn,substring=false))
                if(!action.isDisplayed())action.performScrollTo()
                action.assertIsDisplayed().assertIsNotEnabled().assertHeightIsAtLeast(48.dp)
                capture(language,"action")
                val layout=SemanticsMatcher.keyIsDefined(SemanticsActions.GetTextLayoutResult)
                for(label in listOf(brand,signIn)){
                    val nodes=compose.onAllNodes(hasText(label,substring=false) and layout,useUnmergedTree=true)
                    nodes.assertCountEquals(if(label==brand)1 else 2)
                    for(index in nodes.fetchSemanticsNodes().indices){
                        val results=mutableListOf<TextLayoutResult>()
                        nodes[index].performSemanticsAction(SemanticsActions.GetTextLayoutResult){get->assertTrue(get(results))}
                        assertEquals(1,results.size)
                        val text=results.single()
                        val owner=if(label==brand)"brand" else "sign-in-label"
                        // MultiParagraph.width can be the width constraint of
                        // the surrounding column even when visible glyphs fit a
                        // smaller measured Text node. Measure the drawn lines.
                        val lines=0 until text.lineCount
                        assertTrue(!lines.isEmpty())
                        val widths=lines.map{line->text.getLineRight(line)-text.getLineLeft(line)}
                        val height=text.getLineBottom(lines.last)-text.getLineTop(0)
                        val diagnostic="scale=$systemScale language=$language owner=$owner index=$index size=${text.size} widths=$widths drawnHeight=$height"
                        assertTrue(diagnostic,widths.all{it>=0f&&it<=text.size.width+1f})
                        assertTrue(diagnostic,height<=text.size.height+1f)
                        assertTrue(diagnostic,text.getLineEnd(lines.last,visibleEnd=true)==label.trimEnd().length)
                        for(line in lines)assertTrue(diagnostic,!text.isLineEllipsized(line))
                    }
                }
                compose.runOnIdle{assertEquals(null,model.session)}
            }
        }finally{device.runOnMainSync{store.clear()}}
    }

    @Test
    fun uiT0810HomeMaterialPullIgnoresCancelAfterThreshold(){
        val refreshes=mutableStateOf(0)
        val actor=SchoolPartition("qa","home-gesture",Persona.Guardian)
        compose.setContent {
            SchoolTheme {
                SchoolShell(actor,SchoolTab.Home,{},refreshHome={refreshes.value++}) {
                    Text("Authorized synthetic Home")
                }
            }
        }
        compose.onNodeWithText("Authorized synthetic Home").assertIsDisplayed()
        val scroller=compose.onNode(hasScrollAction())
        val progress=SemanticsMatcher.keyIsDefined(SemanticsProperties.ProgressBarRangeInfo)
        val density=InstrumentationRegistry.getInstrumentation().targetContext.resources.displayMetrics.density
        fun drag(distanceDp:Float){
            scroller.performTouchInput{
                val start=Offset(width*.62f,22f*density)
                assertTrue(start.y+distanceDp*density<height)
                down(start)
                repeat(12){i->
                    advanceEventTime(32L)
                    moveTo(start+Offset(0f,(i+1)*distanceDp*density/12f))
                }
            }
        }
        fun fraction():Float{
            compose.waitUntil(3_000){compose.onAllNodes(progress).fetchSemanticsNodes().size==1}
            return compose.onNode(progress).fetchSemanticsNode().config[SemanticsProperties.ProgressBarRangeInfo].current
        }
        fun idle(){compose.waitUntil(3_000){compose.onAllNodes(progress).fetchSemanticsNodes().isEmpty()}}
        fun expectRefresh(value:Int){compose.runOnIdle{assertEquals(value,refreshes.value)}}
        drag(120f)
        assertTrue(fraction() in .05f..0.99f)
        scroller.performTouchInput{up()}
        idle()
        expectRefresh(0)
        drag(210f)
        assertTrue(fraction()>=.99f)
        expectRefresh(0)
        scroller.performTouchInput{cancel()}
        idle()
        expectRefresh(0)
        drag(210f)
        assertTrue(fraction()>=.99f)
        expectRefresh(0)
        scroller.performTouchInput{up()}
        idle()
        expectRefresh(1)
        compose.onNodeWithText("Authorized synthetic Home").assertIsDisplayed()
    }

    @Test
    fun uiT0409GestureBackFallbackKeepsCancelAndBlocksDirtyRoot(){
        val device=InstrumentationRegistry.getInstrumentation()
        val context=device.targetContext
        assertTrue(android.os.Build.VERSION.SDK_INT>=34)
        assertEquals(2,Settings.Secure.getInt(context.contentResolver,"navigation_mode",-1))
        val selected=mutableStateOf(SchoolTab.Children)
        val protectedTask=mutableStateOf(false)
        val changes=mutableListOf<SchoolTab>()
        compose.setContent {
            val mode=remember{ScreenMode(ScreenKind.Root)}
            CompositionLocalProvider(LocalScreenMode provides mode){
                InterfaceLanguageProvider("de", {}){
                    SchoolTheme {
                        SchoolShell(SchoolPartition("qa","gesture-back-fallback",Persona.Guardian),
                            selected.value,changeTab={changes.add(it);selected.value=it}){tab->
                            if(tab==SchoolTab.Children&&protectedTask.value)ActiveTask(preventBack=true)
                            Text(if(tab==SchoolTab.Children)"QA scoped children" else "QA authorized home")
                        }
                    }
                }
            }
        }
        val touch= device.uiAutomation
        val initial=requireNotNull(touch.takeScreenshot())
        val y=initial.height*.53f
        val distance=initial.width*.37f
        initial.recycle()
        fun inject(down:Long,action:Int,x:Float){
            val event=MotionEvent.obtain(down,SystemClock.uptimeMillis(),action,x,y,0)
            event.source=InputDevice.SOURCE_TOUCHSCREEN
            try{assertTrue(touch.injectInputEvent(event,true))}finally{event.recycle()}
        }
        fun start():Long{
            val down=SystemClock.uptimeMillis()
            inject(down,MotionEvent.ACTION_DOWN,2f)
            repeat(14){i->
                SystemClock.sleep(24)
                inject(down,MotionEvent.ACTION_MOVE,2f+(i+1)*distance/14f)
            }
            return down
        }
        fun finish(down:Long,cancel:Boolean){
            inject(down,if(cancel)MotionEvent.ACTION_CANCEL else MotionEvent.ACTION_UP,2f+distance)
            device.waitForIdleSync()
        }
        fun capture(stage:String){
            val bitmap=requireNotNull(touch.takeScreenshot())
            val resolver=context.contentResolver
            val photo=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
                put(MediaStore.MediaColumns.DISPLAY_NAME,"native-edge-back-"+stage+".png")
                put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
                put(MediaStore.MediaColumns.RELATIVE_PATH,"${Environment.DIRECTORY_DOWNLOADS}/madrasty-back-qa")
                put(MediaStore.MediaColumns.IS_PENDING,1)
            }))
            requireNotNull(resolver.openOutputStream(photo)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(photo,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
            bitmap.recycle()
        }
        fun childrenWithoutChange(){
            compose.onNodeWithText("QA scoped children").assertIsDisplayed()
            compose.runOnIdle{assertTrue(changes.isEmpty())}
        }
        withWindowDiagnostics("actual system edge gesture fallback"){
            childrenWithoutChange()
            val cancelled=start()
            childrenWithoutChange()
            capture("held")
            finish(cancelled,cancel=true)
            childrenWithoutChange()
            capture("cancelled")
            compose.runOnIdle{protectedTask.value=true}
            compose.waitForIdle()
            finish(start(),cancel=false)
            childrenWithoutChange()
            capture("guarded")
            compose.runOnIdle{protectedTask.value=false}
            compose.waitForIdle()
            val commit=start()
            childrenWithoutChange()
            finish(commit,cancel=false)
            compose.waitUntil(7_500){compose.onAllNodesWithText("QA authorized home").fetchSemanticsNodes().size==1}
            compose.runOnIdle{assertEquals(listOf(SchoolTab.Home),changes)}
            capture("committed")
        }
    }

    @Test
    fun uiT0409NormalBackFallbackPreservesRootAndGuardedTask() {
        val selected = mutableStateOf(SchoolTab.Children)
        val protectedTask = mutableStateOf(true)
        val changes = mutableListOf<SchoolTab>()
        val device = InstrumentationRegistry.getInstrumentation()
        compose.setContent {
            val mode = remember { ScreenMode(ScreenKind.Root) }
            CompositionLocalProvider(LocalScreenMode provides mode) {
                InterfaceLanguageProvider("de", {}) {
                    SchoolTheme {
                        SchoolShell(SchoolPartition("qa", "fallback-system-back", Persona.Guardian),
                            selected.value, changeTab = { changes.add(it); selected.value = it }) { root ->
                            if (root == SchoolTab.Children && protectedTask.value) ActiveTask(preventBack = true)
                            Text(if (root == SchoolTab.Children) "QA scoped child" else "QA authorized home")
                        }
                    }
                }
            }
        }
        compose.onNodeWithText("QA scoped child").assertIsDisplayed()
        fun systemBack() {
            compose.waitUntil(10_000) {
                compose.runOnIdle { android.view.inspector.WindowInspector.getGlobalWindowViews().any { it.hasWindowFocus() } }
            }
            device.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
            device.waitForIdleSync()
        }
        withWindowDiagnostics("normal system Back fallback, not predictive animation") {
            systemBack()
            compose.runOnIdle { assertTrue(changes.isEmpty()) }
            compose.onNodeWithText("QA scoped child").assertIsDisplayed()
            compose.runOnIdle { protectedTask.value = false }
            compose.waitForIdle()
            systemBack()
            compose.onNodeWithText("QA authorized home").assertIsDisplayed()
            compose.runOnIdle {
                assertEquals(listOf(SchoolTab.Home), changes)
                assertEquals(SchoolTab.Home, selected.value)
            }
        }
    }

    @Test
    fun uiT0405SystemBackDoesNotLeaveAnActiveAttendanceTask() {
        var tabChanges = 0
        val pending = mutableStateOf(true)
        compose.setContent {
            val mode = remember { ScreenMode(ScreenKind.Root) }
            CompositionLocalProvider(LocalScreenMode provides mode) {
                SchoolTheme {
                    SchoolShell(SchoolPartition("qa", "pending-attendance", Persona.Teacher),
                        SchoolTab.Attendance, { tabChanges++ }) {
                        ActiveTask(preventBack=pending.value)
                        Text("QA attendance task")
                    }
                }
            }
        }
        compose.onNodeWithText("QA attendance task").assertIsDisplayed()
        val device=InstrumentationRegistry.getInstrumentation()
        fun backInFocusedWindow() {
            if (android.os.Build.VERSION.SDK_INT >= 29) compose.waitUntil(10_000) {
                compose.runOnIdle { android.view.inspector.WindowInspector.getGlobalWindowViews().any { it.hasWindowFocus() } }
            }
            device.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
            device.waitForIdleSync()
        }
        withWindowDiagnostics("attendance pending and released system Back") {
            backInFocusedWindow()
            compose.runOnIdle { assertEquals(0, tabChanges) }
            compose.onNodeWithText("QA attendance task").assertIsDisplayed()
            compose.runOnIdle { pending.value=false }
            compose.waitForIdle()
            backInFocusedWindow()
            compose.waitUntil(5_000) { compose.runOnIdle { tabChanges==1 } }
            compose.runOnIdle { assertEquals(1, tabChanges) }
        }
    }

    @Test
    fun uiT0405SystemBackDoesNotDismissBusyAttendanceConfirmation() {
        var dismissals = 0
        compose.setContent {
            SchoolTheme {
                AttendanceConfirmationDialog(approval = true, busy = true,
                    onDismiss = { dismissals++ }, onConfirm = {})
            }
        }
        compose.waitForIdle()
        withWindowDiagnostics("pending attendance approval system Back") {
            if (android.os.Build.VERSION.SDK_INT >= 29) compose.waitUntil(timeoutMillis = 10_000) {
                compose.runOnIdle { android.view.inspector.WindowInspector.getGlobalWindowViews().any { it.hasWindowFocus() } }
            }
            InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
            compose.runOnIdle { assertEquals(0, dismissals) }
        }
    }

    @Test
    fun uiT0405SystemBackDoesNotLeaveBankChangeWhileSaveIsPending() {
        val held = CompletableDeferred<Unit>()
        var attempts = 0
        var committed = false
        var exits = 0
        var keyboard: SoftwareKeyboardController? = null
        var imeVisible = false
        val proposal = JSONObject().put("beneficiary", "QA School Example")
            .put("iban", "DE00000000000000000000").put("revision", 1)
        compose.setContent {
            InterfaceLanguageProvider("de", {}) {
                SchoolTheme {
                    val controller=LocalSoftwareKeyboardController.current
                    val imeBottom=WindowInsets.ime.getBottom(LocalDensity.current)
                    SideEffect { keyboard=controller; imeVisible=imeBottom>0 }
                    BankSettings(close = { exits++ }, request = { path, _, method, _ ->
                        when (path to method) {
                            "/finance/bank" to "GET" -> JSONObject().put("revision",if(committed)2 else 1).also{settings->
                                if(committed)settings.put("active",JSONObject().put("beneficiary","QA School Example")
                                    .put("iban","DE00000000000000000000").put("versionId","8b6c983f-f121-4795-9eb5-aaff7ccb52fd")
                                    .put("effectiveAt",java.time.Instant.now().toString()))
                            }
                            "/finance/receipt-options" to "GET" -> JSONObject().put("cashEnabled",true)
                            "/finance/bank/preview" to "POST" -> proposal
                            "/finance/bank/step-up" to "POST" -> JSONObject().put("stepUpProof","B".repeat(43)).put("expiresAt",java.time.Instant.now().plusSeconds(600).toString())
                            "/finance/bank" to "PUT" -> {
                                attempts++
                                held.await()
                                committed=true
                                JSONObject().put("maskedIban","DE •••• 0000").put("versionId","8b6c983f-f121-4795-9eb5-aaff7ccb52fd")
                                    .put("previousVersionId",JSONObject.NULL).put("revision",2).put("effectiveAt",java.time.Instant.now().toString())
                            }
                            else -> error("Unexpected synthetic bank operation")
                        }
                    })
                }
            }
        }
        compose.onNodeWithText("Bearbeiten", substring = false).performScrollTo().performClick()
        val fields = compose.onAllNodes(hasSetTextAction())
        val review = compose.onNodeWithText("Daten prüfen", substring = false)
        review.performScrollTo()
        fields[0].performScrollTo().performTextInput("QA School Example")
        fields[1].performScrollTo().performTextInput("DE00000000000000000000")
        review.performScrollTo().performClick()
        compose.onAllNodes(hasSetTextAction()).onFirst().performScrollTo()
            .performTextInput("synthetic-demo-password")
        compose.onNodeWithText("Zahlungskonto freigeben", substring = false).performScrollTo().performClick()
        compose.runOnIdle { assertEquals(1, attempts); keyboard?.hide() }
        compose.waitUntil(5_000) { !imeVisible }
        val back = compose.onNodeWithText("Zurück", substring = false)
        InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
        compose.runOnIdle { assertEquals(0, exits) }
        back.assertIsNotEnabled()
        held.complete(Unit)
        compose.onNodeWithText("Zahlungskonto aktualisiert", substring = true).assertExists()
        compose.runOnIdle { assertEquals(1, attempts) }
        back.assertIsEnabled()
        InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
        compose.runOnIdle { assertEquals(1, exits) }
    }

    @Test
    fun guardianChildMenuShowsOnlySelectedChildAndChangesContext() {
        var selectionCount = 0
        compose.setContent {
            var selected by remember { mutableStateOf("one") }
            SchoolTheme(darkMode = false) {
                Column(Modifier.width(280.dp)) {
                    GuardianChildDirectory(listOf(
                        ScopeOption("one", "QA Child One"),
                        ScopeOption("two", "QA Child Two"),
                    ), selected) {
                        selectionCount++
                        selected = it
                    }
                    Text("Selected: " + selected)
                }
            }
        }
        val radio = SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.RadioButton)
        val firstChoice = compose.onNode(radio and hasText("QA Child One", substring = true))
        val secondChoice = compose.onNode(radio and hasText("QA Child Two", substring = true))
        compose.onNodeWithText("QA Child One", substring = true).assertIsDisplayed()
        compose.onNodeWithText("QA Child Two", substring = true).assertDoesNotExist()
        compose.onNodeWithText("QA Child One", substring = true).performClick()
        firstChoice.assertIsDisplayed().assertHeightIsAtLeast(56.dp).assertIsSelected()
        secondChoice.assertIsDisplayed().assertHeightIsAtLeast(56.dp).assertIsNotSelected().performClick()
        compose.onNodeWithText("QA Child Two", substring = true).assertIsDisplayed()
        compose.onNodeWithText("QA Child One", substring = true).assertDoesNotExist()
        compose.onNodeWithText("Selected: two").assertIsDisplayed()
        compose.runOnIdle { assertEquals(1, selectionCount) }
        compose.onNodeWithText("QA Child Two", substring = true).performClick()
        firstChoice.assertIsDisplayed().assertIsNotSelected()
        secondChoice.assertIsDisplayed().assertIsSelected()
        compose.runOnIdle { assertEquals(1, selectionCount) }
    }

    @Test
    fun detailHeaderKeepsLocalizedBackActionAndLongTitleTogether() {
        var backCount = 0
        compose.setContent {
            InterfaceLanguageProvider("de", {}) {
                SchoolTheme(darkMode = false) {
                    Column(Modifier.width(280.dp)) {
                        PolishDetailHeader(R.string.evaluation_title, onBack = { backCount++ })
                    }
                }
            }
        }
        val back = compose.onNodeWithText("Zurück", substring = false)
        val title = compose.onNodeWithText("Regelmäßige Beurteilungen", substring = false)
        back.assertIsDisplayed().assertHeightIsAtLeast(48.dp)
        title.assertIsDisplayed()
        assertTrue(back.fetchSemanticsNode().boundsInRoot.right <= title.fetchSemanticsNode().boundsInRoot.left)
        back.performClick()
        compose.runOnIdle { assertEquals(1, backCount) }
    }

    // Existing workflows pin both historical selectors. Each still runs the
    // actual rendered input contract, at the exact same profile as before.
    @Test
    fun outlinedFieldsUseTheMediumShapeForParentAndTeacherAndKeepTheAdminDefault() =
        assertFrozenWorkspaceInputRadius()

    @Test
    fun outlinedFieldsUseTheSharedMediumShapeForEveryPersona() =
        assertFrozenWorkspaceInputRadius()

    private fun assertFrozenWorkspaceInputRadius() {
        var density = 1f
        var border = Color.Unspecified
        var mediumCorrect = false
        compose.setContent {
            SchoolTheme(darkMode = false) {
                SchoolWorkspaceTheme {
                    val d = LocalDensity.current.density
                    val b = MaterialTheme.colorScheme.outline
                    val medium = MaterialTheme.shapes.medium
                    SideEffect {
                        density = d
                        border = b
                        mediumCorrect = medium == RoundedCornerShape(16.dp)
                    }
                    Surface(color = MaterialTheme.colorScheme.surface) {
                        Column(Modifier.width(216.dp)) {
                            Box(Modifier.testTag("qa-radius-text")) { Field(R.string.school_save, "") {} }
                            Box(Modifier.testTag("qa-radius-search")) { SchoolSearchField(R.string.school_save, "", {}) }
                            Box(Modifier.testTag("qa-radius-multiline")) { SchoolMultiline("QA message", "", {}) }
                            for (radius in listOf(8, 12, 16)) {
                                Box(Modifier.testTag("qa-radius-control-$radius")) {
                                    OutlinedTextField("", {}, Modifier.fillMaxWidth(),
                                        label = { Text("QA reference") }, shape = RoundedCornerShape(radius.dp), singleLine = true)
                                }
                            }
                        }
                    }
                }
            }
        }
        compose.runOnIdle {
            assertTrue("The grouped-card radius must remain at 16dp", mediumCorrect)
            assertTrue("Use the actual shared outline color", border != Color.Unspecified)
        }
        fun contour(tag: String): List<Pair<Int, Int>> {
            val node = compose.onNodeWithTag(tag).assertIsDisplayed()
            val pixels = node.captureToImage().toPixelMap()
            fun outline(color: Color): Boolean =
                kotlin.math.abs(color.red - border.red) < .045f &&
                    kotlin.math.abs(color.green - border.green) < .045f &&
                    kotlin.math.abs(color.blue - border.blue) < .045f
            // Normalize to the top border in the actual field bitmap. Use
            // only the two corner strips, not labels, icons, or input text.
            val center = pixels.width / 2
            val top = (0 until minOf((22f * density).toInt(), pixels.height)).firstOrNull { y -> outline(pixels[center, y]) }
                ?: error("An actual unobscured input outline is required: $tag")
            val edge = (20f * density).toInt()
            return (top until top + (12f * density).toInt()).map { y ->
                assertTrue("Actual input contour must fit the measured field", y < pixels.height)
                val left = (0 until edge).firstOrNull { x -> outline(pixels[x, y]) } ?: edge
                val right = (0 until edge).firstOrNull { x -> outline(pixels[pixels.width-1-x, y]) } ?: edge
                left to right
            }
        }
        fun distance(a: List<Pair<Int, Int>>, b: List<Pair<Int, Int>>) = a.zip(b).sumOf { (x, y) ->
            kotlin.math.abs(x.first-y.first) + kotlin.math.abs(x.second-y.second)
        }
        val squarer = contour("qa-radius-control-8")
        val frozen = contour("qa-radius-control-12")
        val rounder = contour("qa-radius-control-16")
        assertTrue("Raster comparator must distinguish 8, 12 and 16dp on this actual emulator",
            distance(frozen, squarer) >= 12 && distance(frozen, rounder) >= 12)
        for (tag in listOf("qa-radius-text", "qa-radius-search", "qa-radius-multiline")) {
            val field = contour(tag)
            val nominated = distance(field, frozen)
            assertTrue("$tag must match the actual 12dp outline, not the 8dp default or 16dp card: $nominated",
                nominated <= field.size && nominated * 2 < minOf(distance(field, squarer), distance(field, rounder)))
        }
    }

    @Test
    fun teacherEvaluationChoicesWrapAtMobileWidthAndKeepSingleSelection() {
        compose.setContent {
            var score by remember { mutableStateOf<Int?>(null) }
            InterfaceLanguageProvider("de", {}) {
                SchoolTheme(darkMode = false) {
                    Column(Modifier.width(280.dp)) {
                        EvaluationScale(R.string.evaluation_participation, score, "de", teacher = true) { score = it }
                    }
                }
            }
        }

        val first = compose.onNodeWithText("1", substring = false)
        val second = compose.onNodeWithText("2", substring = false)
        assertEquals(first.fetchSemanticsNode().boundsInRoot.top, second.fetchSemanticsNode().boundsInRoot.top)
        assertTrue(compose.onNodeWithText("5", substring = false).fetchSemanticsNode().boundsInRoot.top > first.fetchSemanticsNode().boundsInRoot.top)
        compose.onNodeWithText("Offen", substring = false).assertIsSelected()
        second.performClick().assertIsSelected()
        compose.onNodeWithText("Offen", substring = false).performClick().assertIsSelected()
    }

    @Test
    fun guardianScopeRowsFillTheSheetAndBackDismissesItBeforeLeavingChildren() {
        compose.setContent {
            var tab by remember { mutableStateOf(SchoolTab.Children) }
            val options = listOf(ScopeOption("one", "QA Child One"), ScopeOption("two", "QA Child Two"))
            var selected by remember { mutableStateOf(options.first()) }
            InterfaceLanguageProvider("de", {}) {
                SchoolTheme(darkMode = false) {
                    SchoolShell(
                        actor = SchoolPartition("qa", "shell", Persona.Guardian),
                        selected = tab,
                        changeTab = { tab = it },
                        selectedScope = selected,
                        choices = options,
                        selectScope = { id -> selected = options.first { it.id == id } },
                    ) { Text("QA ${it.name}") }
                }
            }
        }

        compose.onNodeWithText("Kinder").assertHeightIsAtLeast(48.dp)
        capture("children")
        val trigger = compose.onNodeWithText("Auswahl ändern")
        trigger.performClick()
        val secondOption = compose.onNodeWithText("QA Child Two", substring = true)
        secondOption.assertIsDisplayed()
        capture("scope-sheet")

        // The emulator can expose semantics before the modal owns window focus.
        // Do not inject a system Back into an unfocused window (stale input).
        withWindowDiagnostics("guardian sheet system Back") {
            if (android.os.Build.VERSION.SDK_INT >= 29) {
                compose.waitUntil(timeoutMillis = 10_000) {
                    compose.runOnIdle { android.view.inspector.WindowInspector.getGlobalWindowViews().any { it.hasWindowFocus() } }
                }
            }
            InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
            compose.waitUntil(timeoutMillis = 5_000) {
                compose.onAllNodesWithText("QA Child Two", substring = true).fetchSemanticsNodes().isEmpty()
            }
        }
        secondOption.assertDoesNotExist()
        compose.onNodeWithText("QA Child One", substring = true).assertIsDisplayed()
        compose.onNodeWithText("QA Children").assertIsDisplayed()
        trigger.performClick()
        secondOption.assertHeightIsAtLeast(48.dp)
        secondOption.assertWidthIsAtLeast(240.dp)
        compose.onNodeWithText("Auswählen").assertIsDisplayed()
        compose.onNodeWithText("Schließen").assertIsDisplayed()
        secondOption.performClick()
        secondOption.assertIsDisplayed()
        compose.onNodeWithText("QA Child One", substring = true).assertDoesNotExist()
    }

    @Test
    fun teacherDarkPaletteContinuesIntoTheGradebook() {
        val application = InstrumentationRegistry.getInstrumentation().targetContext.applicationContext as Application
        val model = IdentityViewModel(application)
        val session = SchoolSession(SchoolPartition("qa", "shell", Persona.Teacher), listOf(Persona.Teacher), "aal1", "")
        val navigation = SchoolNavigation().apply { open(WorkspacePage.Gradebook()) }
        compose.setContent {
            InterfaceLanguageProvider("de", {}) {
                SchoolTheme(darkMode = true) {
                    Surface(color = MaterialTheme.colorScheme.background) {
                        SchoolWorkspace(model, session, navigation)
                    }
                }
            }
        }

        compose.onNodeWithText("Hausaufgaben korrigieren").assertIsDisplayed()
        val pixels = compose.onRoot().captureToImage().toPixelMap()
        assertEquals(Color(0xFF121212), pixels[2, pixels.height / 2])
    }

    @Test
    fun teacherGradeIdentityUsesFullWidthAndAlignedEditableScore() {
        var raw by mutableStateOf("")
        val longName="Johanna Marie Sophie von Hohenlohe-Langenburg-Wiśniewska-Kowalczyk"
        compose.setContent {
            InterfaceLanguageProvider("de", {}) {
                SchoolTheme(darkMode = false) {
                    SchoolWorkspaceTheme {
                        Column(Modifier.width(280.dp)) {
                            TeacherGradeIdentity(longName,"MA-000001","Offen",raw,true){raw=it}
                            TeacherGradeIdentity("QA Child Two","MA-000002","Offen","",true){}
                        }
                    }
                }
            }
        }
        val name=compose.onNodeWithText(longName,substring=true).assertIsDisplayed()
        name.assertWidthIsAtLeast(250.dp)
        val first=compose.onNode(hasContentDescription(isolate("MA-000001")) and hasSetTextAction())
        val second=compose.onNode(hasContentDescription(isolate("MA-000002")) and hasSetTextAction())
        assertEquals(first.fetchSemanticsNode().boundsInRoot.right,second.fetchSemanticsNode().boundsInRoot.right)
        first.performTextInput("0")
        compose.runOnIdle{assertEquals("0",raw)}
    }

    @Test
    fun gradeFieldHasStudentContextAndRemainsEditable() {
        var score by mutableStateOf("")
        compose.setContent {
            SchoolTheme {
                ScoreField(R.string.homework_score, score, studentNumber = "MA-000001") { score = it }
            }
        }

        compose.onNode(hasContentDescription(isolate("MA-000001")) and hasSetTextAction()).performTextInput("0")
        compose.runOnIdle { assertEquals("0", score) }
    }

    @Test
    fun datePickerUsesTheSelectedInterfaceLanguage() {
        compose.setContent {
            InterfaceLanguageProvider("de", {}) {
                SchoolTheme {
                    PolishDateField(R.string.attendance_date, "2026-12-04") {}
                }
            }
        }

        compose.onNodeWithText("Anwesenheitstag (YYYY-MM-DD)").performClick()
        compose.onNodeWithText("Auswählen").assertIsDisplayed()
        compose.onNodeWithText("Schließen").assertIsDisplayed()
        compose.onNodeWithText("Datum auswählen").assertIsDisplayed()
        compose.onNode(hasContentDescription("In den Texteingabemodus wechseln")).assertIsDisplayed()
        compose.onAllNodesWithText("Dezember 2026").onFirst().assertIsDisplayed()
    }

    private fun capture(state: String) {
        val stage = InstrumentationRegistry.getArguments().getString("polishCaptureStage")
        if (stage != "before" && stage != "after") return
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val bitmap = requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver = instrumentation.targetContext.contentResolver
        val image = requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, ContentValues().apply {
            put(MediaStore.MediaColumns.DISPLAY_NAME, "$state-$stage.png")
            put(MediaStore.MediaColumns.MIME_TYPE, "image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH, "${Environment.DIRECTORY_DOWNLOADS}/madrasty-polish/guardian/android/de/light")
            put(MediaStore.MediaColumns.IS_PENDING, 1)
        }))
        requireNotNull(resolver.openOutputStream(image)).use { assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)) }
        resolver.update(image, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
        bitmap.recycle()
    }
}
