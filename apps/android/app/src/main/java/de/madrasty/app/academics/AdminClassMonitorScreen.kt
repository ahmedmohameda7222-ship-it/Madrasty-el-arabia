package de.madrasty.app.academics

import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.PolishDetailHeader
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishDateField
import de.madrasty.app.school.timetableDate
import de.madrasty.app.school.fm
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.formatSchoolDate
import android.net.Uri
import de.madrasty.app.attendance.ScopedAdminLessonAttendance
import de.madrasty.app.ui.SkeletonShape
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.widthIn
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
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.school.classLabel
import de.madrasty.app.school.records
import de.madrasty.app.school.tableRows
import de.madrasty.app.school.timetableObject
import de.madrasty.app.school.WorkQueueSelection
import de.madrasty.app.school.validateNativeTaskProjection
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.SchoolIconButton
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.clearAndSetSemantics
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.collect
import org.json.JSONObject
import java.time.Instant
import java.text.NumberFormat
import java.util.Locale

private data class MonitorPupilAnchor(val id:String,val record:String?)

private enum class MonitorSection(val label:Int,val field:String){
    Students(R.string.monitor_students,"students"),
    Attendance(R.string.monitor_attendance,"attendance"),
    Exams(R.string.monitor_exams,"exams"),
    Homework(R.string.monitor_homework,"homework"),
    Evaluations(R.string.monitor_evaluations,"evaluations"),
    Teaching(R.string.monitor_teaching,"teaching"),
}

internal class ClassMonitorBrowse {
    var year by mutableStateOf<String?>(null)
    var query by mutableStateOf("")
    var date by mutableStateOf("")
    var followUpFirst by mutableStateOf(false)
    var offset by mutableIntStateOf(0)
    var ready by mutableStateOf(false)
    var savedScope by mutableStateOf<String?>(null)
    var returnClass by mutableStateOf<String?>(null)
    fun clearViewport(){offset=0;ready=false;savedScope=null;returnClass=null}
}
private data class MonitorRead<T>(val state:AsyncState<T>,val current:Boolean)

@Composable
private fun <T> monitorRead(model:IdentityViewModel,path:String?,refresh:Int,read:suspend(String)->T):MonitorRead<T>{
    val actor=model.session?.actor
    var retry by remember(actor,path){mutableIntStateOf(0)}
    var state by remember(actor,path){mutableStateOf<AsyncState<T>>(AsyncState.InitialLoading())}
    var confirmedRefresh by remember(actor,path){mutableStateOf<Int?>(null)}
    var confirmedAt by remember(actor,path){mutableStateOf<String?>(null)}
    val reload={retry++;Unit}
    LaunchedEffect(actor,path,refresh,retry){
        if(path==null)return@LaunchedEffect
        if(actor?.persona!=Persona.Admin){state=AsyncState.Forbidden();return@LaunchedEffect}
        val previous=(state as? AsyncState.WithContent)?.content
        val previousAt=confirmedAt
        if(previous!=null)state=AsyncState.Refreshing(previous,previousAt)
        try{
            val next=read(path)
            if(model.session?.actor!=actor)return@LaunchedEffect
            confirmedRefresh=refresh;confirmedAt=Instant.now().toString();state=AsyncState.Ready(next)
        }catch(cancelled:CancellationException){throw cancelled}
        catch(error:Exception){
            if(model.session?.actor!=actor)return@LaunchedEffect
            confirmedRefresh=null
            state=when{
                error is HttpFailure&&error.status in listOf(401,403,404)->{confirmedAt=null;AsyncState.Forbidden()}
                previous!=null&&previousAt!=null->AsyncState.Stale(previous,previousAt,reload)
                !model.hasValidatedNetwork()->AsyncState.Offline(reload)
                else->AsyncState.Error(reload)
            }
        }
    }
    return MonitorRead(state,actor?.persona==Persona.Admin&&state is AsyncState.Ready&&confirmedRefresh==refresh)
}

internal fun monitorVisibleClasses(rooms:List<JSONObject>,language:String,query:String):List<JSONObject>{
    val locale=Locale.forLanguageTag(language)
    val normalized=query.trim().lowercase(locale)
    return rooms.filter{room->
        listOf("code","nameAr","nameDe","teacherName").any{field->
            !room.isNull(field)&&room.optString(field).lowercase(locale).contains(normalized)
        }
    }
}

@Composable
internal fun MonitorClassSearch(query:String,enabled:Boolean=true,onChange:(String)->Unit){
    val focus=remember{FocusRequester()}
    val clear=stringResource(R.string.clear_filter)
    OutlinedTextField(query,{onChange(it.take(120))},Modifier.fillMaxWidth().heightIn(min=56.dp).focusRequester(focus),
        enabled=enabled,singleLine=true,label={Text(stringResource(R.string.monitor_search))},shape=SchoolInputShape(),
        trailingIcon=if(query.isEmpty())null else ({
            SchoolIconButton(onClick={onChange("");focus.requestFocus()},enabled=enabled,modifier=Modifier.semantics{contentDescription=clear}){
                Text("×",Modifier.clearAndSetSemantics{})
            }
        }))
}

/** Read-only, class-first administrative view using the same official endpoints as web. */
/** Klassen owns class browsing. This screen can only open an exact class or pupil. */
@Composable
internal fun AdminClassMonitorScreen(model:IdentityViewModel,close:()->Unit,initialTarget:Pair<String,String>?=null,initialClassTarget:Pair<String,String>?=null){
    val actor=model.session?.actor
    val language=LocalConfiguration.current.locales[0].language
    val locale=Locale.forLanguageTag(if(language=="de")"de" else "ar")
    val classroom=initialTarget?.first?:initialClassTarget?.first
    val year=initialClassTarget?.second
    val directPupil=initialTarget!=null
    var student by remember(actor,initialTarget,initialClassTarget){mutableStateOf(initialTarget?.second)}
    var section by remember(actor,classroom){mutableStateOf(MonitorSection.Students)}
    var pupilSection by remember(actor,student){mutableStateOf(MonitorSection.Attendance)}
    var refresh by remember(actor,classroom){mutableIntStateOf(0)}
    val revision=refresh+model.attendanceNetworkRevision
    val authorized=actor?.persona==Persona.Admin&&classroom!=null&&runCatching{java.util.UUID.fromString(classroom).toString()==classroom}.getOrDefault(false)
    val dashboard=monitorRead(model,if(authorized&&student==null)"/school/monitor/classes/${Uri.encode(classroom)}" else null,revision){path->
        val report=model.timetableObject(path);val room=report.getJSONObject("classroom")
        if(room.getString("classId")!=classroom||year!=null&&room.getString("yearId")!=year)throw HttpFailure(404,null)
        report
    }
    val selectedStudent=student
    val profile=monitorRead(model,if(authorized&&selectedStudent!=null)"/school/monitor/classes/${Uri.encode(classroom)}/students/${Uri.encode(selectedStudent)}" else null,revision){path->
        val report=model.timetableObject(path);val pupil=report.getJSONObject("student")
        if(pupil.getString("studentId")!=selectedStudent||pupil.getString("classId")!=classroom||year!=null&&pupil.getString("yearId")!=year||!runCatching{java.util.UUID.fromString(pupil.getString("yearId")).toString()==pupil.getString("yearId")}.getOrDefault(false))throw HttpFailure(404,null)
        report
    }
    var returnAnchor by remember(actor,classroom){mutableStateOf<MonitorPupilAnchor?>(null)}
    val classTitleFocus=remember(actor,classroom){FocusRequester()};val pupilTitleFocus=remember(actor,student){FocusRequester()}
    var classFocused by remember(actor,classroom){mutableStateOf(false)};var pupilFocused by remember(actor,student){mutableStateOf(false)}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val back={if(student!=null&&!directPupil)student=null else close()}
    BackHandler(onBack=back)
    val classScroll=key(classroom,section){rememberScrollState()};val pupilScroll=key(student,pupilSection){rememberScrollState()}
    BoxWithConstraints(Modifier.fillMaxWidth(),contentAlignment=Alignment.TopCenter){
        val gutter=when{maxWidth>=840.dp->32.dp;maxWidth>=600.dp->24.dp;else->16.dp}
        Column(Modifier.widthIn(max=760.dp).fillMaxSize().safeDrawingPadding().verticalScroll(if(student!=null)pupilScroll else classScroll).padding(gutter),verticalArrangement=Arrangement.spacedBy(12.dp)){
            PolishDetailHeader(if(student!=null)R.string.monitor_student_profile else R.string.monitor_title,back)
            Text(stringResource(R.string.monitor_read_only),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
            if(!authorized)AsyncSurface<Unit>(AsyncState.Forbidden()){}
            else if(student!=null)AsyncSurface(profile.state,SkeletonShape.Detail){report->
                val pupil=report.getJSONObject("student")
                PolishGroup{Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                    Text(isolate(pupil.getString("name")),Modifier.focusRequester(pupilTitleFocus).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
                    Text(isolate(pupil.optString("officialNumber").takeUnless{pupil.isNull("officialNumber")||it.isBlank()}?:pupil.getString("number")))
                    Text(isolate(pupil.getString("classCode"))+" · "+isolate(pupil.getString(if(language=="de")"classNameDe" else "classNameAr")))
                }}
                LaunchedEffect(profile.current,windowFocused){if(profile.current&&windowFocused&&!pupilFocused){withFrameNanos{};if(pupilTitleFocus.requestFocus())pupilFocused=true}}
                MonitorSections(MonitorSection.entries.filter{it!=MonitorSection.Students&&it!=MonitorSection.Teaching},pupilSection){pupilSection=it}
                if(pupilSection==MonitorSection.Attendance)ScopedAdminLessonAttendance(model,classId=classroom,studentId=pupil.getString("studentId")){date->
                    MonitorRows(report,MonitorSection.Attendance,language,true,attendanceDate=date,open={})
                }else MonitorRows(report,pupilSection,language,true,open={})
            }else AsyncSurface(dashboard.state,SkeletonShape.Roster){report->
                val room=report.getJSONObject("classroom")
                PolishGroup{Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                    Text(classLabel(room,language),Modifier.focusRequester(classTitleFocus).focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
                    Text(stringResource(R.string.monitor_student_count,report.getJSONArray("students").length()))
                }}
                LaunchedEffect(dashboard.current,windowFocused,returnAnchor){if(dashboard.current&&windowFocused&&!classFocused&&returnAnchor==null){withFrameNanos{};if(classTitleFocus.requestFocus())classFocused=true}}
                MonitorSections(MonitorSection.entries,section){section=it;returnAnchor=null}
                if(section==MonitorSection.Attendance)ScopedAdminLessonAttendance(model,classId=classroom){date->
                    MonitorRows(report,MonitorSection.Attendance,language,false,attendanceDate=date,open={})
                }else MonitorRows(report,section,language,false,dashboard.current,returnAnchor,restored={returnAnchor=null},fallbackFocus=classTitleFocus){anchor->
                    if(dashboard.current){returnAnchor=anchor;student=anchor.id}
                }
            }
            if(authorized)TextButton(onClick={refresh++}){Text(stringResource(R.string.monitor_refresh))}
        }
    }
}

// Only an approved official sheet has public Admin unmarked-row counts.
// Open teacher drafts and unknown/not-started rows deliberately remain null.
private fun monitorOfficialUnmarkedCount(row:JSONObject?):Int?{
    if(row==null||row.optString("attendanceFollowUp")!="approved"||row.optString("attendanceState")!="approved")return null
    val value=row.opt("unmarkedCount") as? Number?:return null
    return value.toDouble().takeIf{it>=0&&it<=Int.MAX_VALUE&&it==it.toInt().toDouble()}?.toInt()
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
    Text(if(row.isNull("score"))stringResource(R.string.monitor_no_result)else isolate(score(row,language,maximum).orEmpty()))
    row.text("feedback")?.let{Text(isolate(it))}
}
@Composable
private fun MonitorRows(report:JSONObject,section:MonitorSection,language:String,pupil:Boolean,active:Boolean=true,returnPupil:MonitorPupilAnchor?=null,restored:()->Unit={},fallbackFocus:FocusRequester?=null,attendanceDate:String?=null,open:(MonitorPupilAnchor)->Unit){
    val locale=Locale.forLanguageTag(if(language=="de")"de" else "ar")
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val rows=report.getJSONArray(section.field).tableRows().filter{section!=MonitorSection.Attendance||attendanceDate==null||it.optString("date")==attendanceDate}
    val names=if(pupil)emptyMap() else report.getJSONArray("students").tableRows().associate{it.getString("studentId") to it.getString("name")}
    val targets=if(section==MonitorSection.Students)rows.map{MonitorPupilAnchor(it.optString("studentId"),null)}
        else if(section in listOf(MonitorSection.Exams,MonitorSection.Homework)&&!pupil)
            rows.flatMap{r->r.optJSONArray("publishedResults")?.tableRows().orEmpty().map{MonitorPupilAnchor(it.optString("studentId"),r.optString("id"))}} else emptyList()
    if(returnPupil!=null&&returnPupil !in targets&&fallbackFocus!=null)LaunchedEffect(returnPupil,active,windowFocused){
        if(active&&windowFocused){withFrameNanos{};if(fallbackFocus.requestFocus())restored()}
    }
    if(rows.isEmpty()){
        Text(stringResource(if(section==MonitorSection.Attendance)R.string.history_no_approved else R.string.monitor_no_content))
        return
    }
    rows.forEachIndexed{index,row->
        key(row.optString("id"),index){
        PolishGroup{
        Column(Modifier.fillMaxWidth().padding(16.dp).testTag("monitor-record"),verticalArrangement=Arrangement.spacedBy(6.dp)){
        when(section){
            MonitorSection.Students->{
                val id=row.getString("studentId")
                val restorePupilFocus=remember{FocusRequester()}
                val anchor=MonitorPupilAnchor(id,null)
                if(returnPupil==anchor)LaunchedEffect(active,windowFocused){if(active&&windowFocused){withFrameNanos{};if(restorePupilFocus.requestFocus())restored()}}
                TextButton(onClick={open(anchor)},enabled=active,modifier=Modifier.fillMaxWidth().heightIn(min=48.dp).focusRequester(restorePupilFocus)){
                Column(Modifier.fillMaxWidth()){
                    Text(isolate(row.getString("name")),style=MaterialTheme.typography.titleMedium)
                    Text(isolate(row.optString("officialNumber").takeUnless{row.isNull("officialNumber")||it.isBlank()}?:row.getString("number")))
                }
                }
            }
            MonitorSection.Attendance->{
                if(!pupil)Text(isolate(names[row.getString("studentId")]?:row.getString("studentId")),style=MaterialTheme.typography.titleMedium)
                Text(isolate(formatSchoolDate(row.getString("date"),locale)))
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
                Text(isolate(formatSchoolDate(row.getString("date"),locale)))
                row.text("teacher")?.let{Text(isolate(it))}
                Text(isolate(row.getString("notes")))
            }
            else->{
                Text(isolate(row.getString("title")),style=MaterialTheme.typography.titleMedium)
                row.subject(language)?.let{Text(isolate(it))}
                (row.text("date")?:row.text("dueOn")?:row.text("periodEnd"))?.let{Text(isolate(formatSchoolDate(it,locale)))}
                if(section==MonitorSection.Exams){
                    row.text("time")?.let{Text(isolate(it))}
                    Text(stringResource(R.string.monitor_max_score)+": "+NumberFormat.getNumberInstance(Locale.forLanguageTag(language)).format(row.getDouble("maxScore")))
                }
                if(section==MonitorSection.Evaluations){
                    Text(isolate(formatSchoolDate(row.getString("periodStart"),locale))+" – "+isolate(formatSchoolDate(row.getString("periodEnd"),locale)))
                    row.text("studentName")?.let{Text(isolate(it))}
                    Text(if(row.isNull("participation"))stringResource(R.string.monitor_participation_unassessed) else stringResource(R.string.monitor_participation,row.getInt("participation")))
                    Text(if(row.isNull("understanding"))stringResource(R.string.monitor_understanding_unassessed) else stringResource(R.string.monitor_understanding,row.getInt("understanding")))
                    Text(if(row.isNull("preparation"))stringResource(R.string.monitor_preparation_unassessed) else stringResource(R.string.monitor_preparation,row.getInt("preparation")))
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
                        val id=result.getString("studentId")
                        val restorePupilFocus=remember(id){FocusRequester()}
                        val anchor=MonitorPupilAnchor(id,row.optString("id"))
                        if(returnPupil==anchor)LaunchedEffect(active,windowFocused){
                            if(active&&windowFocused){withFrameNanos{};if(restorePupilFocus.requestFocus())restored()}
                        }
                        TextButton(onClick={open(anchor)},enabled=active,modifier=Modifier.focusRequester(restorePupilFocus)){Text(isolate(result.getString("studentName")))}
                        MonitorScore(result,language)
                    }
                }
            }
        }
        }
        }
        }
    }
}
