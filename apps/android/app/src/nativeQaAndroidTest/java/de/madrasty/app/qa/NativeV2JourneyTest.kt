package de.madrasty.app.qa

import android.app.Application
import android.content.ContentValues
import android.graphics.Bitmap
import android.os.Environment
import android.provider.MediaStore
import android.util.Log
import androidx.compose.material3.Surface
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.graphics.asAndroidBitmap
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

/**
 * B00 baseline subset only, not V3 UI acceptance. This class uses the real
 * isolated native QA build and private-file fixture, never a legacy test alias.
 */
class NativeV2JourneyTest {
    @get:Rule val compose = createComposeRule()
    private val instrumentation get() = InstrumentationRegistry.getInstrumentation()
    private val context get() = instrumentation.targetContext
    private val fixture by lazy {
        assertEquals("https://127.0.0.1:4301", BuildConfig.API_ORIGIN)
        assertEquals("de.madrasty.app.nativeqa", context.packageName)
        assertEquals("private-file", InstrumentationRegistry.getArguments().getString("fixtureMode"))
        JSONObject(context.filesDir.resolve("native-qa-fixture.json").readText())
    }
    private fun email(principal: String) = fixture.getJSONObject("emails").getString(principal).also {
        check(it.matches(Regex("qa-[a-f0-9]{32}\\.[a-z-]+@madrasty\\.invalid")))
    }
    private fun id(name: String) = fixture.getJSONObject("ids").getString(name)

    private fun waitForText(label: String, substring: Boolean = false) {
        compose.waitUntil(30_000) {
            compose.onAllNodesWithText(label, substring = substring).fetchSemanticsNodes().isNotEmpty()
        }
    }

    private fun clickTag(tag: String) {
        compose.waitUntil(30_000) { compose.onAllNodesWithTag(tag).fetchSemanticsNodes().size == 1 }
        val node = compose.onNodeWithTag(tag)
        if (!node.isDisplayed()) node.performScrollTo()
        node.assertIsDisplayed().assertIsEnabled().performClick()
    }

    private fun clickText(label: String) {
        val target = hasClickAction() and hasText(label, substring = false) and isEnabled()
        compose.waitUntil(30_000) { compose.onAllNodes(target).fetchSemanticsNodes().size == 1 }
        val node = compose.onNode(target)
        if (!node.isDisplayed()) node.performScrollTo()
        node.assertIsDisplayed().assertIsEnabled().performClick()
    }

    private fun capture(name: String) {
        compose.waitForIdle()
        val bitmap = compose.onRoot().captureToImage().asAndroidBitmap()
        try {
            val resolver = context.contentResolver
            val uri = requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, ContentValues().apply {
                put(MediaStore.MediaColumns.DISPLAY_NAME, "$name.png")
                put(MediaStore.MediaColumns.MIME_TYPE, "image/png")
                put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/madrasty-account-qa")
                put(MediaStore.MediaColumns.IS_PENDING, 1)
            }))
            requireNotNull(resolver.openOutputStream(uri)).use {
                assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG, 100, it))
            }
            resolver.update(uri, ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }, null, null)
            val pixels = IntArray(bitmap.width * bitmap.height)
            bitmap.getPixels(pixels, 0, bitmap.width, 0, 0, bitmap.width, bitmap.height)
            assertTrue("Blank actual Compose capture: $name", pixels.any { it != pixels[0] })
        } finally { bitmap.recycle() }
    }

    @Test
    fun uiT0406GuardianNoticeBack() {
        val evidence = fixture.getJSONObject("notifications")
        val notice = evidence.getString("scheduled")
        val exam = evidence.getString("examId")
        val title = "Native official exam"
        val store = ViewModelStore()
        lateinit var model: IdentityViewModel
        val nav = mutableStateOf(SchoolNavigation())
        instrumentation.runOnMainSync {
            val app = context.applicationContext as Application
            model = ViewModelProvider(store, ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        fun signIn(principal: String) {
            compose.runOnIdle { model.signIn(email(principal), fixture.getString("password")) }
            compose.waitUntil(45_000) { !model.pending && model.session != null }
            assertEquals(Persona.Guardian, model.session?.actor?.persona)
            assertNull(model.failure)
        }
        fun signOut() {
            compose.runOnIdle { model.signOut(false) }
            compose.waitUntil(45_000) { !model.pending && model.session == null }
            assertNull(model.failure)
        }
        fun read(path: String) = runBlocking(Dispatchers.Main.immediate) {
            JSONObject(model.schoolRequest(path)).getJSONObject("data")
        }
        var phase = "setup"
        try {
            compose.setContent {
                InterfaceLanguageProvider("de", {}) {
                    SchoolTheme(darkMode = false) {
                        Surface {
                            val session = model.session
                            if (session != null) key(session.actor, nav.value) {
                                SchoolWorkspace(model, session, nav.value)
                            }
                        }
                    }
                }
            }
            phase = "authorized guardian sign-in"
            signIn("guardian-ar")
            phase = "real notice inbox"
            clickTag("notice-bell")
            waitForText("Benachrichtigungen")
            compose.waitUntil(30_000) {
                compose.onAllNodesWithTag("notice-open-" + notice).fetchSemanticsNodes().size == 1
            }
            compose.onNodeWithTag("notice-open-" + notice).performScrollTo().assertIsDisplayed()
            capture("v3-notice-inbox-de")

            phase = "authorized child selection"
            clickTag("notice-open-" + notice)
            val destination = read("/notifications/" + notice + "?locale=de")
            assertEquals("open", destination.getString("state"))
            val targets = destination.getJSONArray("targets")
            assertEquals(2, targets.length())
            val childIndex = (0 until targets.length()).first {
                targets.getJSONObject(it).getString("childId") == id("ahmed")
            }
            compose.waitUntil(30_000) {
                compose.onAllNodesWithTag("notice-target-" + childIndex).fetchSemanticsNodes().size == 1
            }
            capture("v3-notice-child-selection-de")

            phase = "actual scoped exam destination"
            clickTag("notice-target-" + childIndex)
            compose.waitUntil(30_000) { nav.value.page == WorkspacePage.Exams(id("ahmed"), exam) }
            assertEquals(SchoolTab.Children, nav.value.activeTab(Persona.Guardian))
            waitForText(title, substring = true)
            capture("v3-notice-exam-de")

            phase = "existing back caller"
            clickText("Zurück")
            compose.waitUntil(30_000) { nav.value.page is WorkspacePage.Notifications }
            waitForText("Benachrichtigungen")
            phase = "unavailable target in different authorized session"
            signOut()
            compose.runOnIdle { nav.value = SchoolNavigation().apply { open(WorkspacePage.Notifications(notice)) } }
            signIn("guardian-other")
            waitForText("Die Details sind für dein Konto derzeit nicht verfügbar.")
            assertEquals("unavailable", read("/notifications/" + notice).getString("state"))
            compose.onAllNodesWithText(title, substring = true).assertCountEquals(0)
            capture("v3-notice-unavailable-de")
        } catch (failure: Throwable) {
            // Diagnostics reveal only the fixed phase, not fixture values or credentials.
            Log.e("MadrastyNativeQA", "V3 notice-back baseline failed at $phase")
            throw failure
        } finally {
            if (model.session != null) {
                instrumentation.runOnMainSync { model.signOut(false) }
                compose.waitUntil(45_000) { !model.pending }
            }
            compose.waitForIdle()
            instrumentation.runOnMainSync { store.clear() }
        }
    }

    @Test
    fun uiT0406GuardianDirectChild() {
        val exam = fixture.getJSONObject("notifications").getString("examId")
        val title = "Native official exam"
        val child = id("ahmed")
        val store = ViewModelStore()
        lateinit var model: IdentityViewModel
        val nav = SchoolNavigation()
        instrumentation.runOnMainSync {
            val app = context.applicationContext as Application
            model = ViewModelProvider(store, ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        var phase = "setup"
        try {
            compose.setContent {
                InterfaceLanguageProvider("de", {}) {
                    SchoolTheme(darkMode = false) {
                        Surface {
                            val session = model.session
                            if (session != null) key(session.actor) { SchoolWorkspace(model, session, nav) }
                        }
                    }
                }
            }
            phase = "authorized guardian sign-in"
            compose.runOnIdle { model.signIn(email("guardian-de"), fixture.getString("password")) }
            compose.waitUntil(45_000) { !model.pending && model.session != null }
            assertEquals(Persona.Guardian, model.session?.actor?.persona)
            assertNull(model.failure)
            phase = "real Children tab and scoped row"
            clickText("Kinder")
            compose.waitUntil(30_000) { nav.page == WorkspacePage.Tabs && nav.activeTab(Persona.Guardian) == SchoolTab.Children && nav.child == child }
            waitForText("Prüfungen")
            capture("v3-direct-child-hub-de")
            clickText("Prüfungen")
            compose.waitUntil(30_000) { nav.page == WorkspacePage.Exams(child) }
            assertEquals(SchoolTab.Children, nav.activeTab(Persona.Guardian))
            val examRow = hasClickAction() and hasText(title, substring = true) and isEnabled()
            compose.waitUntil(30_000) { compose.onAllNodes(examRow).fetchSemanticsNodes().size == 1 }
            val row = compose.onNode(examRow)
            if (!row.isDisplayed()) row.performScrollTo()
            row.assertIsDisplayed()
            capture("v3-direct-child-exam-list-de")
            phase = "real scoped exam detail"
            row.performClick()
            waitForText("Zurück zu den Prüfungen")
            waitForText(title, substring = true)
            val actual = runBlocking(Dispatchers.Main.immediate) {
                JSONObject(model.schoolRequest("/academics/exams/$exam?childId=$child")).getJSONObject("data")
            }
            assertEquals(exam, actual.getString("id"))
            assertEquals(title, actual.getString("title"))
            assertEquals(WorkspacePage.Exams(child), nav.page)
            capture("v3-direct-child-exam-detail-de")
            phase = "local list Back then workspace Back"
            clickText("Zurück zu den Prüfungen")
            compose.waitUntil(30_000) { compose.onAllNodes(examRow).fetchSemanticsNodes().size == 1 }
            assertEquals(WorkspacePage.Exams(child), nav.page)
            assertEquals(SchoolTab.Children, nav.activeTab(Persona.Guardian))
            compose.onAllNodesWithText("Zurück zu den Prüfungen").assertCountEquals(0)
            clickText("Zurück")
            compose.waitUntil(30_000) { nav.page == WorkspacePage.Tabs && nav.activeTab(Persona.Guardian) == SchoolTab.Children && nav.child == child }
            waitForText("Prüfungen")
            capture("v3-direct-child-return-de")
        } catch (failure: Throwable) {
            Log.e("MadrastyNativeQA", "V3 direct-child baseline failed at $phase")
            throw failure
        } finally {
            if (model.session != null) {
                instrumentation.runOnMainSync { model.signOut(false) }
                compose.waitUntil(45_000) { !model.pending }
            }
            compose.waitForIdle()
            instrumentation.runOnMainSync { store.clear() }
        }
    }
}
