package de.madrasty.app.navigation

import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import androidx.compose.ui.Alignment
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.LiveRegionMode
import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import de.madrasty.app.BuildConfig
import de.madrasty.app.R
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.CancellationException

@Composable
internal fun ReleaseVersionGate(model: IdentityViewModel, content: @Composable () -> Unit) {
    var available by remember { mutableStateOf<AndroidClientVersions?>(null) }
    LaunchedEffect(model.attendanceNetworkRevision) {
        try {
            available = model.currentAndroidRelease().takeIf {
                it.minimumVersionCode in 1..it.suggestedVersionCode && it.suggestedVersionCode <= 2_100_000_000 &&
                    it.downloadUrl == BuildConfig.API_ORIGIN + "/download/android" && it.sha256.matches(Regex("[a-f0-9]{64}"))
            }
        } catch (error: CancellationException) {
            throw error
        } catch (_: Exception) {
            // Previously confirmed policy stays visible while the connection is unavailable.
        }
    }
    val release = available
    if (release == null || BuildConfig.VERSION_CODE >= release.suggestedVersionCode) {
        content()
        return
    }
    val mandatory = BuildConfig.VERSION_CODE < release.minimumVersionCode
    val context = LocalContext.current
    var failed by remember { mutableStateOf(false) }
    Column(Modifier.fillMaxSize(),horizontalAlignment=if(mandatory)Alignment.CenterHorizontally else Alignment.Start) {
        val inset = if (mandatory) Modifier.safeDrawingPadding().widthIn(max=420.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp) else Modifier.safeDrawingPadding().padding(horizontal = 12.dp)
        val download={failed=runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(release.downloadUrl))) }.isFailure}
        Column(inset, verticalArrangement = Arrangement.spacedBy(if(mandatory)12.dp else 4.dp)) {
            Text(
                stringResource(if (mandatory) R.string.android_upgrade_required else R.string.android_upgrade_available) +
                    " · " + isolate(release.suggestedVersionName),
                modifier=if(mandatory)Modifier.semantics{heading()} else Modifier,
                style = if(mandatory)MaterialTheme.typography.headlineMedium else MaterialTheme.typography.titleMedium,
            )
            if(mandatory)SchoolButton(
                label=stringResource(R.string.android_upgrade_download),
                onClick=download,
                modifier=Modifier.fillMaxWidth().heightIn(min=50.dp),
                variant=SchoolButtonVariant.Primary,
            )else TextButton(onClick=download,modifier=Modifier.heightIn(min=48.dp)){
                Text(stringResource(R.string.android_upgrade_download))
            }
            if (failed) Text(
                stringResource(R.string.android_upgrade_browser),
                Modifier.semantics{liveRegion=LiveRegionMode.Polite},
                color = MaterialTheme.colorScheme.error,
                style = MaterialTheme.typography.bodyMedium,
            )
        }
        if (!mandatory) content()
    }
}
