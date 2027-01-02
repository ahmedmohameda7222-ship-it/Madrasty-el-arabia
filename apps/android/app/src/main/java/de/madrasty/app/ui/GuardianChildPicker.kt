package de.madrasty.app.ui

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp

@Composable
internal fun GuardianChildPicker(choices: List<ScopeOption>, selectedId: String?, fallbackTitle: String, choose: (String) -> Unit) =
    GuardianChildPickerContent(choices, selectedId, fallbackTitle, homeHero = false, choose = choose)

@Composable
internal fun GuardianChildPicker(choices: List<ScopeOption>, selectedId: String?, fallbackTitle: String,
    enabled:Boolean,choose:(String)->Unit) =
    GuardianChildPickerContent(choices,selectedId,fallbackTitle,homeHero=false,enabled=enabled,choose=choose)

@Composable
internal fun GuardianHomeChildPicker(choices: List<ScopeOption>, selectedId: String?, fallbackTitle: String,
    enabled:Boolean=true,choose:(String)->Unit) =
    GuardianChildPickerContent(choices, selectedId, fallbackTitle, homeHero=true,enabled=enabled,choose=choose)

@Composable
private fun GuardianChildPickerContent(
    choices: List<ScopeOption>, selectedId: String?, fallbackTitle: String, homeHero: Boolean, enabled:Boolean=true,choose: (String) -> Unit,
) {
    val selected = choices.firstOrNull { it.id == selectedId }
    val title = selected?.label ?: fallbackTitle
    if (choices.isEmpty() || choices.size == 1 && selected != null) {
        if(homeHero)Column(Modifier.fillMaxWidth().padding(vertical=4.dp),verticalArrangement=Arrangement.spacedBy(2.dp)){
            Text(isolate(title),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
            selected?.detail?.let{Text(isolate(it),style=MaterialTheme.typography.bodySmall)}
        }else Text(isolate(title), Modifier.semantics { heading() }, style = MaterialTheme.typography.titleLarge)
        return
    }
    var open by remember { mutableStateOf(false) }
    LaunchedEffect(enabled){if(!enabled)open=false}
    Box {
        TextButton(onClick = { if(enabled)open=true },enabled=enabled, colors = ButtonDefaults.textButtonColors(contentColor = LocalContentColor.current),
            // A tall zero-inset pill clips first/last glyphs against its curved ends.
            shape = if (homeHero) RoundedCornerShape(8.dp) else ButtonDefaults.textShape,
            contentPadding = if (homeHero) PaddingValues(horizontal = 8.dp, vertical = 6.dp) else PaddingValues(0.dp),
            modifier = Modifier.heightIn(min = 48.dp).semantics { heading() }) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                if(homeHero)Column(Modifier.weight(1f,fill=false),verticalArrangement=Arrangement.spacedBy(2.dp)){
                    Text(isolate(title),style=MaterialTheme.typography.titleMedium)
                    selected?.detail?.let{Text(isolate(it),style=MaterialTheme.typography.bodySmall)}
                }else Text(isolate(title), Modifier.weight(1f, fill = false), style = MaterialTheme.typography.titleLarge)
                Text("⌄")
            }
        }
        if(open&&enabled)PolishScopeSheet(choices,selectedId,onDismiss={open=false},onSelect={if(enabled)choose(it)},expandOnOpen=true)
    }
}

internal data class GuardianSelection(val id:String?,val remember:(String?)->Unit)
internal val LocalGuardianSelection=staticCompositionLocalOf{GuardianSelection(null){}}
internal data class AuthorizedGuardianChild(val id:String?,val allowInitial:Boolean,val choose:(String)->Unit)
@Composable
internal fun rememberAuthorizedGuardianChild(choices:List<ScopeOption>?,initialChild:String?,enabled:Boolean=true):AuthorizedGuardianChild{
    val shared=LocalGuardianSelection.current
    var requested by remember(initialChild){mutableStateOf(initialChild)}
    var switched by remember(initialChild){mutableStateOf(false)}
    val active=if(enabled)choices?.firstOrNull{it.id==requested}?:choices?.firstOrNull{it.id==shared.id}?:choices?.firstOrNull() else null
    LaunchedEffect(enabled,choices,active?.id,shared.id){
        if(enabled&&choices!=null&&shared.id!=active?.id)shared.remember(active?.id)
    }
    return AuthorizedGuardianChild(active?.id,!switched&&active!=null&&(initialChild==null||active.id==initialChild)){
        if(choices?.any{choice->choice.id==it}==true){requested=it;switched=true;shared.remember(it)}
    }
}
