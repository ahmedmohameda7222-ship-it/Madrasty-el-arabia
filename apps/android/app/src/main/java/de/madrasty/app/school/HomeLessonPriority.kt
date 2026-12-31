package de.madrasty.app.school

import org.json.JSONObject
import java.util.UUID

internal enum class HomeLessonKind { Current, Next, None }
internal data class HomeLessonChoice<T>(val kind:HomeLessonKind,val lessons:List<T>)

/** W02: school-local minutes, inclusive start/exclusive end, no silent choice
 * between overlapping assignments. Keep this contract in sync with web. */
internal fun <T> prioritizeHomeLessons(lessons:List<T>,minute:Int,start:(T)->Int,end:(T)->Int):HomeLessonChoice<T>{
    val current=lessons.filter{start(it)<=minute&&minute<end(it)}
    if(current.isNotEmpty())return HomeLessonChoice(HomeLessonKind.Current,current)
    val future=lessons.filter{start(it)>minute}
    val nextStart=future.minOfOrNull(start)?:return HomeLessonChoice(HomeLessonKind.None,emptyList())
    return HomeLessonChoice(HomeLessonKind.Next,future.filter{start(it)==nextStart})
}

data class NativeHomeTeachingContext(val assignmentId:String,val classId:String,val offeringId:String,val date:String)

/** Exact signed dated assignment only. A matching name is never a course identity. */
internal fun nativeHomeTeachingContext(slot:JSONObject,rows:List<JSONObject>,day:String):NativeHomeTeachingContext?{
    if(!slot.optBoolean("teaching")||slot.optString("date")!=day||!timetableDate(day)||slot.opt("substitute") !is Boolean)return null
    fun canonical(raw:String)=runCatching{UUID.fromString(raw).toString()==raw}.getOrDefault(false)
    val assignment=slot.optString("assignmentId");val classId=slot.optString("classId")
    if(!canonical(assignment)||!canonical(classId))return null
    val row=rows.singleOrNull{it.optString("id")==assignment&&it.optString("classId")==classId}?:return null
    val offering=row.optString("offeringId")
    val from=row.optString("from");val until=row.optString("untilExclusive")
    val capabilities=row.optJSONArray("capabilities")?:return null
    if(!canonical(offering)||row.opt("revoked")!=false||row.opt("substitute")!=slot.opt("substitute")||
        !timetableDate(from)||!timetableDate(until)||from>day||until<=day||
        (0 until capabilities.length()).none{capabilities.optString(it)=="academics.log"})return null
    return NativeHomeTeachingContext(assignment,classId,offering,day)
}
