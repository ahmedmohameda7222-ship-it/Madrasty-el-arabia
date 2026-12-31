package de.madrasty.app.identity

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.sizeIn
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
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.unit.dp
import de.madrasty.app.BuildConfig
import de.madrasty.app.R
import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.SchoolInputColors
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.PolishDetailHeader

@Composable
fun RecoveryLink() {
    val context = LocalContext.current
    val locale = if (LocalConfiguration.current.locales[0].language == "de") "de" else "ar"
    TextButton(onClick = {
        val uri = Uri.parse("${BuildConfig.API_ORIGIN}/$locale/account/security/recover")
        context.startActivity(Intent(Intent.ACTION_VIEW, uri))
    },modifier=Modifier.sizeIn(minWidth=48.dp,minHeight=48.dp),
        contentPadding=PaddingValues(horizontal=16.dp,vertical=8.dp)) { Text(stringResource(R.string.recovery)) }
}

@Composable
fun SecurityScreen(model: IdentityViewModel, action:String?=null, close: () -> Unit) {
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var current by remember { mutableStateOf("") }
    var next by remember { mutableStateOf("") }
    var repeated by remember { mutableStateOf("") }
    var confirmPasswordChange by remember { mutableStateOf(false) }
    var activeAction by remember(action) { mutableStateOf<String?>(null) }
    var passwordAttempted by remember(action) { mutableStateOf(false) }
    val currentFocus=remember{FocusRequester()}
    val nextFocus=remember{FocusRequester()}
    val submitFocus=remember{FocusRequester()}
    var submitFocused by remember{mutableStateOf(false)}
    var restoreSubmitFocus by remember{mutableStateOf(false)}
    val currentError=model.failure?.takeIf{passwordAttempted&&action!="email"&&it==R.string.password_current_incorrect}
    val nextError=model.failure?.takeIf{passwordAttempted&&action!="email"&&it==R.string.password_new_rejected}
    // Disabled submit alone does not explain why confirmation is invalid.
    val repeatError=if(repeated.isNotEmpty()&&repeated!=next) R.string.password_confirmation_mismatch else null
    LaunchedEffect(model.pending,activeAction,model.failure){
        if(!model.pending&&activeAction=="password"){
            if(currentError!=null)currentFocus.requestFocus()
            else if(nextError!=null)nextFocus.requestFocus()
        }
        if(!model.pending)activeAction=null
    }
    LaunchedEffect(confirmPasswordChange){
        if(!confirmPasswordChange&&restoreSubmitFocus){submitFocus.requestFocus();restoreSubmitFocus=false}
    }
    val locale=if(LocalConfiguration.current.locales[0].language=="de") "de" else "ar"

    Column(
        Modifier.fillMaxSize().safeDrawingPadding().imePadding().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        PolishDetailHeader(when(action){"email"->R.string.email_change;"password"->R.string.password_change;else->R.string.security},close)
        Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(16.dp)) {
        if (action!="password") {
            if(action!="email")Text(stringResource(R.string.email_change), Modifier.semantics { heading() }, style = MaterialTheme.typography.titleLarge)
            OutlinedTextField(email, { email = it }, modifier = Modifier.fillMaxWidth().heightIn(min=56.dp),
                label = { Text(stringResource(R.string.new_email)) }, singleLine = true,enabled=!model.pending,shape=SchoolInputShape(),colors=SchoolInputColors(),
                textStyle=MaterialTheme.typography.bodyLarge.copy(textDirection=TextDirection.Ltr),
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email,imeAction=ImeAction.Next))
            PasswordField(password,{password=it},R.string.password_current,!model.pending,imeAction=ImeAction.Done)
            SchoolButton(stringResource(R.string.send_link),onClick={activeAction="email";passwordAttempted=false;model.requestEmailChange(email,password,locale);password=""},
                enabled=!model.pending&&email.isNotBlank()&&password.isNotEmpty(),modifier=Modifier.fillMaxWidth(),
                variant=SchoolButtonVariant.Primary,busy=model.pending&&activeAction=="email",reserveBusy=true,busyLabel=stringResource(R.string.loading))
            Text(stringResource(R.string.email_change_notice),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
            if (model.sentEmail) Text(stringResource(R.string.email_change_pending), Modifier.semantics { liveRegion = LiveRegionMode.Polite },style=MaterialTheme.typography.bodyMedium)
        }
        if (action!="email") {
            if(action!="password")Text(stringResource(R.string.password_change),Modifier.semantics { heading() },style=MaterialTheme.typography.titleLarge)
            PasswordField(current,{current=it},R.string.password_current,!model.pending,modifier=Modifier.focusRequester(currentFocus),error=currentError,imeAction=ImeAction.Next)
            Column(verticalArrangement=Arrangement.spacedBy(4.dp)){
                PasswordField(next,{next=it},R.string.password_new,!model.pending,modifier=Modifier.focusRequester(nextFocus),error=nextError,imeAction=ImeAction.Next)
                Text(stringResource(R.string.password_requirements),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
            }
            PasswordField(repeated,{repeated=it},R.string.password_repeat,!model.pending,error=repeatError,imeAction=ImeAction.Done)
            Text(stringResource(R.string.password_change_notice),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
            SchoolButton(stringResource(R.string.password_change),onClick={restoreSubmitFocus=submitFocused;confirmPasswordChange=true},
                enabled=!model.pending&&current.isNotEmpty()&&meetsNewPasswordRequirements(next)&&next==repeated&&next!=current,
                modifier=Modifier.fillMaxWidth().focusRequester(submitFocus).onFocusChanged{submitFocused=it.isFocused},
                variant=SchoolButtonVariant.Primary,busy=model.pending&&activeAction=="password",reserveBusy=true)
        }
        if(confirmPasswordChange) {
            val notice=stringResource(R.string.password_change_notice)
            val confirmLabel=stringResource(R.string.confirm)
            val cancelLabel=stringResource(R.string.cancel)
            val cancelFocus=remember{FocusRequester()}
            AlertDialog(
                shape=MaterialTheme.shapes.extraLarge,
                onDismissRequest={confirmPasswordChange=false},
                text={Text(notice)},
                confirmButton={
                    val windowFocused=LocalWindowInfo.current.isWindowFocused
                    var defaultAssigned by remember{mutableStateOf(false)}
                    FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp,Alignment.End),verticalArrangement=Arrangement.spacedBy(12.dp)) {
                        TextButton(onClick={confirmPasswordChange=false},modifier=Modifier.sizeIn(minWidth=48.dp,minHeight=48.dp).focusRequester(cancelFocus),
                            contentPadding=PaddingValues(horizontal=16.dp,vertical=8.dp)){Text(cancelLabel)}
                        TextButton(onClick={restoreSubmitFocus=false;confirmPasswordChange=false;activeAction="password";passwordAttempted=true;model.changePassword(current,next);current="";next="";repeated=""},
                            modifier=Modifier.sizeIn(minWidth=48.dp,minHeight=48.dp),contentPadding=PaddingValues(horizontal=16.dp,vertical=8.dp)){Text(confirmLabel)}
                    }
                    LaunchedEffect(windowFocused){
                        if(windowFocused&&!defaultAssigned){
                            withFrameNanos{}
                            defaultAssigned=cancelFocus.requestFocus()
                        }
                    }
                }
            )
        }
        model.failure?.takeIf{it!=currentError&&it!=nextError}?.let { Text(stringResource(it), Modifier.semantics { liveRegion = LiveRegionMode.Polite },color=MaterialTheme.colorScheme.error,style=MaterialTheme.typography.bodyMedium) }
        }
    }
}
