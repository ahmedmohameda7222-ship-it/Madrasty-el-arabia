package de.madrasty.app.attendance

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class LessonAttendanceScopeTest {
    private val date="2027-01-03"
    private val slot="12345678-1234-1234-1234-123456789012"
    private fun lesson(id:String=slot,day:String=date)=JSONObject()
        .put("slotId",id).put("schoolDate",day).put("sheetId",JSONObject.NULL)
        .put("classId","12345678-1234-1234-1234-123456789013")
        .put("subjectId","12345678-1234-1234-1234-123456789014")
        .put("classCode","QA").put("classNameDe","QA").put("classNameAr","QA")
        .put("subjectNameDe","Fiqh").put("subjectNameAr","فقه").put("teacherName","QA Teacher").put("roomCode","QA Room")
        .put("start",540).put("end",600).put("teaching",true).put("state","unstarted")
        .put("canMark",true).put("canApprove",false).put("canCorrect",false).put("counts",JSONObject.NULL)
    @Test fun exactOccurrenceIdentityAndTimeAreMandatory(){
        assertEquals(slot,validateLessonAttendance(lesson(),date,slot).getString("slotId"))
        assertTrue(runCatching{validateLessonAttendance(lesson(day="2027-01-04"),date,slot)}.isFailure)
        assertTrue(runCatching{validateLessonAttendance(lesson().put("end",530),date,slot)}.isFailure)
    }
    @Test fun sameClassAndDateCanContainDistinctSlotsButDuplicateIdentityFails(){
        val distinct=JSONArray().put(lesson()).put(lesson("12345678-1234-1234-1234-123456789015"))
        val day=JSONObject().put("active",true).put("cutoverDate",date).put("schoolDate",date).put("timezone","Europe/Berlin").put("lessons",distinct)
        assertEquals(2,validateNativeLessonDay(day,date).getJSONArray("lessons").length())
        day.put("lessons",JSONArray().put(lesson()).put(lesson()))
        assertTrue(runCatching{validateNativeLessonDay(day,date)}.isFailure)
    }
    @Test fun canCorrectIsAuthoritativeNotInferred(){
        val approved=lesson().put("state","approved").put("canMark",false).put("canCorrect",true)
        assertTrue(validateLessonAttendance(approved).getBoolean("canCorrect"))
        approved.remove("canCorrect")
        assertTrue(runCatching{validateLessonAttendance(approved)}.isFailure)
    }
}
