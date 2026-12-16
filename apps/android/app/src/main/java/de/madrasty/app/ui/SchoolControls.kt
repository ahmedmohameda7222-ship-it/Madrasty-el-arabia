package de.madrasty.app.ui

import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import de.madrasty.app.identity.HttpFailure
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.Role
import androidx.compose.material3.Switch
import androidx.compose.material3.Checkbox
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.ui.Alignment
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import java.text.BreakIterator
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.OutlinedTextField
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import de.madrasty.app.R

internal enum class SchoolButtonVariant { Primary, Secondary, Destructive }

/** Uses Material interaction and disabled semantics; the caller owns the operation. */
@Composable
internal fun SchoolButton(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    variant: SchoolButtonVariant = SchoolButtonVariant.Secondary,
    enabled: Boolean = true,
    busy: Boolean = false,
    reserveBusy: Boolean = false,
    busyLabel: String? = null,
) {
    val pending = busyLabel ?: stringResource(R.string.pending)
    val hitTarget = modifier.heightIn(min = 48.dp)
    val contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp)
    val semantics = if (busy) Modifier.semantics { stateDescription = pending } else Modifier
    val interactive = enabled && !busy
    val palette = MaterialTheme.colorScheme
    val content: @Composable () -> Unit = {
        if (reserveBusy) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.size(20.dp).clearAndSetSemantics {}) {
                if (busy) CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp)
            }
            Text(label, Modifier.weight(1f, fill = false))
        } else Text(label)
    }
    when (variant) {
        SchoolButtonVariant.Primary -> Button(
            onClick, hitTarget.then(semantics), enabled = interactive,
            contentPadding = contentPadding,
            colors = ButtonDefaults.buttonColors(
                disabledContainerColor = palette.schoolDisabledContainer,
                disabledContentColor = palette.schoolOnDisabled,
            ),
        ) { content() }
        SchoolButtonVariant.Secondary -> FilledTonalButton(
            onClick, hitTarget.then(semantics), enabled = interactive,
            contentPadding = contentPadding,
            colors = ButtonDefaults.filledTonalButtonColors(
                disabledContainerColor = palette.schoolDisabledContainer,
                disabledContentColor = palette.schoolOnDisabled,
            ),
        ) { content() }
        SchoolButtonVariant.Destructive -> Button(
            onClick, hitTarget.then(semantics), enabled = interactive,
            contentPadding = contentPadding,
            colors = ButtonDefaults.buttonColors(
                containerColor = MaterialTheme.colorScheme.errorContainer,
                contentColor = MaterialTheme.colorScheme.onErrorContainer,
                disabledContainerColor = palette.schoolDisabledContainer,
                disabledContentColor = palette.schoolOnDisabled,
            ),
        ) { content() }
    }
}

@Composable
internal fun SchoolIconButton(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    content: @Composable () -> Unit,
) {
    IconButton(onClick, modifier.sizeIn(minWidth = 48.dp, minHeight = 48.dp), enabled = enabled, content = content)
}

@Composable
internal fun SchoolAvatar(name: String?, size: Dp = 40.dp) {
    val locale = LocalConfiguration.current.locales[0]
    val initial = remember(name, locale) {
        val value = name.orEmpty().trim()
        val parts = BreakIterator.getCharacterInstance(locale).apply { setText(value) }
        var start = parts.first()
        var end = parts.next()
        var result: String? = null
        while (end != BreakIterator.DONE) {
            if (Character.isLetterOrDigit(value.codePointAt(start))) {
                result = value.substring(start, end)
                break
            }
            start = end
            end = parts.next()
        }
        result
    }
    Surface(Modifier.size(size).clearAndSetSemantics { }, shape = CircleShape,
        color = MaterialTheme.colorScheme.secondaryContainer,
        contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
    ) {
        Box(contentAlignment = Alignment.Center) {
            if (initial == null) Icon(painterResource(R.drawable.ic_profile), contentDescription = null)
            else Text(isolate(initial), style = if (size >= 80.dp) MaterialTheme.typography.headlineSmall else MaterialTheme.typography.titleMedium)
        }
    }
}

@Composable
internal fun SchoolSearchField(
    label: Int, value: String, onChange: (String) -> Unit, onClear: (() -> Unit)? = null,
    placeholderOnly: Boolean = false, enabled:Boolean=true, inputModifier:Modifier=Modifier, onSearch: (() -> Unit)? = null,
) {
    val text=stringResource(label)
    val focus=if(placeholderOnly)remember{FocusRequester()} else null
    val modifier=inputModifier.fillMaxWidth().heightIn(min=56.dp)
    OutlinedTextField(
        value=value, onValueChange=onChange, singleLine=true,enabled=enabled,
        modifier=if(focus!=null)modifier.focusRequester(focus).semantics{contentDescription=text} else modifier,
        label=if(placeholderOnly)null else ({Text(text)}),
        placeholder=if(placeholderOnly)({Text(text)}) else null,
        shape=SchoolInputShape(),
        // Keep the Inbox's existing normal keyboard: search is debounced,
        // not an extra IME submit. Existing labeled callers are unchanged.
        keyboardOptions=if(placeholderOnly&&onSearch==null)KeyboardOptions.Default else KeyboardOptions(imeAction=ImeAction.Search),
        keyboardActions=if(onSearch==null)KeyboardActions.Default else KeyboardActions(onSearch={if(enabled)onSearch()}),
        leadingIcon={Icon(painterResource(R.drawable.ic_comms_search), contentDescription=null)},
        trailingIcon=if(value.isEmpty())null else ({
            TextButtonLikeClear(enabled=enabled,onClick={
                if(onClear!=null)onClear() else onChange("")
                focus?.requestFocus()
            })
        }),
    )
}

@Composable
private fun TextButtonLikeClear(enabled:Boolean,onClick: () -> Unit) {
    val label=stringResource(R.string.clear_filter)
    SchoolIconButton(onClick, enabled=enabled,modifier=Modifier.semantics { contentDescription=label }) {
        Text("×", modifier=Modifier.clearAndSetSemantics { })
    }
}

/** Only the row toggles; the native indicator has no second action. */
@Composable
internal fun SchoolToggleRow(
    label: String,
    checked: Boolean,
    asSwitch: Boolean = false,
    enabled: Boolean = true,
    glyphTag: String? = null,
    modifier: Modifier = Modifier,
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(
        modifier.fillMaxWidth().heightIn(min = if (asSwitch) 56.dp else 48.dp)
            .toggleable(value = checked, enabled = enabled, role = if (asSwitch) Role.Switch else Role.Checkbox,
                onValueChange = onCheckedChange)
            .padding(horizontal = 12.dp, vertical = 6.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // The optional semantics marker observes the same passive glyph.
        // The row still owns the single toggle handler and checkbox role.
        if (!asSwitch) Checkbox(checked, onCheckedChange = null, enabled = enabled,
            modifier = if(glyphTag==null)Modifier else Modifier.testTag(glyphTag))
        Text(label, Modifier.weight(1f), color = if (enabled) MaterialTheme.colorScheme.onSurface
            else MaterialTheme.colorScheme.schoolOnDisabled)
        if (asSwitch) Switch(checked, onCheckedChange = null, enabled = enabled)
    }
}

@Composable
internal fun SchoolStepCaption(label: String, current: Int, total: Int) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("$label · $current / $total", Modifier.semantics { heading() },
            style = MaterialTheme.typography.titleMedium)
        LinearProgressIndicator(progress = { current.toFloat() / total }, modifier = Modifier.fillMaxWidth())
    }
}

@Composable
internal fun SchoolMultiline(label: String, value: String, onValueChange: (String) -> Unit) {
    OutlinedTextField(value, onValueChange, Modifier.fillMaxWidth(), label = { Text(label) },
        minLines = 3, maxLines = 5, shape = SchoolInputShape())
}

/** Keeps the actual operation and its caller's receipt handling unchanged. */
@Composable
internal fun SchoolSubmit(
    enabled: Boolean,
    label: Int = R.string.school_save,
    success: Int? = R.string.saved,
    modifier: Modifier = Modifier,
    action: suspend () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var pending by remember { mutableStateOf(false) }
    var status by remember { mutableStateOf<Int?>(null) }
    SchoolButton(stringResource(label), modifier = modifier, variant = SchoolButtonVariant.Primary,
        enabled = enabled, busy = pending, reserveBusy = true, onClick = {
            if (enabled && !pending) {
                pending = true
                status = null
                scope.launch {
                    try { action(); status = success }
                    catch (error: CancellationException) { throw error }
                    catch (error: HttpFailure) { status = if (error.status == 409) R.string.conflict else R.string.generic_error }
                    catch (_: Exception) { status = R.string.generic_error }
                    finally { pending = false }
                }
            }
        })
    status?.let { Text(stringResource(it), Modifier.semantics { liveRegion = LiveRegionMode.Polite }) }
}
