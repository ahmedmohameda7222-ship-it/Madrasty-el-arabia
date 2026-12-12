package de.madrasty.app.ui

import androidx.compose.material3.SelectableDates
import androidx.compose.runtime.remember
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.DatePicker
import androidx.compose.material3.DatePickerDefaults
import androidx.compose.material3.DatePickerDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberDatePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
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
    allowedDate: ((LocalDate) -> Boolean)? = null, onChange: (String) -> Unit,
) {
    val locale = LocalConfiguration.current.locales[0]
    val selected = runCatching { LocalDate.parse(value) }.getOrNull()
    val display = selected?.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(locale))
    var pickerOpen by rememberSaveable { mutableStateOf(false) }
    OutlinedButton(
        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
        onClick = { pickerOpen = true },
    ) {
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(2.dp), horizontalAlignment = Alignment.Start) {
            Text(stringResource(label), style = MaterialTheme.typography.labelLarge)
            Text(display ?: stringResource(R.string.profile_choose_date), style = MaterialTheme.typography.bodyMedium)
        }
    }
    if (clearable && value.isNotEmpty()) TextButton(onClick = { onChange("") }, modifier = Modifier.heightIn(min=48.dp)) {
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
        )
        val confirmLabel = stringResource(R.string.choose)
        val dismissLabel = stringResource(R.string.close)
        val colors = DatePickerDefaults.colors(containerColor = MaterialTheme.colorScheme.surface)
        DatePickerDialog(
            colors = colors,
            onDismissRequest = { pickerOpen = false },
            confirmButton = {
                TextButton(enabled = picker.selectedDateMillis?.let(rules::isSelectableDate)==true,
                    modifier=Modifier.heightIn(min=48.dp),onClick = {
                        picker.selectedDateMillis?.takeIf(rules::isSelectableDate)?.let {
                            onChange(Instant.ofEpochMilli(it).atOffset(ZoneOffset.UTC).toLocalDate().toString())
                        }
                        pickerOpen = false
                    }) { Text(confirmLabel) }
            },
            dismissButton = {
                TextButton(onClick = { pickerOpen = false },modifier=Modifier.heightIn(min=48.dp)) { Text(dismissLabel) }
            },
        ) {
            InterfaceLanguageProvider(locale.language, {}) {
                val typography = MaterialTheme.typography
                MaterialTheme(typography = typography.copy(headlineLarge = typography.titleLarge)) {
                    DatePicker(state = picker, colors = colors, modifier = Modifier.verticalScroll(rememberScrollState()))
                }
            }
        }
    }
}
