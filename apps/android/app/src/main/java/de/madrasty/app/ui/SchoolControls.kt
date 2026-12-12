package de.madrasty.app.ui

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
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.semantics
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
) {
    val pending = stringResource(R.string.pending)
    val hitTarget = modifier.heightIn(min = 48.dp)
    val semantics = if (busy) Modifier.semantics { stateDescription = pending } else Modifier
    val interactive = enabled && !busy
    when (variant) {
        SchoolButtonVariant.Primary -> Button(onClick, hitTarget.then(semantics), enabled = interactive) { Text(label) }
        SchoolButtonVariant.Secondary -> FilledTonalButton(onClick, hitTarget.then(semantics), enabled = interactive) { Text(label) }
        SchoolButtonVariant.Destructive -> Button(
            onClick, hitTarget.then(semantics), enabled = interactive,
            colors = ButtonDefaults.buttonColors(
                containerColor = MaterialTheme.colorScheme.errorContainer,
                contentColor = MaterialTheme.colorScheme.onErrorContainer,
            ),
        ) { Text(label) }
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
