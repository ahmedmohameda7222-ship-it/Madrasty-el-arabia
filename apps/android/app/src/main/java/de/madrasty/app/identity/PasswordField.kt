package de.madrasty.app.identity
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import de.madrasty.app.ui.schoolOnDisabled
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Icon
import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.SchoolInputColors
import de.madrasty.app.ui.SchoolIconButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import de.madrasty.app.R

private val passwordUpper = Regex("[A-Z]")
private val passwordLower = Regex("[a-z]")
private val passwordDigit = Regex("[0-9]")
private val passwordSymbol = Regex("""[\x21-\x2f\x3a-\x40\x5b-\x60\x7b-\x7e]""")

private const val passwordMinimum=8
private const val passwordMaximum=128
private fun newPasswordRules(value:String)=listOf(
    value.length in passwordMinimum..passwordMaximum,
    passwordUpper.containsMatchIn(value),passwordLower.containsMatchIn(value),
    passwordDigit.containsMatchIn(value),passwordSymbol.containsMatchIn(value)
)
internal fun meetsNewPasswordRequirements(value: String): Boolean = newPasswordRules(value).all{it}

@Composable
internal fun PasswordChecklist(password:String,confirmation:String) {
    val checks=newPasswordRules(password)+ (password.isNotEmpty()&&password==confirmation)
    val descriptions=listOf(R.string.password_rule_length,R.string.password_rule_upper,R.string.password_rule_lower,
        R.string.password_rule_digit,R.string.password_rule_symbol,R.string.password_rule_match)
    val met=stringResource(R.string.password_rule_met)
    val unmet=stringResource(R.string.password_rule_unmet)
    Column(Modifier.fillMaxWidth().semantics{liveRegion=LiveRegionMode.Polite},verticalArrangement=Arrangement.spacedBy(3.dp)){
        descriptions.forEachIndexed{index,label->
            val good=checks[index]
            val tint=if(good)MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error
            Row(horizontalArrangement=Arrangement.spacedBy(8.dp),modifier=Modifier.fillMaxWidth().semantics(mergeDescendants=true){stateDescription=if(good)met else unmet}){
                Text(if(good)"✓" else "✕",Modifier.width(20.dp).clearAndSetSemantics{},color=tint,style=MaterialTheme.typography.bodyMedium)
                Text(if(index==0)stringResource(label,passwordMinimum,passwordMaximum)else stringResource(label),color=tint,style=MaterialTheme.typography.bodyMedium)
            }
        }
    }
}

@Composable
internal fun PasswordField(value:String, onValueChange:(String)->Unit, label:Int, enabled:Boolean=true,
    modifier:Modifier=Modifier,error:Int?=null,imeAction:ImeAction=ImeAction.Default) {
    var visible by remember { mutableStateOf(false) }
    LaunchedEffect(value.isEmpty()) { if(value.isEmpty()) visible=false }
    OutlinedTextField(value,onValueChange,label={Text(stringResource(label))}, modifier=modifier.fillMaxWidth().heightIn(min=56.dp),shape=SchoolInputShape(),colors=SchoolInputColors(),
        isError=error!=null,supportingText=if(error!=null) {{
            Text(stringResource(error), Modifier.semantics { liveRegion = LiveRegionMode.Polite },
                style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.error)
        }} else null,
        textStyle=MaterialTheme.typography.bodyLarge.copy(textDirection=TextDirection.Ltr),singleLine=true, enabled=enabled, keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Password,imeAction=imeAction),
        visualTransformation=if(visible) VisualTransformation.None else PasswordVisualTransformation(),
        trailingIcon={SchoolIconButton(onClick={visible=!visible},enabled=enabled,modifier=Modifier.testTag("password-toggle-$label")){
            Icon(painterResource(if(visible) R.drawable.ic_eye_off else R.drawable.ic_eye),
                contentDescription=stringResource(if(visible) R.string.hide_password else R.string.show_password),
                modifier=Modifier.size(24.dp),tint=if(enabled) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.schoolOnDisabled)
        }})
}
