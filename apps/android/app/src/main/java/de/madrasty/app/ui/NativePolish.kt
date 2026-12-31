package de.madrasty.app.ui

import androidx.compose.foundation.clickable
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.ListItem
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.SheetValue
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import kotlinx.coroutines.flow.first
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import de.madrasty.app.R

/** Flexible Material header: grows for long localized titles rather than clipping at large font scales. */
@Composable
internal fun PolishDetailHeader(title: Int, onBack: () -> Unit, backEnabled:Boolean=true,backModifier:Modifier=Modifier) {
    Row(
        modifier = Modifier.fillMaxWidth().heightIn(min = 64.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        SchoolButton(stringResource(R.string.back), modifier=backModifier,onClick = onBack, enabled=backEnabled)
        Text(stringResource(title), Modifier.weight(1f).semantics { heading() }, style = MaterialTheme.typography.titleLarge)
    }
}

@Composable
internal fun PolishGroup(content: @Composable ColumnScope.() -> Unit) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surface,
    ) {
        Column(content = content)
    }
}

/** Existing editor callers keep their parameter while presentation follows the actual task mode. */
@Suppress("UNUSED_PARAMETER")
@Composable
internal fun PolishEditor(polished: Boolean, content: @Composable () -> Unit) {
    ActiveTask()
    val kind = LocalScreenMode.current?.current
    if (kind == null || kind == ScreenKind.Task) PolishGroup {
        Column(Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) { content() }
    } else content()
}

@Composable
internal fun PolishRow(
    title: String,
    subtitle: String? = null,
    selected: Boolean? = null,
    leading: (@Composable () -> Unit)? = null,
    trailing: (@Composable () -> Unit)? = null,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    val interaction = if (selected == null) Modifier.clickable(role = Role.Button, enabled=enabled, onClick = onClick)
        else Modifier.selectable(selected = selected, role = Role.RadioButton, enabled=enabled, onClick = onClick)
    // Keep text, selection and click semantics on the same ListItem node.
    // Nesting a selectable Surface around ListItem creates two merging boundaries.
    val scheme = MaterialTheme.colorScheme
    val selectedContent = if (selected == true) scheme.onSecondaryContainer else scheme.onSurface
    val secondaryContent = if (selected == true) scheme.onSecondaryContainer else scheme.onSurfaceVariant
    ListItem(
        headlineContent = { Text(title, style = MaterialTheme.typography.titleMedium) },
        modifier = modifier.then(interaction).heightIn(min = if (subtitle == null) 56.dp else 72.dp),
        supportingContent = subtitle?.let { { Text(it, style = MaterialTheme.typography.bodyMedium) } },
        leadingContent = leading,
        trailingContent = if (selected == null) trailing else {
            {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    trailing?.invoke()
                    RadioButton(selected = selected, onClick = null, enabled=enabled)
                }
            }
        },
        colors = ListItemDefaults.colors(
            containerColor = if (selected == true) scheme.secondaryContainer else Color.Transparent,
            headlineColor = selectedContent,
            supportingColor = secondaryContent,
            leadingIconColor = secondaryContent,
            trailingIconColor = secondaryContent,
        ),
    )
}

@Composable
internal fun PolishScopeSelector(choices: List<ScopeOption>, selectedId: String?, onSelect: (String) -> Unit) {
    var visible by rememberSaveable { mutableStateOf(false) }
    val selected = choices.firstOrNull { it.id == selectedId }
    val opener=remember{FocusRequester()}
    var openerFocused by remember{mutableStateOf(false)}
    var restoreFocus by remember{mutableStateOf(false)}
    LaunchedEffect(visible){
        if(!visible&&restoreFocus){restoreFocus=false;opener.requestFocus()}
    }
    FilledTonalButton(onClick = { restoreFocus=openerFocused;visible = true },
        modifier = Modifier.fillMaxWidth().heightIn(min = 56.dp).focusRequester(opener).onFocusChanged{openerFocused=it.isFocused}) {
        Text(stringResource(R.string.choose_scope))
    }
    if (visible) PolishScopeSheet(choices, selected?.id, onDismiss = { visible = false }, onSelect = onSelect)
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PolishModalSheet(onDismiss: () -> Unit, allowPartial:Boolean=false, dismissBlocked:Boolean=false,
    expandEssentialOnOpen:Boolean=false,content: @Composable ColumnScope.() -> Unit) {
    val blocked by rememberUpdatedState(dismissBlocked)
    val state=rememberModalBottomSheetState(skipPartiallyExpanded = !allowPartial,
        confirmValueChange = { value -> value != SheetValue.Hidden || !blocked })
    // Material offers a partial anchor only when the sheet exceeds half of its available height.
    // Settings considers all its actions essential: fit short content, otherwise expand once.
    // Keep the native partial anchor available for subsequent intentional user gestures.
    LaunchedEffect(state,expandEssentialOnOpen){
        if(expandEssentialOnOpen){
            snapshotFlow{state.currentValue}.first{it!=SheetValue.Hidden}
            if(state.currentValue==SheetValue.PartiallyExpanded)state.expand()
        }
    }
    ModalBottomSheet(
        onDismissRequest = { if(!blocked)onDismiss() },
        sheetState = state,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
        containerColor = MaterialTheme.colorScheme.background,
        content = content,
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PolishScopeSheet(
    choices: List<ScopeOption>,
    selectedId: String?,
    onDismiss: () -> Unit,
    onSelect: (String) -> Unit,
    expandOnOpen:Boolean=false,
) {
    val title = stringResource(R.string.choose)
    val close = stringResource(R.string.close)
    PolishModalSheet(onDismiss,allowPartial=true,expandEssentialOnOpen=expandOnOpen) {
        Column(
            Modifier.verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(Modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
                Text(title, Modifier.semantics { heading() }.weight(1f), style = MaterialTheme.typography.titleLarge)
                TextButton(onClick = onDismiss, modifier = Modifier.heightIn(min = 48.dp)) { Text(close) }
            }
            PolishGroup {
                Column(Modifier.fillMaxWidth().selectableGroup()) {
                    choices.forEachIndexed { index, option ->
                        if (index > 0) HorizontalDivider(Modifier.padding(horizontal = 16.dp))
                        PolishRow(
                            title = isolate(option.label),
                            subtitle = option.detail?.let(::isolate),
                            selected = option.id == selectedId,
                            onClick = { onSelect(option.id); onDismiss() },
                        )
                    }
                }
            }
        }
    }
}

@Composable
internal fun PolishConfirmation(
    prompt: String,
    confirm: String,
    cancel: String,
    onDismiss: () -> Unit,
    onConfirm: () -> Unit,
    enabled: Boolean = true,
    confirmModifier: Modifier = Modifier,
    cancelModifier: Modifier = Modifier,
) {
    AlertDialog(
        onDismissRequest = { if (enabled) onDismiss() },
        text = { Text(prompt) },
        confirmButton = { TextButton(onClick = onConfirm, enabled = enabled,
            modifier = confirmModifier.heightIn(min = 48.dp)) { Text(confirm) } },
        dismissButton = { TextButton(onClick = onDismiss, enabled = enabled,
            modifier = cancelModifier.heightIn(min = 48.dp)) { Text(cancel) } },
    )
}
