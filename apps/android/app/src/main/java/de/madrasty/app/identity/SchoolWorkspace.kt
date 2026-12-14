package de.madrasty.app.identity

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Scaffold
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import de.madrasty.app.ui.SchoolNavigationBar
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.runtime.key
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.ListItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import de.madrasty.app.ui.GuardianSelection
import de.madrasty.app.ui.SchoolPartition
import de.madrasty.app.ui.LocalGuardianSelection
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.academics.CurriculumScreen
import de.madrasty.app.academics.AdminClassMonitorScreen
import de.madrasty.app.academics.AcademicReportScreen
import de.madrasty.app.academics.ReportTarget
import de.madrasty.app.academics.EvaluationScreen
import de.madrasty.app.academics.ExamScreen
import de.madrasty.app.academics.HomeworkScreen
import de.madrasty.app.academics.GradebookScreen
import de.madrasty.app.academics.TeachingActivityScreen
import de.madrasty.app.attendance.AttendanceHistoryScreen
import de.madrasty.app.attendance.CommittedAttendanceHistory
import de.madrasty.app.attendance.DailySheetScreen
import de.madrasty.app.attendance.FamilyExcuseScreen
import de.madrasty.app.attendance.OfflineAttendanceScreen
import de.madrasty.app.attendance.SupervisorAttendanceScreen
import de.madrasty.app.comms.BroadcastHub
import de.madrasty.app.comms.BroadcastThreadLink
import de.madrasty.app.comms.ChatThreadCounts
import de.madrasty.app.comms.NotificationAction
import de.madrasty.app.comms.NotificationCenter
import de.madrasty.app.comms.PushSessionBinding
import de.madrasty.app.comms.PublicationSection
import de.madrasty.app.comms.SchoolPublicationScreen
import de.madrasty.app.finance.BankSettings
import de.madrasty.app.finance.FeeSettings
import de.madrasty.app.finance.IssueInvoices
import de.madrasty.app.finance.InvoiceDetails
import de.madrasty.app.finance.FamilyFinanceScreen
import de.madrasty.app.finance.FamilyFinanceNavigation
import de.madrasty.app.finance.RecordPayment
import de.madrasty.app.finance.Reconciliation
import de.madrasty.app.finance.ReceiptDetails
import de.madrasty.app.finance.FinanceReports
import de.madrasty.app.finance.StopQueue
import de.madrasty.app.finance.StopReview
import de.madrasty.app.finance.financeObject
import de.madrasty.app.navigation.SchoolResourceLink
import de.madrasty.app.navigation.SchoolResourceKind
import de.madrasty.app.navigation.navigationTarget
import de.madrasty.app.navigation.resolveSchoolResource
import de.madrasty.app.comms.ReportQueue
import de.madrasty.app.comms.mayReviewChatReports
import de.madrasty.app.comms.ThreadInbox
import de.madrasty.app.comms.CommunicationFeed
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Icon
import androidx.compose.ui.res.painterResource
import de.madrasty.app.comms.ThreadInboxState
import de.madrasty.app.comms.NativeChatDrafts
import de.madrasty.app.comms.NativeChatDraft
import de.madrasty.app.comms.ThreadScreen
import de.madrasty.app.school.CalendarScreen
import de.madrasty.app.school.ChildrenScreen
import de.madrasty.app.school.EnrollmentScreen
import de.madrasty.app.school.FamiliesScreen
import de.madrasty.app.school.ImportScreen
import de.madrasty.app.school.SchoolHomeScreen
import de.madrasty.app.school.AdminTasksScreen
import de.madrasty.app.school.SchoolWorkQueueScreen
import de.madrasty.app.school.SchoolWorkTarget
import de.madrasty.app.school.StaffAssignmentsScreen
import de.madrasty.app.school.TimetableScreen
import de.madrasty.app.school.CommittedTimetableWeek
import de.madrasty.app.school.WorkQueueSelection
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.SchoolWorkspaceTheme
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.LocalScreenMode
import de.madrasty.app.ui.ScreenMode
import de.madrasty.app.ui.ScreenKind
import de.madrasty.app.ui.SchoolShell
import de.madrasty.app.ui.SchoolTab
import de.madrasty.app.ui.InterfaceLanguageWorkspace
import kotlinx.coroutines.CancellationException
import org.json.JSONObject

internal sealed interface WorkspacePage {
    data object Tabs : WorkspacePage
    data object Account : WorkspacePage
    data object Profile : WorkspacePage
    data object Security : WorkspacePage
    data class Credential(val action:String):WorkspacePage
    data object Directory : WorkspacePage
    data object Updates : WorkspacePage
    data class Thread(val id:String) : WorkspacePage
    data object MessageReports : WorkspacePage
    data object Bank : WorkspacePage
    data class FeeSettings(val student: String? = null) : WorkspacePage
    data class IssueInvoices(val student: String? = null,val period:String?=null,val family:String?=null,val custom:Boolean=false) : WorkspacePage
    data class Invoices(val id: String? = null, val student: String? = null, val period: String? = null,val status:String="",val family:String?=null,val all:Boolean=false) : WorkspacePage
    data class Payment(val invoice: String? = null) : WorkspacePage
    data class Receipts(val id: String? = null, val state: String? = null) : WorkspacePage
    data class FinanceReport(val student: String? = null,val period:String?=null) : WorkspacePage
    data class Stops(val id: String? = null, val student: String? = null) : WorkspacePage
    data class StopReviews(val id: String? = null) : WorkspacePage
    data class Broadcasts(val announcement:String?=null) : WorkspacePage
    data class Notifications(val notice:String?=null) : WorkspacePage
    data class ResourceUnavailable(val retry: SchoolResourceLink? = null) : WorkspacePage
    data class Publication(val section:PublicationSection,val item:String?=null,val create:Boolean=false,val managed:Boolean=false,val day:String?=null,val classId:String?=null) : WorkspacePage
    data object Calendar : WorkspacePage
    data class Enrollment(val student:String?=null) : WorkspacePage
    data class AttendanceReview(val classId:String?=null,val date:String?=null) : WorkspacePage
    data class AttendanceHistory(val child:String?=null,val classId:String?=null,val rowId:String?=null) : WorkspacePage
    data object OfflineAttendance : WorkspacePage
    data class Excuse(val child: String,val date:String?=null) : WorkspacePage
    data object AcademicMonitor : WorkspacePage
    data class Curriculum(val child:String?=null,val lesson:String?=null) : WorkspacePage
    data class Homework(val child:String?=null,val work:String?=null) : WorkspacePage
    data class Gradebook(val work:String?=null) : WorkspacePage
    data class AcademicWork(val child:String?=null,val activity:String?=null) : WorkspacePage
    data class Report(val pupil:String?=null,val yearId:String?=null) : WorkspacePage
    data class Evaluations(val child:String?=null,val entry:String?=null) : WorkspacePage
    data class Exams(val child:String?=null,val entry:String?=null) : WorkspacePage
    data class Timetable(val child: String? = null,val date:String?=null) : WorkspacePage
    data class Invitations(val batch: String? = null, val id: String? = null) : WorkspacePage
    data class Import(val job: String? = null) : WorkspacePage
    data class Assignments(val classTarget: SchoolWorkTarget.ClassAssignment? = null) : WorkspacePage
    data class Family(val student: String? = null,val guardian: String? = null,val link: String? = null,val addGuardian:Boolean = false,val group:String?=null) : WorkspacePage
    data object AdminTasks : WorkspacePage
    data class Queue(val selection: WorkQueueSelection) : WorkspacePage
}

// Presentation only: callers, routes and rights remain owned by SchoolNavigation.
private fun workspaceScreenKind(page: WorkspacePage, notificationHasTabCaller: Boolean = false): ScreenKind = when (page) {
    WorkspacePage.Tabs -> ScreenKind.Root
    WorkspacePage.Account, WorkspacePage.Profile, WorkspacePage.Security, is WorkspacePage.Credential -> ScreenKind.Account
    is WorkspacePage.Thread -> ScreenKind.Thread
    WorkspacePage.OfflineAttendance, is WorkspacePage.ResourceUnavailable -> ScreenKind.Offline
    WorkspacePage.Bank, is WorkspacePage.IssueInvoices, is WorkspacePage.Payment, is WorkspacePage.Excuse, is WorkspacePage.Import -> ScreenKind.Task
    is WorkspacePage.Notifications -> if (notificationHasTabCaller) ScreenKind.Browse else ScreenKind.Account
    is WorkspacePage.Publication -> if (page.create) ScreenKind.Task else ScreenKind.Browse
    is WorkspacePage.Gradebook -> if (page.work != null) ScreenKind.Task else ScreenKind.Browse
    is WorkspacePage.Family -> if (page.addGuardian) ScreenKind.Task else ScreenKind.Browse
    else -> ScreenKind.Browse
}

private fun WorkspacePage.isLegacyAcademicPage()=when(this){
    is WorkspacePage.Gradebook,is WorkspacePage.Homework,is WorkspacePage.Report,
    is WorkspacePage.Exams,is WorkspacePage.Evaluations,is WorkspacePage.AcademicWork,is WorkspacePage.Curriculum->true
    else->false
}

/** Tab ownership affects presentation only; rights.allows and server checks remain authoritative. */
internal fun workspaceTabOwner(page: WorkspacePage, persona: Persona, caller: SchoolTab): SchoolTab =
    if (persona != Persona.Guardian) caller else when (page) {
        is WorkspacePage.Timetable, is WorkspacePage.Report, is WorkspacePage.Exams,
        is WorkspacePage.Evaluations, is WorkspacePage.Homework, is WorkspacePage.AcademicWork,
        is WorkspacePage.Curriculum, is WorkspacePage.AttendanceHistory, is WorkspacePage.Excuse,
        is WorkspacePage.Stops, is WorkspacePage.FinanceReport, is WorkspacePage.Invoices,
        is WorkspacePage.Receipts, WorkspacePage.OfflineAttendance -> SchoolTab.Children
        is WorkspacePage.Thread, WorkspacePage.Directory -> SchoolTab.Messages
        else -> caller
    }

internal data class KinderBrowsePosition(val child:String,val scroll:Int,val focusedAction:Int?)

@Stable
internal class SchoolNavigation {
    var communicationSection by mutableStateOf("chat")
    val inbox=ThreadInboxState()
    val chatDrafts=NativeChatDrafts()
    val familyFinance=FamilyFinanceNavigation()
    var page by mutableStateOf<WorkspacePage>(WorkspacePage.Tabs)
        private set
    private val previous = mutableListOf<WorkspacePage>()
    private val tabBrowse = mutableMapOf<SchoolTab,WorkspacePage>()
    private var restoredGuardianAttendance: WorkspacePage.AttendanceHistory? = null

    /** Called only after a successful authoritative list excludes the resumed child. */
    fun discardDeniedAttendanceResume(route: WorkspacePage.AttendanceHistory) {
        if (route.child == null || page != route || restoredGuardianAttendance != route) return
        restoredGuardianAttendance = null
        discardTabBrowse(tab)
        discardBrowseFilters(route)
        clearKinderBrowse()
        if (child == route.child) child = null
        previous.clear()
        page = WorkspacePage.Tabs
    }
    // SchoolNavigation is replaced at the actor/session boundary.
    private var kinderBrowsePosition:KinderBrowsePosition?=null
    fun parkKinderBrowse(position:KinderBrowsePosition){kinderBrowsePosition=position}
    fun clearKinderBrowse(){kinderBrowsePosition=null}
    fun takeKinderBrowse(child:String):KinderBrowsePosition? =
        kinderBrowsePosition?.takeIf{it.child==child}.also{clearKinderBrowse()}
    // Session-local typed snapshots only: no editor, API data, or draft is saved.
    private val financeMonths = mutableMapOf<WorkspacePage.FinanceReport,String>()
    private val attendanceFilters = mutableMapOf<WorkspacePage.AttendanceHistory,CommittedAttendanceHistory>()
    private val timetableWeeks = mutableMapOf<WorkspacePage.Timetable,CommittedTimetableWeek>()

    fun financeMonth(route:WorkspacePage.FinanceReport)=financeMonths[route]
    fun storeFinanceMonth(route:WorkspacePage.FinanceReport,value:String){financeMonths[route]=value}
    fun attendanceFilter(route:WorkspacePage.AttendanceHistory)=attendanceFilters[route]
    fun storeAttendanceFilter(route:WorkspacePage.AttendanceHistory,value:CommittedAttendanceHistory){attendanceFilters[route]=value}
    fun timetableWeek(route:WorkspacePage.Timetable)=timetableWeeks[route]
    fun storeTimetableWeek(route:WorkspacePage.Timetable,value:CommittedTimetableWeek){timetableWeeks[route]=value}

    private fun discardBrowseFilters(route:WorkspacePage){
        when(route){
            is WorkspacePage.FinanceReport -> financeMonths.remove(route)
            is WorkspacePage.AttendanceHistory -> attendanceFilters.remove(route)
            is WorkspacePage.Timetable -> timetableWeeks.remove(route)
            else -> Unit
        }
    }

    private fun discardTabBrowse(tab:SchoolTab){
        tabBrowse.remove(tab)?.let(::discardBrowseFilters)
    }
    var tab by mutableStateOf(SchoolTab.Home)
    var child by mutableStateOf<String?>(null)
    var attendanceClass by mutableStateOf<String?>(null)
    var attendanceDate by mutableStateOf<String?>(null)
    var workDate by mutableStateOf("")

    // This is a one-use UI return token, not a stored route or draft.
    private data class CalendarKeyboardReturn(val actor:SchoolPartition,val returning:Boolean=false)
    private var calendarKeyboardReturn by mutableStateOf<CalendarKeyboardReturn?>(null)
    fun clearCalendarKeyboardReturn(){calendarKeyboardReturn=null}
    fun openCalendarFromKeyboard(actor:SchoolPartition){
        if(actor.persona!=Persona.Admin||page!=WorkspacePage.Tabs||tab!=SchoolTab.More||previous.isNotEmpty())return
        open(WorkspacePage.Calendar)
        calendarKeyboardReturn=CalendarKeyboardReturn(actor)
    }
    fun hasCalendarKeyboardReturn(actor:SchoolPartition)=
        page==WorkspacePage.Tabs&&tab==SchoolTab.More&&calendarKeyboardReturn==CalendarKeyboardReturn(actor,returning=true)
    fun consumeCalendarKeyboardReturn(actor:SchoolPartition):Boolean {
        if(!hasCalendarKeyboardReturn(actor))return false
        clearCalendarKeyboardReturn()
        return true
    }

    fun open(next: WorkspacePage) {
        clearCalendarKeyboardReturn()
        if(page==next)return
        restoredGuardianAttendance = null
        if(tab==SchoolTab.Children)clearKinderBrowse()
        discardBrowseFilters(next)
        previous.add(page)
        page = next
    }
    fun replace(next:WorkspacePage){if(page!=next){clearCalendarKeyboardReturn();restoredGuardianAttendance=null;discardBrowseFilters(page);discardBrowseFilters(next);page=next}}
    fun back() {
        val restoreCalendar=calendarKeyboardReturn?.takeIf{
            !it.returning&&page==WorkspacePage.Calendar&&tab==SchoolTab.More&&previous.singleOrNull()==WorkspacePage.Tabs
        }
        restoredGuardianAttendance = null
        discardBrowseFilters(page)
        page = previous.removeLastOrNull() ?: WorkspacePage.Tabs
        calendarKeyboardReturn=restoreCalendar?.copy(returning=true)
    }
    fun choose(next: SchoolTab) {
        clearCalendarKeyboardReturn()
        tab = next
        attendanceClass = null
        attendanceDate = null
    }
    fun hasTabCaller() = previous.lastOrNull()?.let {
        val kind = workspaceScreenKind(it)
        kind == ScreenKind.Root || kind == ScreenKind.Browse
    } == true
    fun activeTab(persona: Persona): SchoolTab = (previous + page).fold(tab) { caller, next -> workspaceTabOwner(next, persona, caller) }
    fun switchRoot(next: SchoolTab) {
        restoredGuardianAttendance = null
        // A deliberate Children root jump never resumes a parked viewport.
        if (next == SchoolTab.Children) clearKinderBrowse()
        // Keep the existing behavior for other suspended tab families.
        (previous+page).forEach(::discardBrowseFilters)
        previous.clear()
        page = WorkspacePage.Tabs
        choose(next)
    }

    /** Restore only direct, clean browse details. Task/overlay/deep-link stacks are never saved here. */
    fun selectBrowseTab(next: SchoolTab, persona: Persona, allows: (WorkspacePage) -> Boolean) {
        clearCalendarKeyboardReturn()
        val currentTab = activeTab(persona)
        if (next == currentTab) {
            if (page != WorkspacePage.Tabs) {
                restoredGuardianAttendance = null
                discardTabBrowse(next)
                (previous+page).forEach(::discardBrowseFilters)
                previous.clear()
                tab = next
                page = WorkspacePage.Tabs
            }
            return
        }
        val cleanDetail = when (val current = page) {
            is WorkspacePage.AttendanceHistory, is WorkspacePage.FinanceReport,
            is WorkspacePage.Invoices, is WorkspacePage.Timetable -> current
            else -> null
        }
        if (cleanDetail != null && previous.size == 1 && previous[0] == WorkspacePage.Tabs && allows(cleanDetail)) {
            tabBrowse.put(currentTab,cleanDetail)?.takeIf{it!=cleanDetail}?.let(::discardBrowseFilters)
        } else {
            discardTabBrowse(currentTab)
            (previous+page).forEach(::discardBrowseFilters)
        }
        val remembered = tabBrowse[next]?.takeIf(allows)
        if (remembered == null) discardTabBrowse(next)
        previous.clear()
        tab = next
        if (remembered != null) previous.add(WorkspacePage.Tabs)
        restoredGuardianAttendance = if (persona == Persona.Guardian) remembered as? WorkspacePage.AttendanceHistory else null
        page = remembered ?: WorkspacePage.Tabs
    }
    fun openWork(target: SchoolWorkTarget) {
        open(when(target){
            is SchoolWorkTarget.BouncedInvite -> WorkspacePage.Invitations(id=target.id)
            is SchoolWorkTarget.AttendanceSheet -> WorkspacePage.AttendanceReview(target.classId,target.date)
            is SchoolWorkTarget.EnrollmentStop -> WorkspacePage.Stops(id=target.id)
            is SchoolWorkTarget.ReceiptMatch -> WorkspacePage.Receipts(id=target.id)
            is SchoolWorkTarget.ClassAssignment -> WorkspacePage.Assignments(target)
            is SchoolWorkTarget.FamilyImport -> WorkspacePage.Import(target.jobId)
            is SchoolWorkTarget.GuardianLink -> WorkspacePage.Family(guardian=target.guardianId,link=target.linkId)
        })
    }
    fun openThread(id:String)=open(WorkspacePage.Thread(id))
    fun selectSplitThread(id:String){if(page is WorkspacePage.Thread)page=WorkspacePage.Thread(id)else openThread(id)}
    fun openThreadWithDraft(id:String,body:String,voice:Boolean){chatDrafts.write(id,NativeChatDraft(body,openMedia=!voice));openThread(id)}
    fun openNoticeTarget(target:JSONObject):Boolean{
        val id=target.getString("id")
        val childId=target.optString("childId").takeIf{it.isNotBlank()}
        val page=when(target.getString("kind")){
            "thread"->WorkspacePage.Thread(id)
            "broadcast"->WorkspacePage.Broadcasts(id)
            "news"->WorkspacePage.Publication(PublicationSection.News,id)
            "event"->WorkspacePage.Publication(PublicationSection.Events,id)
            "timetable"->WorkspacePage.Timetable(childId,target.getString("date"))
            "calendar_day"->WorkspacePage.Publication(PublicationSection.Events,day=target.getString("date"),classId=id)
            "child"->{
                back()
                choose(SchoolTab.Children)
                child=id
                return true
            }
            "attendance"->WorkspacePage.AttendanceHistory(child=childId,rowId=id)
            "exam"->WorkspacePage.Exams(childId,id)
            "evaluation"->WorkspacePage.Evaluations(childId,id)
            "activity"->WorkspacePage.AcademicWork(childId,id)
            "homework"->WorkspacePage.Homework(childId,id)
            "invoice"->WorkspacePage.Invoices(id=id)
            "receipt"->WorkspacePage.Receipts(id=id)
            "fee_stop"->WorkspacePage.Stops(id=id)
            else->return false
        }
        open(page)
        return true
    }
    fun openReportSource(target:ReportTarget){
        val next=when(target.kind){
            "attendance"->if(target.child==null)WorkspacePage.AttendanceHistory(rowId=target.id) else WorkspacePage.AttendanceHistory(child=target.child)
            "teaching"->WorkspacePage.Curriculum(target.child,target.id)
            "activity"->WorkspacePage.AcademicWork(target.child,target.id)
            "homework"->WorkspacePage.Homework(target.child,target.id)
            "invoice"->WorkspacePage.Invoices(id=target.id)
            "evaluation"->WorkspacePage.Evaluations(target.child,target.id)
            "exam"->WorkspacePage.Exams(target.child,target.id)
            "student"->WorkspacePage.Family(student=target.id)
            "family"->WorkspacePage.Family(group=target.id)
            else->return
        }
        open(next)
    }
}

private data class SchoolRights(val persona: Persona,val capabilities: SchoolCapabilityAccess,val moderation:Boolean,val stopManager:Boolean) {
    private val keys = capabilities.keys
    val school = "school.manage" in keys
    val students = "students.manage" in keys
    val staffProvisioning = "staff.invite" in keys
    val academic = "academics.supervise" in keys
    val attendance = "attendance.supervise" in keys
    val monitor = persona==Persona.Admin && academic && attendance
    val access = persona == Persona.Admin && capabilities.mayManageStaffAccess
    val bank = "bank.configure" in keys
    val billing = "finance.issue" in keys
    val posting = "finance.post" in keys
    val receiptViewer = posting || "finance.read" in keys
    val invoiceViewer = persona == Persona.Guardian || billing || receiptViewer

    fun allows(page: WorkspacePage): Boolean = when(page){
        WorkspacePage.MessageReports -> moderation
        WorkspacePage.Bank -> bank
        is WorkspacePage.FeeSettings, is WorkspacePage.IssueInvoices -> billing
        is WorkspacePage.Invoices -> invoiceViewer
        is WorkspacePage.Payment -> posting
        is WorkspacePage.Receipts -> receiptViewer || (page.id != null && persona == Persona.Guardian)
        is WorkspacePage.FinanceReport -> receiptViewer || persona == Persona.Guardian
        is WorkspacePage.Stops -> stopManager || persona == Persona.Guardian
        is WorkspacePage.StopReviews -> receiptViewer
        WorkspacePage.Calendar -> school
        is WorkspacePage.Enrollment -> school || students
        is WorkspacePage.AttendanceReview -> attendance
        is WorkspacePage.AttendanceHistory -> if(page.child!=null)persona==Persona.Guardian else persona==Persona.Teacher||attendance
        is WorkspacePage.Assignments -> school || academic || staffProvisioning
        is WorkspacePage.Import,is WorkspacePage.Family -> students
        is WorkspacePage.Invitations -> students
        WorkspacePage.AdminTasks, is WorkspacePage.Queue -> persona == Persona.Admin
        WorkspacePage.AcademicMonitor -> monitor
        is WorkspacePage.Gradebook -> persona==Persona.Teacher||monitor
        is WorkspacePage.Homework -> if(page.child!=null)persona==Persona.Guardian else persona!=Persona.Admin||monitor
        is WorkspacePage.Exams -> if(page.child!=null)persona==Persona.Guardian else persona!=Persona.Admin||monitor
        is WorkspacePage.Evaluations -> if(page.child!=null)persona==Persona.Guardian else persona!=Persona.Admin||monitor
        is WorkspacePage.Report -> persona!=Persona.Admin||monitor
        is WorkspacePage.AcademicWork -> if(page.child!=null)persona==Persona.Guardian else persona!=Persona.Admin||monitor
        is WorkspacePage.Curriculum -> if(page.child!=null)persona==Persona.Guardian else persona!=Persona.Admin||monitor
        is WorkspacePage.Timetable -> persona != Persona.Admin || school || academic
        is WorkspacePage.Excuse -> persona == Persona.Guardian
        else -> true
    }
}

@Composable
internal fun SchoolWorkspace(model: IdentityViewModel, session: SchoolSession, state: SchoolNavigation) {
    SchoolWorkspaceTheme {
        val switching = model.switchingPersona != null
        val contentModifier = if (switching) Modifier.fillMaxSize().alpha(0f).clearAndSetSemantics { }
            else Modifier.fillMaxSize()
        Surface(modifier = contentModifier, color = MaterialTheme.colorScheme.background) {
            key(session.actor) {
                if (session.actor.persona == Persona.Admin) {
                    SchoolWorkspaceContent(model, session, state)
                } else {
                    CompositionLocalProvider(LocalGuardianSelection provides GuardianSelection(state.child){state.child=it}){SchoolWorkspaceContent(model, session, state)}
                }
            }
        }
    }
}

@Composable
private fun SchoolWorkspaceContent(model: IdentityViewModel,session: SchoolSession,state: SchoolNavigation) {
    val roleTargets = session.personas.filter { it != session.actor.persona }
    var showRoleDialog by remember(session.actor) { mutableStateOf(false) }
    val roleAction: (() -> Unit)? = if (roleTargets.isEmpty()) null else {{
        roleTargets.singleOrNull()?.let { model.switchWorkspace(it, state) } ?: run { showRoleDialog = true }
    }}
    if (showRoleDialog && roleTargets.size > 1) {
        androidx.compose.material3.AlertDialog(
            onDismissRequest = { showRoleDialog = false },
            title = { Text(stringResource(R.string.nav_role_switch)) },
            text = {
                Column {
                    roleTargets.forEach { role ->
                        TextButton(onClick = { showRoleDialog = false; model.switchWorkspace(role, state) }) {
                            Text(stringResource(role.workspaceLabel))
                        }
                    }
                }
            },
            confirmButton = {},
            dismissButton = { TextButton(onClick = { showRoleDialog = false }) { Text(stringResource(R.string.cancel)) } },
        )
    }
    model.switchingPersona?.let { target ->
        // Resolve in the effective workspace locale before entering the
        // Android dialog window, whose resource context may use the OS locale.
        val loadingTitle=stringResource(R.string.nav_role_switch_loading,
            stringResource(session.actor.persona.workspaceLabel),stringResource(target.workspaceLabel))
        androidx.compose.material3.AlertDialog(
            onDismissRequest = {},
            title = { Text(loadingTitle) },
            text = { AsyncSurface<Unit>(AsyncState.InitialLoading()) {} },
            confirmButton = {},
        )
    }
    if (model.failure == R.string.nav_role_switch_failed) {
        androidx.compose.material3.AlertDialog(
            onDismissRequest = model::dismissRoleSwitchFailure,
            text = { Text(stringResource(R.string.nav_role_switch_failed)) },
            confirmButton = { TextButton(onClick = model::dismissRoleSwitchFailure) { Text(stringResource(R.string.close)) } },
        )
    }
    var capabilities by remember(session.actor) { mutableStateOf(SchoolCapabilityAccess()) }
    var moderation by remember(session.actor) { mutableStateOf(false) }
    var stopManager by remember(session.actor) { mutableStateOf(false) }
    LaunchedEffect(session.actor) {
        if (session.actor.persona == Persona.Admin) {
            capabilities = try { model.workspaceAccess() }
            catch (error: CancellationException) { throw error }
            catch (_: Exception) { SchoolCapabilityAccess() }
            moderation=try{model.mayReviewChatReports()}
            catch(error:CancellationException){throw error}
            catch(_:Exception){false}
            stopManager=try{model.financeObject("/enrollment-stops/options").getBoolean("mayDecide")}
            catch(error:CancellationException){throw error}
            catch(_:Exception){false}
        }
    }
    val rights=SchoolRights(session.actor.persona,capabilities,moderation,stopManager)
    LaunchedEffect(session.actor,rights.school,model.switchingPersona){
        if(!rights.school||model.session?.actor!=session.actor||model.switchingPersona!=null)state.clearCalendarKeyboardReturn()
    }
    PushSessionBinding(model,session)
    val resume=model.attendanceResume
    LaunchedEffect(resume,session.actor){
        if(resume!=null){
            model.pickAttendanceResume(null)
            val parts=resume.split('/')
            if(parts.size==3){
                val (kind,id,date)=parts
                if(kind=="excuse"&&session.actor.persona==Persona.Guardian)state.open(WorkspacePage.Excuse(id,date))
                else if(kind=="sheet"&&session.actor.persona==Persona.Teacher){
                    state.attendanceClass=id
                    state.attendanceDate=date
                    state.tab=SchoolTab.Attendance
                }
            }
        }
    }
    val pending = model.pendingSchoolResource
    LaunchedEffect(pending,session.actor){
        if(pending==null)return@LaunchedEffect
        if(pending.accountId!=null&&pending.accountId!=session.actor.accountId){
            model.routeSchoolResource(null)
            return@LaunchedEffect
        }
        try{
            val link=model.resolveSchoolResource(pending.link)
            if(model.session?.actor!=session.actor||model.pendingSchoolResource!=pending)return@LaunchedEffect
            if(link.kind==SchoolResourceKind.NOTICE)state.open(WorkspacePage.Notifications(link.id))
            else if(!state.openNoticeTarget(link.navigationTarget()))state.open(WorkspacePage.ResourceUnavailable())
            model.routeSchoolResource(null)
        }catch(error:CancellationException){throw error}
        catch(error:Exception){
            if(model.session?.actor!=session.actor||model.pendingSchoolResource!=pending)return@LaunchedEffect
            val denied=error is HttpFailure&&error.status in listOf(401,403,404)
            state.open(WorkspacePage.ResourceUnavailable(if(denied)null else pending.link))
            model.routeSchoolResource(null)
        }
    }
    val requestedPage=state.page
    // Legacy administrative academic links use the same published-only monitor
    // as the web application. Never mount a teacher mutation surface for Admin.
    val page=if(session.actor.persona==Persona.Admin && requestedPage.isLegacyAcademicPage())WorkspacePage.AcademicMonitor else requestedPage
    if(!rights.allows(page)){
        BackHandler(onBack=state::back)
        Box(Modifier.fillMaxSize().safeDrawingPadding().padding(horizontal = 16.dp), contentAlignment = Alignment.TopCenter) {
            Column(Modifier.widthIn(max = 420.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(vertical = 16.dp)) {
                AsyncSurface<Unit>(AsyncState.Forbidden(state::back), standaloneRecovery = true) {}
            }
        }
        return
    }
    val kind = workspaceScreenKind(page, state.hasTabCaller())
    val mode = remember(session.actor, page, kind) { ScreenMode(kind) }
    if (page == WorkspacePage.Tabs) {
        CompositionLocalProvider(LocalScreenMode provides mode) { SchoolTabs(model,session,state,rights,roleAction) }
        return
    }
    if(page is WorkspacePage.Thread){
        val closeThread = { if (state.chatDrafts.canLeave(page.id)) state.back() }
        val openThreadReference: (ReportTarget) -> Unit = { if (state.chatDrafts.canLeave(page.id)) state.openReportSource(it) }
        CompositionLocalProvider(LocalScreenMode provides mode) {
        BoxWithConstraints(Modifier.fillMaxSize().safeDrawingPadding().testTag("thread-adaptive-available")){
            val split=state.tab==SchoolTab.Messages&&maxWidth>=704.dp
            val listWidth=if(split)maxOf(320.dp,minOf(maxWidth*.35f,maxWidth-384.dp)) else 0.dp
            Row(Modifier.fillMaxSize(),horizontalArrangement=Arrangement.spacedBy(24.dp)){
                if(split)Column(Modifier.width(listWidth).fillMaxHeight().testTag("thread-adaptive-list")){
                    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){
                        Text(stringResource(R.string.comms_chats),style=MaterialTheme.typography.titleLarge)
                        TextButton(onClick={if (state.chatDrafts.canLeave(page.id)) state.open(WorkspacePage.Directory)}){Text("+")}
                    }
                    ThreadInbox(model,state.inbox,{if (state.chatDrafts.canLeave(page.id)) state.selectSplitThread(it)},ChatThreadCounts(model,state.inbox.countRevision).archivedThreads)
                }
                // A single call site preserves the current thread's state when the list pane appears or disappears.
                Box(Modifier.weight(1f).fillMaxHeight().testTag("thread-adaptive-detail")){key(page.id){ThreadScreen(model,page.id,state.chatDrafts,openThreadReference,closeThread)}}
            }
        }
        }
        return
    }
    val body: @Composable () -> Unit = {
    InterfaceLanguageWorkspace(action=null) {
    when(page){
        WorkspacePage.Tabs -> SchoolTabs(model,session,state,rights,roleAction)
        WorkspacePage.Profile -> ProfileScreen(model,state::back){action->state.open(WorkspacePage.Credential(action))}
        WorkspacePage.Account -> AccountScreen(model,
            openProfile={state.open(WorkspacePage.Profile)},openSecurity={state.open(WorkspacePage.Security)},
            openNotifications={state.open(WorkspacePage.Notifications())},roleAction=roleAction,close=state::back)
        WorkspacePage.Security -> SecurityScreen(model,close=state::back)
        is WorkspacePage.Credential -> SecurityScreen(model,page.action,close=state::back)
        WorkspacePage.Directory -> DirectoryScreen(model,state::openThread,state::openThreadWithDraft,state::back)
        is WorkspacePage.Thread -> ThreadScreen(model,page.id,state.chatDrafts,state::openReportSource,state::back)
        WorkspacePage.Updates -> {
            BackHandler(onBack=state::back)
            Column(Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                TextButton(onClick=state::back){Text(stringResource(R.string.back))}
                Text(stringResource(R.string.comms_feed),style=MaterialTheme.typography.headlineMedium)
                CommunicationFeed(model,session.actor.persona,{state.open(WorkspacePage.Broadcasts())},{state.open(WorkspacePage.Publication(PublicationSection.News,managed=true))},{state.open(WorkspacePage.Publication(PublicationSection.News,create=true))})
            }
        }
        WorkspacePage.MessageReports -> ReportQueue(model,state::back)
        WorkspacePage.Bank -> BankSettings(model,state::back)
        is WorkspacePage.FeeSettings -> FeeSettings(model,page.student,state::back,if(rights.bank)({state.open(WorkspacePage.Bank)})else null)
        is WorkspacePage.IssueInvoices -> IssueInvoices(model,page.student,
            if(rights.bank) ({state.open(WorkspacePage.Bank)}) else null,
            {state.open(WorkspacePage.FeeSettings(it))}, {id,period->state.open(WorkspacePage.Invoices(id,period=period,family=page.family,all=page.family==null))},state::back,page.period,page.custom)
        is WorkspacePage.Invoices -> if(rights.persona==Persona.Admin&&page.id==null&&page.student==null&&!page.all&&page.status.isEmpty()){
            FamilyFinanceScreen(model,page.family,state.familyFinance.filters(page.family,page.period),state::back,
                {family,period->state.open(WorkspacePage.Invoices(period=period,family=family))},
                {family,period,status->state.open(WorkspacePage.Invoices(period=period,status=status,family=family,all=true))},
                {family,student,period->state.open(WorkspacePage.Invoices(student=student,period=period,family=family,all=true))},
                if(rights.billing)({student->state.open(WorkspacePage.FeeSettings(student))})else null,
                if(rights.billing)({student,period->state.open(WorkspacePage.IssueInvoices(student,period,page.family,true))})else null,
                if(rights.billing)({state.open(WorkspacePage.FeeSettings())})else null)
        }else InvoiceDetails(model,page.id,page.student,page.period,
            {state.open(WorkspacePage.Invoices(id=it))},state::openThread,
            {state.open(WorkspacePage.Receipts(id=it))},
            if(rights.posting) ({id->state.open(WorkspacePage.Payment(id))}) else null,state::back,if(rights.billing)({state.open(WorkspacePage.IssueInvoices(page.student))})else null,if(rights.persona==Persona.Guardian)({student,period->state.replace(WorkspacePage.FinanceReport(student,period))})else null,
            initialState=page.status,family=page.family,automaticBilling=if(rights.billing)({state.open(WorkspacePage.FeeSettings())})else null,openFromList=if(rights.persona==Persona.Guardian)({id,student,period,status->state.replace(WorkspacePage.Invoices(student=student,period=period,status=status));state.open(WorkspacePage.Invoices(id=id))})else null,
            // Capture the active valid list context before opening the child.
            // Back then restores the same branch rather than its initial month.
            retainListContext=if(page.id==null&&rights.persona==Persona.Admin)({student,period,status->
                state.replace(page.copy(student=student,period=period,status=status))
            })else null)
        is WorkspacePage.Payment -> RecordPayment(model,page.invoice,{state.open(WorkspacePage.Receipts(id=it))},
            {state.open(WorkspacePage.Receipts())},state::back)
        is WorkspacePage.Receipts -> if(page.id!=null)ReceiptDetails(model,page.id,
            {state.open(WorkspacePage.Invoices(id=it))},state::back)
        else Reconciliation(model,page.state,rights.posting,{state.open(WorkspacePage.Payment())},
            {state.open(WorkspacePage.Receipts(id=it))},state::back,{state.open(WorkspacePage.StopReviews())})
        is WorkspacePage.FinanceReport -> FinanceReports(model,page.student,rights.receiptViewer,
            {state.open(WorkspacePage.Invoices(id=it))},{state.open(WorkspacePage.Receipts(id=it))},
            {state.open(WorkspacePage.Receipts(state="needs_matching"))},state::back,{student,period->state.open(WorkspacePage.Invoices(student=student,period=period))},
            if(rights.billing)({state.open(WorkspacePage.FeeSettings())})else null,page.period,if(rights.persona==Persona.Guardian)({student,period->state.replace(WorkspacePage.Invoices(student=student,period=period))})else null,
            openPreviewInvoice=if(rights.persona==Persona.Guardian)({id,student,period->state.replace(WorkspacePage.FinanceReport(student,period));state.open(WorkspacePage.Invoices(id=id))})else null,
            retainedMonth=state.financeMonth(page),
            retainMonth=if(rights.persona==Persona.Guardian)({month->state.storeFinanceMonth(page,month)})else null)
        is WorkspacePage.Stops -> StopQueue(model,page.id,page.student,rights.stopManager,
            {state.open(WorkspacePage.Stops(id=it))},state::back)
        is WorkspacePage.StopReviews -> StopReview(model,page.id,{state.open(WorkspacePage.StopReviews(it))},
            {state.open(WorkspacePage.Invoices(id=it))},{state.open(WorkspacePage.Receipts(id=it))},state::back)
        is WorkspacePage.Broadcasts -> {
            if (page.announcement != null) BroadcastThreadLink(model, page.announcement, { state.replace(WorkspacePage.Thread(it)) }, state::back)
            else if (session.actor.persona == Persona.Guardian) LaunchedEffect(Unit) { state.switchRoot(SchoolTab.Messages) }
            else BroadcastHub(model, state::back)
        }
        is WorkspacePage.ResourceUnavailable -> {
            BackHandler(onBack=state::back)
            Box(Modifier.fillMaxSize().safeDrawingPadding().padding(horizontal = 16.dp), contentAlignment = Alignment.TopCenter) {
                Column(Modifier.widthIn(max = 420.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(vertical = 16.dp)) {
                    val retry=page.retry
                    val surface=if(retry==null)AsyncState.Forbidden(state::back) else AsyncState.Error(retry={
                        state.back()
                        model.routeSchoolResource(retry)
                    })
                    AsyncSurface(surface, standaloneRecovery = true){}
                }
            }
        }
        is WorkspacePage.Notifications -> NotificationCenter(model,page.notice,state::openNoticeTarget,
            {state.open(WorkspacePage.Account)},state::back)
        is WorkspacePage.Publication -> SchoolPublicationScreen(model,page.section,page.item,state::back,initialCreate=page.create,initialManaged=page.managed,initialDay=page.day,initialClass=page.classId)
        WorkspacePage.Calendar -> CalendarScreen(model,state::back)
        is WorkspacePage.Enrollment -> EnrollmentScreen(model,rights.school,rights.students,state::back,page.student)
        is WorkspacePage.AttendanceReview -> SupervisorAttendanceScreen(model,page.classId,page.date,close=state::back)
        is WorkspacePage.AttendanceHistory -> AttendanceHistoryScreen(model,page.child,page.classId,page.rowId,
            {child,date->state.open(WorkspacePage.Excuse(child,date))},state::openThread,state::back,
            retainedHistory=state.attendanceFilter(page),
            retainHistory=if(rights.persona==Persona.Guardian)({value ->
                if (value.child == page.child) state.storeAttendanceFilter(page,value)
            })else null,
            onMissingInitialChild=if(rights.persona==Persona.Guardian)({state.discardDeniedAttendanceResume(page)})else null)
        WorkspacePage.OfflineAttendance -> OfflineAttendanceScreen(model,session,state::back)
        is WorkspacePage.Excuse -> FamilyExcuseScreen(model,page.child,page.date,state::back)
        WorkspacePage.AcademicMonitor -> key(requestedPage){
            val section=when(requestedPage){
                is WorkspacePage.Exams->"exams"
                is WorkspacePage.Homework,is WorkspacePage.Gradebook->"homework"
                is WorkspacePage.Evaluations->"evaluations"
                is WorkspacePage.AcademicWork->"activities"
                is WorkspacePage.Curriculum->"teaching"
                else->"students"
            }
            AdminClassMonitorScreen(model,initialSection=section,close=state::back)
        }
        is WorkspacePage.Exams -> ExamScreen(model,session.actor.persona,page.child,page.entry,state::back)
        is WorkspacePage.Evaluations -> EvaluationScreen(model,session.actor.persona,page.child,page.entry,state::back)
        is WorkspacePage.AcademicWork -> TeachingActivityScreen(model,session.actor.persona,page.child,page.activity,state::back)
        is WorkspacePage.Report -> AcademicReportScreen(model,session.actor.persona,page.pupil,state::openReportSource,state::back,page.yearId){child,year->state.replace(WorkspacePage.Report(child,year))}
        is WorkspacePage.Curriculum -> CurriculumScreen(model,session.actor.persona,page.child,page.lesson,state::back)
        is WorkspacePage.Homework -> HomeworkScreen(model,session.actor.persona,page.child,page.work,
            {child,lesson->state.open(WorkspacePage.Curriculum(child,lesson))},{state.open(WorkspacePage.Gradebook(it))},state::openThread,state::back)
        is WorkspacePage.Gradebook -> GradebookScreen(model,page.work,{state.open(WorkspacePage.Homework(work=it))},state::back)
        is WorkspacePage.Timetable -> TimetableScreen(model,session.actor.persona,page.child,state::back,page.date,
            retainedWeek=state.timetableWeek(page),
            retainWeek=if(rights.persona==Persona.Guardian)({value->state.storeTimetableWeek(page,value)})else null)
        is WorkspacePage.Assignments -> StaffAssignmentsScreen(model,page.classTarget,rights.access,rights.school||rights.academic,
            openSecurity={state.open(WorkspacePage.Security)},close=state::back)
        is WorkspacePage.Invitations -> GuardianInvitationsScreen(model,page.batch,page.id,state::back)
        is WorkspacePage.Import -> ImportScreen(model,{state.open(WorkspacePage.Invitations(it))},page.job,state::back)
        is WorkspacePage.Family -> FamilyWorkspace(model,page,state::back,rights,state)
        WorkspacePage.AdminTasks -> AdminTasksScreen(model,{state.open(WorkspacePage.Queue(it))},state::back)
        is WorkspacePage.Queue -> SchoolWorkQueueScreen(model,page.selection,state::openWork,state::back)
    }
    }
    }
    CompositionLocalProvider(LocalScreenMode provides mode) {
        // Keep the frame mounted while an inline editor registers or disposes.
        if (kind == ScreenKind.Browse) {
            val counts = ChatThreadCounts(model,state.inbox.countRevision)
            Scaffold(contentWindowInsets = WindowInsets(0,0,0,0),
                bottomBar = {
                    if (mode.showsNavigation) SchoolNavigationBar(
                        session.actor.persona, state.activeTab(session.actor.persona), { next ->
                            if (mode.showsNavigation) state.selectBrowseTab(next, session.actor.persona, rights::allows)
                        },
                        counts.unread, mayManageStudents = rights.students,
                    )
                },
            ) { insets -> Box(Modifier.fillMaxSize().padding(insets).consumeWindowInsets(insets)) { body() } }
        } else body()
    }
}

private val Persona.workspaceLabel: Int
    get() = when (this) {
        Persona.Admin -> R.string.nav_admin
        Persona.Teacher -> R.string.nav_teacher_role
        Persona.Guardian -> R.string.nav_guardian_role
    }

@Composable
private fun SchoolTabs(model:IdentityViewModel,session:SchoolSession,state:SchoolNavigation,rights:SchoolRights,roleAction:(() -> Unit)?){
    val counts=ChatThreadCounts(model,state.inbox.countRevision)
    val inboxActive=state.tab==SchoolTab.Messages
    var composeMenu by remember{mutableStateOf(false)}
    var homeRefresh by remember(session.actor) { mutableStateOf(0) }
    var homeRefreshing by remember(session.actor) { mutableStateOf(false) }
    var attendanceReselection by remember(session.actor) { mutableStateOf(0) }
    val guardian=session.actor.persona==Persona.Guardian
    val kinderScroll=remember(session.actor,state.tab){ScrollState(0)}
    var readyChild by remember(session.actor,state.tab){mutableStateOf<String?>(null)}
    var focusedAction by remember(session.actor,state.tab,state.child){mutableStateOf<Int?>(null)}
    SchoolShell(session.actor,state.tab,{ next ->
        val child=readyChild
        if(guardian&&state.tab==SchoolTab.Children&&next!=SchoolTab.Children&&child!=null&&child==state.child){
            state.parkKinderBrowse(KinderBrowsePosition(child,kinderScroll.value,focusedAction))
        }
        state.selectBrowseTab(next,session.actor.persona,rights::allows)
    },roleAction=roleAction,mayManageStudents=rights.students,scrollContent=!inboxActive && state.tab != SchoolTab.Attendance,unreadMessages=counts.unread,profileAction={state.open(WorkspacePage.Profile)},settingsAction={state.open(WorkspacePage.Account)},
        childrenRootScroll=kinderScroll.takeIf{guardian},
        onChildrenRootReselected={state.clearKinderBrowse();focusedAction=null},
        reselectChildScroll={ tab ->
            when (tab) {
                SchoolTab.Messages -> {
                    val list = state.inbox.list
                    if (list.firstVisibleItemIndex != 0 || list.firstVisibleItemScrollOffset != 0) list.requestScrollToItem(0)
                }
                SchoolTab.Attendance -> attendanceReselection++
                else -> Unit
            }
        },
        homeRefreshing=homeRefreshing,refreshHome={
            if (!homeRefreshing) {
                homeRefreshing = true
                homeRefresh++
            }
        },notificationAction={
        NotificationAction(model){state.open(WorkspacePage.Notifications())}
    }){tab->
        if(tab==SchoolTab.Attendance||tab==SchoolTab.Children)Text(stringResource(tab.label),Modifier.semantics{heading()},style=MaterialTheme.typography.headlineMedium)
        when(tab){
            SchoolTab.Home -> SchoolHomeScreen(
                model,session.actor.persona,state.workDate,{state.workDate=it},
                openQueue={state.open(WorkspacePage.Queue(it))},
                openTasks={state.open(WorkspacePage.AdminTasks)},
                openFinance={state.open(WorkspacePage.FinanceReport())},
                openAttendanceReview={state.open(WorkspacePage.AttendanceReview(date=it))},
                openOwnProfile={state.open(WorkspacePage.Profile)},
                openNewsItem={state.open(WorkspacePage.Publication(PublicationSection.News,it))},
                openEventItem={state.open(WorkspacePage.Publication(PublicationSection.Events,it))},
                createEvent={state.open(WorkspacePage.Publication(PublicationSection.Events,create=true))},
                openDirectory={state.open(WorkspacePage.Directory)},openSetup={state.open(WorkspacePage.Calendar)},
                addGuardian={state.open(WorkspacePage.Family(addGuardian=true))},
                openEvents={state.choose(SchoolTab.Calendar)},
                openNews={state.open(WorkspacePage.Publication(PublicationSection.News))},
                openIssue={state.open(WorkspacePage.IssueInvoices())},
                openMore={state.choose(SchoolTab.More)},
                openAnnouncement={state.open(WorkspacePage.Broadcasts())},
                child=state.child,pickChild={state.child=it},
                openProfile={state.child=it;state.tab=SchoolTab.Children},
                openAttendance={classId,date->state.attendanceClass=classId;state.attendanceDate=date;state.tab=SchoolTab.Attendance},
                openSchedule={state.open(WorkspacePage.Timetable(it))},
                 openUpdates={state.open(WorkspacePage.Updates)},
                 openNotificationPreferences={state.open(WorkspacePage.Account)},
                 pullRefreshVersion=homeRefresh,
                 onRefreshSettled={homeRefreshing=false},
            )
            SchoolTab.Attendance -> DailySheetScreen(model,initialClass=state.attendanceClass,initialDate=state.attendanceDate,reselection=attendanceReselection,
                openOffline={state.open(WorkspacePage.OfflineAttendance)},openHistory={classId,rowId->
                    state.open(WorkspacePage.AttendanceHistory(classId=classId,rowId=rowId))})
            SchoolTab.Children -> ChildrenScreen(model,
                openTimetable={state.open(WorkspacePage.Timetable(it))},openExcuse={state.open(WorkspacePage.Excuse(it))},
                openHistory={state.open(WorkspacePage.AttendanceHistory(child=it))},
                openCurriculum={state.open(WorkspacePage.Curriculum(it))},openActivities={state.open(WorkspacePage.AcademicWork(it))},
                openHomework={state.open(WorkspacePage.Homework(it))},openEvaluations={state.open(WorkspacePage.Evaluations(it))},
                openExams={state.open(WorkspacePage.Exams(it))},openReport={state.open(WorkspacePage.Report(it))},
                openInvoices={state.open(WorkspacePage.Invoices(student=it))},
                openFinance={state.open(WorkspacePage.FinanceReport())},
                openStop={state.open(WorkspacePage.Stops(student=it))},
                openNews={state.open(WorkspacePage.Publication(PublicationSection.News))},
                openEvents={state.open(WorkspacePage.Publication(PublicationSection.Events))},
                openOffline={state.open(WorkspacePage.OfflineAttendance)},
                rootScroll=kinderScroll.takeIf{guardian},
                takeBrowsePosition=state::takeKinderBrowse,
                onChildReady={readyChild=it;if(it==null)state.clearKinderBrowse()},
                onKeyboardActionFocus={focusedAction=it},
                onScopeChanged={state.clearKinderBrowse();focusedAction=null;readyChild=null})
            SchoolTab.Students -> if(rights.students){
                FamiliesScreen(model,openEnrollment={state.open(WorkspacePage.Enrollment(it))},openImport={state.open(WorkspacePage.Import())},openPayer=if(rights.billing)({state.open(WorkspacePage.FeeSettings(it))})else null,openInvoices=if(rights.invoiceViewer)({state.open(WorkspacePage.Invoices(student=it))})else null,openStops=if(rights.stopManager)({state.open(WorkspacePage.Stops(student=it))})else null)
            }
            SchoolTab.Calendar -> SchoolPublicationScreen(model,PublicationSection.Events,null,{state.choose(SchoolTab.Home)},embedded=true)
            SchoolTab.More -> SchoolManagement(model,session,state,rights)
            SchoolTab.Messages -> Column(Modifier.fillMaxSize()) {
                ThreadInbox(model,state.inbox,state::openThread,counts.archivedThreads,compose={
                    Box {
                        val messageLabel=stringResource(R.string.comms_new_message)
                        val broadcastLabel=stringResource(R.string.chat_broadcast_marker)
                        androidx.compose.material3.IconButton(
                            onClick={if(session.actor.persona==Persona.Admin)composeMenu=true else state.open(WorkspacePage.Directory)},
                            modifier=Modifier.testTag("contact-compose"),
                        ){Icon(painterResource(R.drawable.ic_comms_add),contentDescription=messageLabel)}
                        androidx.compose.material3.DropdownMenu(expanded=composeMenu,onDismissRequest={composeMenu=false}){
                            androidx.compose.material3.DropdownMenuItem(text={Text(messageLabel)},onClick={composeMenu=false;state.open(WorkspacePage.Directory)})
                            androidx.compose.material3.DropdownMenuItem(text={Text(broadcastLabel)},
                                onClick={composeMenu=false;state.open(WorkspacePage.Broadcasts())},
                                modifier=Modifier.testTag("contact-compose-broadcast"))
                        }
                    }
                })
            }
        }
    }
}

@Composable
private fun FamilyWorkspace(model:IdentityViewModel,page:WorkspacePage.Family,close:()->Unit,rights:SchoolRights,state:SchoolNavigation){
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement=Arrangement.spacedBy(8.dp)){
        FamiliesScreen(model,initialStudent=page.student,initialGuardian=page.guardian,initialLink=page.link,closeWorkspace=close,
            addGuardian=page.addGuardian,initialGroup=page.group,openEnrollment={state.open(WorkspacePage.Enrollment(it))},openImport={state.open(WorkspacePage.Import())},openPayer=if(rights.billing)({state.open(WorkspacePage.FeeSettings(it))})else null,openInvoices=if(rights.invoiceViewer)({state.open(WorkspacePage.Invoices(student=it))})else null,openStops=if(rights.stopManager)({state.open(WorkspacePage.Stops(student=it))})else null)
    }
}

@Composable
private fun SchoolManagement(model:IdentityViewModel,session:SchoolSession,state:SchoolNavigation,rights:SchoolRights){
    SettingsGroup(R.string.settings_group_account) {
        OpenPage(state,WorkspacePage.OfflineAttendance,R.string.drafts_on_device)
    }
    if(rights.persona!=Persona.Admin||rights.school||rights.students||rights.academic||rights.staffProvisioning||rights.attendance){
        SettingsGroup(R.string.settings_group_school) {
            if(rights.monitor)OpenPage(state,WorkspacePage.AcademicMonitor,R.string.monitor_title)
            if(rights.persona!=Persona.Admin){
            if(rights.allows(WorkspacePage.Gradebook()))OpenPage(state,WorkspacePage.Gradebook(),R.string.gradebook_title)
            if(rights.allows(WorkspacePage.Homework()))OpenPage(state,WorkspacePage.Homework(),R.string.homework_title)
            if(rights.allows(WorkspacePage.Report()))OpenPage(state,WorkspacePage.Report(),R.string.report_title)
            if(rights.allows(WorkspacePage.Exams()))OpenPage(state,WorkspacePage.Exams(),R.string.exam_title)
            if(rights.allows(WorkspacePage.Evaluations()))OpenPage(state,WorkspacePage.Evaluations(),R.string.evaluation_title)
            if(rights.allows(WorkspacePage.AcademicWork()))OpenPage(state,WorkspacePage.AcademicWork(),R.string.academic_work)
            if(rights.allows(WorkspacePage.Curriculum()))OpenPage(state,WorkspacePage.Curriculum(),R.string.curriculum_title)
            }
            if(rights.allows(WorkspacePage.Timetable()))OpenPage(state,WorkspacePage.Timetable(),R.string.timetable_title)
            if(rights.allows(WorkspacePage.Assignments()))OpenPage(state,WorkspacePage.Assignments(),R.string.staff_assignments)
            if(rights.attendance)OpenPage(state,WorkspacePage.AttendanceReview(),R.string.attendance_review)
            if(rights.school){
                if(session.actor.persona==Persona.Admin)AdminCalendarOpener(model,session.actor,state)
                else OpenPage(state,WorkspacePage.Calendar,R.string.school_calendar)
            }
            if(rights.school||rights.students)OpenPage(state,WorkspacePage.Enrollment(),R.string.enrollments)
            if(rights.students)OpenPage(state,WorkspacePage.Invitations(),R.string.invite_title)
        }
    }
    if(rights.stopManager||rights.persona==Persona.Guardian){
        PolishGroup { OpenPage(state, WorkspacePage.Stops(), R.string.stop_title) }
    }
    if(rights.invoiceViewer||rights.bank||rights.receiptViewer){
        SettingsGroup(R.string.settings_group_finance) {
            if(rights.receiptViewer||rights.persona==Persona.Guardian)OpenPage(state,WorkspacePage.FinanceReport(),if(rights.persona==Persona.Guardian)R.string.parent_finance else R.string.finance_report_title)
            if(rights.invoiceViewer&&rights.persona!=Persona.Guardian)OpenPage(state,WorkspacePage.Invoices(),R.string.fee_invoices)
            if(rights.receiptViewer)OpenPage(state,WorkspacePage.Receipts(),R.string.finance_cash_bank)
            if(rights.billing)OpenPage(state,WorkspacePage.FeeSettings(),R.string.fee_settings)
            else if(rights.bank)OpenPage(state,WorkspacePage.Bank,R.string.fee_settings)
        }
    }
    if(rights.moderation){
        SettingsGroup(R.string.settings_group_access) {
            OpenPage(state,WorkspacePage.MessageReports,R.string.chat_reports)
        }
    }
}

@Composable
private fun SettingsGroup(label:Int, content:@Composable () -> Unit) {
    val sectionIcon = when (label) {
        R.string.settings_group_account -> R.drawable.ic_settings
        R.string.settings_group_school -> R.drawable.ic_home
        R.string.settings_group_finance -> R.drawable.ic_comms_compose
        else -> R.drawable.ic_more
    }
    val header: @Composable () -> Unit = {
        ListItem(
            headlineContent = {
                Text(stringResource(label), Modifier.semantics { heading() }, style = MaterialTheme.typography.titleMedium)
            },
            leadingContent = {
                Icon(painterResource(sectionIcon), null, tint = MaterialTheme.colorScheme.primary)
            },
        )
    }
    PolishGroup {
            header()
            HorizontalDivider(Modifier.padding(horizontal = 16.dp))
            content()
    }
}

/** Only the keyboard-focused, authorized Admin management row owns this return. */
@Composable
private fun AdminCalendarOpener(model:IdentityViewModel,actor:SchoolPartition,state:SchoolNavigation){
    val inputMode=LocalInputModeManager.current
    val requester=remember(actor){FocusRequester()}
    var focused by remember(actor){mutableStateOf(false)}
    val restore=state.hasCalendarKeyboardReturn(actor)
    LaunchedEffect(actor,restore,requester){
        if(restore&&state.consumeCalendarKeyboardReturn(actor)&&model.session?.actor==actor&&
            model.switchingPersona==null&&inputMode.inputMode==InputMode.Keyboard)requester.requestFocus()
    }
    PolishRow(
        title=stringResource(R.string.school_calendar),
        trailing={Icon(painterResource(R.drawable.ic_chevron_end),null,tint=MaterialTheme.colorScheme.onSurfaceVariant)},
        modifier=Modifier.focusRequester(requester).onFocusChanged{focused=it.isFocused}.onPreviewKeyEvent{event->
            val activates=event.key==Key.Enter||event.key==Key.NumPadEnter||event.key==Key.DirectionCenter||event.key==Key.Spacebar
            if(!focused||!activates||inputMode.inputMode!=InputMode.Keyboard||
                model.session?.actor!=actor||model.switchingPersona!=null)false
            else when(event.type){
                KeyEventType.KeyDown->true
                KeyEventType.KeyUp->{state.openCalendarFromKeyboard(actor);true}
                else->false
            }
        },
        onClick={state.open(WorkspacePage.Calendar)},
    )
}

@Composable
private fun OpenPage(state: SchoolNavigation, page: WorkspacePage, label: Int) {
    PolishRow(
            title = stringResource(label),
            trailing = { Icon(painterResource(R.drawable.ic_chevron_end), null, tint = MaterialTheme.colorScheme.onSurfaceVariant) },
            onClick = { state.open(page) },
    )
}
