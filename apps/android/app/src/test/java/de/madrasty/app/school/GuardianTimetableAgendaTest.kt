package de.madrasty.app.school

import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class GuardianTimetableAgendaTest {
    private fun slot(id:String,date:String,start:Int,teaching:Boolean=true,substitute:Boolean=false)=JSONObject()
        .put("id",id).put("date",date).put("start",start).put("end",start+45)
        .put("teaching",teaching).put("substitute",substitute)

    @Test fun noSlotsHasNoArtificialDays(){
        assertTrue(guardianTimetableGroups(emptyList()).isEmpty())
    }

    @Test fun daysAndSlotsAreActualAndChronologicalIncludingNonTeaching(){
        val late=slot("late","2026-12-30",600)
        val canceled=slot("marked-non-teaching","2026-12-28",570,false)
        val substitute=slot("substitute","2026-12-28",510,substitute=true)
        val result=guardianTimetableGroups(listOf(late,canceled,substitute))
        assertEquals(listOf("2026-12-28","2026-12-30"),result.keys.toList())
        assertEquals(listOf(substitute,canceled),result["2026-12-28"])
        assertFalse(result.getValue("2026-12-28").last().getBoolean("teaching"))
        assertTrue(result.getValue("2026-12-28").first().getBoolean("substitute"))
        assertEquals(listOf(late),result["2026-12-30"])
    }
}
