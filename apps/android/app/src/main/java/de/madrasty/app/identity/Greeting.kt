package de.madrasty.app.identity

internal enum class GreetingBand { Morning, Day, Evening }

internal fun greetingBand(hour: Int): GreetingBand = when (hour) {
    in 5..11 -> GreetingBand.Morning
    in 12..17 -> GreetingBand.Day
    else -> GreetingBand.Evening
}
