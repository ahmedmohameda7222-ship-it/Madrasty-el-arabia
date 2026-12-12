package de.madrasty.app.academics

import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.SkeletonShape
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.loadAccountSurface
import de.madrasty.app.school.classLabel
import de.madrasty.app.school.records
import de.madrasty.app.school.tableRows
import de.madrasty.app.school.timetableObject
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.SchoolIconButton
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.clearAndSetSemantics
import de.madrasty.app.ui.isolate
import org.json.JSONObject
import java.text.NumberFormat
import java.util.Locale

private enum class MonitorSection(val label:Int,val field:String){
    Students(R.string.monitor_students,"students"),
    Attendance(R.string.monitor_attendance,"attendance"),
    Exams(R.string.monitor_exams,"exams"),
    Homework(R.string.monitor_homework,"homework"),
    Activities(R.string.monitor_activities,"activities"),
    Evaluations(R.string.monitor_evaluations,"evaluations"),
    Teaching(R.string.monitor_teaching,"teaching"),
}

@Composable
private fun <T> monitorRead(model:IdentityViewModel,path:String?,refresh:Int,read:suspend(String)->T):AsyncState<T>{
    val actor=model.session?.actor
    var retry by remember(actor,path){mutableStateOf(0)}
    var state by remember(actor,path,refresh){mutableStateOf<AsyncState<T>>(AsyncState.InitialLoading())}
    LaunchedEffect(actor,path,refresh,retry){
        if(path!=null)state=loadAccountSurface({retry++}){read(path)}
    }
    return state
}

internal fun monitorVisibleClasses(rooms:List<JSONObject>,language:String,query:String)=
    rooms.filter{classLabel(it,language).contains(query.trim(),ignoreCase=true)}

@Composable
internal fun MonitorClassSearch(query:String,onChange:(String)->Unit){
    val focus=remember{FocusRequester()}
    val clear=stringResource(R.string.clear_filter)
    OutlinedTextField(query,onChange,Modifier.fillMaxWidth().heightIn(min=56.dp).focusRequester(focus),
        singleLine=true,label={Text(stringResource(R.string.monitor_search))},shape=SchoolInputShape(),
        trailingIcon=if(query.isEmpty())null else ({
            SchoolIconButton(onClick={onChange("");focus.requestFocus()},modifier=Modifier.semantics{contentDescription=clear}){
                Text("×",Modifier.clearAndSetSemantics{})
            }
        }))
}

/** Read-only, class-first administrative view using the same official endpoints as web. */
@Composable
fun AdminClassMonitorScreen(model:IdentityViewModel,initialSection:String="students",close:()->Unit){
    val actor=model.session?.actor
    val language=LocalConfiguration.current.locales[0].language
    var year by remember(actor){mutableStateOf<String?>(null)}
    var classroom by remember(actor){mutableStateOf<String?>(null)}
    var student by remember(actor){mutableStateOf<String?>(null)}
    var classSection by remember(actor,classroom,initialSection){mutableStateOf(MonitorSection.entries.firstOrNull{it.field==initialSection}?:MonitorSection.Students)}
    var pupilSection by remember(actor,student){mutableStateOf(MonitorSection.Attendance)}
    var query by remember(actor,year){mutableStateOf("")}
    var refresh by remember(actor){mutableStateOf(0)}
    val years=monitorRead(model,"/school/years",refresh,model::records)
    val yearRows=(years as? AsyncState.Ready)?.content
    LaunchedEffect(yearRows){
        if(yearRows!=null && yearRows.none{it.getString("id")==year}){
            year=(yearRows.firstOrNull{it.getString("state")=="active"}?:yearRows.firstOrNull())?.getString("id")
            classroom=null;student=null
        }
    }
    val classes=monitorRead(model,year?.let{"/school/monitor/classes?yearId=$it"},refresh,model::records)
    val dashboard=monitorRead(model,classroom?.let{"/school/monitor/classes/$it"},refresh,model::timetableObject)
    val profile=monitorRead(model,if(classroom!=null&&student!=null)"/school/monitor/classes/$classroom/students/$student" else null,refresh,model::timetableObject)
    val back={when{
        student!=null->student=null
        classroom!=null->classroom=null
        else->close()
    }}
    BackHandler(onBack=back)
    val classListScroll=rememberScrollState()
    val classScroll=key(classroom,classSection){rememberScrollState()}
    val pupilScroll=key(student,pupilSection){rememberScrollState()}
    val scroll=if(student!=null)pupilScroll else if(classroom!=null)classScroll else classListScroll
    Column(Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(scroll).padding(20.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
        TextButton(onClick=back,modifier=Modifier.heightIn(min=48.dp)){Text(stringResource(R.string.back))}
        Text(stringResource(if(student!=null)R.string.monitor_student_profile else R.string.monitor_title),Modifier.semantics{heading()},style=MaterialTheme.typography.headlineMedium)
        Text(stringResource(R.string.monitor_read_only),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
        TextButton(onClick={refresh++}){Text(stringResource(R.string.monitor_refresh))}
        when{
            student!=null->AsyncSurface(profile,SkeletonShape.Detail){report->
                val pupil=report.getJSONObject("student")
                Text(isolate(pupil.getString("name")),style=MaterialTheme.typography.titleLarge)
                Text(isolate(pupil.getString("number")))
                MonitorSections(MonitorSection.entries.filter{it!=MonitorSection.Students&&it!=MonitorSection.Teaching},pupilSection){pupilSection=it}
                MonitorRows(report,pupilSection,language,true,{})
            }
            classroom!=null->AsyncSurface(dashboard,SkeletonShape.Roster){report->
                val room=report.getJSONObject("classroom")
                Text(classLabel(room,language),style=MaterialTheme.typography.titleLarge)
                Text(stringResource(R.string.monitor_teacher)+": "+(room.text("teacherName")?:stringResource(R.string.monitor_no_teacher)))
                Text(stringResource(R.string.monitor_student_count,report.getJSONArray("students").length()))
                report.optJSONObject("lastAttendance")?.let{summary->
                    Text(stringResource(R.string.monitor_last_attendance)+": "+isolate(summary.getString("date")))
                    FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp)){
                        listOf("present" to R.string.attendance_present,"late" to R.string.attendance_late,"absentUnexcused" to R.string.attendance_absent_unexcused,"absentExcused" to R.string.attendance_absent_excused).forEach{(field,label)->
                            Text(stringResource(label)+": "+summary.getInt(field))
                        }
                    }
                }
                MonitorSections(MonitorSection.entries,classSection){classSection=it}
                MonitorRows(report,classSection,language,false,{student=it})
            }
            else->AsyncSurface(years){available->
                if(available.isEmpty())Text(stringResource(R.string.empty))
                else{
                    Text(stringResource(R.string.monitor_year))
                    FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                        available.forEach{item->
                            val id=item.getString("id")
                            FilterChip(selected=year==id,onClick={year=id;classroom=null;student=null},
                                label={Text(isolate(item.getString("startsOn")+" – "+item.getString("endsExclusive")))})
                        }
                    }
                    MonitorClassSearch(query){query=it}
                    if(year!=null)AsyncSurface(classes){rooms->
                        val visible=monitorVisibleClasses(rooms,language,query)
                        if(visible.isEmpty())Text(stringResource(if(rooms.isEmpty())R.string.empty else R.string.filtered_empty))
                        visible.forEach{room->
                            TextButton(onClick={classroom=room.getString("classId");student=null},modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){
                                Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(4.dp)){
                                    Text(classLabel(room,language),style=MaterialTheme.typography.titleMedium)
                                    Text(stringResource(R.string.monitor_student_count,room.getInt("studentCount")),style=MaterialTheme.typography.bodySmall)
                                    room.text("teacherName")?.let{Text(isolate(it),style=MaterialTheme.typography.bodySmall)}
                                }
                            }
                            HorizontalDivider()
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun MonitorSections(sections:List<MonitorSection>,selected:MonitorSection,choose:(MonitorSection)->Unit){
    FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
        sections.forEach{section->
            FilterChip(selected=selected==section,onClick={choose(section)},
                modifier=Modifier.testTag("monitor-section-${section.field}"),label={Text(stringResource(section.label))})
        }
    }
}

private fun JSONObject.text(name:String):String?=if(isNull(name))null else optString(name).takeIf{it.isNotBlank()}
private fun JSONObject.subject(language:String)=text(if(language=="de")"subjectDe" else "subjectAr")
private fun score(row:JSONObject,language:String,maximum:Double?=null):String?{
    if(row.isNull("score"))return null
    val format=NumberFormat.getNumberInstance(Locale.forLanguageTag(language))
    val value=format.format(row.getDouble("score"))
    val max=if(row.isNull("maxScore"))maximum else row.getDouble("maxScore")
    return if(max==null)value else value+" / "+format.format(max)
}
@Composable
private fun MonitorScore(row:JSONObject,language:String,maximum:Double?=null){
    Text(score(row,language,maximum)?:stringResource(R.string.monitor_no_result))
    row.text("feedback")?.let{Text(isolate(it))}
}
@Composable
private fun MonitorRows(report:JSONObject,section:MonitorSection,language:String,pupil:Boolean,open:(String)->Unit){
    val rows=report.getJSONArray(section.field).tableRows()
    val names=if(pupil)emptyMap() else report.getJSONArray("students").tableRows().associate{it.getString("studentId") to it.getString("name")}
    if(rows.isEmpty()){
        Text(stringResource(if(section==MonitorSection.Attendance)R.string.history_no_approved else R.string.monitor_no_content))
        return
    }
    rows.forEach{row->
        when(section){
            MonitorSection.Students->TextButton(onClick={open(row.getString("studentId"))},modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){
                Column(Modifier.fillMaxWidth()){
                    Text(isolate(row.getString("name")),style=MaterialTheme.typography.titleMedium)
                    Text(isolate(row.getString("number")))
                }
            }
            MonitorSection.Attendance->{
                if(!pupil)Text(isolate(names[row.getString("studentId")]?:row.getString("studentId")),style=MaterialTheme.typography.titleMedium)
                Text(isolate(row.getString("date")))
                Text(stringResource(when(row.optString("status")){
                    "present"->R.string.attendance_present
                    "late"->R.string.attendance_late
                    "absent_excused"->R.string.attendance_absent_excused
                    "absent_unexcused"->R.string.attendance_absent_unexcused
                    else->R.string.attendance_unmarked
                }))
            }
            MonitorSection.Teaching->{
                row.subject(language)?.let{Text(isolate(it),style=MaterialTheme.typography.titleMedium)}
                Text(isolate(row.getString("date")))
                row.text("teacher")?.let{Text(isolate(it))}
                Text(isolate(row.getString("notes")))
            }
            else->{
                Text(isolate(row.getString("title")),style=MaterialTheme.typography.titleMedium)
                row.subject(language)?.let{Text(isolate(it))}
                (row.text("date")?:row.text("dueOn")?:row.text("periodEnd"))?.let{Text(isolate(it))}
                if(section==MonitorSection.Exams){
                    row.text("time")?.let{Text(isolate(it))}
                    Text(stringResource(R.string.monitor_max_score)+": "+NumberFormat.getNumberInstance(Locale.forLanguageTag(language)).format(row.getDouble("maxScore")))
                }
                if(section==MonitorSection.Evaluations){
                    Text(isolate(row.getString("periodStart")+" – "+row.getString("periodEnd")))
                    row.text("studentName")?.let{Text(isolate(it))}
                    Text(stringResource(R.string.monitor_participation,row.getInt("participation")))
                    Text(stringResource(R.string.monitor_understanding,row.getInt("understanding")))
                    Text(stringResource(R.string.monitor_preparation,row.getInt("preparation")))
                    Text(stringResource(R.string.monitor_strengths)+": "+isolate(row.getString("strengths")))
                    Text(stringResource(R.string.monitor_improvements)+": "+isolate(row.getString("improvements")))
                }else if(pupil){
                    MonitorScore(row,language,if(section==MonitorSection.Homework)20.0 else null)
                }else{
                    row.text("instructions")?.let{Text(isolate(it))}
                    Text(stringResource(R.string.monitor_published_count,row.getInt("publishedCount")))
                    val results=row.getJSONArray("publishedResults").tableRows()
                    if(results.isEmpty())Text(stringResource(R.string.monitor_no_result))
                    results.forEach{result->
                        TextButton(onClick={open(result.getString("studentId"))}){Text(isolate(result.getString("studentName")))}
                        MonitorScore(result,language)
                    }
                }
            }
        }
        HorizontalDivider()
    }
}
