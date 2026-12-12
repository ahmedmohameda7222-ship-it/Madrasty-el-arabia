package de.madrasty.app.identity

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import de.madrasty.app.BuildConfig
import de.madrasty.app.R
import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.PolishDetailHeader

@Composable
fun RecoveryLink() {
    val context = LocalContext.current
    val locale = if (LocalConfiguration.current.locales[0].language == "de") "de" else "ar"
    TextButton(onClick = {
        val uri = Uri.parse("${BuildConfig.API_ORIGIN}/$locale/account/security/recover")
        context.startActivity(Intent(Intent.ACTION_VIEW, uri))
    }) { Text(stringResource(R.string.recovery)) }
}

@Composable
fun SecurityScreen(model: IdentityViewModel, action:String?=null, close: () -> Unit) {
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var current by remember { mutableStateOf("") }
    var next by remember { mutableStateOf("") }
    var repeated by remember { mutableStateOf("") }
    var confirmPasswordChange by remember { mutableStateOf(false) }
    val locale=if(LocalConfiguration.current.locales[0].language=="de") "de" else "ar"

    Column(
        Modifier.fillMaxSize().safeDrawingPadding().imePadding().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        PolishDetailHeader(when(action){"email"->R.string.email_change;"password"->R.string.password_change;else->R.string.security},close)
        Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(12.dp)) {
        if (action!="password") {
            if(action!="email")Text(stringResource(R.string.email_change), Modifier.semantics { heading() }, style = MaterialTheme.typography.titleLarge)
            OutlinedTextField(email, { email = it }, modifier = Modifier.fillMaxWidth().heightIn(min=56.dp),
                label = { Text(stringResource(R.string.new_email)) }, singleLine = true,enabled=!model.pending,shape=SchoolInputShape(),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email))
            PasswordField(password,{password=it},R.string.password_current,!model.pending)
            Button(onClick = { model.requestEmailChange(email, password, locale); password = "" },
                enabled = !model.pending && email.isNotBlank() && password.isNotEmpty(),modifier=Modifier.heightIn(min=50.dp)) {
                Text(stringResource(R.string.send_link))
            }
            Text(stringResource(R.string.email_change_notice),style=MaterialTheme.typography.bodySmall)
            if (model.sentEmail) Text(stringResource(R.string.email_change_pending), Modifier.semantics { liveRegion = LiveRegionMode.Polite })
        }
        if (action!="email") {
            if(action!="password")Text(stringResource(R.string.password_change),style=MaterialTheme.typography.titleLarge)
            PasswordField(current,{current=it},R.string.password_current,!model.pending)
            PasswordField(next,{next=it},R.string.password_new,!model.pending)
            Text(stringResource(R.string.password_requirements),style=MaterialTheme.typography.bodySmall)
            PasswordField(repeated,{repeated=it},R.string.password_repeat,!model.pending)
            Text(stringResource(R.string.password_change_notice),style=MaterialTheme.typography.bodySmall)
            Button(onClick={confirmPasswordChange=true},
                enabled=!model.pending&&current.isNotEmpty()&&meetsNewPasswordRequirements(next)&&next==repeated&&next!=current,
                modifier=Modifier.fillMaxWidth().heightIn(min=50.dp)){Text(stringResource(R.string.password_change))}
        }
        if(confirmPasswordChange) {
            val notice=stringResource(R.string.password_change_notice)
            val confirmLabel=stringResource(R.string.confirm)
            val cancelLabel=stringResource(R.string.cancel)
            AlertDialog(
                onDismissRequest={confirmPasswordChange=false},
                text={Text(notice)},
                confirmButton={TextButton(onClick={confirmPasswordChange=false;model.changePassword(current,next);current="";next="";repeated=""}){Text(confirmLabel)}},
                dismissButton={TextButton(onClick={confirmPasswordChange=false}){Text(cancelLabel)}}
            )
        }
        model.failure?.let { Text(stringResource(it), Modifier.semantics { liveRegion = LiveRegionMode.Polite }) }
        }
    }
}
