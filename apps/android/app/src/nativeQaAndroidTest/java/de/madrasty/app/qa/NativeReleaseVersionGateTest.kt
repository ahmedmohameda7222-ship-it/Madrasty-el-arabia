package de.madrasty.app.qa

import android.app.Activity
import android.app.Application
import android.app.Instrumentation
import android.content.ContentValues
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Bitmap
import android.os.Environment
import android.os.PatternMatcher
import android.provider.MediaStore
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.test.platform.app.InstrumentationRegistry
import de.madrasty.app.BuildConfig
import de.madrasty.app.identity.IdentityScreen
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.navigation.ReleaseVersionGate
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.SchoolTheme
import org.junit.Assert.*
import org.junit.Rule
import org.junit.Test

/** Only the generated native QA APK can reach this disposable TLS policy origin. */
class NativeReleaseVersionGateTest {
    @get:Rule val compose=createComposeRule()
    private val instrumentation=InstrumentationRegistry.getInstrumentation()
    private val context=instrumentation.targetContext

    @Test fun uiT1205NativeOptionalUpdateKeepsActualLocalizedSignIn()=exercise(mandatory=false)
    @Test fun uiT1205NativeMandatoryUpdateGatesActualLocalizedSignIn()=exercise(mandatory=true)

    private fun exercise(mandatory:Boolean){
        assertEquals("de.madrasty.app.nativeqa",context.packageName)
        assertEquals("https://127.0.0.1:4301",BuildConfig.API_ORIGIN)
        assertEquals(1,BuildConfig.VERSION_CODE)
        val store=ViewModelStore()
        val language=mutableStateOf("de")
        lateinit var model:IdentityViewModel
        instrumentation.runOnMainSync{
            val app=context.applicationContext as Application
            model=ViewModelProvider(store,ViewModelProvider.AndroidViewModelFactory.getInstance(app))[IdentityViewModel::class.java]
        }
        try{
            compose.setContent {
                InterfaceLanguageProvider(language.value,{}) {
                    SchoolTheme(darkMode=false) {
                        Surface(color=MaterialTheme.colorScheme.background) {
                            ReleaseVersionGate(model) { IdentityScreen(model,null){} }
                        }
                    }
                }
            }
            val texts=listOf(
                Localized("de","Zum Fortfahren die App aktualisieren.","Eine neue App-Version ist verfügbar.",
                    "Update über die Schule laden","Anmelden"),
                Localized("ar","حدّث التطبيق للمتابعة.","في إصدار أحدث من تطبيق المدرسة.",
                    "تنزيل التحديث من المدرسة","تسجيل الدخول"),
            )
            val heading=SemanticsMatcher.keyIsDefined(SemanticsProperties.Heading)
            for(labels in texts){
                compose.runOnIdle{language.value=labels.locale}
                val expected=if(mandatory)labels.required else labels.available
                val banner=hasText(expected,substring=true) and hasText("QA-release-3",substring=true)
                compose.waitUntil(25_000){compose.onAllNodes(banner).fetchSemanticsNodes().size==1}
                compose.onNode(banner).assertIsDisplayed()
                val signIn=hasText(labels.signIn,substring=false) and heading
                if(mandatory){
                    compose.onNode(banner and heading).assertIsDisplayed()
                    compose.onNode(signIn).assertDoesNotExist()
                    compose.onNode(hasSetTextAction(),useUnmergedTree=true).assertDoesNotExist()
                }else{
                    compose.onNode(banner and heading).assertDoesNotExist()
                    compose.onNode(signIn).assertIsDisplayed()
                }
                val action=compose.onNode(hasClickAction() and hasText(labels.action,substring=false))
                action.assertIsDisplayed().assertIsEnabled().assertHeightIsAtLeast((if(mandatory)50 else 48).dp)
                capture("release-gate-"+(if(mandatory)"mandatory-" else "optional-")+labels.locale)
                val onlyLoopbackDownload=IntentFilter(Intent.ACTION_VIEW).apply{
                    addDataScheme("https")
                    addDataAuthority("127.0.0.1","4301")
                    addDataPath("/download/android",PatternMatcher.PATTERN_LITERAL)
                }
                val monitor=Instrumentation.ActivityMonitor(onlyLoopbackDownload,Instrumentation.ActivityResult(Activity.RESULT_OK,null),true)
                val unexpectedWebDownload=Instrumentation.ActivityMonitor(IntentFilter(Intent.ACTION_VIEW).apply{
                    addDataScheme("https");addDataScheme("http")
                },Instrumentation.ActivityResult(Activity.RESULT_CANCELED,null),true)
                instrumentation.addMonitor(monitor)
                instrumentation.addMonitor(unexpectedWebDownload)
                try{
                    // The exact normal ACTION_VIEW both proves the call and
                    // prevents launching a browser or receiving any apk.
                    action.performTouchInput{click()}
                    assertTrue("Actual update action must target the exact local school download URI",instrumentation.checkMonitorHit(monitor,1))
                    assertEquals(1,monitor.hits)
                    assertEquals(0,unexpectedWebDownload.hits)
                    compose.onNode(banner).assertIsDisplayed()
                }finally{
                    instrumentation.removeMonitor(monitor)
                    instrumentation.removeMonitor(unexpectedWebDownload)
                }
            }
        }finally{instrumentation.runOnMainSync{store.clear()}}
    }

    private fun capture(name:String){
        compose.waitForIdle()
        instrumentation.waitForIdleSync()
        val bitmap=requireNotNull(instrumentation.uiAutomation.takeScreenshot())
        val resolver=context.contentResolver
        val uri=requireNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,ContentValues().apply{
            put(MediaStore.MediaColumns.DISPLAY_NAME,name+".png")
            put(MediaStore.MediaColumns.MIME_TYPE,"image/png")
            put(MediaStore.MediaColumns.RELATIVE_PATH,Environment.DIRECTORY_DOWNLOADS+"/madrasty-account-qa")
            put(MediaStore.MediaColumns.IS_PENDING,1)
        }))
        try{
            requireNotNull(resolver.openOutputStream(uri)).use{assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG,100,it))}
            resolver.update(uri,ContentValues().apply{put(MediaStore.MediaColumns.IS_PENDING,0)},null,null)
        }finally{bitmap.recycle()}
    }

    private data class Localized(val locale:String,val required:String,val available:String,val action:String,val signIn:String)
}
