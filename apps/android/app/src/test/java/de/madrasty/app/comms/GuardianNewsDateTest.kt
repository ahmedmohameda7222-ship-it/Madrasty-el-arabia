package de.madrasty.app.comms

import org.junit.Assert.*
import org.junit.Test

class GuardianNewsDateTest {
    @Test fun publicationDateUsesSchoolZoneNotDeviceZone(){
        assertEquals("01.01.2027",guardianNewsDate("2026-12-31T23:30:00Z","de","Europe/Berlin"))
        assertEquals("31.12.2026",guardianNewsDate("2026-12-31T23:30:00Z","de","UTC"))
        assertNotNull(guardianNewsDate("2026-12-31T23:30:00Z","ar","Europe/Berlin"))
    }
    @Test fun invalidTimestampOrZoneNeverInventsDate(){
        assertNull(guardianNewsDate("invalid","de","Europe/Berlin"))
        assertNull(guardianNewsDate("2026-12-31T23:30:00Z","de","Invalid/Zone"))
    }
}
