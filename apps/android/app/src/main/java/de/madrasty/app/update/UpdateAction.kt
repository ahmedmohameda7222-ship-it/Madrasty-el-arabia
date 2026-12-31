package de.madrasty.app.update

import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import de.madrasty.app.BuildConfig
import de.madrasty.app.R
import de.madrasty.app.navigation.AndroidClientVersions
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.net.URI
import java.security.KeyFactory
import java.security.spec.X509EncodedKeySpec
import java.util.Base64

private fun Context.activity(): ComponentActivity? = when (this) {
    is ComponentActivity -> this
    is ContextWrapper -> if (baseContext !== this) baseContext.activity() else null
    else -> null
}
private fun configuredPolicy(context: Context): SignedUpdatePolicy? = runCatching {
    val key = KeyFactory.getInstance("RSA").generatePublic(
        X509EncodedKeySpec(Base64.getDecoder().decode(BuildConfig.UPDATE_PUBLIC_KEY)))
    SignedUpdatePolicy(context.packageName, URI(BuildConfig.API_ORIGIN),
        URI(BuildConfig.UPDATE_ARTIFACT_ORIGIN), key)
}.getOrNull()

/** Retains the existing required/optional version gate. Never starts an install
 * automatically: checking is automatic, verified download and OS confirmation
 * follow explicit user actions. No sign-out, session reset or persisted-data edits. */
@Composable
internal fun UpdateAction(release: AndroidClientVersions, mandatory: Boolean, browserDownload: () -> Unit) {
    val context = LocalContext.current
    val host = context.activity()
    val policy = remember(context.packageName) { configuredPolicy(context) }
    var opened by remember(release.suggestedVersionCode, release.sha256) { mutableStateOf(false) }
    val start = { if (policy != null && host != null) opened = true else browserDownload() }
    if (mandatory) SchoolButton(
        label = stringResource(R.string.android_upgrade_download),
        onClick = start,
        modifier = Modifier.fillMaxWidth().heightIn(min = 50.dp),
        variant = SchoolButtonVariant.Primary,
    ) else TextButton(onClick = start, modifier = Modifier.heightIn(min = 48.dp)) {
        Text(stringResource(R.string.android_upgrade_download))
    }
    if (opened && policy != null && host != null) {
        VerifiedUpdateDialog(host, policy, release) { opened = false }
    }
}

@Composable
private fun VerifiedUpdateDialog(host: ComponentActivity, policy: SignedUpdatePolicy,
                                 release: AndroidClientVersions, close: () -> Unit) {
    val scope = rememberCoroutineScope()
    var status by remember { mutableStateOf(UpdateStatus(UpdateStage.AVAILABLE)) }
    val updater = remember(policy, release) {
        AndroidReleaseUpdater(host, policy, ExpectedRelease(release.suggestedVersionCode,
            release.suggestedVersionName, release.sha256, release.downloadUrl)) { next ->
            host.runOnUiThread { status = next }
        }
    }
    fun foreground() = host.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)
    DisposableEffect(updater) {
        val receive: (Int, UpdateStage, Intent?) -> Unit = { id, stage, confirmation ->
            host.runOnUiThread { updater.receive(id, stage, confirmation, foreground()) { host.startActivity(it) } }
        }
        UpdateInstallReceiver.listener = receive
        onDispose {
            if (UpdateInstallReceiver.listener === receive) UpdateInstallReceiver.listener = null
            updater.cancel()
        }
    }
    fun startDownload() {
        status = UpdateStatus(UpdateStage.CHECKING)
        scope.launch { withContext(Dispatchers.IO) { updater.checkAndDownload() } }
    }
    fun install() {
        status = UpdateStatus(UpdateStage.CONFIRMING)
        scope.launch { withContext(Dispatchers.IO) { updater.install(::foreground) } }
    }
    val working = status.stage in setOf(UpdateStage.CHECKING, UpdateStage.DOWNLOADING, UpdateStage.CONFIRMING)
    val statusText = when (status.stage) {
        UpdateStage.AVAILABLE -> R.string.updater_finish_current_work
        UpdateStage.CHECKING -> R.string.updater_checking
        UpdateStage.DOWNLOADING -> R.string.updater_downloading
        UpdateStage.READY -> R.string.updater_verified
        UpdateStage.PERMISSION -> R.string.updater_permission
        UpdateStage.CONFIRMING -> R.string.updater_confirm_system
        UpdateStage.INSTALLED -> R.string.updater_installed
        UpdateStage.FAILED, UpdateStage.CANCELLED -> R.string.updater_unavailable
    }
    AlertDialog(
        onDismissRequest = { updater.cancel(); close() },
        title = { Text(stringResource(R.string.updater_title)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(stringResource(statusText))
                if (status.stage == UpdateStage.DOWNLOADING && status.total > 0) {
                    LinearProgressIndicator(progress = { (status.bytes.toFloat() / status.total).coerceIn(0f, 1f) },
                        modifier = Modifier.fillMaxWidth())
                } else if (working) LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
            }
        },
        confirmButton = {
            when (status.stage) {
                UpdateStage.AVAILABLE, UpdateStage.FAILED, UpdateStage.CANCELLED ->
                    TextButton(onClick = ::startDownload) { Text(stringResource(R.string.updater_download)) }
                UpdateStage.READY -> TextButton(onClick = ::install) { Text(stringResource(R.string.updater_install)) }
                UpdateStage.PERMISSION -> TextButton(onClick = {
                    runCatching { host.startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + host.packageName))) }.onSuccess {
                        status = UpdateStatus(UpdateStage.READY)
                    }.onFailure { status = UpdateStatus(UpdateStage.FAILED) }
                }) { Text(stringResource(R.string.updater_settings)) }
                else -> Unit
            }
        },
        dismissButton = { TextButton(onClick = { updater.cancel(); close() }) {
            Text(stringResource(R.string.updater_cancel))
        } },
    )
}
