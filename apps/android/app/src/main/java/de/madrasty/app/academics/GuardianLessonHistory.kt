package de.madrasty.app.academics

import org.json.JSONObject
import java.time.LocalDate

/** Check exact opt-in server classification and chronological page order, never infer from a device clock. */
internal fun validGuardianLessonHistory(rows:List<JSONObject>):Boolean {
    val phases=listOf("upcoming","delivered","published")
    fun civil(value:String)=runCatching{value.length==10&&LocalDate.parse(value).toString()==value}.getOrDefault(false)
    return rows.all{row->
        val state=row.optString("guardianHistoryState")
        val date=row.optString("guardianHistoryDate")
        val delivered=if(row.isNull("latestDeliveryDate"))null else row.optString("latestDeliveryDate")
        state in phases&&civil(date)&&when(state){
            "upcoming"->delivered==null&&row.optString("plannedDate")==date
            "delivered"->delivered==date
            else->delivered==null&&row.optString("publishedAt").take(10)==date
        }
    }&&rows.zipWithNext().all{(first,next)->
        val before=phases.indexOf(first.getString("guardianHistoryState"))
        val after=phases.indexOf(next.getString("guardianHistoryState"))
        val d1=first.getString("guardianHistoryDate");val d2=next.getString("guardianHistoryDate")
        before<after||(before==after&&when{
            d1==d2->first.optString("id")<next.optString("id")
            before==0->d1<d2
            else->d1>d2
        })
    }
}
