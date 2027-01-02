package de.madrasty.app.finance

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class StopNoticeMonthTest {
    @Test fun exactNextCalendarMonthAndReturnAcrossYearBoundary(){
        val begin=nextStopMonth("2026-12")
        assertEquals("2027-01",begin)
        assertEquals("2027-02",begin?.let(::nextStopMonth))
        assertEquals("2027-03",nextStopMonth("2027-02"))
    }
    @Test fun invalidMonthCannotEnableNotice(){
        for(invalid in listOf("", "2026-00", "2026-13", "2026-2", "0000-01", "9999-12"))assertNull(nextStopMonth(invalid))
    }
}
