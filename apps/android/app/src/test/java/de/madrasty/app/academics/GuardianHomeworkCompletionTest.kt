package de.madrasty.app.academics
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
class GuardianHomeworkCompletionTest {
    private fun row(id:String,date:String,mark:Double?,state:String?,subject:String="s")=JSONObject()
        .put("id",id).put("dueOn",date).put("subjectId",subject).put("score",mark?:JSONObject.NULL)
        .put("submission",state?.let{JSONObject().put("state",it)}?:JSONObject.NULL)
    @Test fun receivedOnlyAndZero() {
        val unknown=row("unknown","2026-12-30",0.0,"unknown")
        val missing=row("missing","2026-12-31",0.0,"not_received")
        val notRecorded=row("not-recorded","2027-01-01",null,null)
        val received=row("received","2027-01-02",null,"received")
        val zero=row("zero","2027-01-03",0.0,"received","math")
        val rows=listOf(zero,missing,notRecorded,received,unknown)
        assertEquals(listOf("unknown","missing","not-recorded"),guardianHomeworkRows(rows,GuardianHomeworkView.Open).map{it.getString("id")})
        assertEquals(listOf("zero","received"),guardianHomeworkRows(rows,GuardianHomeworkView.Completed).map{it.getString("id")})
        assertEquals(0.0,guardianHomeworkRows(rows,GuardianHomeworkView.Completed,"math").single().getDouble("score"),0.0)
        zero.getJSONObject("submission").put("state","not_received")
        assertTrue(guardianHomeworkRows(rows,GuardianHomeworkView.Open).any{it.getString("id")=="zero"})
        assertFalse(guardianHomeworkRows(rows,GuardianHomeworkView.Completed).any{it.getString("id")=="zero"})
    }
    @Test fun completeCurrentReadOnlyCanCertifyEmpty(){
        assertFalse(guardianHomeworkEmpty(emptyList(),true,"cursor"));assertFalse(guardianHomeworkEmpty(emptyList(),false,null));assertTrue(guardianHomeworkEmpty(emptyList(),true,null))
    }
}
