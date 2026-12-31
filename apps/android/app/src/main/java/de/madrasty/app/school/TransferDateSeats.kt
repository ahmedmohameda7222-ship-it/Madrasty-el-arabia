package de.madrasty.app.school

import de.madrasty.app.api.WirePage
import org.json.JSONObject
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive

internal data class TransferDateSeats(val capacity:Int?,val occupied:Int,val available:Int?)
internal const val transferSeatPageLimit=100

// Date-only advisory read; no reservation, cached pupil names, or write policy.
// The authoritative enrollment command still validates the full interval.
internal suspend fun countTransferDateSeats(
    classId:String,yearId:String,date:String,
    read:suspend (String?)->WirePage<JSONObject>,
):TransferDateSeats{
    var cursor:String?=null
    var revision:Int?=null
    var capacity:Int?=null
    var occupied=0
    var previous=""
    val uuid=Regex("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
    repeat(10){index->
        currentCoroutineContext().ensureActive()
        val result=read(cursor)
        currentCoroutineContext().ensureActive()
        val page=result.data
        val klass=page.getJSONObject("schoolClass")
        val rawCap=klass.get("capacity");val rawVersion=klass.get("revision")
        check(rawCap==JSONObject.NULL||rawCap is Int)
        check(rawVersion is Int)
        val cap=rawCap as? Int
        val version=rawVersion
        val rows=page.getJSONArray("rows")
        check(klass.getString("id")==classId&&klass.getString("yearId")==yearId&&page.getString("date")==date&&rows.length()<=transferSeatPageLimit)
        check(version>0&&(cap==null||cap in 1..1000))
        if(index==0){revision=version;capacity=cap}else check(revision==version&&capacity==cap)
        repeat(rows.length()){i->
            val entry=rows.getJSONObject(i).getJSONObject("enrollment")
            val id=entry.getString("studentId").lowercase()
            check(uuid.matches(id)&&id>previous&&entry.getString("classId")==classId&&entry.getString("yearId")==yearId&&
                !entry.getBoolean("voided")&&entry.getString("effectiveFrom")<=date&&entry.getString("effectiveUntil")>date)
            previous=id;occupied++
        }
        val next=result.nextCursor
        if(next==null){
            val limit=capacity
            check(limit==null||occupied<=limit)
            return TransferDateSeats(limit,occupied,limit?.minus(occupied))
        }
        check(rows.length()==transferSeatPageLimit&&uuid.matches(next.lowercase())&&next.lowercase()==previous&&next!=cursor)
        cursor=next
    }
    error("Unconfirmed destination roster")
}
