package de.madrasty.app.identity

import org.junit.Assert.assertEquals
import org.junit.Test

class GreetingTest {
    @Test fun localHourBoundaries() {
        for (hour in 0..23) {
            val expected = when (hour) {
                5,6,7,8,9,10,11 -> GreetingBand.Morning
                12,13,14,15,16,17 -> GreetingBand.Day
                else -> GreetingBand.Evening
            }
            assertEquals("hour $hour", expected, greetingBand(hour))
        }
    }
}
