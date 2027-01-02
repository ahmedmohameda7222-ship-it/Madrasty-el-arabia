package de.madrasty.app.academics

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class GuardianLessonHistoryTest{
    private fun row(state:String,date:String,delivered:String?=null,planned:String?=null,id:String="00000001-0000-4000-8000-000000000001")=JSONObject()
        .put("id",id).put("publishedAt",date+"T12:00:00Z")
        .put("guardianHistoryState",state).put("guardianHistoryDate",date)
        .put("latestDeliveryDate",delivered?:JSONObject.NULL).put("plannedDate",planned?:JSONObject.NULL)
    @Test fun exactServerPhasesAndDatesArePreserved(){
        val upcoming=row("upcoming","2027-01-03",planned="2027-01-03")
        val upcomingLater=row("upcoming","2027-01-05",planned="2027-01-05")
        val newest=row("delivered","2026-12-29",delivered="2026-12-29")
        val oldest=row("delivered","2026-12-15",delivered="2026-12-15")
        val published=row("published","2026-11-30",planned="2026-11-10")
        assertTrue(validGuardianLessonHistory(emptyList()))
        assertTrue(validGuardianLessonHistory(listOf(upcoming,upcomingLater,newest,oldest,published)))
        assertFalse(validGuardianLessonHistory(listOf(newest,upcoming)))
        assertFalse(validGuardianLessonHistory(listOf(upcomingLater,upcoming)))
        assertFalse(validGuardianLessonHistory(listOf(oldest,newest)))
    }
    @Test fun invalidClassificationCannotBeRendered(){
        assertFalse(validGuardianLessonHistory(listOf(row("upcoming","2027-01-03",planned="2027-01-04"))))
        assertFalse(validGuardianLessonHistory(listOf(row("delivered","2026-12-29",delivered="2026-12-28"))))
        assertFalse(validGuardianLessonHistory(listOf(row("published","2026-12-31",delivered="2026-12-31"))))
        assertFalse(validGuardianLessonHistory(listOf(row("unknown","2026-12-31"))))
        assertFalse(validGuardianLessonHistory(listOf(row("published","2026-02-31"))))
        val first=row("published","2026-12-01")
        val second=row("published","2026-12-01",id="00000002-0000-4000-8000-000000000001")
        assertTrue(validGuardianLessonHistory(listOf(first,second)))
        assertFalse(validGuardianLessonHistory(listOf(second,first)))
        assertFalse(validGuardianLessonHistory(listOf(first.put("publishedAt","2026-12-02T12:00:00Z"))))
    }
}
