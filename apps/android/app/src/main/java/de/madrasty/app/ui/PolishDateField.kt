package de.madrasty.app.ui

import androidx.compose.material3.SelectableDates
import androidx.compose.runtime.remember
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDefaults
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.DisplayMode
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.ButtonDefaults
import androidx.compose.foundation.BorderStroke
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.semantics
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.withFrameNanos
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle

@Composable
@OptIn(ExperimentalMaterial3Api::class)
internal fun PolishDateField(
    label: Int, value: String, initialMonth: LocalDate? = null, clearable: Boolean = true,
    allowedDate: ((LocalDate) -> Boolean)? = null, modifier: Modifier = Modifier,
    errorMessage: String? = null, enabled:Boolean=true, adaptiveDialog:Boolean=false,
    restoreFocus:FocusRequester?=null, triggerDisplay:String?=null, resetLabel:Int?=null, onReset:(()->Unit)?=null, onChange: (String) -> Unit,
) {
    val configuration = LocalConfiguration.current
    val locale = configuration.locales[0]
    val compact = adaptiveDialog && (configuration.screenWidthDp < 360 || configuration.fontScale >= 2f)
    val selected = runCatching { LocalDate.parse(value) }.getOrNull()
    val display = selected?.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(locale))
    var pickerOpen by rememberSaveable { mutableStateOf(false) }
    var restorePending by remember { mutableStateOf(false) }
    val windowFocused = LocalWindowInfo.current.isWindowFocused
    fun closePicker(){
        pickerOpen=false
        restorePending=restoreFocus!=null
    }
    LaunchedEffect(restorePending,windowFocused,enabled,pickerOpen){
        if(restorePending&&windowFocused&&enabled&&!pickerOpen&&restoreFocus!=null){
            withFrameNanos{}
            if(restoreFocus.requestFocus())restorePending=false
        }
    }
    val fieldLabel=stringResource(label)
    OutlinedButton(
        modifier = modifier.fillMaxWidth().heightIn(min = 56.dp).then(if(errorMessage!=null)Modifier.semantics{error(errorMessage)} else Modifier)
            .then(if(triggerDisplay!=null)Modifier.semantics{contentDescription="$fieldLabel: $triggerDisplay"} else Modifier),
        border=if(errorMessage!=null)BorderStroke(1.dp,MaterialTheme.colorScheme.error) else ButtonDefaults.outlinedButtonBorder(enabled=true),
        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
        enabled=enabled,onClick = { restorePending=false;pickerOpen = true },
    ) {
        if(triggerDisplay!=null)Text(triggerDisplay,style=MaterialTheme.typography.titleMedium)
        else Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp), horizontalAlignment = Alignment.Start) {
            Text(fieldLabel, style = MaterialTheme.typography.labelLarge)
            Text(display ?: stringResource(R.string.profile_choose_date), style = MaterialTheme.typography.bodyMedium)
        }
    }
    if(errorMessage!=null)Text(errorMessage,style=MaterialTheme.typography.bodyMedium,color = MaterialTheme.colorScheme.error)
    if (clearable && value.isNotEmpty()) TextButton(onClick = { onChange("") }, enabled=enabled,modifier = Modifier.heightIn(min=48.dp)) {
        Text(stringResource(R.string.profile_clear))
    }
    if (pickerOpen) {
        val rules=remember(allowedDate) {
            object: SelectableDates {
                override fun isSelectableDate(utcTimeMillis: Long): Boolean =
                    allowedDate?.invoke(Instant.ofEpochMilli(utcTimeMillis).atOffset(ZoneOffset.UTC).toLocalDate()) ?: true
            }
        }
        val picker = rememberDatePickerState(
            initialSelectedDateMillis = selected?.atStartOfDay(ZoneOffset.UTC)?.toInstant()?.toEpochMilli(),
            initialDisplayedMonthMillis = (selected ?: initialMonth)?.atStartOfDay(ZoneOffset.UTC)?.toInstant()?.toEpochMilli(),
            selectableDates = rules,
            initialDisplayMode = if(compact)DisplayMode.Input else DisplayMode.Picker,
        )
        val confirmLabel = stringResource(R.string.choose)
        val dismissLabel = stringResource(R.string.close)
        val colors = DatePickerDefaults.colors(containerColor = MaterialTheme.colorScheme.surface)
        DatePickerDialog(
            colors = colors,
            onDismissRequest = ::closePicker,
            confirmButton = {
                TextButton(enabled = (triggerDisplay==null||enabled)&&picker.selectedDateMillis?.let(rules::isSelectableDate)==true,
                    modifier=Modifier.heightIn(min=48.dp),onClick = {
                        picker.selectedDateMillis?.takeIf(rules::isSelectableDate)?.let {
                            onChange(Instant.ofEpochMilli(it).atOffset(ZoneOffset.UTC).toLocalDate().toString())
                        }
                        closePicker()
                    }) { Text(confirmLabel) }
            },
            dismissButton = {
                TextButton(onClick = ::closePicker,modifier=Modifier.heightIn(min=48.dp)) { Text(dismissLabel) }
            },
        ) {
            InterfaceLanguageProvider(locale.language, {}) {
                val typography = MaterialTheme.typography
                MaterialTheme(typography = typography.copy(headlineLarge = typography.titleLarge)) {
                    if(resetLabel!=null&&onReset!=null)Column(Modifier.verticalScroll(rememberScrollState())) {
                        TextButton(enabled=enabled,onClick={onReset();closePicker()},modifier=Modifier.heightIn(min=48.dp)){Text(stringResource(resetLabel))}
                        DatePicker(state = picker, colors = colors, showModeToggle = !compact)
                    }else DatePicker(state = picker, colors = colors, showModeToggle = !compact, modifier = Modifier.verticalScroll(rememberScrollState()))
                }
            }
        }
    }
}
