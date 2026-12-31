package de.madrasty.app.update

import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.identity.SessionStore
import org.junit.Assert.*
import org.junit.Test

/** Only a disposable update fixture; never sign in or touch school data. */
class UpdatePersistenceTest {
    @Test fun seedBefore() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        assertEquals("de.madrasty.app.updateqa", context.packageName)
        assertEquals(100L, context.packageManager.getPackageInfo(context.packageName, 0).longVersionCode)
        SessionStore(context).write("qa_update_canary", "synthetic-encrypted-session-canary")
        context.filesDir.resolve("offline-update-canary").writeText("synthetic-offline-draft-canary")
        assertEquals("synthetic-encrypted-session-canary", SessionStore(context).read("qa_update_canary"))
    }
    @Test fun verifyAfter() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        assertEquals("de.madrasty.app.updateqa", context.packageName)
        assertEquals(101L, context.packageManager.getPackageInfo(context.packageName, 0).longVersionCode)
        assertEquals("synthetic-encrypted-session-canary", SessionStore(context).read("qa_update_canary"))
        assertEquals("synthetic-offline-draft-canary", context.filesDir.resolve("offline-update-canary").readText())
        assertEquals(101L, context.getSharedPreferences("verified_android_update", 0).getLong("highest_version", 0))
    }
}
