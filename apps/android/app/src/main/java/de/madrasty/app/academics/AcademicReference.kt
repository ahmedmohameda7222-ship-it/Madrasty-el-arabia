package de.madrasty.app.academics

import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.util.Locale

// Shared resource targets and localized dates are still used by communication,
// attendance and individual academic screens after the formal report UI retired.
data class ReportTarget(val kind:String,val id:String,val child:String?)

internal fun reportDate(value:String,language:String):String=runCatching{LocalDate.parse(value).format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(Locale.forLanguageTag(language)))}.getOrDefault(value)
