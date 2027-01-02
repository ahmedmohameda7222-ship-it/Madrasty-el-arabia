package de.madrasty.app.school

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.YearMonth

class UpcomingPauseCountTest {
    @Test fun zeroAndPositiveAuthoritativeCountAreValidAndYearRollsOver(){
        assertEquals(NativeUpcomingPause(YearMonth.of(2027,1),0L),parseNativeUpcomingPause("2026-12",0))
        assertEquals(NativeUpcomingPause(YearMonth.of(2027,2),42L),parseNativeUpcomingPause("2027-01",42L))
    }
    @Test fun absentOrMalformedCountsAndMonthsNeverBecomeZero(){
        for(count in listOf(null,-1,-1L,1.5,"0",false))assertNull(parseNativeUpcomingPause("2026-12",count))
        for(month in listOf("", "2026-0", "2026-13", "0000-01", "9999-12"))assertNull(parseNativeUpcomingPause(month,0))
    }
}
