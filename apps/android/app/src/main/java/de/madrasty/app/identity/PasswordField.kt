package de.madrasty.app.identity
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import de.madrasty.app.R

@Composable
internal fun PasswordField(value:String, onValueChange:(String)->Unit, label:Int, enabled:Boolean=true) {
    var visible by remember { mutableStateOf(false) }
    LaunchedEffect(value.isEmpty()) { if(value.isEmpty()) visible=false }
    OutlinedTextField(value,onValueChange,label={Text(stringResource(label))}, modifier=Modifier.fillMaxWidth(),
        singleLine=true, enabled=enabled, keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Password),
        visualTransformation=if(visible) VisualTransformation.None else PasswordVisualTransformation(),
        trailingIcon={IconButton(onClick={visible=!visible},enabled=enabled,modifier=Modifier.testTag("password-toggle-$label")){
            Icon(painterResource(if(visible) R.drawable.ic_eye_off else R.drawable.ic_eye),
                contentDescription=stringResource(if(visible) R.string.hide_password else R.string.show_password))
        }})
}
