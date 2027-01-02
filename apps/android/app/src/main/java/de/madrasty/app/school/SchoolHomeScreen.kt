package de.madrasty.app.school

import android.net.Uri
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.semantics
import de.madrasty.app.ui.PolishDateField
import de.madrasty.app.ui.PolishDetailHeader
import de.madrasty.app.ui.SchoolButton
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.launch
import de.madrasty.app.identity.HttpFailure
import java.util.UUID
import de.madrasty.app.ui.SkeletonShape
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.clickable
import androidx.compose.foundation.background
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.ui.Alignment
import androidx.compose.ui.res.painterResource
import androidx.compose.material3.Icon
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import java.time.YearMonth
import java.util.Currency
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import de.madrasty.app.R
import de.madrasty.app.api.WirePage
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.ProfileGreeting
import de.madrasty.app.finance.financeObject
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.GuardianRoleHero
import de.madrasty.app.ui.GuardianChildPicker
import de.madrasty.app.ui.ScopeOption
import de.madrasty.app.ui.isolate
import de.madrasty.app.ui.formatMoney
import org.json.JSONArray
import org.json.JSONObject
import java.text.NumberFormat
import java.time.Instant
import java.time.ZoneId
import java.util.Locale

data class WorkQueueSelection(val key: String,val asOf: String)

sealed interface SchoolWorkTarget {
    data class BouncedInvite(val id:String):SchoolWorkTarget
    data class AttendanceSheet(val classId:String,val date:String):SchoolWorkTarget
    data class EnrollmentStop(val id:String):SchoolWorkTarget
    data class ReceiptMatch(val id:String):SchoolWorkTarget
    data class GuardianLink(val guardianId: String,val linkId: String) : SchoolWorkTarget
    data class FamilyImport(val jobId: String) : SchoolWorkTarget
    data class ClassAssignment(val classId: String,val yearId: String) : SchoolWorkTarget
}

private val queueLabels = mapOf(
    "guardian_links" to R.string.queue_guardian_links,"family_imports" to R.string.queue_family_imports,
    "class_assignments" to R.string.queue_class_assignments,"bounced_invites" to R.string.queue_bounced_invites,
    "unapproved_attendance" to R.string.queue_unapproved_attendance,"noncontinuation_requests" to R.string.queue_noncontinuation,
    "settlement_review" to R.string.queue_settlements,
)

@Composable
fun SchoolHomeScreen(
    model: IdentityViewModel,
    persona: Persona,
    workDate: String,
    changeWorkDate: (String) -> Unit,
    openQueue: (WorkQueueSelection) -> Unit,
    openTasks: () -> Unit,
    openFinance: () -> Unit,
    openAttendanceReview: (String) -> Unit,
    openOwnProfile: () -> Unit,
    openNewsItem: (String) -> Unit,
    openEventItem: (String) -> Unit,
    createEvent: () -> Unit,
    openDirectory: () -> Unit,
    openSetup: () -> Unit,
    addGuardian: () -> Unit,
    openEvents: () -> Unit,
    openNews: () -> Unit,
    openIssue: () -> Unit,
    openAnnouncement: () -> Unit,
    child: String?,
    pickChild: (String) -> Unit,
    openAttendance: (String, String?) -> Unit,
    openLessonAttendance:((String,String)->Unit)?=null,
    openSchedule: (String?) -> Unit,
    openMore: () -> Unit,
    openUpdates: () -> Unit = openNews,
    openGuardianUpdates: (String) -> Unit = {openUpdates()},
    openPayment:(()->Unit)?=null,
    openNotificationPreferences: () -> Unit = {},
    openStudents:(()->Unit)?=null,
    pullRefreshVersion: Int = 0,
    onRefreshSettled: () -> Unit = {},
    restoreTasksFocus:Boolean=false,onTasksFocusRestored:()->Unit={},
    openSingleAttendance:((SchoolWorkTarget.AttendanceSheet)->Unit)?=null,
    singleAttendanceRoutingReady:Boolean=true,retrySingleAttendanceRouting:(()->Unit)?=null,
    openTeachingFollowUp:((NativeHomeTeachingContext)->Unit)?=null,
    openTeacherGrading:(()->Unit)?=null,
    openStopNotices:(()->Unit)?=null,
    openTeacherUnterricht:(()->Unit)?=null,
    openAdminClasses:(()->Unit)?=null,
    openAdminTeachers:(()->Unit)?=null,
    openAdminFinance:(()->Unit)?=null,
    openAdminOutstanding:((String)->Unit)?=null,
    openAdminSchedule:((String)->Unit)?=null,
    openAdminAttendance:((String)->Unit)?=null,
) {
    val locales = LocalConfiguration.current.locales
    val language = locales[0].language
    val refresh = foregroundVersion() + pullRefreshVersion
    val actor=model.session?.actor
    var greetingSettled by remember(actor,refresh){mutableStateOf(false)}
    var dashboardSettled by remember(actor,refresh){mutableStateOf(false)}
    val trackedDashboard=persona==Persona.Admin||persona==Persona.Teacher||persona==Persona.Guardian
    if(trackedDashboard)LaunchedEffect(pullRefreshVersion,greetingSettled,dashboardSettled){
        if(pullRefreshVersion>0&&greetingSettled&&dashboardSettled)onRefreshSettled()
    }
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(if(persona==Persona.Teacher)24.dp else 16.dp)) {
        ProfileGreeting(model,refresh,if(trackedDashboard)({greetingSettled=true})else onRefreshSettled)
        if(persona!=Persona.Admin)de.madrasty.app.comms.NotificationOnboarding(model,openNotificationPreferences)
        when (persona) {
            Persona.Admin -> AdminHome(model,workDate,openQueue,openDirectory,openSetup,openUpdates,language,refresh,openTasks,
                restoreTasksFocus,onTasksFocusRestored,{dashboardSettled=true},openSingleAttendance,singleAttendanceRoutingReady,retrySingleAttendanceRouting,
                openStudents,openNotificationPreferences,openStopNotices,openAdminClasses,openAdminTeachers,openAdminFinance,openAdminOutstanding,openAdminSchedule,openAdminAttendance)
            Persona.Teacher -> TeacherHome(model,openLessonAttendance,openSchedule,openUpdates,language,refresh,{dashboardSettled=true},openTeachingFollowUp,openTeacherGrading,openTeacherUnterricht)
            Persona.Guardian -> GuardianHome(model,child,pickChild,openSchedule,language,refresh,openGuardianUpdates,{dashboardSettled=true})
        }
        if(persona==Persona.Teacher)HomeGuide(model)
    }
}

private fun validateAdminHomeOverview(summary:JSONObject){
    if(summary.optBoolean("setupRequired"))return
    ZoneId.of(summary.getString("timezone"))
    val overview=summary.optJSONObject("overview")?:return
    fun nonNegative(source:JSONObject,key:String):Long{
        val value=source.get(key)
        check(value is Int&&value>=0||value is Long&&value>=0L)
        return (value as Number).toLong()
    }
    listOf("students","classes","teachers").filter{!overview.isNull(it)}.forEach{nonNegative(overview,it)}
    val legacy=overview.optJSONObject("attendance")
    val lesson=overview.optJSONObject("lessonAttendance")
    check(legacy==null||lesson==null)
    legacy?.let{stats->
        check(timetableDate(stats.getString("date")))
        listOf("present","late","absent","approvedClasses","expectedClasses").forEach{nonNegative(stats,it)}
        check(stats.getLong("approvedClasses")<=stats.getLong("expectedClasses"))
    }
    lesson?.let{stats->
        check(timetableDate(stats.getString("date")))
        listOf("present","late","absent","approvedLessons","expectedLessons","pendingApprovals").forEach{nonNegative(stats,it)}
        check(Math.addExact(stats.getLong("approvedLessons"),stats.getLong("pendingApprovals"))<=stats.getLong("expectedLessons"))
    }
    overview.optJSONObject("schoolDays")?.let{days->
        listOf("last","next").filter{!days.isNull(it)}.forEach{check(timetableDate(days.getString(it)))}
        if(!days.isNull("nextSlotCount")){check(!days.isNull("next"));nonNegative(days,"nextSlotCount")}
    }
    overview.optJSONObject("finance")?.let{finance->
        YearMonth.parse(finance.getString("month"))
        Currency.getInstance(finance.getString("currency"))
        val cash=finance.get("cash").let{check(it is Int||it is Long);(it as Number).toLong()}
        val bank=finance.get("bank").let{check(it is Int||it is Long);(it as Number).toLong()}
        Math.addExact(cash,bank)
        if(!finance.isNull("outstanding"))nonNegative(finance,"outstanding")
    }
    overview.optJSONObject("upcomingPause")?.let{pause->
        check(YearMonth.parse(pause.getString("month"))==YearMonth.from(LocalDate.parse(summary.getString("today"))).plusMonths(1))
        nonNegative(pause,"count")
    }
}

internal data class NativeUpcomingPause(val month:YearMonth,val count:Long)
internal fun parseNativeUpcomingPause(schoolMonth:String,count:Any?):NativeUpcomingPause? {
    if(count !is Int&&count !is Long)return null
    val number=(count as Number).toLong()
    if(number<0||!Regex("[0-9]{4}-[0-9]{2}").matches(schoolMonth))return null
    val month=runCatching{YearMonth.parse(schoolMonth)}.getOrNull()?.takeIf{it.year>0}?.plusMonths(1)?.takeIf{it.year<=9999}?:return null
    return NativeUpcomingPause(month,number)
}

private data class AdminHomeMetric(val key:String,val label:Int,val icon:Int,val value:String,val supporting:String?=null,val caption:String?=null,val open:()->Unit)

@Composable
private fun AdminHome(
    model: IdentityViewModel,workDate:String,openQueue:(WorkQueueSelection)->Unit,directory:()->Unit,setup:()->Unit,
    news:()->Unit,language:String,refresh:Int,tasks:()->Unit,
    restoreTasksFocus:Boolean,onTasksFocusRestored:()->Unit,onDashboardSettled:()->Unit,
    openSingleAttendance:((SchoolWorkTarget.AttendanceSheet)->Unit)?,singleAttendanceRoutingReady:Boolean,retrySingleAttendanceRouting:(()->Unit)?,
    openStudents:(()->Unit)?,openNotificationPreferences:()->Unit,openStopNotices:(()->Unit)?,
    openClasses:(()->Unit)?,openTeachers:(()->Unit)?,openFinance:(()->Unit)?,openOutstanding:((String)->Unit)?,
    openSchedule:((String)->Unit)?,openAttendance:((String)->Unit)?,
) {
    val homeTaskFocus=remember{FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val actor=model.session?.actor
    val request=workDate.takeIf(::timetableDate).orEmpty()
    var reload by remember{mutableIntStateOf(0)}
    val revision=refresh+reload+model.attendanceNetworkRevision
    val path="/school/work-queues".plus(if(request.isEmpty())"" else "?asOf=${Uri.encode(request)}")
        .takeIf{actor?.persona==Persona.Admin}
    val read=timetablePickerRead(model,path,revision,expectedPersona=Persona.Admin){route->
        model.timetableObject(route).also{validateNativeTaskProjection(it,request);validateAdminHomeOverview(it)}
    }
    val known=(read.value as? AsyncState.WithContent)?.content
    val todayScope=known?.takeUnless{it.optBoolean("setupRequired")}?.getString("today")
    val feed=timetablePickerRead(model,
        "/comms/feed?limit=2&locale=${if(language=="de")"de" else "ar"}&filter=all".takeIf{todayScope!=null},revision){route->
        guardianHomeUpdateRows(model.records(route))
    }
    val pausePath="/enrollment-stops/options".takeIf{openStopNotices!=null&&actor?.persona==Persona.Admin}
    var pauseTick by remember(actor){mutableIntStateOf(0)}
    LaunchedEffect(pausePath,windowFocused){if(pausePath!=null&&windowFocused)while(true){delay(30_000);pauseTick++}}
    val pauseRead=timetablePickerRead(model,pausePath,revision+pauseTick,expectedPersona=Persona.Admin){route->
        val options=model.financeObject(route)
        if(!options.getBoolean("mayDecide"))throw HttpFailure(403,null)
        parseNativeUpcomingPause(options.getString("schoolMonth"),options.opt("upcomingPauseCount"))
    }
    val pause=(pauseRead.value as? AsyncState.Ready)?.content
    val ready=read.current&&actor?.persona==Persona.Admin
    val pauseReady=pauseRead.current&&pause!=null&&openStopNotices!=null&&actor?.persona==Persona.Admin
    val allowed by rememberUpdatedState(ready)
    val attendanceRouteReady by rememberUpdatedState(singleAttendanceRoutingReady)
    val attendanceOpener by rememberUpdatedState(openSingleAttendance)
    fun ifCurrent(action:()->Unit){if(allowed&&model.session?.actor==actor)action()}
    fun finished(result:PickerResult<*>)=result.settled
    val summarySettled=path==null||finished(read)
    val feedSettled=todayScope==null||finished(feed)
    val pauseSettled=pausePath==null||finished(pauseRead)
    LaunchedEffect(revision,summarySettled,feedSettled,pauseSettled){
        if(summarySettled&&feedSettled&&pauseSettled)onDashboardSettled()
    }
    AsyncSurface(if(path==null)AsyncState.Forbidden() else read.value,SkeletonShape.Home){summary->
        if(summary.optBoolean("setupRequired")){
            val mayConfigure=summary.optBoolean("mayConfigure")
            DashboardPanel{
                Text(stringResource(R.string.school_setup_required),style=MaterialTheme.typography.titleMedium)
                SchoolButton(stringResource(if(mayConfigure)R.string.school_calendar else R.string.directory_title),{ifCurrent{if(mayConfigure)setup()else directory()}},enabled=ready)
            }
            de.madrasty.app.comms.NotificationOnboarding(model,openNotificationPreferences)
            return@AsyncSurface
        }
        val today=summary.getString("today")
        val asOf=summary.getString("asOf")
        val overview=summary.optJSONObject("overview")
        val locale=Locale.forLanguageTag(language)
        val numbers=NumberFormat.getIntegerInstance(locale)
        val dateFormatter=DateTimeFormatter.ofLocalizedDate(FormatStyle.LONG).withLocale(locale)
        fun date(value:String)=LocalDate.parse(value).format(dateFormatter)
        val unavailableText=stringResource(R.string.admin_home_unavailable)
        val schoolDays=overview?.optJSONObject("schoolDays")
        val legacy=overview?.optJSONObject("attendance")
        val lesson=overview?.optJSONObject("lessonAttendance")
        val finance=overview?.optJSONObject("finance")
        val currency=finance?.getString("currency")
        val outstanding=finance?.takeUnless{it.isNull("outstanding")}?.getLong("outstanding")
        val collected=finance?.let{Math.addExact(it.getLong("cash"),it.getLong("bank"))}
        val financeMonth=finance?.getString("month")
        Text(isolate(date(today)),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
        val metrics=buildList<AdminHomeMetric>{
            fun metric(key:String,label:Int,icon:Int,action:(()->Unit)?){
                if(action!=null) add(AdminHomeMetric(key,label,icon,overview?.takeUnless{it.isNull(key)}?.getLong(key)?.let(numbers::format)?:unavailableText,open=action))
            }
            metric("students",R.string.nav_students,R.drawable.ic_people,openStudents)
            metric("classes",R.string.admin_start_classes,R.drawable.ic_home,openClasses)
            metric("teachers",R.string.admin_start_teachers,R.drawable.ic_profile,openTeachers)
            if(openFinance!=null) add(AdminHomeMetric("finance",R.string.admin_start_finance,R.drawable.ic_more,
                if(currency!=null&&collected!=null)formatMoney(collected,currency,locale)else unavailableText,
                supporting=if(currency!=null&&outstanding!=null)stringResource(R.string.admin_home_outstanding_value,formatMoney(outstanding,currency,locale))else stringResource(R.string.admin_home_outstanding_unknown),
                caption=financeMonth?.let{stringResource(R.string.admin_home_collected_month,YearMonth.parse(it).format(DateTimeFormatter.ofPattern("LLLL yyyy",locale)))},open=openFinance))
        }
        if(metrics.isNotEmpty()){
            Text(stringResource(R.string.admin_start_overview),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
            AdminDashboardGrid(metrics.size,128.dp){cell->
                metrics.forEach{metric->AdminHomeMetricCard(metric,cell,ready){ifCurrent(metric.open)}}
            }
        }
        if(openSchedule!=null&&overview?.optBoolean("maySchedule",true)!=false){
            val next=schoolDays?.takeUnless{it.isNull("next")}?.getString("next")
            val count=schoolDays?.takeUnless{it.isNull("nextSlotCount")}?.getLong("nextSlotCount")
            Text(stringResource(R.string.admin_start_next),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
            DashboardPanel{
                Text(when{schoolDays==null->unavailableText;next==null->stringResource(R.string.admin_start_no_next);else->isolate(date(next))},style=MaterialTheme.typography.titleMedium)
                if(next!=null)Text(if(count==null)stringResource(R.string.admin_home_slots_unknown)else stringResource(R.string.admin_home_slot_count,numbers.format(count)),style=MaterialTheme.typography.bodyMedium)
                // The exact school day, not the device date, anchors the existing timetable route.
                FilledTonalButton(onClick={ifCurrent{openSchedule(next?:today)}},enabled=ready,modifier=Modifier.heightIn(min=48.dp)){
                    Text(stringResource(R.string.timetable_title))
                }
            }
        }
        val queues=summary.getJSONArray("queues").tableRows().filter{it.getString("key") in queueLabels&&it.getString("key")!="family_imports"&&it.getString("key")!="noncontinuation_requests"}
        val positive=queues.filter{it.optString("state")=="ready"&&it.getInt("count")>0}
        val pendingLessons=lesson?.takeIf{openAttendance!=null}?.getLong("pendingApprovals")?:0L
        val total=Math.addExact(positive.sumOf{it.getInt("count").toLong()},pendingLessons)
        val feePositive=outstanding!=null&&outstanding>0&&currency!=null&&financeMonth!=null&&openOutstanding!=null
        val unavailable=queues.any{it.optString("state")=="unavailable"}||
            (openAttendance!=null&&overview?.optBoolean("mayMonitor",true)!=false&&(schoolDays==null||(!schoolDays.isNull("last")&&legacy==null&&lesson==null)))||
            (openOutstanding!=null&&outstanding==null)
        val expectingTasks=queues.isNotEmpty()||lesson!=null||openOutstanding!=null
        fun openHomeQueue(row:JSONObject){ifCurrent{
            val target=singleAttendanceTarget(row,asOf)
            if(target==null||attendanceRouteReady){
                val opener=attendanceOpener
                if(target!=null&&opener!=null)opener(target) else openQueue(WorkQueueSelection(row.getString("key"),asOf))
            }
        }}
        val awaitingAttendanceAccess=!singleAttendanceRoutingReady&&positive.any{singleAttendanceTarget(it,asOf)!=null}
        val showTasksButton=positive.isNotEmpty()||queues.any{it.optString("state")=="unavailable"}
        val taskSummaryFocus=if(showTasksButton)Modifier else Modifier.focusRequester(homeTaskFocus).focusable()
        Text(stringResource(R.string.admin_home_open_tasks),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
        DashboardPanel{
            if(asOf!=today)Text(isolate(date(asOf)),style=MaterialTheme.typography.bodySmall)
            if(total>0||feePositive||unavailable||expectingTasks){
                val headline=when{total>0->stringResource(R.string.admin_start_task_count,numbers.format(total));feePositive->stringResource(R.string.admin_home_outstanding);unavailable->unavailableText;ready->stringResource(R.string.admin_start_done);else->stringResource(R.string.loading)}
                Text(headline,taskSummaryFocus.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.titleMedium)
                positive.forEach{row->
                    val target=singleAttendanceTarget(row,asOf)
                    PolishRow(title=stringResource(queueLabels.getValue(row.getString("key"))),subtitle=numbers.format(row.getLong("count")),
                        enabled=ready&&(target==null||singleAttendanceRoutingReady),onClick={openHomeQueue(row)})
                }
                if(lesson!=null&&pendingLessons>0&&openAttendance!=null){
                    val day=lesson.getString("date")
                    PolishRow(title=stringResource(R.string.admin_home_pending_lessons),subtitle=numbers.format(pendingLessons)+" · "+date(day),enabled=ready,onClick={ifCurrent{openAttendance(day)}})
                }
                if(feePositive&&currency!=null&&outstanding!=null&&financeMonth!=null&&openOutstanding!=null){
                    PolishRow(title=stringResource(R.string.admin_home_outstanding),subtitle=formatMoney(outstanding,currency,locale),enabled=ready,onClick={ifCurrent{openOutstanding(financeMonth)}})
                }
                if(unavailable&&total>0||unavailable&&feePositive)Text(unavailableText,style=MaterialTheme.typography.bodySmall)
                if(unavailable&&ready)SchoolButton(stringResource(R.string.retry),{reload++})
            }else Text(unavailableText,taskSummaryFocus,style=MaterialTheme.typography.bodyMedium)
            if(showTasksButton){
                FilledTonalButton(onClick={ifCurrent(tasks)},enabled=ready&&!awaitingAttendanceAccess,modifier=Modifier.focusRequester(homeTaskFocus).heightIn(min=48.dp)){
                    Text(stringResource(R.string.queue_open))
                }
            }
        }
        if(awaitingAttendanceAccess){
            Text(stringResource(if(retrySingleAttendanceRouting==null)R.string.loading else R.string.queue_unavailable),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            retrySingleAttendanceRouting?.let{retry->SchoolButton(stringResource(R.string.retry),retry)}
        }
        LaunchedEffect(restoreTasksFocus,windowFocused,ready){if(restoreTasksFocus&&windowFocused&&ready){withFrameNanos{};if(homeTaskFocus.requestFocus())onTasksFocusRestored()}}
        // Next-month pause is informational, never part of approval totals.
        if(openStopNotices!=null&&pausePath!=null&&pauseRead.value !is AsyncState.Forbidden){
            val projected=overview?.optJSONObject("upcomingPause")?.takeIf{ready}?.let{NativeUpcomingPause(YearMonth.parse(it.getString("month")),it.getLong("count"))}
            val currentPause=pause.takeIf{pauseReady}?:projected.takeIf{!pauseRead.settled}
            if(currentPause!=null){
                PolishGroup{
                    PolishRow(title=stringResource(R.string.stop_upcoming_month,currentPause.month.format(DateTimeFormatter.ofPattern("LLLL yyyy",locale))),
                        leading={Icon(painterResource(R.drawable.ic_calendar),null,Modifier.size(24.dp))},
                        trailing={Text(isolate(numbers.format(currentPause.count)),style=MaterialTheme.typography.titleLarge.copy(fontFeatureSettings="tnum"),modifier=Modifier.semantics{liveRegion=LiveRegionMode.Polite})},
                        enabled=ready&&(pauseReady||projected!=null),onClick={ifCurrent{openStopNotices()}})
                }
            }else if(pauseRead.settled)Text(stringResource(R.string.stop_count_unavailable),style=MaterialTheme.typography.bodySmall)
        }
        if(openAttendance!=null&&overview?.optBoolean("mayMonitor",true)!=false){
            val stats=lesson?:legacy
            Text(stringResource(R.string.admin_home_attendance),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
            DashboardPanel{
                if(stats==null)Text(if(schoolDays!=null&&schoolDays.isNull("last"))stringResource(R.string.admin_start_no_attendance)else unavailableText)
                else{
                    val day=stats.getString("date")
                    Text(isolate(date(day)),style=MaterialTheme.typography.bodyMedium)
                    val approved=stats.getLong(if(lesson!=null)"approvedLessons" else "approvedClasses")
                    val expected=stats.getLong(if(lesson!=null)"expectedLessons" else "expectedClasses")
                    Text(stringResource(if(lesson!=null)R.string.admin_home_lesson_coverage else R.string.admin_start_coverage,numbers.format(approved),numbers.format(expected)),style=MaterialTheme.typography.titleLarge)
                    if(approved>0){
                        if(lesson!=null)Text(stringResource(R.string.admin_home_lesson_marks),color=MaterialTheme.colorScheme.onSurfaceVariant,style=MaterialTheme.typography.bodySmall)
                        DashboardValue(R.string.admin_start_present,numbers.format(stats.getLong("present")))
                        DashboardValue(R.string.admin_start_late,numbers.format(stats.getLong("late")))
                        DashboardValue(R.string.admin_start_absent,numbers.format(stats.getLong("absent")))
                    }else Text(stringResource(R.string.admin_start_no_attendance),style=MaterialTheme.typography.bodyMedium)
                    FilledTonalButton(onClick={ifCurrent{openAttendance(day)}},enabled=ready,modifier=Modifier.heightIn(min=48.dp)){
                        Text(stringResource(R.string.admin_start_open_attendance))
                    }
                }
            }
        }
        de.madrasty.app.comms.NotificationOnboarding(model,openNotificationPreferences)
        AdminHomeUpdates(language,summary.getString("timezone"),{ifCurrent(news)},feed.value,!(feed.current&&ready))
    }
}

@Composable
private fun AdminHomeMetricCard(metric:AdminHomeMetric,cell:androidx.compose.ui.unit.Dp,enabled:Boolean,onClick:()->Unit){
    val colors=MaterialTheme.colorScheme
    val accent=when(metric.key){"finance"->colors.tertiaryContainer;"classes"->colors.secondaryContainer;else->colors.primaryContainer}
    val ink=when(metric.key){"finance"->colors.onTertiaryContainer;"classes"->colors.onSecondaryContainer;else->colors.onPrimaryContainer}
    Card(Modifier.width(cell).heightIn(min=148.dp).testTag("admin-home-metric-"+metric.key).clickable(enabled=enabled,role=Role.Button,onClick=onClick),
        shape=RoundedCornerShape(16.dp),colors=CardDefaults.cardColors(containerColor=colors.surface)){
        Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){
                Box(Modifier.size(32.dp).background(accent,RoundedCornerShape(10.dp)),contentAlignment=Alignment.Center){Icon(painterResource(metric.icon),null,tint=ink,modifier=Modifier.size(18.dp))}
                Icon(painterResource(R.drawable.ic_chevron_end),null,tint=colors.onSurfaceVariant,modifier=Modifier.size(16.dp))
            }
            Text(stringResource(metric.label),style=MaterialTheme.typography.labelLarge,color=colors.onSurfaceVariant)
            metric.caption?.let{Text(isolate(it),style=MaterialTheme.typography.bodySmall,color=colors.onSurfaceVariant)}
            Text(isolate(metric.value),style=MaterialTheme.typography.titleLarge.copy(fontFeatureSettings="tnum"))
            metric.supporting?.let{Text(isolate(it),style=MaterialTheme.typography.bodySmall,color=colors.onSurfaceVariant)}
        }
    }
}

@Composable
private fun AdminHomeUpdates(language:String,timezone:String,open:()->Unit,records:AsyncState<List<JSONObject>>,readOnly:Boolean){
    val locale=Locale.forLanguageTag(language)
    val formatter=DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(locale).withZone(ZoneId.of(timezone))
    Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(8.dp)){
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){
            Text(stringResource(R.string.admin_start_news),Modifier.weight(1f).semantics{heading()},style=MaterialTheme.typography.titleMedium)
            FilledTonalButton(onClick=open,enabled=!readOnly,modifier=Modifier.heightIn(min=48.dp)){Text(fm("Alle ansehen","عرض الكل"))}
        }
        AsyncSurface(records,SkeletonShape.Card){rows->
            if(rows.isEmpty())Text(fm("Keine aktuellen Einträge.","لا توجد مستجدات حاليًا."),style=MaterialTheme.typography.bodySmall)
            else rows.forEach{item->PolishGroup{
                Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                    Text(isolate(item.getString("title")),style=MaterialTheme.typography.titleMedium)
                    Text(isolate(formatter.format(Instant.parse(item.getString("publishedAt")))),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(isolate(item.getString("body")),style=MaterialTheme.typography.bodyMedium)
                }
            }}
        }
    }
}

@Composable
private fun AdminDashboardGrid(count:Int,minimum:androidx.compose.ui.unit.Dp,content:@Composable (androidx.compose.ui.unit.Dp)->Unit){
    val scale=LocalDensity.current.fontScale.coerceAtLeast(1f)
    BoxWithConstraints(Modifier.fillMaxWidth()){
        val columns=((maxWidth+8.dp)/(minimum*scale+8.dp)).toInt().coerceIn(1,count)
        val cell=(maxWidth-8.dp*(columns-1))/columns
        FlowRow(Modifier.fillMaxWidth(),maxItemsInEachRow=columns,horizontalArrangement=Arrangement.spacedBy(8.dp),
            verticalArrangement=Arrangement.spacedBy(8.dp)){content(cell)}
    }
}

@Composable
private fun DashboardPanel(content:@Composable androidx.compose.foundation.layout.ColumnScope.()->Unit){
    Card(Modifier.fillMaxWidth(),shape=RoundedCornerShape(18.dp),colors=CardDefaults.cardColors(containerColor=MaterialTheme.colorScheme.surface)){
        Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp),content=content)
    }
}
@Composable
private fun DashboardValue(label:Int,value:String){
    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(12.dp)){
        Text(stringResource(label),Modifier.weight(1f),style=MaterialTheme.typography.bodyMedium)
        Text(isolate(value),Modifier.weight(1f,fill=false),style=MaterialTheme.typography.titleMedium.copy(fontFeatureSettings="tnum"))
    }
}

internal class AdminTasksBrowse{
    var selected by mutableStateOf("")
    var showZero by mutableStateOf(false)
    var offset by mutableIntStateOf(0)
    var confirmedDay by mutableStateOf<String?>(null)
    var returnQueue by mutableStateOf<WorkQueueSelection?>(null)
    var ready by mutableStateOf(false)
    fun clear(){
        selected="";showZero=false;clearPosition()
    }
    fun clearPosition(){confirmedDay=null;offset=0;returnQueue=null;ready=false}
}

internal fun singleAttendanceTarget(row:JSONObject,asOf:String):SchoolWorkTarget.AttendanceSheet?=runCatching{
    if(row.getString("key")!="unapproved_attendance"||row.getString("state")!="ready"||row.getInt("count")!=1||
        row.getJSONObject("filters").getString("asOf")!=asOf||!timetableDate(asOf))return@runCatching null
    val target=row.optJSONObject("singleAttendance")?:return@runCatching null
    val date=target.getString("date")
    check(target.getString("kind")=="attendance_sheet"&&timetableDate(date)&&date<=asOf)
    SchoolWorkTarget.AttendanceSheet(canonicalWorkId(target.getString("classId")),date)
}.getOrNull()

internal fun validateNativeTaskProjection(summary:JSONObject,request:String){
    val rows=summary.getJSONArray("queues").tableRows()
    if(summary.optBoolean("setupRequired")){check(rows.isEmpty());return}
    val asOf=summary.getString("asOf")
    val today=summary.getString("today")
    check(timetableDate(asOf)&&timetableDate(today))
    check(!(request.isEmpty()&&asOf!=today)&&!(request.isNotEmpty()&&asOf!=request))
    val seen=mutableSetOf<String>()
    rows.forEach{row->
        val key=row.getString("key")
        check(key in queueLabels&&seen.add(key))
        check(row.getJSONObject("filters").getString("asOf")==asOf&&row.getString("route")=="/school/home/queues/$key")
        when(row.getString("state")){
            "ready"->{val value=row.get("count");if(value !is Int||value<0)error("invalid confirmed task count")}
            "unavailable"->check(!row.has("count")||row.isNull("count"))
            else->error("invalid task state")
        }
    }
}

@Composable
internal fun AdminTasksScreen(model:IdentityViewModel,browse:AdminTasksBrowse,open:(WorkQueueSelection)->Unit,close:()->Unit,
    openSingleAttendance:((SchoolWorkTarget.AttendanceSheet)->Unit)?=null,
    singleAttendanceRoutingReady:Boolean=true,retrySingleAttendanceRouting:(()->Unit)?=null){
    val attendanceRouteReady by rememberUpdatedState(singleAttendanceRoutingReady)
    val attendanceOpener by rememberUpdatedState(openSingleAttendance)
    val actor=model.session?.actor
    val locale=LocalConfiguration.current.locales[0]
    var reload by remember{mutableIntStateOf(0)}
    val revision=foregroundVersion()+reload+model.attendanceNetworkRevision
    val requested=browse.selected
    var draft by remember(requested){mutableStateOf(requested)}
    val path=("/school/work-queues"+if(requested.isEmpty())"" else "?asOf=${Uri.encode(requested)}").takeIf{actor?.persona==Persona.Admin}
    val work=timetablePickerRead(model,path,revision){uri->
        model.timetableObject(uri).also{validateNativeTaskProjection(it,requested)}
    }
    val summary=(work.value as? AsyncState.WithContent)?.content
    val confirmedDay=summary?.optString("asOf")?.takeIf(::timetableDate)
    val pageScroll=rememberScrollState(browse.offset)
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val headingFocus=remember{FocusRequester()}
    val numbers=remember(locale){NumberFormat.getIntegerInstance(locale)}
    val dateFormatter=remember(locale){DateTimeFormatter.ofLocalizedDate(FormatStyle.LONG).withLocale(locale)}
    var restoredWork by remember(requested,confirmedDay){mutableStateOf(false)}
    val denied=actor?.persona!=Persona.Admin||work.value is AsyncState.Forbidden
    val ready=work.current&&confirmedDay!=null&&!denied
    LaunchedEffect(ready,requested,confirmedDay,draft){
        if(!ready){browse.ready=false;return@LaunchedEffect}
        if(!restoredWork){
            if(browse.confirmedDay!=confirmedDay){
                browse.offset=0;browse.returnQueue=null;browse.showZero=false
            }
            withFrameNanos{}
            pageScroll.scrollTo(browse.offset)
            restoredWork=true
        }
        browse.confirmedDay=confirmedDay
        browse.ready=draft==requested
        snapshotFlow{pageScroll.value}.collect{browse.offset=it}
    }
    if(denied)LaunchedEffect(actor){browse.clearPosition()}
    fun apply(selected:String){
        if(denied||selected.isNotEmpty()&&!timetableDate(selected))return
        if(selected==requested)reload++
        else{browse.clearPosition();browse.selected=selected}
    }
    BackHandler(onBack=close)
    BoxWithConstraints(Modifier.fillMaxSize().safeDrawingPadding().imePadding(),contentAlignment=Alignment.TopCenter){
        val inset=when{maxWidth<600.dp->16.dp;maxWidth<840.dp->24.dp;else->32.dp}
        Column(Modifier.widthIn(max=760.dp+inset*2).fillMaxSize().verticalScroll(pageScroll).padding(horizontal=inset,vertical=16.dp),
            verticalArrangement=Arrangement.spacedBy(12.dp)){
            PolishDetailHeader(R.string.queue_title,close,backModifier=Modifier.focusRequester(headingFocus))
            if(!denied&&summary?.optBoolean("setupRequired")!=true){
                DashboardPanel{
                    PolishDateField(R.string.queue_date,draft.ifEmpty{confirmedDay.orEmpty()},clearable=false,adaptiveDialog=true){draft=it}
                    FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                        SchoolButton(stringResource(R.string.queue_filter),{apply(draft)},enabled=timetableDate(draft)&&draft!=requested)
                        TextButton(enabled=requested.isNotEmpty()||draft.isNotEmpty(),onClick={draft="";if(requested.isNotEmpty())apply("")}){Text(stringResource(R.string.publish_today))}
                    }
                }
            }
            AsyncSurface(if(denied)AsyncState.Forbidden() else work.value,SkeletonShape.Queue){data->
                if(data.optBoolean("setupRequired")){Text(stringResource(R.string.school_setup_required));return@AsyncSurface}
                val asOf=data.getString("asOf")
                Text(isolate(LocalDate.parse(asOf).format(dateFormatter)),style=MaterialTheme.typography.titleMedium)
                val queues=data.getJSONArray("queues").tableRows().filter{it.getString("key")!="family_imports"&&it.getString("key")!="noncontinuation_requests"}
                val active=queues.filter{it.optString("state")=="unavailable"||it.getInt("count")>0}
                val zeros=queues.filter{it.optString("state")=="ready"&&it.getInt("count")==0}
                val visible=if(browse.showZero)queues else active
                val target=browse.returnQueue?.takeIf{restoredWork&&ready&&windowFocused&&it.asOf==asOf}
                if(target!=null&&visible.none{it.getString("key")==target.key&&it.getString("state")=="ready"})LaunchedEffect(target){
                    withFrameNanos{};if(headingFocus.requestFocus())browse.returnQueue=null
                }
                if(active.isEmpty()&&ready)Text(stringResource(R.string.queue_empty),
                    Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium)
                if(visible.isNotEmpty()||zeros.isNotEmpty())PolishGroup{
                    Column(Modifier.fillMaxWidth()){
                        visible.forEachIndexed{index,row->
                            val key=row.getString("key")
                            key(key){
                                if(index>0)HorizontalDivider()
                                if(row.getString("state")=="ready"){
                                    val returnFocus=remember{FocusRequester()}
                                    val attendance=singleAttendanceTarget(row,asOf)
                                    val awaitingAttendanceAccess=attendance!=null&&!singleAttendanceRoutingReady
                                    PolishRow(title=stringResource(queueLabels.getValue(key)),enabled=ready&&!awaitingAttendanceAccess,
                                        modifier=Modifier.focusRequester(returnFocus),
                                        trailing={Text(isolate(numbers.format(row.getInt("count"))),
                                            style=MaterialTheme.typography.titleMedium.copy(fontFeatureSettings="tnum"))}){
                                        if(work.current&&model.session?.actor==actor&&browse.selected==requested&&browse.confirmedDay==asOf&&
                                            (attendance==null||attendanceRouteReady)){
                                            val selection=WorkQueueSelection(key,asOf)
                                            browse.offset=pageScroll.value;browse.returnQueue=selection
                                            val opener=attendanceOpener
                                            if(attendance!=null&&opener!=null)opener(attendance) else open(selection)
                                        }
                                    }
                                    if(awaitingAttendanceAccess){
                                        Text(stringResource(if(retrySingleAttendanceRouting==null)R.string.loading else R.string.queue_unavailable),
                                            Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium)
                                        retrySingleAttendanceRouting?.let{retry->SchoolButton(stringResource(R.string.retry),retry)}
                                    }
                                    if(target?.key==key)LaunchedEffect(target){
                                        withFrameNanos{};if(returnFocus.requestFocus())browse.returnQueue=null
                                    }
                                }else{
                                    Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                                        Text(stringResource(queueLabels.getValue(key)),style=MaterialTheme.typography.titleMedium)
                                        Text(stringResource(R.string.queue_unavailable),style=MaterialTheme.typography.bodyMedium)
                                    }
                                }
                            }
                        }
                        if(zeros.isNotEmpty())TextButton(enabled=ready,onClick={if(work.current)browse.showZero=!browse.showZero}){
                            Text(stringResource(if(browse.showZero)R.string.admin_start_active_tasks else R.string.admin_start_all_tasks))
                        }
                    }
                }
                if(ready&&active.any{it.getString("state")=="unavailable"})SchoolButton(stringResource(R.string.retry),{reload++})
            }
        }
    }
}

internal data class NativeSchoolHomeClock(val timezone:String,val day:String,val minute:Int)
internal fun nativeSchoolHomeClock(timezone:String,instant:Instant):NativeSchoolHomeClock? =
    runCatching{
        val at=instant.atZone(ZoneId.of(timezone))
        NativeSchoolHomeClock(timezone,at.toLocalDate().toString(),at.hour*60+at.minute)
    }.getOrNull()

internal fun validateNativeHomeToday(value:JSONObject){
    check(value.has("date")&&value.has("timezone"))
    val rows=value.getJSONArray("slots").tableRows()
    if(value.isNull("date")){
        check(rows.isEmpty()&&value.isNull("timezone"))
        return
    }
    val day=value.getString("date")
    check(timetableDate(day)&&!value.isNull("timezone"))
    ZoneId.of(value.getString("timezone"))
    val seen=mutableSetOf<String>()
    rows.forEach{row->
        check(row.getString("date")==day&&seen.add(canonicalWorkId(row.getString("id"))))
        val start=row.getInt("start");val end=row.getInt("end")
        check(start in 0..1439&&end in 1..1440&&start<end)
    }
}

private data class NativeTeacherHomeTasks(val correctionsNeeded:Int,val missingTeachingGroups:Int,val lessonOccurrenceTasksActive:Boolean,val missingTeachingOccurrences:Int?)

@Composable
private fun TeacherHome(model:IdentityViewModel,lessonAttendance:((String,String)->Unit)?,schedule:(String?)->Unit,
    openUpdates:()->Unit,language:String,refresh:Int,onDashboardSettled:()->Unit,openTeachingFollowUp:((NativeHomeTeachingContext)->Unit)?,openTeacherGrading:(()->Unit)?,openTeacherUnterricht:(()->Unit)?){
    val actor=model.session?.actor
    val teacher=actor?.persona==Persona.Teacher
    var clockRevision by remember(actor){mutableIntStateOf(0)}
    val revision=refresh+clockRevision+model.attendanceNetworkRevision
    val assignments=timetablePickerRead(model,"/me/teaching".takeIf{teacher},revision,expectedPersona=Persona.Teacher){path->
        model.records(path).also{rows->
            val seen=mutableSetOf<String>()
            check(rows.all{
                canonicalWorkId(it.getString("classId"))
                !it.getBoolean("revoked")&&it.getString("kind") in setOf("primary","subject","support")&&
                    timetableDate(it.getString("from"))&&timetableDate(it.getString("untilExclusive"))&&
                    it.getString("from")<it.getString("untilExclusive")&&seen.add(canonicalWorkId(it.getString("id")))
            })
        }
    }
    val dayRead=timetablePickerRead(model,"/school/timetable?view=today".takeIf{teacher},revision,expectedPersona=Persona.Teacher){path->
        model.timetableObject(path).also(::validateNativeHomeToday)
    }
    val feed=timetablePickerRead(model,"/comms/feed?limit=2&locale=${if(language=="de")"de" else "ar"}&filter=all".takeIf{teacher},
        revision,expectedPersona=Persona.Teacher,fetch=model::records)
    // The provider returns a complete count; a loaded grading page is never a total.
    val grading=timetablePickerRead(model,"/academics/grading/summary".takeIf{teacher&&(openTeacherGrading!=null||openTeacherUnterricht!=null)},revision,expectedPersona=Persona.Teacher){path->
        val taskSummary=model.timetableObject(path)
        fun count(field:String):Int{
            val value=taskSummary.get(field)
            check(value is Int&&value>=0||value is Long&&value in 0L..Int.MAX_VALUE.toLong())
            return (value as Number).toInt()
        }
        val active=if(taskSummary.has("lessonOccurrenceTasksActive"))taskSummary.getBoolean("lessonOccurrenceTasksActive")else false
        val missing=if(active&&!taskSummary.isNull("missingTeachingOccurrences"))count("missingTeachingOccurrences")else null
        NativeTeacherHomeTasks(count("correctionsNeeded"),count("missingTeachingGroups"),active,missing)
    }
    val effective=(dayRead.value as? AsyncState.WithContent)?.content
    val scopeDay=effective?.optString("date")?.takeIf(::timetableDate)
    val lessonRead=timetablePickerRead(model,scopeDay?.takeIf{teacher&&lessonAttendance!=null}?.let{"/attendance/lesson-day?date="+Uri.encode(it)},revision,expectedPersona=Persona.Teacher){url->
        de.madrasty.app.attendance.validateNativeLessonDay(model.timetableObject(url),scopeDay)
    }
    val settled=!teacher||assignments.settled&&dayRead.settled&&feed.settled&&(openTeacherGrading==null&&openTeacherUnterricht==null||grading.settled)&&(scopeDay==null||lessonAttendance==null||lessonRead.settled)
    LaunchedEffect(revision,settled){if(settled)onDashboardSettled()}
    val lessonDay=(lessonRead.value as? AsyncState.Ready)?.content?.takeIf{lessonRead.current}
    val lessonSlots=lessonDay?.takeIf{it.getBoolean("active")}?.getJSONArray("lessons")?.tableRows()?.filter{it.getBoolean("teaching")&&it.getString("state")!="cancelled"}?.map{it.getString("slotId")}?.toSet().orEmpty()
    val currentLessonAttendance by rememberUpdatedState(lessonRead.current)
    val confirmedLessonSlots by rememberUpdatedState(lessonSlots)

    val zone=effective?.optString("timezone")?.takeUnless{it.isBlank()||it=="null"}
    var clock by remember(actor,zone){mutableStateOf<NativeSchoolHomeClock?>(null)}
    var lastDayRefresh by remember(actor){mutableStateOf<String?>(null)}
    LaunchedEffect(zone,refresh){
        if(zone!=null)while(true){clock=nativeSchoolHomeClock(zone,Instant.now());delay(30_000)}
    }
    LaunchedEffect(clock,scopeDay,zone){
        val current=clock
        if(current!=null&&current.timezone==zone&&scopeDay!=null&&current.day!=scopeDay){
            val key="${current.timezone}|${current.day}"
            if(lastDayRefresh!=key){lastDayRefresh=key;clockRevision++}
        }
    }
    val currentAttendance by rememberUpdatedState(assignments.current)
    val currentLessons by rememberUpdatedState(dayRead.current)
    val eligible=(assignments.value as? AsyncState.Ready)?.content.orEmpty()
    val liveAssignments by rememberUpdatedState(eligible)
    val liveSchoolDay by rememberUpdatedState(scopeDay)
    val suffix=if(language=="de")"De" else "Ar"
    val formatter=DateTimeFormatter.ofLocalizedDate(FormatStyle.LONG).withLocale(Locale.forLanguageTag(language))
    val tasks:@Composable ()->Unit={if(teacher&&(openTeacherGrading!=null||openTeacherUnterricht!=null)){
        val currentGrading by rememberUpdatedState(grading.current)
        AsyncSurface(grading.value,SkeletonShape.Card){tasks->
            val missing=if(tasks.lessonOccurrenceTasksActive)tasks.missingTeachingOccurrences else tasks.missingTeachingGroups
            if(tasks.correctionsNeeded>0||(missing?:0)>0)PolishGroup{
                Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                    Text(fm("Offene Aufgaben","المهام المفتوحة"),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
                    val number=NumberFormat.getIntegerInstance(Locale.forLanguageTag(language))
                    if(tasks.correctionsNeeded>0)Text(number.format(tasks.correctionsNeeded)+" "+fm(if(tasks.correctionsNeeded==1)"Abgabe wartet auf Korrektur" else "Abgaben warten auf Korrektur",if(tasks.correctionsNeeded==1)"تسليم بانتظار التصحيح" else "تسليمات تنتظر التصحيح"),Modifier.testTag("home-teacher-corrections-needed"),style=MaterialTheme.typography.bodyMedium)
                    if(tasks.correctionsNeeded>0&&openTeacherGrading!=null)SchoolButton(fm("Jetzt korrigieren","صحّح الآن"),enabled=grading.current,variant=de.madrasty.app.ui.SchoolButtonVariant.Primary,onClick={if(currentGrading&&model.session?.actor==actor)openTeacherGrading()})
                    // Only the authoritative occurrence count is shown when the new lane is active.
                    // A null count means unresolved scope, never zero or an inferred completion.
                    if(missing!=null&&missing>0){
                        Text(if(tasks.lessonOccurrenceTasksActive)fm("Heute noch nicht dokumentierte Unterrichtsstunden","حصص اليوم التي لم يتم توثيقها")+": "+number.format(missing)
                            else fm("Heutige Einsätze ohne Unterrichtsprotokoll","تكليفات تدريس اليوم بلا سجل شرح")+": "+number.format(missing),
                            Modifier.testTag(if(tasks.lessonOccurrenceTasksActive)"home-teacher-missing-occurrences" else "home-teacher-missing-groups"),style=MaterialTheme.typography.bodyMedium)
                        if(grading.current&&openTeacherUnterricht!=null)FilledTonalButton(onClick={if(currentGrading&&model.session?.actor==actor)openTeacherUnterricht()}){
                            Text(fm("Unterricht öffnen","فتح الدرس"))
                        }
                    }
                }
            }
        }
    }}
    AsyncSurface(if(teacher)dayRead.value else AsyncState.Forbidden(),SkeletonShape.Calendar){today->
        val day=today.optString("date").takeIf(::timetableDate)
        if(day==null)Text(stringResource(R.string.school_setup_required))
        else{
            val lessons=today.getJSONArray("slots").tableRows().filterNot{row->!row.getBoolean("teaching")}
                .sortedBy{it.getInt("start")}
            val activeLessonChoice=if(clock?.timezone==zone&&clock?.day==day)clock?.let{now->prioritizeHomeLessons(lessons,now.minute,{it.getInt("start")},{it.getInt("end")})}else null
            fun openLesson(row:JSONObject){
                val slotId=row.getString("id")
                val local=zone?.let{nativeSchoolHomeClock(it,Instant.now())}
                if(model.session?.actor==actor&&currentLessons&&liveSchoolDay==day&&local?.day==day&&currentLessonAttendance&&slotId in confirmedLessonSlots)
                    lessonAttendance?.invoke(slotId,day)
            }
            fun followUp(row:JSONObject):NativeHomeTeachingContext?{
                if(openTeachingFollowUp==null||!dayRead.current||!assignments.current||clock?.day!=day||clock?.timezone!=zone)return null
                return nativeHomeTeachingContext(row,eligible,day)
            }
            fun openFollowUp(row:JSONObject){
                val local=zone?.let{nativeSchoolHomeClock(it,Instant.now())}
                if(model.session?.actor==actor&&currentAttendance&&currentLessons&&liveSchoolDay==day&&local?.day==day)
                    nativeHomeTeachingContext(row,liveAssignments,day)?.let{openTeachingFollowUp?.invoke(it)}
            }
            PolishGroup{
                Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                    Text(stringResource(R.string.home_lessons_today),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
                    Text(isolate(LocalDate.parse(day).format(formatter)),style=MaterialTheme.typography.bodyMedium)
                    if(activeLessonChoice!=null&&activeLessonChoice.lessons.size>1)Text(stringResource(R.string.home_choose_lesson))
                    if(lessons.isEmpty()&&dayRead.current)
                        Text(stringResource(R.string.home_no_lessons),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
                    lessons.forEach{row->
                        key(row.getString("id")){
                        HorizontalDivider()
                        val selected=activeLessonChoice?.lessons?.any{it.getString("id")==row.getString("id")}==true
                        val verifiedClock=clock?.takeIf{dayRead.current&&it.day==day&&it.timezone==zone}
                        // A timetable window ending does not confirm documentation or approval.
                        val status=when{
                            selected&&verifiedClock!=null->if(activeLessonChoice?.kind==HomeLessonKind.Current)fm("Jetzt","الآن") else fm("Als Nächstes","الحصة التالية")
                            verifiedClock!=null&&row.getInt("end")<=verifiedClock.minute->fm("Zeitfenster beendet","انتهى الوقت المحدد")
                            verifiedClock!=null&&row.getInt("start")>verifiedClock.minute->fm("Später heute","لاحقًا اليوم")
                            else->null
                        }
                        HomeLesson(row,suffix,teacherLesson=true,status=status,enabled=false,modifier=Modifier.testTag("home-teacher-lesson-"+row.getString("id")))
                        val attendanceReady=lessonAttendance!=null&&lessonRead.current&&row.getString("id") in lessonSlots&&verifiedClock!=null
                        val teachingReady=followUp(row)!=null
                        if(attendanceReady||teachingReady)FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                            if(attendanceReady)FilledTonalButton(onClick={openLesson(row)},modifier=Modifier.heightIn(min=48.dp).testTag("home-teacher-attendance-"+row.getString("id"))){
                                Text(fm("Anwesenheit","الحضور"))
                            }
                            if(teachingReady)FilledTonalButton(onClick={openFollowUp(row)},modifier=Modifier.heightIn(min=48.dp).testTag("home-teacher-unterricht-"+row.getString("id"))){
                                Text(fm("Unterricht","الدرس"))
                            }
                        }
                        }
                    }
                    FilledTonalButton(enabled=dayRead.current,onClick={if(currentLessons&&model.session?.actor==actor)schedule(null)}){
                        Text(stringResource(R.string.timetable_title))
                    }
                }
            }
        }
    }
    tasks()
    if(teacher)HomeUpdates(model,language,refresh,openUpdates,provided=feed.value,readOnly=!feed.current)
}

internal enum class NativeGuardianHomeState{Ready,ReadOnly,Refused,Empty,Pending}
internal data class NativeGuardianHomeChild(val state:NativeGuardianHomeState,val id:String?=null)

internal fun selectNativeGuardianChild(ids:List<String>?,requested:String?,confirmed:String?,current:Boolean):NativeGuardianHomeChild{
    if(ids==null)return NativeGuardianHomeChild(NativeGuardianHomeState.Pending)
    if(current){
        val match=if(requested==null)ids.firstOrNull()else ids.find{it==requested}
        if(match!=null)return NativeGuardianHomeChild(NativeGuardianHomeState.Ready,match)
        return NativeGuardianHomeChild(if(requested==null)NativeGuardianHomeState.Empty else NativeGuardianHomeState.Refused)
    }
    return if(confirmed!=null&&(requested==null||requested==confirmed)&&confirmed in ids)
        NativeGuardianHomeChild(NativeGuardianHomeState.ReadOnly,confirmed)
    else NativeGuardianHomeChild(NativeGuardianHomeState.Pending)
}

private suspend fun collectGuardianHomeChildren(model:IdentityViewModel,path:String):List<JSONObject>{
    val expected=model.session?.actor
    check(expected?.persona==Persona.Guardian)
    fun checkActor(){if(model.session?.actor!=expected)throw CancellationException()}
    val actual=linkedMapOf<String,JSONObject>()
    val cursors=mutableSetOf<String>()
    var cursor:String?=null
    do{
        checkActor()
        val url=path+(cursor?.let{"&cursor=${Uri.encode(it)}"}?:"")
        val page=decodeData(model.schoolRequest(url)){array->(array as JSONArray).tableRows()}
        checkActor()
        page.data.forEach{row->
            val id=canonicalWorkId(row.getString("id"))
            check(row.get("displayName") is String)
            actual.putIfAbsent(id,row)
        }
        cursor=page.nextCursor?.let(::canonicalWorkId)
        if(cursor!=null)check(cursors.add(cursor))
    }while(cursor!=null)
    return actual.values.toList()
}

@Composable
private fun GuardianHome(
    model:IdentityViewModel,chosen:String?,pick:(String)->Unit,
    schedule:(String?)->Unit,
    language:String,refresh:Int,openUpdates:(String)->Unit,onDashboardSettled:()->Unit,
){
    val actor=model.session?.actor
    val guardian=actor?.persona==Persona.Guardian
    var clockRevision by remember(actor){mutableIntStateOf(0)}
    val revision=refresh+clockRevision+model.attendanceNetworkRevision
    var confirmedChild by remember(actor){mutableStateOf<String?>(null)}
    val roster=timetablePickerRead(model,"/me/children?limit=100".takeIf{guardian},revision,expectedPersona=Persona.Guardian){path->
        collectGuardianHomeChildren(model,path)
    }
    val rows=(roster.value as? AsyncState.WithContent)?.content
    val selection=selectNativeGuardianChild(rows?.map{it.getString("id")},chosen,confirmedChild,roster.current)
    val refused=roster.value is AsyncState.Forbidden||selection.state==NativeGuardianHomeState.Refused
    val scopeReady=guardian&&roster.current&&selection.state==NativeGuardianHomeState.Ready
    val childScope=selection.id?.takeIf{scopeReady||it==confirmedChild}
    val child=rows?.firstOrNull{it.getString("id")==childScope}
    val guardianCurrent by rememberUpdatedState(scopeReady)
    val activeChild by rememberUpdatedState(childScope)
    val activeRoster by rememberUpdatedState(if(roster.current)rows else null)
    LaunchedEffect(scopeReady,childScope,refused,chosen){
        if(refused){confirmedChild=null;return@LaunchedEffect}
        if(scopeReady&&childScope!=null){
            confirmedChild=childScope
            if(chosen==null)pick(childScope)
        }
    }
    fun choose(id:String){
        if(model.session?.actor==actor&&activeRoster?.any{it.getString("id")==id}==true)pick(id)
    }
    val childLookupPending=selection.state==NativeGuardianHomeState.Pending&&!refused
    val dayRead=timetablePickerRead(model,childScope?.let{"/school/timetable?view=today&childId=${Uri.encode(it)}"},
        revision,expectedPersona=Persona.Guardian,paused=!scopeReady){path->model.timetableObject(path).also(::validateNativeHomeToday)}
    val feed=timetablePickerRead(model,
        childScope?.let{"/comms/feed?limit=2&locale=${if(language=="de")"de" else "ar"}&filter=all&childId=${Uri.encode(it)}"},
        revision,expectedPersona=Persona.Guardian,paused=!scopeReady){path->guardianHomeUpdateRows(model.records(path))}
    val guardianDashboardSettled=!guardian||roster.settled&&(childScope==null||!scopeReady||dayRead.settled&&feed.settled)
    LaunchedEffect(revision,guardianDashboardSettled){if(guardianDashboardSettled)onDashboardSettled()}
    val effective=(dayRead.value as? AsyncState.WithContent)?.content
    val scopeDay=effective?.optString("date")?.takeIf(::timetableDate)
    val zone=effective?.optString("timezone")?.takeUnless{it.isBlank()||it=="null"}
    var clock by remember(actor,zone){mutableStateOf<NativeSchoolHomeClock?>(null)}
    var lastDayRefresh by remember(actor){mutableStateOf<String?>(null)}
    LaunchedEffect(zone,refresh){
        if(zone!=null)while(true){clock=nativeSchoolHomeClock(zone,Instant.now());delay(30_000)}
    }
    LaunchedEffect(scopeReady,scopeDay,zone,clock){
        val local=clock
        if(scopeReady&&local!=null&&local.timezone==zone&&scopeDay!=null&&local.day!=scopeDay){
            val key="${local.timezone}|${local.day}"
            if(lastDayRefresh!=key){lastDayRefresh=key;clockRevision++}
        }
    }
    val locale=Locale.forLanguageTag(language)
    val dateFormatter=DateTimeFormatter.ofLocalizedDate(FormatStyle.LONG).withLocale(locale)
    if(!guardian){AsyncSurface<Unit>(AsyncState.Forbidden()){};return}
    AsyncSurface(roster.value,SkeletonShape.Home){records->
        val suffix=if(language=="de")"De" else "Ar"
        val choices=records.map{ScopeOption(it.getString("id"),it.getString("displayName"),it.optJSONObject("currentClass")?.getString("name$suffix"))}
        when{
            refused->{
                AsyncSurface<Unit>(AsyncState.Forbidden()){}
                if(roster.current&&choices.isNotEmpty())GuardianChildPicker(choices.orEmpty(),null,stringResource(R.string.timetable_child),::choose)
            }
            selection.state==NativeGuardianHomeState.Empty->AsyncSurface<Unit>(AsyncState.Empty()){}
            childLookupPending->if(roster.value is AsyncState.Refreshing)AsyncSurface<Unit>(AsyncState.InitialLoading(SkeletonShape.Home)){}
            child!=null&&childScope==selection.id&&childScope!=null->{
                GuardianRoleHero(child.getString("displayName"),choices,childScope,::choose,pickerEnabled=scopeReady)
                AsyncSurface(dayRead.value,SkeletonShape.Calendar){value->
                    val day=value.optString("date").takeIf(::timetableDate)
                    if(day==null)Text(stringResource(R.string.school_setup_required))
                    else PolishGroup{
                        val lessons=value.getJSONArray("slots").tableRows().filter{it.getString("date")==day&&it.getBoolean("teaching")}
                            .sortedBy{it.getInt("start")}
                        Column(Modifier.padding(12.dp).testTag("guardian-home-timetable-$childScope"),verticalArrangement=Arrangement.spacedBy(8.dp)){
                            Text(stringResource(R.string.home_lessons_today),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
                            Text(isolate(LocalDate.parse(day).format(dateFormatter)),style=MaterialTheme.typography.bodyMedium)
                            if(lessons.isEmpty()&&dayRead.current&&scopeReady)
                                Text(stringResource(R.string.home_no_lessons),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
                            lessons.forEach{row->HorizontalDivider();HomeLesson(row,suffix)}
                            FilledTonalButton(enabled=scopeReady&&dayRead.current,onClick={
                                if(guardianCurrent&&activeChild==childScope&&model.session?.actor==actor)schedule(childScope)
                            }){Text(stringResource(R.string.timetable_title))}
                        }
                    }
                }
                GuardianHomeUpdates(language,{if(guardianCurrent&&model.session?.actor==actor)activeChild?.let(openUpdates)},
                    records=feed.value,readOnly=!(scopeReady&&feed.current))
            }
        }
    }
}

@Composable
private fun HomeLesson(row:JSONObject,suffix:String,teacherLesson:Boolean=false,status:String?=null,enabled:Boolean=true,modifier:Modifier=Modifier,open:(()->Unit)?=null){
    val actionModifier=if(open!=null)modifier.fillMaxWidth().heightIn(min=56.dp).clickable(enabled=enabled,role=Role.Button,onClick=open)else modifier
    val content:@Composable ()->Unit={
        Text(
            isolate("${formatMinutes(row.getInt("start"))} – ${formatMinutes(row.getInt("end"))}"),
            style=if(teacherLesson)MaterialTheme.typography.bodySmall.copy(fontFeatureSettings="tnum")else MaterialTheme.typography.bodySmall,
        )
        Text(isolate(row.getString("subjectName$suffix")), style = MaterialTheme.typography.bodyLarge)
        Text(
            if(teacherLesson)listOf(row.getString("className$suffix"),
                row.optString("roomName$suffix").takeUnless{it.isBlank()||it=="null"}?:row.getString("roomCode"))
                .filter{it.isNotBlank()}.joinToString(" · ",transform=::isolate)
            else isolate(row.getString("classCode"))+" · "+isolate(row.getString("roomCode")),
            style=MaterialTheme.typography.bodySmall,
        )
        status?.let{Text(it,style=MaterialTheme.typography.bodyMedium)}
        if (row.getBoolean("substitute")) Text(stringResource(R.string.timetable_substitute))
    }
    if(teacherLesson)Row(actionModifier,verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
        Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(2.dp)){content()}
        if(enabled)Icon(painterResource(R.drawable.ic_chevron_end),null,tint=MaterialTheme.colorScheme.primary)
    }else Column(actionModifier,verticalArrangement=Arrangement.spacedBy(2.dp)){content()}

}

private val nativeWorkQueueKinds=mapOf(
    "guardian_links" to "guardian_link","family_imports" to "family_import","class_assignments" to "class_assignment",
    "bounced_invites" to "bounced_invite","unapproved_attendance" to "attendance_sheet","noncontinuation_requests" to "enrollment_stop",
    "settlement_review" to "receipt_match",
)

internal class NativeWorkQueueBrowse{
    var depth by mutableIntStateOf(1)
    var offset by mutableIntStateOf(0)
    var anchorId by mutableStateOf<String?>(null)
    var ready by mutableStateOf(false)
    fun clear(){depth=1;offset=0;anchorId=null;ready=false}
}

internal data class NativeQueueRow(val id:String,val titleAr:String,val titleDe:String,val detailAr:String,val detailDe:String,val target:SchoolWorkTarget)
internal data class NativeQueueProjection(val day:String,val rows:List<NativeQueueRow>,val next:String?,val depth:Int=1)

private fun canonicalWorkId(raw:String):String{
    val id=UUID.fromString(raw).toString()
    check(raw.equals(id,true))
    return id
}

internal fun validateNativeQueuePage(selection:WorkQueueSelection,page:WirePage<JSONObject>,cursor:String?=null):NativeQueueProjection{
    check(page.data.getString("asOf")==selection.asOf&&timetableDate(selection.asOf))
    var previous=cursor?.let(::canonicalWorkId).orEmpty()
    val rows=page.data.getJSONArray("items").tableRows().map{row->
        val id=canonicalWorkId(row.getString("id"))
        check(id>previous)
        previous=id
        val target=row.getJSONObject("target")
        val kind=target.getString("kind")
        check(kind==nativeWorkQueueKinds[selection.key])
        fun idField(field:String)=canonicalWorkId(target.getString(field))
        val action=when(kind){
            "bounced_invite"->SchoolWorkTarget.BouncedInvite(idField("invitationId"))
            "attendance_sheet"->SchoolWorkTarget.AttendanceSheet(idField("classId"),target.getString("date").also{check(timetableDate(it))})
            "enrollment_stop"->SchoolWorkTarget.EnrollmentStop(idField("requestId"))
            "receipt_match"->SchoolWorkTarget.ReceiptMatch(idField("receiptId"))
            "guardian_link"->SchoolWorkTarget.GuardianLink(idField("guardianId"),idField("linkId"))
            "family_import"->SchoolWorkTarget.FamilyImport(idField("jobId"))
            "class_assignment"->SchoolWorkTarget.ClassAssignment(idField("classId"),idField("yearId"))
            else->error("unexpected work target")
        }
        NativeQueueRow(id,row.get("titleAr") as String,row.get("titleDe") as String,row.get("detailAr") as String,row.get("detailDe") as String,action)
    }
    val next=page.nextCursor?.let(::canonicalWorkId)
    check(next==null||rows.isNotEmpty()&&next==previous)
    return NativeQueueProjection(selection.asOf,rows,next)
}

internal fun mergeNativeWorkQueuePage(previous:NativeQueueProjection,following:NativeQueueProjection):NativeQueueProjection{
    val cursor=checkNotNull(previous.next)
    check(previous.day==following.day&&following.rows.all{it.id>cursor})
    return following.copy(rows=previous.rows+following.rows,depth=previous.depth+1)
}

@Composable
internal fun SchoolWorkQueueScreen(model:IdentityViewModel,selection:WorkQueueSelection,browse:NativeWorkQueueBrowse,
    open:(SchoolWorkTarget)->Unit,close:()->Unit){
    val actor=model.session?.actor
    val locale=LocalConfiguration.current.locales[0]
    val de=locale.language=="de"
    var reload by remember{mutableIntStateOf(0)}
    val revision=foregroundVersion()+reload+model.attendanceNetworkRevision
    val path="/school/work-queues/${Uri.encode(selection.key)}?asOf=${Uri.encode(selection.asOf)}&limit=25".takeIf{
        actor?.persona==Persona.Admin&&selection.key in nativeWorkQueueKinds&&timetableDate(selection.asOf)
    }
    val read=timetablePickerRead(model,path,revision){route->
        var loaded=validateNativeQueuePage(selection,model.workPage(route))
        val restorePrefix=browse.depth
        while(loaded.depth<restorePrefix){
            val cursor=loaded.next?:break
            val following=validateNativeQueuePage(selection,model.workPage("$route&cursor=${Uri.encode(cursor)}"),cursor)
            loaded=mergeNativeWorkQueuePage(loaded,following)
        }
        loaded
    }
    val base=(read.value as? AsyncState.WithContent)?.content
    var appended by remember(actor,selection,base){mutableStateOf<NativeQueueProjection?>(null)}
    val payload=appended?:base
    var continuationTicket by remember(actor,selection){mutableStateOf<Any?>(null)}
    var continuationJob by remember(actor,selection){mutableStateOf<Job?>(null)}
    var tailError by remember(actor,selection,revision){mutableStateOf<Int?>(null)}
    var tailDenied by remember(actor,selection,revision){mutableStateOf(false)}
    var focusNewRow by remember(actor,selection){mutableStateOf<String?>(null)}
    val denied=path==null||read.value is AsyncState.Forbidden||tailDenied
    val ready=read.current&&!denied
    val activeReadRevision by rememberUpdatedState(revision)
    val latestPayload by rememberUpdatedState(payload)
    val currentAuthority by rememberUpdatedState(ready)
    val coroutine=rememberCoroutineScope()
    val pageScroll=rememberScrollState(browse.offset)
    val headingFocus=remember{FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    var restored by remember(actor,selection){mutableStateOf(false)}
    val dateFormatter=remember(locale){DateTimeFormatter.ofLocalizedDate(FormatStyle.LONG).withLocale(locale)}
    BackHandler(onBack=close)
    LaunchedEffect(actor,selection,revision){
        continuationJob?.cancel();continuationJob=null;continuationTicket=null
    }
    LaunchedEffect(ready,denied,payload?.depth){
        if(denied){browse.clear();return@LaunchedEffect}
        if(!ready){browse.ready=false;return@LaunchedEffect}
        browse.ready=true
        browse.depth=payload?.depth?:1
        if(!restored){withFrameNanos{};pageScroll.scrollTo(browse.offset);restored=true}
        snapshotFlow{pageScroll.value}.collect{browse.offset=it}
    }
    fun loadMore(){
        val original=payload?:return
        val cursor=original.next?:return
        if(continuationTicket!=null||!currentAuthority||latestPayload!==original||appended!=null&&appended!==original||activeReadRevision!=revision||
            model.session?.actor!=actor||path==null)return
        val ticket=Any()
        continuationTicket=ticket
        tailError=null
        fun ownsRequest()=continuationTicket===ticket&&activeReadRevision==revision&&latestPayload===original&&
            currentAuthority&&model.session?.actor==actor
        continuationJob=coroutine.launch{
            try{
                val follow=validateNativeQueuePage(selection,model.workPage("$path&cursor=${Uri.encode(cursor)}"),cursor)
                val merged=mergeNativeWorkQueuePage(original,follow)
                if(ownsRequest()){
                    appended=merged;browse.depth=merged.depth
                    focusNewRow=follow.rows.firstOrNull()?.id?:""
                }
            }catch(error:CancellationException){throw error}
            catch(error:Exception){
                if(ownsRequest()){
                    if(error is HttpFailure&&error.status in listOf(401,403,404)){tailDenied=true;browse.clear()}
                    else tailError=if(model.hasValidatedNetwork())R.string.generic_error else R.string.offline
                }
            }finally{
                if(continuationTicket===ticket){continuationTicket=null;continuationJob=null}
            }
        }
    }

    BoxWithConstraints(Modifier.fillMaxSize().safeDrawingPadding().imePadding(),contentAlignment=Alignment.TopCenter){
        val inset=when{maxWidth<600.dp->16.dp;maxWidth<840.dp->24.dp;else->32.dp}
        Column(Modifier.widthIn(max=760.dp+inset*2).fillMaxSize().verticalScroll(pageScroll).padding(horizontal=inset,vertical=16.dp),
            verticalArrangement=Arrangement.spacedBy(12.dp)){
            PolishDetailHeader(queueLabels[selection.key]?:R.string.queue_title,close,backModifier=Modifier.focusRequester(headingFocus))
            AsyncSurface(if(denied)AsyncState.Forbidden() else read.value,SkeletonShape.Queue){
                val shown=payload?:return@AsyncSurface
                Text(isolate(LocalDate.parse(shown.day).format(dateFormatter)),style=MaterialTheme.typography.titleMedium)
                if(shown.rows.isEmpty()&&ready)Text(stringResource(R.string.queue_empty),
                    Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium)
                val returnId=browse.anchorId.takeIf{ready&&restored&&windowFocused}
                val required=focusNewRow.takeIf{ready&&windowFocused}?:returnId
                if(required!=null&&shown.rows.none{it.id==required})LaunchedEffect(required){
                    withFrameNanos{};if(headingFocus.requestFocus()){browse.anchorId=null;focusNewRow=null}
                }
                if(shown.rows.isNotEmpty())PolishGroup{
                    Column(Modifier.fillMaxWidth()){
                        shown.rows.forEachIndexed{index,row->key(row.id){
                            if(index>0)HorizontalDivider()
                            val returnFocus=remember{FocusRequester()}
                            PolishRow(title=isolate(if(de)row.titleDe else row.titleAr),
                                subtitle=isolate(if(de)row.detailDe else row.detailAr),enabled=ready,
                                modifier=Modifier.focusRequester(returnFocus)){
                                if(currentAuthority&&model.session?.actor==actor&&activeReadRevision==revision){
                                    if(latestPayload?.rows?.any{it.id==row.id}==true){
                                        browse.offset=pageScroll.value;browse.anchorId=row.id;open(row.target)
                                    }
                                }
                            }
                            if(required==row.id)LaunchedEffect(required){
                                withFrameNanos{};if(returnFocus.requestFocus()){browse.anchorId=null;focusNewRow=null}
                            }
                        }}
                    }
                }
                if(shown.next!=null&&ready)SchoolButton(stringResource(R.string.staff_more),::loadMore,
                    busy=continuationTicket!=null,reserveBusy=true,busyLabel=stringResource(R.string.loading))
                tailError?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
            }
        }
    }
}

private suspend fun IdentityViewModel.workPage(path:String)=decodeData(schoolRequest(path)){it as JSONObject}

@Composable
private fun foregroundVersion(): Int {
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    var version by remember { mutableStateOf(0) }
    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_RESUME) version++ }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer) }
    }
    return version
}

@Composable
private fun HomeUpdates(model:IdentityViewModel,language:String,refresh:Int,open:()->Unit,provided:AsyncState<List<JSONObject>>?=null,readOnly:Boolean=false){
    val records=provided?:scheduleRead("/comms/feed?limit=2&locale="+(if(language=="de")"de" else "ar")+"&filter=all",refresh,model::records)
    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){
        Text(stringResource(R.string.comms_feed),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
        TextButton(onClick=open,enabled=!readOnly){Text(if(language=="de")"Alle ansehen" else "عرض الكل")}
    }
    AsyncSurface(records,SkeletonShape.Card){rows->
        if(rows.isEmpty())Text(if(language=="de")"Keine aktuellen Einträge." else "لا توجد مستجدات حاليًا.",style=MaterialTheme.typography.bodySmall)
        else DashboardPanel{
            rows.take(2).forEachIndexed{index,item->
                if(index>0)HorizontalDivider()
                // Broadcasts use the established institutional sender; news is
                // an official feed channel, not an exposed individual's name.
                val source=when(item.getString("kind")){
                    "announcement"->if(language=="de")"Schulverwaltung" else "إدارة المدرسة"
                    "news"->if(language=="de")"Schulnachrichten" else "أخبار المدرسة"
                    else->null
                }
                if(source!=null)Text(source,Modifier.testTag("home-update-source-"+item.getString("id")),style=MaterialTheme.typography.bodySmall)
                Text(isolate(item.getString("title")),style=MaterialTheme.typography.titleMedium)
                Text(isolate(item.getString("body")),maxLines=if(provided==null)2 else Int.MAX_VALUE,
                    overflow=androidx.compose.ui.text.style.TextOverflow.Ellipsis,style=MaterialTheme.typography.bodySmall)
            }
        }
    }
}

// The signed account feed is already authority-scoped. Deduplicate only exact
// publication identities (kind + id), never matching titles or body content.
// Reject inconsistent duplicates rather than presenting arbitrary versions.
internal fun guardianHomeUpdateRows(rows:List<JSONObject>):List<JSONObject>{
    val seen=mutableMapOf<Pair<String,String>,JSONObject>()
    rows.forEach{item->
        canonicalWorkId(item.getString("id"))
        check(item.getString("kind") in listOf("announcement","news"))
        Instant.parse(item.getString("publishedAt"))
        item.getString("title");item.getString("body")
        val identity=item.getString("kind") to item.getString("id")
        val prior=seen.putIfAbsent(identity,item)
        check(prior==null||listOf("publishedAt","title","body").all{prior.getString(it)==item.getString(it)})
    }
    return rows.sortedByDescending { Instant.parse(it.getString("publishedAt")) }
        .distinctBy { it.getString("kind") to it.getString("id") }.take(2)
}

@Composable
private fun GuardianHomeUpdates(language:String,open:()->Unit,records:AsyncState<List<JSONObject>>,readOnly:Boolean){
    val locale=Locale.forLanguageTag(language)
    val date=DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(locale).withZone(ZoneId.systemDefault())
    Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(8.dp)){
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){
            Text(stringResource(R.string.comms_feed),Modifier.weight(1f).semantics{heading()},style=MaterialTheme.typography.titleMedium)
            FilledTonalButton(onClick=open,enabled=!readOnly,modifier=Modifier.heightIn(min=48.dp)){Text(if(language=="de")"Alle ansehen" else "عرض الكل")}
        }
        AsyncSurface(records,SkeletonShape.Card){rows->
            if(rows.isEmpty())Text(if(language=="de")"Keine aktuellen Einträge." else "لا توجد مستجدات حاليًا.",style=MaterialTheme.typography.bodySmall)
            else rows.forEach{item->
                PolishGroup{
                    Column(Modifier.fillMaxWidth().padding(12.dp).testTag("guardian-home-update-"+item.getString("kind")+"-"+item.getString("id")),verticalArrangement=Arrangement.spacedBy(4.dp)){
                        Text(isolate(item.getString("title")),style=MaterialTheme.typography.titleMedium)
                        Text(isolate(date.format(Instant.parse(item.getString("publishedAt"))))+(if(item.getString("kind")=="announcement")if(language=="de")" · Mitteilung an das Konto" else " · إعلان للحساب" else ""),style=MaterialTheme.typography.bodySmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(isolate(item.getString("body")),style=MaterialTheme.typography.bodyMedium)
                    }
                }
            }
        }
    }
}
