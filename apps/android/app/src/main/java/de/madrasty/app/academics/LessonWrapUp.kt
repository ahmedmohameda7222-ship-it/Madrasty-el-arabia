package de.madrasty.app.academics

import android.net.Uri
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.school.Submit
import de.madrasty.app.school.scheduleRead
import de.madrasty.app.school.tableRows
import de.madrasty.app.school.timetableObject
import de.madrasty.app.school.timetableDate
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.PolishDateField
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.isolate
import java.text.NumberFormat
import java.util.Locale
import org.json.JSONObject

private data class NativeLessonDaySlice(val matches:List<JSONObject>,val complete:Boolean)
private fun nativeLessonDaySlice(rows:List<JSONObject>,offering:String,day:String,cursor:String?,dateField:String):NativeLessonDaySlice?{
    val seen=mutableSetOf<String>()
    var previous:String?=null
    for(row in rows){
        val value=row.optString(dateField)
        if(row.optString("offeringId")!=offering||!examUuid.matches(row.optString("id"))||!seen.add(row.getString("id"))||!timetableDate(value)||previous?.let{value>it}==true)return null
        previous=value
    }
    if(rows.isEmpty()&&cursor!=null)return null
    return NativeLessonDaySlice(rows.filter{it.getString(dateField)==day},cursor==null||previous?.let{it<day}==true)
}

@Composable
private fun NativeLessonRecords(section:String,title:Int,page:TeachingPageState,offering:String,day:String,field:String,available:Boolean,language:String,blocked:Boolean,retry:()->Unit,render:@Composable (JSONObject)->Unit){
    val data=(page.state as? AsyncState.Ready)?.content
    val current=available&&page.current&&!page.morePending&&!page.moreError
    val slice=if(current&&data!=null)nativeLessonDaySlice(data.data,offering,day,data.nextCursor,field)else null
    PolishGroup{
        Column(Modifier.fillMaxWidth().testTag("lesson-summary-$section").padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
            Text(stringResource(title),style=MaterialTheme.typography.titleMedium)
            when{
                !available||page.state is AsyncState.Forbidden->Text(stringResource(R.string.lesson_wrap_unavailable))
                page.state is AsyncState.Stale||page.state is AsyncState.Error||page.state is AsyncState.Offline||page.moreError||current&&slice==null->{
                    Text(stringResource(R.string.lesson_wrap_unknown),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
                    SchoolButton(stringResource(R.string.retry),enabled=!blocked,onClick=retry)
                }
                slice==null->Text(stringResource(R.string.lesson_wrap_loading),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
                else->{
                    val number=NumberFormat.getIntegerInstance(Locale.forLanguageTag(language)).format(slice.matches.size)
                    Text(if(slice.complete&&slice.matches.isEmpty())stringResource(R.string.lesson_wrap_none)else stringResource(R.string.lesson_wrap_records)+": "+number)
                    slice.matches.forEach{row->key(row.getString("id")){render(row)}}
                    if(!slice.complete){Text(stringResource(R.string.lesson_wrap_partial));Submit(!blocked&&page.current&&!page.morePending,R.string.lesson_wrap_more,success=null){page.more()}}
                }
            }
        }
    }
}

/** A read-only view over the existing independent dated records. Opening it does
 * not open/approve attendance, publish a lesson or write a score. */
@Composable
internal fun NativeLessonWrapUp(model:IdentityViewModel,offering:JSONObject,language:String,scopeReady:Boolean,revision:Int,blocked:Boolean,openAttendance:((String,String)->Unit)?=null,initialDate:String?=null){
    val actor=model.session?.actor
    val id=offering.getString("id")
    val classId=offering.getString("classId")
    val yearId=offering.getString("yearId")
    val validInitial=initialDate?.takeIf{timetableDate(it)&&it>=offering.getString("yearStart")&&it<offering.getString("yearEnd")}
    var opened by remember(actor,id,initialDate){mutableStateOf(validInitial!=null)}
    var selected by remember(actor,id,initialDate){mutableStateOf(validInitial)}
    var refresh by remember(actor,id){mutableIntStateOf(0)}
    var logsRetry by remember(actor,id){mutableIntStateOf(0)}
    var activitiesRetry by remember(actor,id){mutableIntStateOf(0)}
    var homeworkRetry by remember(actor,id){mutableIntStateOf(0)}
    val version=revision+refresh
    SchoolButton(stringResource(R.string.lesson_wrap_title),enabled=!blocked,onClick={opened=!opened})
    if(!opened)return
    // Keep the initial authorized school date anchored while independently
    // refreshing this day's records; changing the read revision must not
    // temporarily invalidate the date and cancel every pending section.
    val dayRead=scheduleRead("/school/timetable?view=today".takeIf{scopeReady},revision,{model.timetableObject(it)},retainedScope=actor)
    val today=(dayRead as? AsyncState.Ready)?.content?.string("date")?.takeIf(::timetableDate)
    LaunchedEffect(scopeReady,selected,today,id){
        if(scopeReady&&selected==null&&today!=null&&today>=offering.getString("yearStart")&&today<offering.getString("yearEnd"))selected=today
    }
    val day=selected?:today.orEmpty()
    val valid=scopeReady&&timetableDate(day)&&day>=offering.getString("yearStart")&&day<offering.getString("yearEnd")
    val path="?offeringId=${Uri.encode(id)}&limit=25"
    val canLog=offering.optBoolean("canLog")
    val canGrade=offering.optBoolean("canGrade")
    val canReadHomework=offering.optBoolean("canPlan")||canGrade
    val logs=teachingPager(model,"/academics/teaching-log$path",id,version+logsRetry,valid&&canLog,validate={rows->
        if(nativeLessonDaySlice(rows,id,day,null,"actualDate")==null)throw HttpFailure(404,"not_found");rows
    })
    val activities=teachingPager(model,"/academics/activities$path",id,version+activitiesRetry,valid&&canGrade,validate={rows->
        if(rows.any{it.optString("classId")!=classId}||nativeLessonDaySlice(rows,id,day,null,"date")==null)throw HttpFailure(404,"not_found");rows
    })
    val homework=teachingPager(model,"/academics/homework$path",id,version+homeworkRetry,valid&&canReadHomework,validate={rows->
        if(rows.any{it.optString("classId")!=classId||it.optString("yearId")!=yearId}||nativeLessonDaySlice(rows,id,day,null,"issuedOn")==null)throw HttpFailure(404,"not_found");rows
    })
    val catalog=scheduleRead("/attendance/classes?date=${Uri.encode(day)}".takeIf{valid},version,{url->
        val value=model.timetableObject(url)
        val classes=value.getJSONArray("classes").tableRows()
        if(value.getString("date")!=day||classes.map{it.getString("id")}.distinct().size!=classes.size)throw HttpFailure(404,"not_found")
        classes.any{it.getString("id")==classId}
    },retainedScope=actor)
    val classAllowed=(catalog as? AsyncState.Ready)?.content==true
    val sheet=scheduleRead("/attendance/classes/$classId/days/${Uri.encode(day)}".takeIf{valid&&classAllowed},version,{url->
        val value=model.timetableObject(url)
        if(value.getJSONObject("classroom").getString("id")!=classId||value.getString("yearId")!=yearId||value.getString("schoolDate")!=day||value.getString("state") !in listOf("approved","open","unstarted"))throw HttpFailure(404,"not_found")
        val counts=value.getJSONObject("counts")
        val keys=listOf("unmarked","present","late","absent_unexcused","absent_excused")
        val rows=value.getJSONArray("rows").tableRows()
        if(rows.map{it.getString("id")}.distinct().size!=rows.size||keys.any{!counts.has(it)||counts.getInt(it)<0}||keys.sumOf{counts.getInt(it)}!=rows.size)throw HttpFailure(404,"not_found")
        value
    },retainedScope=actor)
    val liveAttendanceTarget by rememberUpdatedState(if(valid&&classAllowed&&sheet is AsyncState.Ready&&!blocked&&actor==model.session?.actor)classId to day else null)
    Text(isolate(offering.getString("classCode"))+" · "+isolate(offering.getString(if(language=="ar")"classNameAr" else "classNameDe")))
    PolishDateField(R.string.lesson_wrap_date,day,enabled=!blocked,adaptiveDialog=true){selected=it}
    SchoolButton(stringResource(R.string.lesson_wrap_refresh),enabled=!blocked,onClick={refresh++})
    var explain by remember(actor,id){mutableStateOf(false)}
    TextButton(onClick={explain=!explain}){Text(if(language=="ar")"كيف يتم حفظ المتابعة؟" else "Wie wird die Nachbereitung gespeichert?")}
    if(explain)Text(stringResource(R.string.lesson_wrap_independent))
    if(!valid){Text(stringResource(if(scopeReady)R.string.lesson_wrap_date_required else R.string.lesson_wrap_unknown));return}
    val fmt=NumberFormat.getIntegerInstance(Locale.forLanguageTag(language))
    PolishGroup{
        Column(Modifier.fillMaxWidth().testTag("lesson-summary-attendance").padding(12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
            Text(stringResource(R.string.lesson_wrap_attendance),style=MaterialTheme.typography.titleMedium)
            val current=(sheet as? AsyncState.Ready)?.content
            when{
                catalog is AsyncState.Forbidden||sheet is AsyncState.Forbidden||catalog is AsyncState.Ready&&!classAllowed->Text(stringResource(R.string.lesson_wrap_unavailable))
                catalog is AsyncState.Error||sheet is AsyncState.Error||catalog is AsyncState.Offline||sheet is AsyncState.Offline->Text(stringResource(R.string.lesson_wrap_unknown))
                !classAllowed||current==null->Text(stringResource(R.string.lesson_wrap_loading))
                else->{
                    val state=if(!current.getBoolean("teachingDay"))R.string.lesson_wrap_closed else when(current.getString("state")){"approved"->R.string.lesson_wrap_approved;"open"->R.string.lesson_wrap_open;else->R.string.lesson_wrap_unstarted}
                    Text(stringResource(state))
                    if(!current.isNull("id")){
                        val counts=current.getJSONObject("counts")
                        Text(stringResource(R.string.lesson_wrap_unmarked)+": "+fmt.format(counts.getInt("unmarked"))+" · "+stringResource(R.string.attendance_present)+": "+fmt.format(counts.getInt("present"))+" · "+stringResource(R.string.attendance_late)+": "+fmt.format(counts.getInt("late"))+" · "+stringResource(R.string.lesson_wrap_absent)+": "+fmt.format(counts.getInt("absent_unexcused")+counts.getInt("absent_excused")))
                    }
                    if(openAttendance!=null)SchoolButton(stringResource(R.string.lesson_wrap_attendance_open),enabled=liveAttendanceTarget!=null,onClick={
                        val target=liveAttendanceTarget
                        if(target!=null&&actor==model.session?.actor)openAttendance(target.first,target.second)
                    })else Text(stringResource(R.string.lesson_wrap_attendance_tab))
                }
            }
        }
    }
    NativeLessonRecords("teaching",R.string.academic_teaching,logs,id,day,"actualDate",canLog,language,blocked,{logsRetry++}){row->
        val published=if(!row.isNull("lessonVersionId"))row.string(if(language=="ar")"planTitleAr" else "planTitleDe")?:row.string(if(language=="ar")"planTitleDe" else "planTitleAr")else null
        Text(stringResource(R.string.lesson_wrap_family)+": "+isolate(reportDate(row.getString("actualDate"),language))+" · "+(published?.let(::isolate)?:stringResource(R.string.lesson_wrap_title_unavailable)))
        if(!row.isNull("lessonVersionId"))Text(stringResource(R.string.lesson_wrap_linked_publication))
        var showNotes by remember(row.getString("id")){mutableStateOf(false)}
        TextButton(onClick={showNotes=!showNotes}){Text(stringResource(R.string.lesson_wrap_notes))}
        if(showNotes)Text(isolate(row.getString("deliveredNotes")))
    }
    Text(stringResource(R.string.lesson_wrap_private))
    NativeLessonRecords("activities",R.string.academic_activities,activities,id,day,"date",canGrade,language,blocked,{activitiesRetry++}){row->
        Text(isolate(row.getString("title")))
        val maximum=NumberFormat.getNumberInstance(Locale.forLanguageTag(language)).apply{maximumFractionDigits=4}.format(row.getDouble("maxScore"))
        Text(stringResource(R.string.academic_maximum)+": "+maximum)
    }
    Text(stringResource(R.string.lesson_wrap_activity_family))
    NativeLessonRecords("homework",R.string.homework_title,homework,id,day,"issuedOn",canReadHomework,language,blocked,{homeworkRetry++}){row->
        Text(isolate(row.getString("title"))+" · "+isolate(reportDate(row.getString("dueOn"),language)))
        var showInstructions by remember(row.getString("id")){mutableStateOf(false)}
        TextButton(onClick={showInstructions=!showInstructions}){Text(stringResource(R.string.lesson_wrap_family))}
        if(showInstructions)Text(isolate(row.getString("instructions")))
    }
    Text(stringResource(R.string.lesson_wrap_homework_family))
}
