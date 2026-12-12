package de.madrasty.app.identity
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.SchoolIconButton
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

private val passwordUpper = Regex("[A-Z]")
private val passwordLower = Regex("[a-z]")
private val passwordDigit = Regex("[0-9]")
private val passwordSymbol = Regex("""[\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]""")

internal fun meetsNewPasswordRequirements(value: String): Boolean =
    value.length in 6..128 && passwordUpper.containsMatchIn(value) &&
        passwordLower.containsMatchIn(value) && passwordDigit.containsMatchIn(value) &&
        passwordSymbol.containsMatchIn(value)

@Composable
internal fun PasswordField(value:String, onValueChange:(String)->Unit, label:Int, enabled:Boolean=true) {
    var visible by remember { mutableStateOf(false) }
    LaunchedEffect(value.isEmpty()) { if(value.isEmpty()) visible=false }
    OutlinedTextField(value,onValueChange,label={Text(stringResource(label))}, modifier=Modifier.fillMaxWidth().heightIn(min=56.dp),shape=SchoolInputShape(),
        textStyle=MaterialTheme.typography.bodyLarge.copy(textDirection=TextDirection.Ltr),singleLine=true, enabled=enabled, keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Password),
        visualTransformation=if(visible) VisualTransformation.None else PasswordVisualTransformation(),
        trailingIcon={SchoolIconButton(onClick={visible=!visible},enabled=enabled,modifier=Modifier.testTag("password-toggle-$label")){
            Icon(painterResource(if(visible) R.drawable.ic_eye_off else R.drawable.ic_eye),
                contentDescription=stringResource(if(visible) R.string.hide_password else R.string.show_password))
        }})
}
