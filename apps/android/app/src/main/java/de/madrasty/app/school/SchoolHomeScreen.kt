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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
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
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.GuardianRoleHero
import de.madrasty.app.ui.GuardianChildPicker
import de.madrasty.app.ui.GuardianChildPicker
import de.madrasty.app.ui.ScopeOption
import de.madrasty.app.ui.RoleHero
import de.madrasty.app.ui.AdminRoleHero
import de.madrasty.app.ui.isolate
import de.madrasty.app.ui.formatMoney
import de.madrasty.app.ui.formatSchoolDate
import de.madrasty.app.ui.ConfirmedAt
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
    openProfile: (String) -> Unit,
    openGuardianExcuse:(String)->Unit,
    openGuardianHomework:(String)->Unit,
    openGuardianExams:(String)->Unit,
    openGuardianFinance:(String)->Unit,
    openAttendance: (String, String?) -> Unit,
    openSchedule: (String?) -> Unit,
    openMore: () -> Unit,
    openUpdates: () -> Unit = openNews,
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
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(24.dp)) {
        ProfileGreeting(model,refresh,if(trackedDashboard)({greetingSettled=true})else onRefreshSettled)
        if(persona!=Persona.Admin)de.madrasty.app.comms.NotificationOnboarding(model,openNotificationPreferences)
        when (persona) {
            Persona.Admin -> AdminHome(model,workDate,changeWorkDate,openQueue,openDirectory,openSetup,
                openMore,addGuardian,openEvents,openUpdates,openIssue,openAnnouncement,language,refresh,openTasks,openFinance,openAttendanceReview,openOwnProfile,{openSchedule(null)},openNewsItem,openEventItem,createEvent,openPayment,restoreTasksFocus,onTasksFocusRestored,{dashboardSettled=true},openSingleAttendance,singleAttendanceRoutingReady,retrySingleAttendanceRouting,openStudents,openNotificationPreferences)
            Persona.Teacher -> TeacherHome(model,openAttendance,openSchedule,openUpdates,language,refresh,{dashboardSettled=true},openTeachingFollowUp,openTeacherGrading)
            Persona.Guardian -> GuardianHome(model,child,pickChild,openProfile,openSchedule,openGuardianExcuse,openGuardianHomework,openGuardianExams,openGuardianFinance,language,refresh,openUpdates,{dashboardSettled=true})
        }
        HomeGuide(model)
    }
}

private fun validateAdminHomeOverview(summary:JSONObject){
    val overview=summary.optJSONObject("overview")?:return
    fun nonNegative(source:JSONObject,key:String){
        val value=source.get(key)
        check(value is Int&&value>=0||value is Long&&value>=0L)
    }
    listOf("students","classes","teachers").filter{!overview.isNull(it)}.forEach{nonNegative(overview,it)}
    overview.optJSONObject("attendance")?.let{stats->
        check(timetableDate(stats.getString("date")))
        listOf("present","late","absent","approvedClasses","expectedClasses").forEach{nonNegative(stats,it)}
    }
    overview.optJSONObject("schoolDays")?.let{days->
        listOf("last","next").filter{!days.isNull(it)}.forEach{check(timetableDate(days.getString(it)))}
    }
    overview.optJSONObject("finance")?.let{finance->
        YearMonth.parse(finance.getString("month"))
        Currency.getInstance(finance.getString("currency"))
        val cash=finance.get("cash").let{check(it is Int||it is Long);(it as Number).toLong()}
        val bank=finance.get("bank").let{check(it is Int||it is Long);(it as Number).toLong()}
        Math.addExact(cash,bank)
    }
}

@Composable
private fun AdminHome(
    model: IdentityViewModel, workDate:String, changeWorkDate:(String)->Unit,
    openQueue:(WorkQueueSelection)->Unit, directory:()->Unit, setup:()->Unit,
    more:()->Unit, addGuardian:()->Unit, events:()->Unit, news:()->Unit, issue:()->Unit, announce:()->Unit,
    language:String, refresh:Int, tasks:()->Unit, finance:()->Unit, attendance:(String)->Unit,
    profile:()->Unit, schedule:()->Unit, openNewsItem:(String)->Unit, openEventItem:(String)->Unit, createEvent:()->Unit, recordPayment:(()->Unit)?,
    restoreTasksFocus:Boolean,onTasksFocusRestored:()->Unit,onDashboardSettled:()->Unit,
    openSingleAttendance:((SchoolWorkTarget.AttendanceSheet)->Unit)?,
    singleAttendanceRoutingReady:Boolean,retrySingleAttendanceRouting:(()->Unit)?,
    openStudents:(()->Unit)?,openNotificationPreferences:()->Unit,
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
        "/comms/feed?limit=2&locale=${if(language=="de")"de" else "ar"}&filter=all".takeIf{todayScope!=null},revision,fetch=model::records)
    val upcoming=timetablePickerRead(model,todayScope?.let{"/events?month=${it.take(7)}&limit=60"},revision){route->
        model.records(route).also{items->items.forEach{item->
            canonicalWorkId(item.getString("id"))
            val timing=item.getJSONObject("timing")
            val start=timing.getJSONObject("start")
            check(timetableDate(start.getString("date")))
            timing.optJSONObject("end")?.let{check(timetableDate(it.getString("date")))}
        }}
    }
    val ready=read.current&&actor?.persona==Persona.Admin
    val allowed by rememberUpdatedState(ready)
    val attendanceRouteReady by rememberUpdatedState(singleAttendanceRoutingReady)
    val attendanceOpener by rememberUpdatedState(openSingleAttendance)
    fun ifCurrent(action:()->Unit){if(allowed&&model.session?.actor==actor)action()}
    fun finished(result:PickerResult<*>)=result.settled
    val summarySettled=path==null||finished(read)
    val feedSettled=todayScope==null||finished(feed)
    val eventsSettled=todayScope==null||finished(upcoming)
    LaunchedEffect(revision,summarySettled,feedSettled,eventsSettled){
        if(summarySettled&&feedSettled&&eventsSettled)onDashboardSettled()
    }
    AsyncSurface(if(path==null)AsyncState.Forbidden() else read.value,SkeletonShape.Home){summary->
        if (summary.optBoolean("setupRequired")) {
            val mayConfigure=summary.optBoolean("mayConfigure")
            RoleHero(Persona.Admin,stringResource(R.string.queue_title),stringResource(R.string.school_setup_required),
                stringResource(if(mayConfigure) R.string.school_calendar else R.string.directory_title),actionEnabled=ready) {
                ifCurrent{if(mayConfigure)setup()else directory()}
            }
            de.madrasty.app.comms.NotificationOnboarding(model,openNotificationPreferences)
            return@AsyncSurface
        }
        val today=summary.getString("today")
        val queues=summary.getJSONArray("queues").tableRows().filter { it.getString("key") in queueLabels && it.getString("key")!="noncontinuation_requests" }
        val total=queues.filter{it.optString("state")=="ready"}.sumOf{it.getInt("count").toLong()}
        val unavailable=queues.any{it.optString("state")=="unavailable"}
        val numbers=NumberFormat.getIntegerInstance(Locale.forLanguageTag(language))
        val locale=Locale.forLanguageTag(language)
        val dateFormatter=DateTimeFormatter.ofLocalizedDate(FormatStyle.LONG).withLocale(locale)
        fun date(value:String)=runCatching{LocalDate.parse(value).format(dateFormatter)}.getOrDefault(value)
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){
            Text(isolate(date(today)),style=MaterialTheme.typography.bodySmall)
        }
        if(summary.getString("asOf")!=today)Text(isolate(date(summary.getString("asOf"))),style=MaterialTheme.typography.bodySmall)
        val overview=summary.optJSONObject("overview")
        if(overview!=null){
            val quick=buildList<Triple<Int,Int,()->Unit>>{
                if(!overview.isNull("students")){
                    openStudents?.let{add(Triple(R.string.admin_start_search,R.drawable.ic_comms_search,it))}
                    add(Triple(R.string.admin_start_family,R.drawable.ic_people,addGuardian))
                }
                recordPayment?.let{add(Triple(R.string.receipt_record,R.drawable.ic_more,it))}
                if(overview.optBoolean("mayPublish")){
                    add(Triple(R.string.admin_start_event,R.drawable.ic_attendance,createEvent))
                    add(Triple(R.string.admin_start_announce,R.drawable.ic_messages,announce))
                }
                if(overview.optBoolean("mayIssue"))add(Triple(R.string.admin_start_invoice,R.drawable.ic_more,issue))
            }
            if(quick.isNotEmpty()){
                Text(stringResource(R.string.admin_start_quick),style=MaterialTheme.typography.titleMedium)
                AdminDashboardGrid(quick.size,96.dp){cell->
                    quick.forEach{(label,icon,action)->
                        Card(Modifier.width(cell).clickable(enabled=ready,role=Role.Button,onClick={ifCurrent(action)}),shape=RoundedCornerShape(16.dp)){
                            Column(Modifier.fillMaxWidth().padding(vertical=12.dp,horizontal=4.dp),horizontalAlignment=Alignment.CenterHorizontally,verticalArrangement=Arrangement.spacedBy(6.dp)){
                                Icon(painterResource(icon),null,tint=MaterialTheme.colorScheme.primary,modifier=Modifier.size(24.dp))
                                Text(stringResource(label),style=MaterialTheme.typography.labelSmall)
                            }
                        }
                    }
                }
            }
        }
        val detail=when{
            total>0->stringResource(R.string.admin_start_task_count,numbers.format(total))
            unavailable->stringResource(R.string.queue_unavailable)
            queues.isEmpty()->stringResource(R.string.empty)
            else->stringResource(R.string.admin_start_done)
        }
        val snippets=mutableListOf<String>()
        val allPositiveQueues=queues.filter{it.optString("state")=="ready"&&it.optInt("count")>0}
        val positiveQueues=allPositiveQueues.take(2)
        for(row in positiveQueues){
            snippets.add(numbers.format(row.getInt("count"))+" "+stringResource(queueLabels.getValue(row.getString("key"))))
        }
        val awaitingAttendanceAccess=!singleAttendanceRoutingReady&&positiveQueues.any{singleAttendanceTarget(it,summary.getString("asOf"))!=null}
        fun openHomeQueue(row:JSONObject){ifCurrent{
            val asOf=summary.getString("asOf");val target=singleAttendanceTarget(row,asOf)
            if(target==null||attendanceRouteReady){
                val opener=attendanceOpener
                if(target!=null&&opener!=null)opener(target)
                else openQueue(WorkQueueSelection(row.getString("key"),asOf))
            }
        }}
        AdminRoleHero(stringResource(R.string.queue_title),detail,stringResource(R.string.queue_open),snippets,{ifCurrent(tasks)},
            actionModifier=Modifier.focusRequester(homeTaskFocus),actionEnabled=ready&&!awaitingAttendanceAccess,primaryMetric=total>0,
            highlightActions=positiveQueues.map{row->{openHomeQueue(row)}})
        val additional=allPositiveQueues.drop(2)
        if(additional.isNotEmpty()){
            Text(fm("Weitere offene Aufgaben","مهام مفتوحة أخرى"),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
            PolishGroup{
                additional.forEachIndexed{index,row->
                    if(index>0)HorizontalDivider(Modifier.padding(start=16.dp))
                    val target=singleAttendanceTarget(row,summary.getString("asOf"))
                    PolishRow(title=stringResource(queueLabels.getValue(row.getString("key"))),subtitle=numbers.format(row.getInt("count")),
                        enabled=ready&&(target==null||singleAttendanceRoutingReady),onClick={openHomeQueue(row)})
                }
            }
        }
        de.madrasty.app.comms.NotificationOnboarding(model,openNotificationPreferences)
        if(awaitingAttendanceAccess||!singleAttendanceRoutingReady&&additional.any{singleAttendanceTarget(it,summary.getString("asOf"))!=null}){
            Text(stringResource(if(retrySingleAttendanceRouting==null)R.string.loading else R.string.queue_unavailable),
                Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium)
            retrySingleAttendanceRouting?.let{retry->SchoolButton(stringResource(R.string.retry),retry)}
        }
        LaunchedEffect(restoreTasksFocus,windowFocused,ready){
            if(restoreTasksFocus&&windowFocused&&ready){withFrameNanos{};if(homeTaskFocus.requestFocus())onTasksFocusRestored()}
        }
        if(unavailable){
            if(total>0)Text(stringResource(R.string.queue_unavailable),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodySmall)
            if(ready)SchoolButton(stringResource(R.string.retry),{reload++})
        }
        if(overview!=null){
            val metrics=listOf(Triple("students",R.string.nav_students,R.drawable.ic_people),
                Triple("classes",R.string.admin_start_classes,R.drawable.ic_home),
                Triple("teachers",R.string.admin_start_teachers,R.drawable.ic_people)).filter{!overview.isNull(it.first)}
            if(metrics.isNotEmpty()){
                Text(stringResource(R.string.admin_start_overview),style=MaterialTheme.typography.titleMedium)
                AdminDashboardGrid(metrics.size,116.dp){cell->
                    metrics.forEach{(key,label,icon)->
                        Card(Modifier.width(cell),shape=RoundedCornerShape(16.dp)){
                            Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                                Icon(painterResource(icon),null,tint=MaterialTheme.colorScheme.primary,modifier=Modifier.size(24.dp))
                                Text(isolate(numbers.format(overview.getLong(key))),style=MaterialTheme.typography.headlineSmall.copy(fontFeatureSettings="tnum"))
                                Text(stringResource(label),style=MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                }
            }
            overview.optJSONObject("attendance")?.let{stats->
                val day=stats.getString("date")
                Text(stringResource(if(day==today)R.string.admin_start_today else R.string.admin_start_last),style=MaterialTheme.typography.titleMedium)
                DashboardPanel{
                    Text(date(day),style=MaterialTheme.typography.bodySmall)
                    val present=stats.getLong("present");val late=stats.getLong("late");val absent=stats.getLong("absent")
                    val marked=present+late+absent
                    if(marked>0){
                        val fraction=(present+late).toDouble()/marked
                        val confirmedRate=NumberFormat.getPercentInstance(locale).format(fraction)
                        FlowRow(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(18.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                            androidx.compose.foundation.layout.Box(contentAlignment=Alignment.Center,
                                modifier=Modifier.size(80.dp*LocalDensity.current.fontScale.coerceAtLeast(1f)).clearAndSetSemantics{}){
                                CircularProgressIndicator(progress={fraction.toFloat()},modifier=Modifier.fillMaxSize(),strokeWidth=8.dp)
                                Text(isolate(confirmedRate),style=MaterialTheme.typography.titleMedium)
                            }
                        }
                        DashboardValue(R.string.admin_start_attendance_rate,confirmedRate)
                        DashboardValue(R.string.admin_start_present,numbers.format(present))
                        DashboardValue(R.string.admin_start_late,numbers.format(late))
                        DashboardValue(R.string.admin_start_absent,numbers.format(absent))
                    }else Text(stringResource(R.string.admin_start_no_attendance))
                    Text(stringResource(R.string.admin_start_coverage,numbers.format(stats.getLong("approvedClasses")),numbers.format(stats.getLong("expectedClasses"))),style=MaterialTheme.typography.bodySmall)
                    if(overview.optBoolean("mayMonitor"))TextButton(enabled=ready,onClick={ifCurrent{attendance(day)}}){Text(stringResource(R.string.admin_start_open_attendance))}
                }
            }
            overview.optJSONObject("finance")?.let{stats->
                Text(stringResource(R.string.admin_start_finance),style=MaterialTheme.typography.titleMedium)
                val code=stats.getString("currency")
                val cash=stats.getLong("cash");val bank=stats.getLong("bank")
                val month=YearMonth.parse(stats.getString("month")).format(DateTimeFormatter.ofPattern("LLLL yyyy",locale))
                DashboardPanel{
                    Text(isolate(month)+" · "+stringResource(R.string.admin_start_income),style=MaterialTheme.typography.bodySmall)
                    Text(isolate(formatMoney(cash+bank,code,locale)),style=MaterialTheme.typography.headlineSmall)
                    DashboardValue(R.string.admin_start_cash,formatMoney(cash,code,locale))
                    DashboardValue(R.string.admin_start_bank,formatMoney(bank,code,locale))
                    TextButton(enabled=ready,onClick={ifCurrent(finance)}){Text(stringResource(R.string.admin_start_open_finance))}
                }
            }
            overview.optJSONObject("schoolDays")?.let{days->
                Text(stringResource(R.string.admin_start_next),style=MaterialTheme.typography.titleMedium)
                DashboardPanel{
                    Text(if(days.isNull("next"))stringResource(R.string.admin_start_no_next)else date(days.getString("next")),style=MaterialTheme.typography.titleMedium)
                    if(overview.optBoolean("maySchedule"))TextButton(enabled=ready,onClick={ifCurrent(schedule)}){Text(stringResource(R.string.timetable_title))}
                }
            }
        }
        HomeUpdates(model,language,refresh,{ifCurrent(news)},provided=feed.value,readOnly=!(feed.current&&ready))
        Text(stringResource(R.string.school_events),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
        DashboardPanel{
            AsyncSurface(upcoming.value,SkeletonShape.List){rows->
                val currentEvents=rows.filter{item->
                    val timing=item.optJSONObject("timing")
                    val end=timing?.optJSONObject("end")?:timing?.optJSONObject("start")
                    (end?.optString("date")?:"")>=today
                }.sortedBy{it.optJSONObject("timing")?.optJSONObject("start")?.optString("date")}.take(2)
                if(currentEvents.isEmpty()&&upcoming.current)AsyncSurface<Unit>(AsyncState.Empty()){}
                currentEvents.forEachIndexed{index,item->
                    val copies=item.getJSONObject("copy")
                    val title=(copies.optJSONObject(language)?:copies.optJSONObject(item.getString("sourceLocale")))?.optString("title").orEmpty()
                    val start=item.getJSONObject("timing").getJSONObject("start").getString("date")
                    if(index>0)HorizontalDivider()
                    PolishRow(title=isolate(title),subtitle=isolate(date(start)),enabled=upcoming.current&&ready){
                        ifCurrent{if(upcoming.current)openEventItem(item.getString("id"))}
                    }
                }
            }
            Row(horizontalArrangement=Arrangement.spacedBy(4.dp)){
                TextButton(enabled=upcoming.current&&ready,onClick={ifCurrent{if(upcoming.current)events()}}){Text(stringResource(R.string.school_events))}
            }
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
                val queues=data.getJSONArray("queues").tableRows().filter{it.getString("key")!="noncontinuation_requests"}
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

internal fun nativeTeacherAttendance(row:JSONObject,day:String?=null):Boolean{
    if(row.getBoolean("revoked")||row.getString("kind")!="primary")return false
    if(day!=null&&!(day>=row.getString("from")&&day<row.getString("untilExclusive")))return false
    val caps=row.getJSONArray("capabilities")
    return (0 until caps.length()).any{caps.getString(it) in setOf("attendance.read","attendance.mark","attendance.approve")}
}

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

private data class NativeTeacherHomeTasks(val correctionsNeeded:Int,val missingTeachingGroups:Int)

@Composable
private fun TeacherHome(model:IdentityViewModel,attendance:(String,String?)->Unit,schedule:(String?)->Unit,
    openUpdates:()->Unit,language:String,refresh:Int,onDashboardSettled:()->Unit,openTeachingFollowUp:((NativeHomeTeachingContext)->Unit)?,openTeacherGrading:(()->Unit)?){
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
    val grading=timetablePickerRead(model,"/academics/grading/summary".takeIf{teacher&&openTeacherGrading!=null},revision,expectedPersona=Persona.Teacher){path->
        val taskSummary=model.timetableObject(path)
        fun count(field:String):Int{
            val value=taskSummary.get(field)
            check(value is Int&&value>=0||value is Long&&value in 0L..Int.MAX_VALUE.toLong())
            return (value as Number).toInt()
        }
        NativeTeacherHomeTasks(count("correctionsNeeded"),count("missingTeachingGroups"))
    }
    val settled=!teacher||assignments.settled&&dayRead.settled&&feed.settled&&(openTeacherGrading==null||grading.settled)
    LaunchedEffect(revision,settled){if(settled)onDashboardSettled()}
    val effective=(dayRead.value as? AsyncState.WithContent)?.content
    val scopeDay=effective?.optString("date")?.takeIf(::timetableDate)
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
    val tasks:@Composable ()->Unit={if(teacher&&openTeacherGrading!=null){
        val currentGrading by rememberUpdatedState(grading.current)
        AsyncSurface(grading.value,SkeletonShape.Card){tasks->
            PolishGroup{
                Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                    Text(fm("Unterrichtsaufgaben","مهام التدريس"),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
                    val number=NumberFormat.getIntegerInstance(Locale.forLanguageTag(language))
                    Text(number.format(tasks.correctionsNeeded)+" "+fm(if(tasks.correctionsNeeded==1)"Abgabe wartet auf Korrektur" else "Abgaben warten auf Korrektur",if(tasks.correctionsNeeded==1)"تسليم بانتظار التصحيح" else "تسليمات تنتظر التصحيح"),Modifier.testTag("home-teacher-corrections-needed"),style=MaterialTheme.typography.bodyMedium)
                    if(tasks.correctionsNeeded>0)SchoolButton(fm("Jetzt korrigieren","صحّح الآن"),enabled=grading.current,variant=de.madrasty.app.ui.SchoolButtonVariant.Primary,onClick={if(currentGrading&&model.session?.actor==actor)openTeacherGrading()})
                    // Count assignment/day groups, not individual timetable slots or inferred finished records.
                    if(tasks.missingTeachingGroups>0)Text(fm("Heutige Einsätze ohne Unterrichtsprotokoll","تكليفات تدريس اليوم بلا سجل شرح")+": "+number.format(tasks.missingTeachingGroups),Modifier.testTag("home-teacher-missing-groups"),style=MaterialTheme.typography.bodyMedium)
                    if(tasks.missingTeachingGroups>0&&grading.current)FilledTonalButton(onClick={if(currentGrading&&model.session?.actor==actor)schedule(null)}){
                        Text(fm("Unterrichtsplan ansehen","مراجعة جدول التدريس"))
                    }
                }
            }
        }
    }}
    val currentClock=clock?.takeIf{dayRead.current&&it.day==scopeDay&&it.timezone==zone}
    val noCurrent=currentClock!=null&&effective?.getJSONArray("slots")?.tableRows()?.none{it.getBoolean("teaching")&&it.getInt("start")<=currentClock.minute&&currentClock.minute<it.getInt("end")}==true
    val prioritizeTasks=noCurrent&&grading.current&&((grading.value as? AsyncState.Ready)?.content?.correctionsNeeded?:0)>0
    if(prioritizeTasks)tasks()
    AsyncSurface(if(teacher)dayRead.value else AsyncState.Forbidden(),SkeletonShape.Calendar){today->
        val day=today.optString("date").takeIf(::timetableDate)
        if(day==null)Text(stringResource(R.string.school_setup_required))
        else{
            val lessons=today.getJSONArray("slots").tableRows().filterNot{row->!row.getBoolean("teaching")}
                .sortedBy{it.getInt("start")}
            val activeLessonChoice=if(clock?.timezone==zone&&clock?.day==day)clock?.let{now->prioritizeHomeLessons(lessons,now.minute,{it.getInt("start")},{it.getInt("end")})}else null
            val next=activeLessonChoice?.lessons?.singleOrNull()
            fun openLesson(classId:String){
                if(model.session?.actor==actor&&currentLessons&&liveSchoolDay==day){
                    if(currentAttendance&&currentLessons&&liveAssignments.any{it.getString("classId")==classId&&nativeTeacherAttendance(it,day)})attendance(classId,day)
                    else schedule(null)
                }
            }
            fun followUp(row:JSONObject):NativeHomeTeachingContext?{
                if(openTeachingFollowUp==null||!dayRead.current||!assignments.current||activeLessonChoice==null||activeLessonChoice.kind!=HomeLessonKind.Current||activeLessonChoice.lessons.none{it.getString("id")==row.getString("id")})return null
                return nativeHomeTeachingContext(row,eligible,day)
            }
            fun openFollowUp(row:JSONObject){
                val local=zone?.let{nativeSchoolHomeClock(it,Instant.now())}
                if(model.session?.actor==actor&&currentLessons&&currentAttendance&&liveSchoolDay==day&&local!=null&&local.day==day&&local.minute>=row.getInt("start")&&local.minute<row.getInt("end"))
                    nativeHomeTeachingContext(row,liveAssignments,day)?.let{openTeachingFollowUp?.invoke(it)}
            }
            if(next!=null){
                val classId=next.getString("classId")
                val opensAttendance=assignments.current&&eligible.any{it.getString("classId")==classId&&nativeTeacherAttendance(it,day)}
                RoleHero(Persona.Teacher,if(activeLessonChoice?.kind==HomeLessonKind.Current)fm("Jetzt","الآن") else fm("Als Nächstes","الحصة التالية"),
                    isolate("${formatMinutes(next.getInt("start"))} – ${formatMinutes(next.getInt("end"))}")+" · "+isolate(next.getString("className$suffix"))+
                        " · "+isolate(next.getString("subjectName$suffix")),
                    stringResource(if(opensAttendance)R.string.home_open_lesson else R.string.timetable_title),
                    actionEnabled=dayRead.current){openLesson(classId)}
                if(followUp(next)!=null)SchoolButton(stringResource(R.string.home_lesson_follow_up),onClick={openFollowUp(next)})
            }
            PolishGroup{
                Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                    Text(stringResource(R.string.home_lessons_today),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
                    Text(isolate(LocalDate.parse(day).format(formatter)),style=MaterialTheme.typography.bodyMedium)
                    if(lessons.isNotEmpty()&&dayRead.current&&clock?.day==day&&clock?.timezone==zone)Text(fm("Geplante Unterrichtsstunden","الحصص المجدولة")+": "+NumberFormat.getIntegerInstance(Locale.forLanguageTag(language)).format(lessons.size),style=MaterialTheme.typography.bodySmall)
                    if(activeLessonChoice!=null&&activeLessonChoice.lessons.size>1)Text(stringResource(R.string.home_choose_lesson))
                    if(lessons.isEmpty()&&dayRead.current)
                        Text(stringResource(R.string.home_no_lessons),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
                    lessons.forEach{row->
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
                        HomeLesson(row,suffix,teacherLesson=true,status=status,enabled=dayRead.current,open={openLesson(row.getString("classId"))})
                        if(next==null&&followUp(row)!=null)SchoolButton(stringResource(R.string.home_lesson_follow_up),onClick={openFollowUp(row)})
                    }
                    FilledTonalButton(enabled=dayRead.current,onClick={if(currentLessons&&model.session?.actor==actor)schedule(null)}){
                        Text(stringResource(R.string.timetable_title))
                    }
                }
            }
        }
    }
    if(!prioritizeTasks)tasks()
    AsyncSurface(if(teacher)assignments.value else AsyncState.Forbidden(),SkeletonShape.Records){rows->
        Text(stringResource(R.string.teaching_overview),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
        if(rows.isEmpty()&&assignments.current)Text(stringResource(R.string.no_teaching_assignments),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
        else if(rows.isNotEmpty())PolishGroup{
            Column(Modifier.fillMaxWidth()){
                rows.forEachIndexed{index,row->key(row.getString("id")){
                    if(index>0)HorizontalDivider(Modifier.padding(start=52.dp,end=16.dp))
                    val reviewable=nativeTeacherAttendance(row,scopeDay.takeIf{dayRead.current})
                    val detail=when{
                        row.getBoolean("substitute")->stringResource(R.string.assignment_substitute)
                        row.getString("kind")=="primary"->stringResource(R.string.assignment_primary)
                        !row.isNull("subjectName$suffix")->row.getString("subjectName$suffix")
                        else->stringResource(R.string.staff_role_teacher)
                    }
                    PolishRow(title=isolate(row.getString("className$suffix")),subtitle=isolate(detail),enabled=assignments.current,
                        leading={Icon(painterResource(if(reviewable)R.drawable.ic_attendance else R.drawable.ic_calendar),null)},
                        onClick={if(currentAttendance&&model.session?.actor==actor){
                            val verified=liveAssignments.firstOrNull{it.getString("id")==row.getString("id")}
                            val currentDay=liveSchoolDay.takeIf{currentLessons}
                            if(verified!=null){
                                if(nativeTeacherAttendance(verified,currentDay))attendance(verified.getString("classId"),currentDay)
                                else schedule(null)
                            }
                        }})
                }}
            }
        }
    }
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

private data class GuardianHomeHints(val schoolDate:String,val checkedAt:String,val attendance:String,val homework:String,val exam:String,val fee:String,val dueDates:Map<Int,String>,val visibleItemCount:Int?,val recentChildNotice:String?)

// The absence entry remains first. Only confirmed visible dates order the other links.
private fun guardianHomeDueOrder(summary:GuardianHomeHints?):List<Int> = listOf(R.string.homework_title,R.string.exam_title,R.string.parent_finance)
    .sortedBy{summary?.dueDates?.get(it)?:"9999-12-31"}

// Only the confirmed selected-child response can create hints. A malformed
// or unavailable section never turns into a false absence or zero balance.
private fun parseGuardianHomeHints(row:JSONObject?,current:Boolean,locale:Locale):GuardianHomeHints?{
    if(!current||row?.optString("state")!="ready")return null
    val ar=locale.language=="ar"
    fun word(de:String,arabic:String)=if(ar)arabic else de
    fun date(value:String):String{check(timetableDate(value));return isolate(formatSchoolDate(value,locale))}
    fun title(value:JSONObject):String{canonicalWorkId(value.getString("id"));val text=value.getString("title");check(text.isNotBlank()&&text.length<=200);return isolate(text)}
    return runCatching{
        val schoolDate=row.getString("schoolDate");check(timetableDate(schoolDate))
        val checkedAt=row.getString("checkedAt");Instant.parse(checkedAt)
        val attendance=row.getJSONObject("attendance")
        val status=when(attendance.getString("state")){
            "recorded"->when(attendance.getString("status")){
                "present"->word("Anwesend","حاضر")
                "late"->word("Verspätet","متأخر")
                "absent_unexcused"->word("Unentschuldigt abwesend","غائب دون عذر")
                "absent_excused"->word("Entschuldigt abwesend","غائب بعذر")
                else->error("Unknown attendance status")
            }
            "not_recorded"->word("Nicht erfasst","غير مسجل")
            "cancelled"->word("Ausgefallen","ملغى")
            "unavailable"->word("Nicht verfügbar","غير متاح")
            else->error("Unknown attendance state")
        }
        val work=row.getJSONObject("homework")
        val homework=when(work.getString("state")){
            "upcoming"->title(work)+" · "+date(work.getString("dueDate"))
            "none"->word("Keine kommende Hausaufgabe","لا يوجد واجب قادم")
            else->error("Unknown homework state")
        }
        val examRow=row.getJSONObject("exam")
        val exam=when(examRow.getString("state")){
            "upcoming"->{val time=if(examRow.isNull("time"))null else examRow.getString("time").also{check(Regex("(?:[01][0-9]|2[0-3]):[0-5][0-9]").matches(it))};title(examRow)+" · "+date(examRow.getString("date"))+(time?.let{" · "+isolate(it)}?:"")}
            "none"->word("Keine kommende Prüfung","لا يوجد اختبار قادم")
            else->error("Unknown exam state")
        }
        val invoice=row.getJSONObject("fee")
        val fee=when(invoice.getString("state")){
            "open"->{canonicalWorkId(invoice.getString("id"));val value=invoice.get("balanceMinor");check(value is Number);val amount=value.toDouble();check(amount.isFinite()&&amount>0&&amount<=9007199254740991.0&&amount%1.0==0.0);val currency=invoice.getString("currency");check(Regex("[A-Z]{3}").matches(currency));isolate(formatMoney(amount.toLong(),currency,locale))+" · "+date(invoice.getString("dueDate"))}
            "no_visible_open_invoice"->word("Keine sichtbare offene Rechnung","لا توجد فاتورة مفتوحة ضمن صلاحياتك")
            else->error("Unknown fee state")
        }
        val dueDates=buildMap{
            if(work.getString("state")=="upcoming")put(R.string.homework_title,work.getString("dueDate"))
            if(examRow.getString("state")=="upcoming")put(R.string.exam_title,examRow.getString("date"))
            if(invoice.getString("state")=="open")put(R.string.parent_finance,invoice.getString("dueDate"))
        }
        val childNotice=row.optJSONObject("recentChildNotice")?.let{notice->
            Instant.parse(notice.getString("createdAt"))
            when(notice.getString("template")){
                "attendance_unexcused"->word("Anwesenheitshinweis","إشعار حضور")
                "attendance_corrected"->word("Anwesenheit aktualisiert","تحديث الحضور")
                "arrival_confirmed"->word("Ankunft bestätigt","تم تأكيد الوصول")
                "exam_scheduled"->word("Prüfungstermin","موعد اختبار")
                "homework_assigned"->word("Neue Hausaufgabe","واجب جديد")
                "homework_updated"->word("Hausaufgabe aktualisiert","تحديث واجب")
                "result_published"->word("Veröffentlichtes Ergebnis","نتيجة منشورة")
                "result_corrected"->word("Ergebnis aktualisiert","تحديث نتيجة")
                else->error("Unknown child notice")
            }
        }
        GuardianHomeHints(schoolDate,checkedAt,status,homework,exam,fee,dueDates,row.opt("visibleItemCount")?.let{value->(value as? Number)?.toDouble()?.takeIf{it>=0&&it<=Int.MAX_VALUE&&it%1.0==0.0}?.toInt()},childNotice)
    }.getOrNull()
}

@Composable
private fun GuardianHome(
    model:IdentityViewModel,chosen:String?,pick:(String)->Unit,profile:(String)->Unit,
    schedule:(String?)->Unit,excuse:(String)->Unit,homework:(String)->Unit,exams:(String)->Unit,finance:(String)->Unit,
    language:String,refresh:Int,openUpdates:()->Unit,onDashboardSettled:()->Unit,
){
    val actor=model.session?.actor
    val guardian=actor?.persona==Persona.Guardian
    var clockRevision by remember(actor){mutableIntStateOf(0)}
    val revision=refresh+clockRevision+model.attendanceNetworkRevision
    var confirmedChild by remember(actor){mutableStateOf<String?>(null)}
    val roster=timetablePickerRead(model,"/me/children?limit=100&home=1".takeIf{guardian},revision,expectedPersona=Persona.Guardian){path->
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
        "/comms/feed?limit=2&locale=${if(language=="de")"de" else "ar"}&filter=all".takeIf{childScope!=null},
        revision,expectedPersona=Persona.Guardian,paused=!scopeReady,fetch=model::records)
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
        fun countLabel(count:Int)= (if(language=="ar")"واجبات واختبارات قادمة وفواتير مفتوحة: " else "Kommende Aufgaben, Prüfungen und offene Rechnungen: ")+java.text.NumberFormat.getIntegerInstance(locale).format(count)
        val choices=records.map{ScopeOption(it.getString("id"),it.getString("displayName"),parseGuardianHomeHints(it.optJSONObject("homeSummary"),roster.current,locale)?.visibleItemCount?.let(::countLabel))}
        when{
            refused->{
                AsyncSurface<Unit>(AsyncState.Forbidden()){}
                if(roster.current&&choices.isNotEmpty())GuardianChildPicker(choices.orEmpty(),null,stringResource(R.string.timetable_child),::choose)
            }
            selection.state==NativeGuardianHomeState.Empty->AsyncSurface<Unit>(AsyncState.Empty()){}
            childLookupPending->if(roster.value is AsyncState.Refreshing)AsyncSurface<Unit>(AsyncState.InitialLoading(SkeletonShape.Home)){}
            child!=null&&childScope==selection.id&&childScope!=null->{
                val suffix=if(language=="de")"De" else "Ar"
                val classroom=child.optJSONObject("currentClass")?.getString("name$suffix")
                val detail=classroom?:stringResource(R.string.nav_children)
                GuardianRoleHero(child.getString("displayName"),detail,stringResource(R.string.home_child_action),choices,childScope,
                    ::choose,actionEnabled=scopeReady,pickerEnabled=scopeReady){
                    if(guardianCurrent&&activeChild==childScope&&model.session?.actor==actor)profile(childScope)
                }
                val summary=parseGuardianHomeHints(child.optJSONObject("homeSummary"),scopeReady,locale)
                Text(stringResource(R.string.home_guardian_actions),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
                PolishGroup{
                    Column(Modifier.fillMaxWidth()){
                        Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                            if(summary!=null){
                                val label=if(language=="ar")"الحضور" else "Anwesenheit"
                                Text(label+" · "+isolate(formatSchoolDate(summary.schoolDate,locale))+": "+summary.attendance,Modifier.testTag("home-summary-attendance").semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium)
                                ConfirmedAt(summary.checkedAt)
                            }else Text(if(language=="ar")"تعذر التحقق من ملخص الطفل" else "Kinderübersicht derzeit nicht verfügbar",Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium)
                        }
                        val dueOrder=guardianHomeDueOrder(summary)
                        listOf(R.string.excuse_title to excuse,R.string.homework_title to homework,R.string.exam_title to exams,R.string.parent_finance to finance)
                            .sortedBy{if(it.first==R.string.excuse_title)3 else dueOrder.indexOf(it.first)}
                            .forEachIndexed{index,(label,action)->
                                if(index>0)HorizontalDivider(Modifier.padding(start=16.dp,end=16.dp))
                                val (part,hint)=when(label){R.string.homework_title->"homework" to summary?.homework;R.string.exam_title->"exam" to summary?.exam;R.string.parent_finance->"fee" to summary?.fee;else->null to null}
                                PolishRow(title=stringResource(label),subtitle=hint,modifier=if(part!=null)Modifier.testTag("home-summary-$part") else Modifier,enabled=scopeReady,trailing={Icon(painterResource(R.drawable.ic_chevron_end),null,Modifier.size(16.dp))},onClick={
                                    if(guardianCurrent&&activeChild==childScope&&model.session?.actor==actor)action(childScope)
                                })
                            }
                        if(summary!=null)Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                            summary.visibleItemCount?.let{Text(if(it==0)if(language=="ar")"لا توجد مهام مطلوبة حاليًا" else "Derzeit keine Aufgaben erforderlich" else countLabel(it),Modifier.testTag("home-summary-count"),style=MaterialTheme.typography.bodySmall)}
                            summary.recentChildNotice?.let{title->Text((if(language=="ar")"إشعار حديث لهذا الطفل: " else "Aktueller Hinweis zu diesem Kind: ")+title,Modifier.testTag("home-summary-notice"),style=MaterialTheme.typography.bodySmall)}
                        }
                    }
                }
                AsyncSurface(dayRead.value,SkeletonShape.Calendar){value->
                    val day=value.optString("date").takeIf(::timetableDate)
                    if(day==null)Text(stringResource(R.string.school_setup_required))
                    else PolishGroup{
                        val lessons=value.getJSONArray("slots").tableRows().filter{it.getString("date")==day&&it.getBoolean("teaching")}
                            .sortedBy{it.getInt("start")}
                        Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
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
                HomeUpdates(model,language,refresh,{if(guardianCurrent&&model.session?.actor==actor)openUpdates()},
                    provided=feed.value,readOnly=!(scopeReady&&feed.current))
            }
        }
    }
}

@Composable
private fun HomeLesson(row:JSONObject,suffix:String,teacherLesson:Boolean=false,status:String?=null,enabled:Boolean=true,open:(()->Unit)?=null){
    val actionModifier=if(open!=null)Modifier.fillMaxWidth().heightIn(min=56.dp).clickable(enabled=enabled,role=Role.Button,onClick=open)else Modifier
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
