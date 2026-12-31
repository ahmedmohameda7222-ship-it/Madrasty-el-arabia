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
    Activities(R.string.monitor_activities,"activities"),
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
@Composable
internal fun AdminClassMonitorScreen(model:IdentityViewModel,initialSection:String="students",
    retainedBrowse:ClassMonitorBrowse?=null,openQueue:((WorkQueueSelection)->Unit)?=null,close:()->Unit,initialTarget:Pair<String,String>?=null){
    val direct=initialTarget!=null
    val actor=model.session?.actor
    val language=LocalConfiguration.current.locales[0].language
    val locale=Locale.forLanguageTag(if(language=="de")"de" else "ar")
    val browse=retainedBrowse?:remember(actor){ClassMonitorBrowse()}
    var classroom by remember(actor,initialTarget){mutableStateOf(initialTarget?.first)}
    var student by remember(actor,initialTarget){mutableStateOf(initialTarget?.second)}
    var reviewClass by remember(actor){mutableStateOf<String?>(null)}
    var classSection by remember(actor,classroom,initialSection){mutableStateOf(if(classroom!=null&&reviewClass==classroom)MonitorSection.Attendance else MonitorSection.entries.firstOrNull{it.field==initialSection}?:MonitorSection.Students)}
    var pupilSection by remember(actor,student){mutableStateOf(MonitorSection.Attendance)}
    var localRefresh by remember(actor){mutableIntStateOf(0)}
    val refresh=localRefresh+model.attendanceNetworkRevision
    val attendanceQueue=monitorRead(model,if(actor?.persona==Persona.Admin&&classroom==null&&openQueue!=null)"/school/work-queues"+(if(browse.date.isNotBlank())"?asOf=${Uri.encode(browse.date)}" else "") else null,refresh){path->
        model.timetableObject(path).also{validateNativeTaskProjection(it,browse.date)}
    }
    val oversight=monitorRead(model,if(actor?.persona==Persona.Admin&&classroom==null)"/school/oversight"+(if(browse.date.isNotBlank())"?date=${Uri.encode(browse.date)}" else "") else null,refresh){path->
        model.timetableObject(path).also{result->
            val day=result.getString("date")
            val rows=result.getJSONArray("classes").tableRows()
            if(!timetableDate(day)||browse.date.isNotBlank()&&day!=browse.date||rows.map{it.getString("classId")}.toSet().size!=rows.size)throw HttpFailure(404,null)
        }
    }
    val oversightData=(oversight.state as? AsyncState.Ready)?.content
    val followUpByClass=if(oversight.current)oversightData?.getJSONArray("classes")?.tableRows()?.associateBy{it.getString("classId")}.orEmpty()else emptyMap()
    val summary=(attendanceQueue.state as? AsyncState.WithContent)?.content
    val queue=summary?.takeUnless{it.optBoolean("setupRequired")}?.getJSONArray("queues")?.tableRows()?.find{it.optString("key")=="unapproved_attendance"}
    val years=monitorRead(model,if(actor?.persona==Persona.Admin&&!direct)"/school/years" else null,refresh,model::records)
    val yearRows=(years.state as? AsyncState.WithContent)?.content
    val authoritativeYear=yearRows?.firstOrNull{it.optString("id")==browse.year}
        ?:(yearRows?.firstOrNull{it.optString("state")=="active"}?:yearRows?.firstOrNull())
    val activeYear=authoritativeYear?.optString("id")
    LaunchedEffect(years.current,yearRows,activeYear){
        if(!direct&&years.current&&browse.year!=activeYear){
            browse.year=activeYear;browse.query="";browse.clearViewport();classroom=null;student=null
        }
    }
    val classes=monitorRead(model,activeYear?.let{"/school/monitor/classes?yearId=${Uri.encode(it)}"},refresh){path->
        val result=model.records(path)
        if(result.any{it.getString("yearId")!=activeYear})throw HttpFailure(404,null)
        result
    }
    val selectedClass=classroom
    val selectedYear=activeYear
    val dashboard=monitorRead(model,selectedClass?.takeUnless{direct}?.let{"/school/monitor/classes/${Uri.encode(it)}"},refresh){path->
        val report=model.timetableObject(path)
        val room=report.getJSONObject("classroom")
        if(room.optString("classId")!=selectedClass||room.optString("yearId")!=selectedYear)throw HttpFailure(404,null)
        report
    }
    val dashboardTitleFocus=remember(actor,selectedClass){FocusRequester()}
    var restorePupilFocus by remember(actor,selectedClass){mutableStateOf<MonitorPupilAnchor?>(null)}
    var dashboardFocused by remember(actor,selectedClass){mutableStateOf(false)}
    val selectedStudent=student
    val profile=monitorRead(model,if(selectedClass!=null&&selectedStudent!=null)
        "/school/monitor/classes/${Uri.encode(selectedClass)}/students/${Uri.encode(selectedStudent)}" else null,refresh){path->
        val report=model.timetableObject(path)
        val pupil=report.getJSONObject("student")
        if(pupil.optString("studentId")!=selectedStudent||pupil.optString("classId")!=selectedClass||
            (if(direct)runCatching{java.util.UUID.fromString(pupil.optString("yearId")).toString()!=pupil.optString("yearId")}.getOrDefault(true) else pupil.optString("yearId")!=selectedYear))
            throw HttpFailure(404,null)
        report
    }
    val pupilTitleFocus=remember(actor,selectedClass,selectedStudent){FocusRequester()}
    var pupilHeadingFocused by remember(actor,selectedClass,selectedStudent){mutableStateOf(false)}
    val currentClasses=years.current&&classes.current&&activeYear!=null
    val classScope=activeYear?.let{"$it:${browse.date}|"+browse.query.trim()}
    val savedScope=browse.savedScope
    val root=classroom==null&&student==null
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val rootFocus=remember(actor){FocusRequester()}
    val back={when{
        direct->close()
        student!=null->student=null
        classroom!=null->classroom=null
        else->close()
    }}
    BackHandler(onBack=back)
    val classListScroll=rememberScrollState()
    val classScroll=key(classroom,classSection){rememberScrollState()}
    val pupilScroll=key(student,pupilSection){rememberScrollState()}
    val scroll=if(student!=null)pupilScroll else if(classroom!=null)classScroll else classListScroll
    var preserveMonitorViewport by remember(actor,classScope){mutableStateOf(false)}
    LaunchedEffect(root,currentClasses,preserveMonitorViewport,browse.returnClass){
        if(root&&currentClasses){
            if(!preserveMonitorViewport){
                if(classScope==savedScope){withFrameNanos{};classListScroll.scrollTo(browse.offset)}
                else classListScroll.scrollTo(0)
                preserveMonitorViewport=true
            }
            browse.ready=true;browse.savedScope=classScope
            if(browse.returnClass==null)snapshotFlow{classListScroll.value}.collect{browse.offset=it}
        }else browse.ready=false
    }
    if(root&&(years.state is AsyncState.Forbidden||classes.state is AsyncState.Forbidden))LaunchedEffect(years.state,classes.state){browse.clearViewport()}
    BoxWithConstraints(Modifier.fillMaxWidth(),contentAlignment=Alignment.TopCenter){
    val gutter=when{maxWidth>=840.dp->32.dp;maxWidth>=600.dp->24.dp;else->16.dp}
    Column(Modifier.widthIn(max=760.dp).fillMaxSize().safeDrawingPadding().verticalScroll(scroll).padding(gutter),verticalArrangement=Arrangement.spacedBy(12.dp)){
        if(root)PolishDetailHeader(R.string.monitor_title,back,backModifier=Modifier.focusRequester(rootFocus))
        else if(student==null)PolishDetailHeader(R.string.monitor_title,back)
        else PolishDetailHeader(R.string.monitor_student_profile,back)
        Text(stringResource(R.string.monitor_read_only),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
        SchoolButton(stringResource(R.string.monitor_refresh),{localRefresh++})
        if(root){
            PolishDateField(R.string.attendance_date,browse.date.ifBlank{if(oversight.current)oversightData?.optString("date").orEmpty()else ""}){next->
                if(next.isEmpty()||timetableDate(next)){browse.date=next;browse.clearViewport()}
            }
            if(browse.date.isNotBlank())TextButton(onClick={browse.date="";browse.clearViewport()}){Text(fm("Heute","اليوم"))}
            FilterChip(selected=browse.followUpFirst,enabled=oversight.current,onClick={browse.followUpFirst=!browse.followUpFirst;browse.clearViewport()},label={Text(fm("Handlungsbedarf zuerst","النواقص أولًا"))})
            if(!oversight.current)AsyncSurface(oversight.state,SkeletonShape.Card){}
        }
        if(root&&attendanceQueue.current&&queue?.optString("state")=="ready"&&summary!=null){
            val day=summary.getString("asOf")
            val count=queue.getInt("count")
            PolishGroup{
                Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                    Text(stringResource(R.string.monitor_queue_pending)+" · "+isolate(formatSchoolDate(day,locale)),style=MaterialTheme.typography.titleMedium)
                    Text(stringResource(if(count==1)R.string.monitor_queue_count_one else R.string.monitor_queue_count,NumberFormat.getIntegerInstance(locale).format(count)))
                    if(count>0&&openQueue!=null)SchoolButton(stringResource(R.string.monitor_queue_review),{openQueue(WorkQueueSelection("unapproved_attendance",day))})
                }
            }
        }else if(root&&(attendanceQueue.state is AsyncState.Error||attendanceQueue.state is AsyncState.Offline||attendanceQueue.state is AsyncState.Stale||attendanceQueue.current&&queue?.optString("state")=="unavailable"))Text(stringResource(R.string.monitor_queue_unavailable),style=MaterialTheme.typography.bodyMedium)
        when{
            actor?.persona!=Persona.Admin->AsyncSurface<Unit>(AsyncState.Forbidden()){}
            student!=null->AsyncSurface(profile.state,SkeletonShape.Detail){report->
                val pupil=report.getJSONObject("student")
                PolishGroup{
                    Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                        Text(isolate(pupil.getString("name")),Modifier.focusRequester(pupilTitleFocus).focusable().semantics{heading()},
                            style=MaterialTheme.typography.titleLarge)
                        Text(isolate(pupil.optString("officialNumber").takeUnless{pupil.isNull("officialNumber")||it.isBlank()}?:pupil.getString("number")),style=MaterialTheme.typography.bodyMedium)
                        Text(isolate(pupil.getString("classCode"))+" · "+isolate(pupil.getString(if(language=="de")"classNameDe" else "classNameAr")),
                            style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
                LaunchedEffect(profile.current,windowFocused){
                    if(profile.current&&windowFocused&&!pupilHeadingFocused){
                        withFrameNanos{};if(pupilTitleFocus.requestFocus())pupilHeadingFocused=true
                    }
                }
                MonitorSections(MonitorSection.entries.filter{it!=MonitorSection.Students&&it!=MonitorSection.Teaching},pupilSection){pupilSection=it}
                if(pupilSection==MonitorSection.Attendance){
                    val pupilAttendanceTotals=report.getJSONArray("attendance").tableRows().groupingBy{it.optString("status")}.eachCount()
                    if(pupilAttendanceTotals.isNotEmpty())PolishGroup{
                        FlowRow(Modifier.fillMaxWidth().padding(16.dp),horizontalArrangement=Arrangement.spacedBy(12.dp)){
                            listOf("present" to R.string.attendance_present,"late" to R.string.attendance_late,
                                "absent_unexcused" to R.string.attendance_absent_unexcused,"absent_excused" to R.string.attendance_absent_excused).forEach{(key,label)->
                                Text(stringResource(label)+": "+isolate(NumberFormat.getIntegerInstance(locale).format(pupilAttendanceTotals[key]?:0)))
                            }
                        }
                    }
                }
                MonitorRows(report,pupilSection,language,true,open={})
            }
            classroom!=null->AsyncSurface(dashboard.state,SkeletonShape.Roster){report->
                val room=report.getJSONObject("classroom")
                val currentDashboard=dashboard.current
                PolishGroup{
                    Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                        Text(classLabel(room,language),Modifier.focusRequester(dashboardTitleFocus).focusable().semantics{heading()},
                            style=MaterialTheme.typography.titleLarge)
                        Text(stringResource(R.string.monitor_teacher)+": "+(room.text("teacherName")?.let(::isolate)?:stringResource(R.string.monitor_no_teacher)))
                        Text(stringResource(R.string.monitor_student_count,report.getJSONArray("students").length()))
                        report.optJSONObject("lastAttendance")?.let{summary->
                            Text(stringResource(R.string.monitor_last_attendance)+": "+isolate(formatSchoolDate(summary.getString("date"),locale)))
                            FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp)){
                                listOf("present" to R.string.attendance_present,"late" to R.string.attendance_late,"absentUnexcused" to R.string.attendance_absent_unexcused,"absentExcused" to R.string.attendance_absent_excused).forEach{(field,label)->
                                    Text(stringResource(label)+": "+isolate(NumberFormat.getNumberInstance(locale).format(summary.getInt(field))))
                                }
                            }
                        }
                    }
                }
                LaunchedEffect(currentDashboard,windowFocused,restorePupilFocus){
                    if(currentDashboard&&windowFocused&&!dashboardFocused&&restorePupilFocus==null){
                        withFrameNanos{};if(dashboardTitleFocus.requestFocus())dashboardFocused=true
                    }
                }
                MonitorSections(MonitorSection.entries,classSection){classSection=it;restorePupilFocus=null}
                MonitorRows(report,classSection,language,false,currentDashboard,restorePupilFocus,
                    restored={restorePupilFocus=null},fallbackFocus=dashboardTitleFocus,attendanceDate=browse.date.takeIf{reviewClass==classroom&&it.isNotBlank()}){anchor->
                    if(currentDashboard){restorePupilFocus=anchor;student=anchor.id}
                }
            }
            else->AsyncSurface(years.state,SkeletonShape.List){available->
                if(available.isEmpty())AsyncSurface<Unit>(AsyncState.Empty()){}
                else{
                    PolishGroup{
                        Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                            Text(stringResource(R.string.monitor_year),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
                            FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp)){
                                available.forEach{item->
                                    val id=item.getString("id")
                                    FilterChip(selected=activeYear==id,enabled=years.current,onClick={
                                        if(years.current&&browse.year!=id){browse.year=id;browse.query="";browse.clearViewport()}
                                    },label={Text(isolate(formatSchoolDate(item.getString("startsOn"),locale))+" – "+
                                        isolate(formatSchoolDate(item.getString("endsExclusive"),locale)))})
                                }
                            }
                            MonitorClassSearch(browse.query,enabled=years.current){value->
                                if(browse.query!=value){browse.query=value;browse.clearViewport()}
                            }
                        }
                    }
                    if(activeYear!=null)AsyncSurface(classes.state,SkeletonShape.List){rooms->
                        fun rank(room:JSONObject)=when(followUpByClass[room.optString("classId")]?.optString("attendanceFollowUp")){"awaiting_approval"->0;"not_started"->1;else->2}
                        val filtered=monitorVisibleClasses(rooms,language,browse.query)
                        val visible=if(browse.followUpFirst)filtered.sortedBy(::rank)else filtered
                        if(currentClasses&&oversight.current&&oversightData!=null){
                            val proof=rooms.mapNotNull{room->followUpByClass[room.optString("classId")]?.takeIf{it.optString("yearId")==room.optString("yearId")}}
                            val known=proof.filter{it.optString("attendanceFollowUp") in setOf("approved","awaiting_approval","not_started","calendar_closed","future")}
                            val pending=known.count{it.optString("attendanceFollowUp")=="awaiting_approval"}
                            val missing=known.count{it.optString("attendanceFollowUp")=="not_started"}
                            val unknown=(rooms.size-known.size).coerceAtLeast(0)
                            val digits=NumberFormat.getIntegerInstance(locale)
                            PolishGroup{
                                Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                                    Text(fm("Anwesenheitslisten dieses Schuljahres","متابعة كشوف هذه السنة")+" · "+isolate(formatSchoolDate(oversightData.getString("date"),locale)),style=MaterialTheme.typography.titleMedium)
                                    Text(fm("Freigabe ausstehend","بانتظار الاعتماد")+": "+digits.format(pending)+" · "+fm("Nicht geöffnete Listen","كشوف لم تُفتح")+": "+digits.format(missing),style=MaterialTheme.typography.bodyMedium)
                                    if(unknown>0)Text(fm("Klassen ohne bestätigten Status","فصول غير مؤكدة الحالة")+": "+digits.format(unknown),style=MaterialTheme.typography.bodySmall)
                                }
                            }
                        }

                        if(visible.isEmpty())AsyncSurface<Unit>(AsyncState.Empty(filtered=rooms.isNotEmpty()&&browse.query.isNotBlank())){}
                        val target=browse.returnClass
                        if(target!=null&&currentClasses&&visible.none{it.optString("classId")==target}){
                            LaunchedEffect(target,windowFocused){if(windowFocused){withFrameNanos{};if(rootFocus.requestFocus())browse.returnClass=null}}
                        }
                        visible.forEach{room->
                            val id=room.getString("classId")
                            key(id){
                                val restoreClassFocus=remember{FocusRequester()}
                                PolishGroup{
                                    val daily=followUpByClass[id]?.takeIf{it.optString("yearId")==room.optString("yearId")}
                                    val status=daily?.optString("attendanceFollowUp")
                                    val lessonSchedule=daily?.text("lessonSchedule")
                                    val rawLessonCount=daily?.opt("lessonCount") as? Number
                                    val lessonCount=rawLessonCount?.toDouble()?.takeIf{it>=0&&it<=Int.MAX_VALUE&&it==it.toInt().toDouble()}?.toInt()
                                    val lessonLabel=when{
                                        lessonSchedule=="scheduled"&&lessonCount!=null&&lessonCount>0->fm("Unterrichtsstunden laut Stundenplan","الحصص في الجدول اليوم")+": "+NumberFormat.getIntegerInstance(locale).format(lessonCount)
                                        lessonSchedule=="none_scheduled"&&lessonCount==0->fm("Keine Stunde im Stundenplan für diesen Tag; Anwesenheit separat prüfen.","لا توجد حصص مجدولة في جدول اليوم؛ راجع حالة الحضور بشكل مستقل.")
                                        lessonSchedule=="calendar_closed"&&lessonCount==null->fm("Laut Kalender unterrichtsfrei.","لا يوجد تدريس وفق التقويم.")
                                        else->fm("Stundenplanstatus nicht zur Prüfung verfügbar.","حالة جدول الحصص غير متاحة للتحقق.")
                                    }
                                    Column(Modifier.fillMaxWidth().heightIn(min=88.dp).focusRequester(restoreClassFocus)
                                        .clickable(enabled=currentClasses,role=Role.Button,onClick={
                                            if(currentClasses){browse.offset=classListScroll.value;browse.ready=false;browse.returnClass=id;reviewClass=null;classroom=id;student=null}
                                        }).padding(16.dp),verticalArrangement=Arrangement.spacedBy(6.dp)){
                                        Text(classLabel(room,language),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
                                        Text(stringResource(R.string.monitor_student_count,room.getInt("studentCount")),style=MaterialTheme.typography.bodyMedium)
                                        val assignedTeacher=room.text("teacherName")
                                        val datedTeacher=daily?.text("teacherName")
                                        val differentTeacher=daily!=null&&oversight.current&&datedTeacher!=assignedTeacher
                                        Text((if(differentTeacher)fm("Zugeordnete Lehrkraft","المدرس المكلّف")else stringResource(R.string.monitor_teacher))+": "+(assignedTeacher?.let(::isolate)
                                            ?:stringResource(R.string.monitor_no_teacher)),style=MaterialTheme.typography.bodyMedium)
                                        room.text("lastAttendanceDate")?.let{date->
                                            Text(stringResource(R.string.monitor_last_attendance)+": "+isolate(formatSchoolDate(date,locale)),
                                                style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                                        }
                                        val statusLabel=when(status){
                                            "approved"->fm("Bestätigt","معتمد")
                                            "awaiting_approval"->fm("Freigabe ausstehend (1 Liste)","بانتظار الاعتماد (كشف واحد)")
                                            "not_started"->fm("Liste nicht geöffnet","لم يُفتح الكشف")
                                            "calendar_closed"->fm("Kein Unterrichtstag laut Kalender","اليوم مغلق وفق التقويم")
                                            "future"->fm("Zukünftiger Termin","موعد مستقبلي")
                                            "not_available"->fm("Nicht zur Prüfung verfügbar","غير متاح للتحقق")
                                            else->null
                                        }
                                        if(statusLabel!=null&&oversightData!=null)Text(isolate(formatSchoolDate(oversightData.getString("date"),locale))+" · "+statusLabel,style=MaterialTheme.typography.bodyMedium)
                                        if(differentTeacher)Text(fm("Lehrkraft am Tag","المدرس في اليوم")+": "+(datedTeacher?.let(::isolate)?:stringResource(R.string.monitor_no_teacher)),style=MaterialTheme.typography.bodySmall)
                                        monitorOfficialUnmarkedCount(daily)?.let{count->Text(fm("Nicht erfasst (bestätigte Liste)","غير مسجل في الكشف المعتمد")+": "+NumberFormat.getIntegerInstance(locale).format(count),style=MaterialTheme.typography.bodySmall)}

                                        if(daily!=null&&oversight.current&&oversightData!=null)Text((if(statusLabel==null)isolate(formatSchoolDate(oversightData.getString("date"),locale))+" · " else "")+lessonLabel,style=MaterialTheme.typography.bodySmall)
                                    }
                                    if((status=="awaiting_approval"||status=="not_started")&&oversightData!=null)TextButton(enabled=currentClasses&&oversight.current,onClick={
                                        browse.date=oversightData.getString("date");browse.offset=classListScroll.value;browse.ready=false;browse.returnClass=id;reviewClass=id;classroom=id;student=null
                                    }){Text(fm("Anwesenheit prüfen (Lesemodus)","راجع الحضور الرسمي"))}
                                }
                                LaunchedEffect(target,currentClasses,windowFocused){
                                    if(target==id&&currentClasses&&windowFocused&&classScope==savedScope){
                                        withFrameNanos{};classListScroll.scrollTo(browse.offset)
                                        if(restoreClassFocus.requestFocus())browse.returnClass=null
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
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
        else if(section in listOf(MonitorSection.Exams,MonitorSection.Homework,MonitorSection.Activities)&&!pupil)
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
