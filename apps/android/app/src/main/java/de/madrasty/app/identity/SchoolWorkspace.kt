package de.madrasty.app.identity

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.width
import de.madrasty.app.ui.SchoolBrowseFrame
import de.madrasty.app.ui.SkeletonShape
import androidx.compose.runtime.key
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.material3.HorizontalDivider
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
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
import androidx.compose.runtime.DisposableEffect
import de.madrasty.app.ui.GuardianSelection
import de.madrasty.app.ui.SchoolPartition
import de.madrasty.app.ui.LocalGuardianSelection
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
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
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.academics.CurriculumScreen
import de.madrasty.app.academics.UnterrichtScreen
import de.madrasty.app.academics.TeacherLegacyAcademicRecord
import de.madrasty.app.academics.AdminClassMonitorScreen
import de.madrasty.app.academics.ClassMonitorBrowse
import de.madrasty.app.academics.ReportTarget
import de.madrasty.app.academics.EvaluationScreen
import de.madrasty.app.academics.ExamScreen
import de.madrasty.app.academics.HomeworkScreen
import de.madrasty.app.academics.GradebookScreen
import de.madrasty.app.academics.TeachingActivityScreen
import de.madrasty.app.attendance.AttendanceHistoryScreen
import de.madrasty.app.attendance.StaffHistoryExternalExit
import de.madrasty.app.attendance.StaffHistoryBrowse
import de.madrasty.app.attendance.CommittedAttendanceHistory
import de.madrasty.app.attendance.DailySheetScreen
import de.madrasty.app.attendance.FamilyExcuseScreen
import de.madrasty.app.attendance.OfflineAttendanceScreen
import de.madrasty.app.attendance.SupervisorAttendanceScreen
import de.madrasty.app.attendance.TeacherLessonAttendanceEntry
import de.madrasty.app.attendance.TeacherLessonAttendanceDetail
import de.madrasty.app.attendance.SupervisorLessonAttendanceEntry
import de.madrasty.app.attendance.GuardianLessonHistoryEntry
import de.madrasty.app.attendance.GuardianLessonExcuseEntry
import de.madrasty.app.attendance.LessonGate
import de.madrasty.app.attendance.validateNativeLessonDay
import de.madrasty.app.comms.BroadcastHub
import de.madrasty.app.comms.BroadcastBrowsePosition
import de.madrasty.app.comms.BroadcastExternalExit
import de.madrasty.app.comms.BroadcastThreadLink
import de.madrasty.app.comms.ChatThreadCounts
import de.madrasty.app.comms.NotificationAction
import de.madrasty.app.comms.NotificationCenter
import de.madrasty.app.comms.NoticeBrowsePosition
import de.madrasty.app.comms.NoticeTargetAnchor
import de.madrasty.app.comms.NoticeExternalExit
import de.madrasty.app.comms.PushSessionBinding
import de.madrasty.app.comms.PublicationCreateExternalExit
import de.madrasty.app.comms.PublicationFeedState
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
import de.madrasty.app.finance.ReceiptExternalExit
import de.madrasty.app.finance.FinanceReports
import de.madrasty.app.finance.NativeStopBrowse
import de.madrasty.app.finance.StopRequestExternalExit
import de.madrasty.app.finance.StopQueue
import de.madrasty.app.finance.StopReview
import de.madrasty.app.finance.financeObject
import de.madrasty.app.navigation.SchoolResourceLink
import de.madrasty.app.navigation.SchoolResourceKind
import de.madrasty.app.navigation.navigationTarget
import de.madrasty.app.navigation.resolveSchoolResource
import de.madrasty.app.comms.ReportQueue
import de.madrasty.app.comms.ReportBrowsePosition
import de.madrasty.app.comms.mayReviewChatReports
import de.madrasty.app.comms.ThreadInbox
import de.madrasty.app.comms.CommunicationFeed
import androidx.compose.material3.Tab
import androidx.compose.material3.Icon
import androidx.compose.ui.res.painterResource
import de.madrasty.app.comms.ThreadInboxState
import de.madrasty.app.comms.NativeChatDrafts
import de.madrasty.app.comms.NativeChatDraft
import de.madrasty.app.comms.ThreadScreen
import de.madrasty.app.school.CalendarScreen
import de.madrasty.app.school.CalendarBrowsePosition
import de.madrasty.app.school.CalendarExternalExit
import de.madrasty.app.school.ChildrenScreen
import de.madrasty.app.school.EnrollmentScreen
import de.madrasty.app.school.EnrollmentBrowsePosition
import de.madrasty.app.school.EnrollmentExternalExit
import de.madrasty.app.api.decodeData
import de.madrasty.app.school.records
import de.madrasty.app.school.FamiliesScreen
import de.madrasty.app.school.NativeStudentBrowse
import de.madrasty.app.school.NativeHomeTeachingContext
import de.madrasty.app.school.SchoolHomeScreen
import de.madrasty.app.school.AdminTasksScreen
import de.madrasty.app.school.AdminTasksBrowse
import de.madrasty.app.school.NativeWorkQueueBrowse
import de.madrasty.app.school.timetableDate
import de.madrasty.app.school.SchoolWorkQueueScreen
import de.madrasty.app.school.SchoolWorkTarget
import de.madrasty.app.school.StaffAssignmentsScreen
import de.madrasty.app.school.TimetableScreen
import de.madrasty.app.school.TimetablePickerBrowse
import de.madrasty.app.school.CommittedTimetableWeek
import de.madrasty.app.school.TimetableTaskExit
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
    data class MessageReports(val id:String?=null) : WorkspacePage
    data object Bank : WorkspacePage
    data class FeeSettings(val student: String? = null) : WorkspacePage
    data class IssueInvoices(val student: String? = null,val period:String?=null,val family:String?=null,val custom:Boolean=false) : WorkspacePage
    data class Invoices(val id: String? = null, val student: String? = null, val period: String? = null,val status:String="",val family:String?=null,val all:Boolean=false,val query:String="",val families:Boolean=false) : WorkspacePage
    data class Payment(val invoice: String? = null) : WorkspacePage
    data class Receipts(val id: String? = null, val state: String? = null,val month:String?=null) : WorkspacePage
    data class FinanceReport(val student: String? = null,val period:String?=null) : WorkspacePage
    data class Stops(val id: String? = null, val student: String? = null) : WorkspacePage
    data class StopReviews(val id: String? = null) : WorkspacePage
    data class Broadcasts(val announcement:String?=null) : WorkspacePage
    data class Notifications(val notice:String?=null) : WorkspacePage
    data class ResourceUnavailable(val retry: SchoolResourceLink? = null) : WorkspacePage
    data class Publication(val section:PublicationSection,val item:String?=null,val create:Boolean=false,val managed:Boolean=false,val day:String?=null,val classId:String?=null) : WorkspacePage
    data object Calendar : WorkspacePage
    data class Enrollment(val student:String?=null) : WorkspacePage
    data class AttendanceReview(val classId:String?=null,val date:String?=null,val legacy:Boolean=false) : WorkspacePage
    data class AttendanceHistory(val child:String?=null,val classId:String?=null,val rowId:String?=null) : WorkspacePage
    data class TeacherAttendanceRecord(val slotId:String,val date:String) : WorkspacePage
    data object OfflineAttendance : WorkspacePage
    data class Excuse(val child: String,val date:String?=null) : WorkspacePage
    data object AcademicMonitor : WorkspacePage
    data class StudentMonitor(val classId:String,val studentId:String):WorkspacePage
    data class ClassMonitor(val yearId:String,val classId:String):WorkspacePage
    data class Curriculum(val child:String?=null,val lesson:String?=null) : WorkspacePage
    data class Unterricht(val slotId:String?=null,val date:String?=null) : WorkspacePage
    data class UnterrichtAttendance(val slotId:String,val date:String) : WorkspacePage
    data class Homework(val child:String?=null,val work:String?=null,val offering:String?=null,val create:Boolean=false,val lesson:String?=null,val contextDate:String?=null) : WorkspacePage
    data class Gradebook(val work:String?=null,val correctionsOnly:Boolean=false,val homeworkWorkspace:Boolean=false) : WorkspacePage
    data class AcademicWork(val child:String?=null,val activity:String?=null,val context:NativeHomeTeachingContext?=null) : WorkspacePage
    data class Report(val pupil:String?=null,val yearId:String?=null) : WorkspacePage
    data class Evaluations(val child:String?=null,val entry:String?=null) : WorkspacePage
    data class Exams(val child:String?=null,val entry:String?=null) : WorkspacePage
    data class Timetable(val child: String? = null,val date:String?=null,val adminYear:String?=null,val adminClass:String?=null) : WorkspacePage
    data class Invitations(val batch: String? = null, val id: String? = null) : WorkspacePage
    data class Import(val job: String? = null) : WorkspacePage
    data class Assignments(val classTarget: SchoolWorkTarget.ClassAssignment? = null) : WorkspacePage
    data class Family(val student: String? = null,val guardian: String? = null,val link: String? = null,val addGuardian:Boolean = false,val group:String?=null) : WorkspacePage
    data object AdminTasks : WorkspacePage
    data class Queue(val selection: WorkQueueSelection) : WorkspacePage
}

// Presentation only: callers, routes and rights remain owned by SchoolNavigation.
private fun workspaceScreenKind(page: WorkspacePage, notificationHasTabCaller: Boolean = false, publicationHasTabCaller: Boolean = false, stopHasTabCaller:Boolean = false, reviewHasTabCaller:Boolean=false, staffAttendanceHasTabCaller:Boolean=false, invitationHasTabCaller:Boolean=false, monitorHasTabCaller:Boolean=false, timetableHasTabCaller:Boolean=false, adminTimetable:Boolean=false): ScreenKind = when (page) {
    WorkspacePage.Tabs -> ScreenKind.Root
    WorkspacePage.Account, WorkspacePage.Profile, WorkspacePage.Security, is WorkspacePage.Credential -> ScreenKind.Account
    is WorkspacePage.Thread -> ScreenKind.Thread
    WorkspacePage.OfflineAttendance, is WorkspacePage.ResourceUnavailable -> ScreenKind.Offline
    WorkspacePage.Bank, is WorkspacePage.IssueInvoices, is WorkspacePage.Payment, is WorkspacePage.Excuse, is WorkspacePage.Import -> ScreenKind.Task
    is WorkspacePage.Notifications -> if (notificationHasTabCaller) ScreenKind.Browse else ScreenKind.Account
    is WorkspacePage.Publication -> when {
        page.create -> ScreenKind.Task
        page.section==PublicationSection.Events&&page.item!=null&&!publicationHasTabCaller -> ScreenKind.Account
        page.section==PublicationSection.News&&page.item!=null&&!publicationHasTabCaller -> ScreenKind.Account
        else -> ScreenKind.Browse
    }
    is WorkspacePage.AttendanceHistory -> if(page.child==null&&!staffAttendanceHasTabCaller)ScreenKind.Account else ScreenKind.Browse
    is WorkspacePage.Invitations -> if(invitationHasTabCaller)ScreenKind.Browse else ScreenKind.Account
    WorkspacePage.AcademicMonitor -> if(monitorHasTabCaller)ScreenKind.Browse else ScreenKind.Account
    is WorkspacePage.StudentMonitor,is WorkspacePage.ClassMonitor -> ScreenKind.Account
    is WorkspacePage.Timetable -> if(adminTimetable&&!timetableHasTabCaller)ScreenKind.Account else ScreenKind.Browse
    is WorkspacePage.Stops -> if(page.id!=null&&!stopHasTabCaller)ScreenKind.Account else ScreenKind.Browse
    is WorkspacePage.StopReviews -> if(page.id!=null&&!reviewHasTabCaller)ScreenKind.Account else ScreenKind.Browse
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
    private val financeHistories=mutableSetOf<WorkspacePage.FinanceReport>()
    private val attendanceFilters = mutableMapOf<WorkspacePage.AttendanceHistory,CommittedAttendanceHistory>()
    private val timetableWeeks = mutableStateMapOf<WorkspacePage.Timetable,CommittedTimetableWeek>()
    private var calendarBrowsePosition:CalendarBrowsePosition?=null
    fun calendarBrowse()=calendarBrowsePosition
    fun storeCalendarBrowse(position:CalendarBrowsePosition?){if(page==WorkspacePage.Calendar)calendarBrowsePosition=position}
    fun clearCalendarBrowse(){calendarBrowsePosition=null}
    private var calendarExit:CalendarExternalExit?=null
    fun registerCalendarExit(guard:CalendarExternalExit?){calendarExit=guard}
    private val enrollmentBrowsePositions=mutableMapOf<WorkspacePage.Enrollment,EnrollmentBrowsePosition>()
    fun enrollmentBrowse(route:WorkspacePage.Enrollment)=enrollmentBrowsePositions[route]
    fun storeEnrollmentBrowse(route:WorkspacePage.Enrollment,position:EnrollmentBrowsePosition?){
        if(page==route){if(position==null)enrollmentBrowsePositions.remove(route) else enrollmentBrowsePositions[route]=position}
    }
    fun clearEnrollmentBrowse(){enrollmentBrowsePositions.clear()}
    private var enrollmentExit:Pair<WorkspacePage.Enrollment,EnrollmentExternalExit>?=null
    fun registerEnrollmentExit(route:WorkspacePage.Enrollment,guard:EnrollmentExternalExit?){
        if(guard!=null)enrollmentExit=route to guard else if(enrollmentExit?.first==route)enrollmentExit=null
    }
    private var broadcastExit:BroadcastExternalExit?=null
    fun registerBroadcastExit(guard:BroadcastExternalExit?){broadcastExit=guard}
    private var broadcastBrowsePosition:BroadcastBrowsePosition?=null
    fun broadcastBrowse()=broadcastBrowsePosition
    fun storeBroadcastBrowse(position:BroadcastBrowsePosition?){if(page==WorkspacePage.Broadcasts())broadcastBrowsePosition=position}
    fun clearBroadcastBrowse(){broadcastBrowsePosition=null}
    private var publicationCreateExit:Pair<WorkspacePage,PublicationCreateExternalExit>?=null
    fun registerPublicationCreateExit(route:WorkspacePage,guard:PublicationCreateExternalExit?){
        if(guard!=null)publicationCreateExit=route to guard else if(publicationCreateExit?.first==route)publicationCreateExit=null
    }
    private val nativeWorkQueueBrowses=mutableMapOf<WorkQueueSelection,NativeWorkQueueBrowse>()
    fun nativeWorkQueueBrowse(selection:WorkQueueSelection)=nativeWorkQueueBrowses.getOrPut(selection){NativeWorkQueueBrowse()}
    val adminTasksBrowse=AdminTasksBrowse()
    var adminTasksHomeReturn by mutableStateOf(false)
        private set
    fun openAdminTasks(){
        if(page!=WorkspacePage.Tabs||tab!=SchoolTab.Home)return
        open(WorkspacePage.AdminTasks)
        adminTasksBrowse.selected=workDate.takeIf(::timetableDate).orEmpty()
    }
    fun consumeAdminTasksHomeReturn(){adminTasksHomeReturn=false}
    private var timetableExit:Pair<WorkspacePage.Timetable,TimetableTaskExit>?=null
    fun registerTimetableExit(route:WorkspacePage.Timetable,guard:TimetableTaskExit?){
        if(guard!=null)timetableExit=route to guard else if(timetableExit?.first==route)timetableExit=null
    }
    private val teacherTimetableDates=mutableStateMapOf<WorkspacePage.Timetable,String>()
    fun teacherTimetableDate(route:WorkspacePage.Timetable)=teacherTimetableDates[route]
    fun storeTeacherTimetableDate(route:WorkspacePage.Timetable,date:String){if(page==route)teacherTimetableDates[route]=date}
    private val adminTimetablePickers=mutableMapOf<WorkspacePage.Timetable,TimetablePickerBrowse>()
    fun adminTimetablePicker(route:WorkspacePage.Timetable)=adminTimetablePickers.getOrPut(route){TimetablePickerBrowse()}
    val classMonitorBrowse=ClassMonitorBrowse()
    private val invitationBrowseStates=mutableMapOf<WorkspacePage.Invitations,InvitationBrowse>()
    fun invitationBrowse(route:WorkspacePage.Invitations):InvitationBrowse?=
        if(route.batch==null&&route.id==null)invitationBrowseStates.getOrPut(route){InvitationBrowse()} else null
    private var invitationExit:Pair<WorkspacePage.Invitations,InvitationExternalExit>?=null
    fun registerInvitationExit(route:WorkspacePage.Invitations,guard:InvitationExternalExit?){
        if(guard!=null)invitationExit=route to guard else if(invitationExit?.first==route)invitationExit=null
    }
    private val staffHistoryBrowseStates=mutableMapOf<WorkspacePage.AttendanceHistory,StaffHistoryBrowse>()
    fun staffHistoryBrowse(route:WorkspacePage.AttendanceHistory):StaffHistoryBrowse?=
        if(route.child==null&&route.rowId==null)staffHistoryBrowseStates.getOrPut(route){StaffHistoryBrowse()} else null
    private var staffHistoryExit:Pair<WorkspacePage.AttendanceHistory,StaffHistoryExternalExit>?=null
    fun registerStaffHistoryExit(route:WorkspacePage.AttendanceHistory,guard:StaffHistoryExternalExit?){
        if(guard!=null)staffHistoryExit=route to guard else if(staffHistoryExit?.first==route)staffHistoryExit=null
    }
    private val stopBrowseStates=mutableMapOf<WorkspacePage.Stops,NativeStopBrowse>()
    fun stopBrowse(route:WorkspacePage.Stops)=if(route.id==null)stopBrowseStates.getOrPut(route){NativeStopBrowse()} else NativeStopBrowse()
    private val stopReviewBrowseStates=mutableMapOf<WorkspacePage.StopReviews,NativeStopBrowse>()
    fun stopReviewBrowse(route:WorkspacePage.StopReviews)=if(route.id==null)stopReviewBrowseStates.getOrPut(route){NativeStopBrowse("open")} else NativeStopBrowse("open")
    private var stopRequestExit:Pair<WorkspacePage.Stops,StopRequestExternalExit>?=null
    fun registerStopRequestExit(route:WorkspacePage.Stops,guard:StopRequestExternalExit?){
        if(guard!=null)stopRequestExit=route to guard else if(stopRequestExit?.first==route)stopRequestExit=null
    }
    private var stopReviewExit:Pair<WorkspacePage.StopReviews,StopRequestExternalExit>?=null
    fun registerStopReviewExit(route:WorkspacePage.StopReviews,guard:StopRequestExternalExit?){
        if(guard!=null)stopReviewExit=route to guard else if(stopReviewExit?.first==route)stopReviewExit=null
    }
    private var receiptExit:Pair<WorkspacePage.Receipts,ReceiptExternalExit>?=null
    fun registerReceiptExit(route:WorkspacePage.Receipts,guard:ReceiptExternalExit?){
        if(guard!=null)receiptExit=route to guard else if(receiptExit?.first==route)receiptExit=null
    }
    private data class DeferredExternalDestination(val proceed:()->Unit,val cancel:()->Unit)
    private var deferredExternalRoute by mutableStateOf<DeferredExternalDestination?>(null)
    private var externalRouteSurface by mutableStateOf<Pair<WorkspacePage,ScreenMode>?>(null)
    fun bindExternalRouteSurface(route:WorkspacePage,mode:ScreenMode){externalRouteSurface=route to mode}
    fun unbindExternalRouteSurface(route:WorkspacePage,mode:ScreenMode){
        if(externalRouteSurface==(route to mode))externalRouteSurface=null
    }
    private fun unboundExternalRouteBusy():Boolean{
        val page=page
        val active=externalRouteSurface?.takeIf{it.first==page}?.second
        if(active==null)return true
        return active.editing||active.blocksSystemBack||active.current==ScreenKind.Task||
            page is WorkspacePage.Thread&&!chatDrafts.canLeave(page.id)
    }
    val deferredExternalRouteReady get()=deferredExternalRoute!=null&&!unboundExternalRouteBusy()
    fun replayDeferredExternalRoute(){
        if(!deferredExternalRouteReady)return
        val work=deferredExternalRoute?:return
        deferredExternalRoute=null
        requestEnrollmentExternalExit(work.proceed,work.cancel)
    }
    fun requestEnrollmentExternalExit(proceed:()->Unit,cancel:()->Unit){
        // Only the newest still-authorized incoming destination may wait.
        val prior=deferredExternalRoute
        deferredExternalRoute=null
        prior?.cancel?.invoke()
        // Active dirty workspace owners share the existing authorized external route resolution.
        val guard=enrollmentExit?.takeIf{it.first==page}?.second?:broadcastExit?.takeIf{page==WorkspacePage.Broadcasts()}?:noticeExit?.takeIf{it.first==page}?.second?:timetableExit?.takeIf{it.first==page}?.second?:calendarExit?.takeIf{page==WorkspacePage.Calendar}?:publicationCreateExit?.takeIf{it.first==page}?.second?:staffHistoryExit?.takeIf{it.first==page}?.second?:invitationExit?.takeIf{it.first==page}?.second?:stopRequestExit?.takeIf{it.first==page}?.second?:stopReviewExit?.takeIf{it.first==page}?.second?:receiptExit?.takeIf{it.first==page}?.second
        if(guard!=null){guard(proceed,cancel);return}
        // Existing editors without a registered external discard callback keep their own Back/finish path.
        if(unboundExternalRouteBusy())deferredExternalRoute=DeferredExternalDestination(proceed,cancel)
        else proceed()
    }
    private data class NoticeNavigationKey(val tab:SchoolTab,val route:WorkspacePage.Notifications)
    private fun noticeKey(route:WorkspacePage.Notifications,owner:SchoolTab=tab)=NoticeNavigationKey(owner,route)
    private val noticeBrowsePositions=mutableMapOf<NoticeNavigationKey,NoticeBrowsePosition>()
    private val noticeAutoOpened=mutableSetOf<NoticeNavigationKey>()
    private val noticeTargetFocus=mutableMapOf<NoticeNavigationKey,NoticeTargetAnchor>()
    private var noticeExit:Pair<WorkspacePage.Notifications,NoticeExternalExit>?=null
    fun registerNoticeExit(route:WorkspacePage.Notifications,guard:NoticeExternalExit?){
        if(guard!=null)noticeExit=route to guard else if(noticeExit?.first==route)noticeExit=null
    }
    private var noticeActor:SchoolPartition?=null
    fun bindNoticeActor(actor:SchoolPartition){if(noticeActor!=actor){clearNoticeBrowse();noticeActor=actor}}
    fun noticeBrowse(route:WorkspacePage.Notifications,actor:SchoolPartition)=noticeBrowsePositions[noticeKey(route)].takeIf{noticeActor==actor}
    fun storeNoticeBrowse(route:WorkspacePage.Notifications,actor:SchoolPartition,position:NoticeBrowsePosition?){
        if(page==route&&noticeActor==actor){if(position==null)noticeBrowsePositions.remove(noticeKey(route)) else noticeBrowsePositions[noticeKey(route)]=position}
    }
    fun noticeAutoOpenConsumed(route:WorkspacePage.Notifications,actor:SchoolPartition)=noticeActor==actor&&noticeKey(route) in noticeAutoOpened
    fun consumeNoticeAutoOpen(route:WorkspacePage.Notifications,actor:SchoolPartition){if(page==route&&noticeActor==actor)noticeAutoOpened.add(noticeKey(route))}
    fun noticeTargetAnchor(route:WorkspacePage.Notifications,actor:SchoolPartition)=noticeTargetFocus[noticeKey(route)].takeIf{noticeActor==actor}
    fun storeNoticeTargetAnchor(route:WorkspacePage.Notifications,actor:SchoolPartition,anchor:NoticeTargetAnchor?){
        if(page==route&&noticeActor==actor){if(anchor==null)noticeTargetFocus.remove(noticeKey(route))else noticeTargetFocus[noticeKey(route)]=anchor}
    }
    fun clearNoticeBrowse(){noticeBrowsePositions.clear();noticeAutoOpened.clear();noticeTargetFocus.clear();tabBrowse.entries.removeAll{it.value is WorkspacePage.Notifications}}
    private var reportBrowsePosition:ReportBrowsePosition?=null
    fun reportBrowse()=reportBrowsePosition
    fun storeReportBrowse(position:ReportBrowsePosition?){if(page is WorkspacePage.MessageReports)reportBrowsePosition=position}
    fun clearReportBrowse(){reportBrowsePosition=null}

    // One-use caller metadata lives in the existing session-actor navigation instance.
    private var pendingUpdatesNewsFilter:String?=null
    var backToUpdatesNewsOptions by mutableStateOf<String?>(null)
        private set
    private val newNewsRoute=WorkspacePage.Publication(PublicationSection.News,create=true)
    fun openNewsCreateFromUpdates(filter:String){
        if(page!=WorkspacePage.Updates)return
        pendingUpdatesNewsFilter=filter
        backToUpdatesNewsOptions=null
        open(newNewsRoute)
    }
    fun consumeUpdatesNewsReturn(){if(page==WorkspacePage.Updates)backToUpdatesNewsOptions=null}

    private val newsBrowseStates=mutableMapOf<WorkspacePage.Publication,PublicationFeedState>()
    fun publicationNewsBrowse(route:WorkspacePage.Publication):PublicationFeedState?=
        if(route.section==PublicationSection.News&&route.item==null&&!route.create)
            newsBrowseStates.getOrPut(route){PublicationFeedState(initialManaged=route.managed,initialClass=route.classId)}
        else null

    fun financeHistory(route:WorkspacePage.FinanceReport)=route in financeHistories
    fun storeFinanceHistory(route:WorkspacePage.FinanceReport,opened:Boolean){
        if(page==route){if(opened)financeHistories.add(route) else financeHistories.remove(route)}
    }
    fun financeMonth(route:WorkspacePage.FinanceReport)=financeMonths[route]
    fun storeFinanceMonth(route:WorkspacePage.FinanceReport,value:String){financeMonths[route]=value}
    fun attendanceFilter(route:WorkspacePage.AttendanceHistory)=attendanceFilters[route]
    fun storeAttendanceFilter(route:WorkspacePage.AttendanceHistory,value:CommittedAttendanceHistory){attendanceFilters[route]=value}
    fun timetableWeek(route:WorkspacePage.Timetable)=timetableWeeks[route]
    fun storeTimetableWeek(route:WorkspacePage.Timetable,value:CommittedTimetableWeek){if(page==route)timetableWeeks[route]=value}

    private fun discardBrowseFilters(route:WorkspacePage,ownerTab:SchoolTab=tab){
        when(route){
            is WorkspacePage.FinanceReport -> {financeMonths.remove(route);financeHistories.remove(route)}
            is WorkspacePage.AttendanceHistory -> {attendanceFilters.remove(route);staffHistoryBrowseStates.remove(route)}
            is WorkspacePage.Invitations -> invitationBrowseStates.remove(route)
            is WorkspacePage.Timetable -> {timetableWeeks.remove(route);adminTimetablePickers.remove(route);teacherTimetableDates.remove(route)}
            WorkspacePage.AdminTasks -> adminTasksBrowse.clear()
            is WorkspacePage.Queue -> nativeWorkQueueBrowses.remove(route.selection)
            is WorkspacePage.MessageReports -> reportBrowsePosition=null
            WorkspacePage.Updates -> {pendingUpdatesNewsFilter=null;backToUpdatesNewsOptions=null}
            WorkspacePage.Calendar -> calendarBrowsePosition=null
            WorkspacePage.AcademicMonitor -> {classMonitorBrowse.year=null;classMonitorBrowse.query="";classMonitorBrowse.clearViewport()}
            is WorkspacePage.Enrollment -> enrollmentBrowsePositions.remove(route)
            is WorkspacePage.Stops -> stopBrowseStates.remove(route)
            is WorkspacePage.StopReviews -> stopReviewBrowseStates.remove(route)
            is WorkspacePage.Publication -> newsBrowseStates.remove(route)
            is WorkspacePage.Broadcasts -> if(route.announcement==null)broadcastBrowsePosition=null
            is WorkspacePage.Notifications -> {noticeBrowsePositions.remove(noticeKey(route,ownerTab));noticeAutoOpened.remove(noticeKey(route,ownerTab));noticeTargetFocus.remove(noticeKey(route,ownerTab))}
            else -> Unit
        }
    }

    private fun discardTabBrowse(tab:SchoolTab){
        tabBrowse.remove(tab)?.let{discardBrowseFilters(it,tab)}
    }
    var tab by mutableStateOf(SchoolTab.Home)
    var child by mutableStateOf<String?>(null)
    var attendanceSlot by mutableStateOf<String?>(null)
    var teacherAttendanceHistory by mutableStateOf(false)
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

    // One-use actor-scoped presentation metadata, never a cached Profile record.
    private data class ProfileSecurityToken(val actor:SchoolPartition,val anchor:ProfileSecurityReturn,val returning:Boolean=false)
    private var profileSecurityToken by mutableStateOf<ProfileSecurityToken?>(null)
    fun openProfileSecurity(actor:SchoolPartition,anchor:ProfileSecurityReturn){
        if(page!=WorkspacePage.Profile)return
        open(WorkspacePage.Credential(anchor.action))
        profileSecurityToken=ProfileSecurityToken(actor,anchor)
    }
    fun profileSecurityReturn(actor:SchoolPartition)=profileSecurityToken?.takeIf{it.actor==actor&&it.returning&&page==WorkspacePage.Profile}?.anchor
    fun consumeProfileSecurityReturn(actor:SchoolPartition){
        if(profileSecurityReturn(actor)!=null)profileSecurityToken=null
    }

    fun open(next: WorkspacePage) {
        profileSecurityToken=null
        adminTasksHomeReturn=false
        if(page==WorkspacePage.Updates&&next!=newNewsRoute)backToUpdatesNewsOptions=null
        clearCalendarKeyboardReturn()
        if(page==next)return
        restoredGuardianAttendance = null
        if(tab==SchoolTab.Children)clearKinderBrowse()
        discardBrowseFilters(next)
        previous.add(page)
        page = next
    }
    fun replace(next:WorkspacePage){if(page!=next){profileSecurityToken=null;clearCalendarKeyboardReturn();restoredGuardianAttendance=null;discardBrowseFilters(page);discardBrowseFilters(next);page=next}}
    fun back() {
        val restoreUpdatesNews=pendingUpdatesNewsFilter.takeIf{page==newNewsRoute&&previous.lastOrNull()==WorkspacePage.Updates}
        pendingUpdatesNewsFilter=null
        val restoreProfile=profileSecurityToken?.takeIf{
            !it.returning&&page==WorkspacePage.Credential(it.anchor.action)&&previous.lastOrNull()==WorkspacePage.Profile
        }
        val returnTasksToHome=page==WorkspacePage.AdminTasks&&tab==SchoolTab.Home&&previous.singleOrNull()==WorkspacePage.Tabs
        val restoreCalendar=calendarKeyboardReturn?.takeIf{
            !it.returning&&page==WorkspacePage.Calendar&&tab==SchoolTab.More&&previous.singleOrNull()==WorkspacePage.Tabs
        }
        restoredGuardianAttendance = null
        discardBrowseFilters(page)
        page = previous.removeLastOrNull() ?: WorkspacePage.Tabs
        calendarKeyboardReturn=restoreCalendar?.copy(returning=true)
        profileSecurityToken=restoreProfile?.copy(returning=true)
        backToUpdatesNewsOptions=restoreUpdatesNews
        adminTasksHomeReturn=returnTasksToHome
    }
    fun choose(next: SchoolTab) {
        profileSecurityToken=null
        adminTasksHomeReturn=false
        clearCalendarKeyboardReturn()
        tab = next
        attendanceSlot = null
        teacherAttendanceHistory=false
        attendanceClass = null
        attendanceDate = null
    }
    fun hasTabCaller() = previous.lastOrNull()?.let {
        val kind = workspaceScreenKind(it)
        kind == ScreenKind.Root || kind == ScreenKind.Browse
    } == true
    fun hasPublicationTabCaller(allows:(WorkspacePage)->Boolean):Boolean {
        // Evaluate actual stack owners, including an authorized notice above an owned root.
        var hasTabs=false
        for(caller in previous){
            if(!allows(caller))return false
            val kind=workspaceScreenKind(caller,notificationHasTabCaller=hasTabs,publicationHasTabCaller=hasTabs,stopHasTabCaller=hasTabs,reviewHasTabCaller=hasTabs,staffAttendanceHasTabCaller=hasTabs,invitationHasTabCaller=hasTabs,monitorHasTabCaller=hasTabs,timetableHasTabCaller=hasTabs)
            hasTabs=kind==ScreenKind.Root||(kind==ScreenKind.Browse&&hasTabs)
        }
        return hasTabs
    }
    fun activeTab(persona: Persona): SchoolTab = (previous + page).fold(tab) { caller, next -> workspaceTabOwner(next, persona, caller) }
    fun switchRoot(next: SchoolTab) {
        restoredGuardianAttendance = null
        // A deliberate Children root jump never resumes a parked viewport.
        if (next == SchoolTab.Children) clearKinderBrowse()
        // Keep the existing behavior for other suspended tab families.
        (previous+page).forEach{discardBrowseFilters(it)}
        previous.clear()
        page = WorkspacePage.Tabs
        choose(next)
    }

    /** Restore only direct, clean browse details. Task/overlay/deep-link stacks are never saved here. */
    fun selectBrowseTab(next: SchoolTab, persona: Persona, allows: (WorkspacePage) -> Boolean) {
        profileSecurityToken=null
        adminTasksHomeReturn=false
        clearCalendarKeyboardReturn()
        val currentTab = activeTab(persona)
        if (next == currentTab) {
            if (page != WorkspacePage.Tabs) {
                restoredGuardianAttendance = null
                discardTabBrowse(next)
                (previous+page).forEach{discardBrowseFilters(it)}
                previous.clear()
                tab = next
                page = WorkspacePage.Tabs
            }
            return
        }
        val cleanDetail = when (val current = page) {
            is WorkspacePage.FinanceReport,
            is WorkspacePage.Invoices, is WorkspacePage.MessageReports -> current
            is WorkspacePage.Timetable -> current.takeIf{persona!=Persona.Admin||adminTimetablePickers[current]?.ready==true}
            is WorkspacePage.AttendanceHistory -> current.takeIf{it.child!=null||it.rowId==null&&staffHistoryBrowseStates[current]?.ready==true}
            is WorkspacePage.Invitations -> current.takeIf{it.batch==null&&it.id==null&&invitationBrowseStates[current]?.ready==true}
            WorkspacePage.AdminTasks -> current.takeIf{persona==Persona.Admin&&adminTasksBrowse.ready}
            is WorkspacePage.Queue -> current.takeIf{persona==Persona.Admin&&nativeWorkQueueBrowses[current.selection]?.ready==true}
            WorkspacePage.AcademicMonitor -> current.takeIf{classMonitorBrowse.ready}
            WorkspacePage.Calendar -> current.takeIf{calendarBrowsePosition!=null}
            is WorkspacePage.Enrollment -> current.takeIf{enrollmentBrowsePositions[current]!=null}
            is WorkspacePage.Stops -> current.takeIf{it.id==null&&stopBrowseStates[current]?.ready==true}
            is WorkspacePage.StopReviews -> current.takeIf{it.id==null&&stopReviewBrowseStates[current]?.ready==true}
            is WorkspacePage.Publication -> current.takeIf{it.section==PublicationSection.News&&it.item==null&&!it.create&&newsBrowseStates[current]?.newsReady==true}
            is WorkspacePage.Broadcasts -> current.takeIf{it.announcement==null&&broadcastBrowsePosition!=null}
            is WorkspacePage.Notifications -> current.takeIf{it.notice==null&&noticeBrowsePositions[noticeKey(it,currentTab)]!=null}
            else -> null
        }
        if (cleanDetail != null && previous.size == 1 && previous[0] == WorkspacePage.Tabs && allows(cleanDetail)) {
            tabBrowse.put(currentTab,cleanDetail)?.takeIf{it!=cleanDetail}?.let{discardBrowseFilters(it,currentTab)}
        } else {
            discardTabBrowse(currentTab)
            (previous+page).forEach{discardBrowseFilters(it)}
        }
        val remembered = tabBrowse[next]?.takeIf(allows)
        if (remembered == null) discardTabBrowse(next)
        previous.clear()
        tab = next
        if (remembered != null) previous.add(WorkspacePage.Tabs)
        restoredGuardianAttendance = if (persona == Persona.Guardian) remembered as? WorkspacePage.AttendanceHistory else null
        page = remembered ?: WorkspacePage.Tabs
    }
    fun openStudentMonitor(classId:String,studentId:String){
        val origin=WorkspacePage.Family(student=studentId)
        if(page!=origin)open(origin)
        open(WorkspacePage.StudentMonitor(classId,studentId))
    }
    fun openWork(target: SchoolWorkTarget) {
        open(when(target){
            is SchoolWorkTarget.BouncedInvite -> WorkspacePage.Invitations(id=target.id)
            is SchoolWorkTarget.AttendanceSheet -> WorkspacePage.AttendanceReview(target.classId,target.date)
            is SchoolWorkTarget.EnrollmentStop -> WorkspacePage.Stops(id=target.id)
            is SchoolWorkTarget.ReceiptMatch -> WorkspacePage.Receipts(id=target.id)
            is SchoolWorkTarget.ClassAssignment -> WorkspacePage.Assignments(target)
            is SchoolWorkTarget.FamilyImport -> WorkspacePage.Import() // Legacy sentinel, no job data.
            is SchoolWorkTarget.GuardianLink -> WorkspacePage.Family(guardian=target.guardianId,link=target.linkId)
        })
    }
    fun openThread(id:String)=open(WorkspacePage.Thread(id))
    fun selectSplitThread(id:String){if(page is WorkspacePage.Thread)page=WorkspacePage.Thread(id)else openThread(id)}
    fun openThreadWithDraft(id:String,body:String,voice:Boolean){chatDrafts.write(id,NativeChatDraft(body,openMedia=!voice,openVoice=voice));openThread(id)}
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
                // The existing child target is a root-tab jump. Park only the authorized
                // list viewport on its original tab; never add a synthetic Back entry.
                val noticeRoute=this.page as? WorkspacePage.Notifications
                val callerTab=tab
                val position=noticeRoute?.let{noticeBrowsePositions[noticeKey(it,callerTab)]}
                val park=noticeRoute?.notice==null&&noticeRoute!=null&&position!=null&&previous.singleOrNull()==WorkspacePage.Tabs&&callerTab!=SchoolTab.Children
                back()
                if(park&&noticeRoute!=null&&position!=null){
                    tabBrowse.put(callerTab,noticeRoute)?.takeIf{it!=noticeRoute}?.let{discardBrowseFilters(it,callerTab)}
                    noticeBrowsePositions[noticeKey(noticeRoute,callerTab)]=position
                }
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
            "message_report"->WorkspacePage.MessageReports(id)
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

private data class SchoolRights(val persona: Persona,val capabilities: SchoolCapabilityAccess,val moderation:Boolean,val stopManager:Boolean,
    val singleAttendanceRoutingReady:Boolean,val retrySingleAttendanceRouting:(()->Unit)?) {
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
        is WorkspacePage.MessageReports -> moderation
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
        is WorkspacePage.TeacherAttendanceRecord -> persona==Persona.Teacher
        is WorkspacePage.Publication -> !(page.section==PublicationSection.Events&&page.create&&persona==Persona.Teacher)
        is WorkspacePage.Assignments -> school || academic || staffProvisioning
        is WorkspacePage.Import -> students && persona==Persona.Admin
        is WorkspacePage.Family -> students
        is WorkspacePage.Invitations -> students
        WorkspacePage.AdminTasks -> persona == Persona.Admin
        is WorkspacePage.Queue -> persona==Persona.Admin&&(page.selection.key!="family_imports"||students)
        WorkspacePage.AcademicMonitor,is WorkspacePage.StudentMonitor,is WorkspacePage.ClassMonitor -> monitor
        is WorkspacePage.Gradebook -> persona==Persona.Teacher||monitor
        is WorkspacePage.Homework -> if(page.child!=null)persona==Persona.Guardian else persona!=Persona.Admin||monitor
        is WorkspacePage.Exams -> if(page.child!=null)persona==Persona.Guardian else persona!=Persona.Admin||monitor
        is WorkspacePage.Evaluations -> if(page.child!=null)persona==Persona.Guardian else persona!=Persona.Admin||monitor
        is WorkspacePage.Report -> persona==Persona.Admin&&monitor
        is WorkspacePage.AcademicWork -> page.child==null&&(persona==Persona.Teacher||monitor)
        is WorkspacePage.Curriculum -> if(page.child!=null)persona==Persona.Guardian else persona!=Persona.Admin||monitor
        is WorkspacePage.Unterricht,is WorkspacePage.UnterrichtAttendance -> persona==Persona.Teacher
        is WorkspacePage.Timetable -> if(page.adminClass!=null||page.adminYear!=null)persona==Persona.Admin&&(school||academic)else persona != Persona.Admin || school || academic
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
        val title=stringResource(R.string.nav_role_switch)
        val cancel=stringResource(R.string.cancel)
        val roles=roleTargets.map{it to stringResource(it.workspaceLabel)}
        val cancelFocus=remember{FocusRequester()}
        androidx.compose.material3.AlertDialog(
            onDismissRequest = { showRoleDialog = false },
            shape=MaterialTheme.shapes.extraLarge,
            title = { Text(title) },
            text = {
                Column(Modifier.heightIn(max=320.dp).verticalScroll(rememberScrollState())) {
                    roles.forEach { (role,label) ->
                        TextButton(onClick = { showRoleDialog = false; model.switchWorkspace(role, state) },
                            modifier=Modifier.fillMaxWidth().sizeIn(minWidth=48.dp,minHeight=48.dp)) {
                            Text(label)
                        }
                    }
                }
            },
            confirmButton = {},
            dismissButton = {
                val windowFocused=LocalWindowInfo.current.isWindowFocused
                var safeFocusAssigned by remember{mutableStateOf(false)}
                LaunchedEffect(windowFocused){
                    if(windowFocused&&!safeFocusAssigned){withFrameNanos{};safeFocusAssigned=cancelFocus.requestFocus()}
                }
                TextButton(onClick={showRoleDialog=false},
                    modifier=Modifier.focusRequester(cancelFocus).sizeIn(minWidth=48.dp,minHeight=48.dp)){Text(cancel)}
            },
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
    var capabilitiesSettled by remember(session.actor){mutableStateOf(false)}
    var capabilitiesFailed by remember(session.actor){mutableStateOf(false)}
    var moderation by remember(session.actor) { mutableStateOf(false) }
    var stopManager by remember(session.actor) { mutableStateOf(false) }
    var menuRetry by remember(session.actor){mutableStateOf(0)}
    var menuRead by remember(session.actor){mutableStateOf<AsyncState<Unit>>(
        if(session.actor.persona==Persona.Admin)AsyncState.InitialLoading(SkeletonShape.Settings) else AsyncState.Ready(Unit))}
    LaunchedEffect(session.actor,menuRetry) {
        if (session.actor.persona == Persona.Admin) {
            menuRead=AsyncState.InitialLoading(SkeletonShape.Settings)
            capabilitiesSettled=false;capabilitiesFailed=false
            val access=loadAccountSurface({menuRetry++}){model.workspaceAccess()}
            // Attendance navigation depends on these signed capabilities, not
            // on the unrelated message-report and enrollment-stop reads.
            capabilities=(access as? AsyncState.Ready)?.content?:SchoolCapabilityAccess()
            capabilitiesSettled=access is AsyncState.Ready||access is AsyncState.Forbidden
            capabilitiesFailed=access is AsyncState.Error
            if(access is AsyncState.Forbidden){
                moderation=false;stopManager=false;menuRead=AsyncState.Forbidden()
                return@LaunchedEffect
            }
            val reports=loadAccountSurface({menuRetry++}){model.mayReviewChatReports()}
            val stops=loadAccountSurface({menuRetry++}){model.financeObject("/enrollment-stops/options").getBoolean("mayDecide")}
            moderation=(reports as? AsyncState.Ready)?.content==true
            stopManager=(stops as? AsyncState.Ready)?.content==true
            menuRead=if(access is AsyncState.Error||reports is AsyncState.Error||stops is AsyncState.Error)AsyncState.Error({menuRetry++}) else AsyncState.Ready(Unit)
        }
    }
    val rights=SchoolRights(session.actor.persona,capabilities,moderation,stopManager,
        capabilitiesSettled,if(capabilitiesFailed)({menuRetry++})else null)
    // Keep only the existing browse/filter/viewport metadata above the route
    // switch. A full pupil monitor/profile hop must not discard the directory.
    // New actor/session or loss of student authority gets a clean holder.
    val studentsRootBrowse=remember(session.actor,rights.students){StudentsRootBrowse()}
    LaunchedEffect(session.actor,moderation,model.switchingPersona){
        if(!moderation||model.switchingPersona!=null)state.clearReportBrowse()
    }
    LaunchedEffect(session.actor,rights.school,model.switchingPersona){
        if(!rights.school||model.session?.actor!=session.actor||model.switchingPersona!=null){state.clearCalendarKeyboardReturn();state.clearCalendarBrowse()}
    }
    LaunchedEffect(session.actor,rights.school,rights.students,model.switchingPersona){
        state.clearEnrollmentBrowse()
    }
    LaunchedEffect(session.actor,model.switchingPersona){state.clearBroadcastBrowse();state.bindNoticeActor(session.actor);if(model.switchingPersona!=null)state.clearNoticeBrowse()}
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
                    state.attendanceSlot=null
                    state.teacherAttendanceHistory=false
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
        val stillPending={model.session?.actor==session.actor&&model.pendingSchoolResource==pending}
        val cancelPending:()->Unit={if(stillPending())model.routeSchoolResource(null)}
        try{
            val link=model.resolveSchoolResource(pending.link)
            if(model.session?.actor!=session.actor||model.pendingSchoolResource!=pending)return@LaunchedEffect
            state.requestEnrollmentExternalExit(proceed={if(stillPending()){
                if(link.kind==SchoolResourceKind.NOTICE)state.open(WorkspacePage.Notifications(link.id))
                else if(session.actor.persona==Persona.Guardian&&link.kind==SchoolResourceKind.ACTIVITY)state.open(WorkspacePage.ResourceUnavailable())
                else if(!state.openNoticeTarget(link.navigationTarget()))state.open(WorkspacePage.ResourceUnavailable())
                model.routeSchoolResource(null)
            }},cancel=cancelPending)
        }catch(error:CancellationException){throw error}
        catch(error:Exception){
            if(model.session?.actor!=session.actor||model.pendingSchoolResource!=pending)return@LaunchedEffect
            val denied=error is HttpFailure&&error.status in listOf(401,403,404)
            state.requestEnrollmentExternalExit(proceed={if(stillPending()){
                state.open(WorkspacePage.ResourceUnavailable(if(denied)null else pending.link))
                model.routeSchoolResource(null)
            }},cancel=cancelPending)
        }
    }
    val requestedPage=state.page
    // Teacher report bookmarks no longer mount the former presentation. A
    // guardian's old child-specific link remains safely denied in this owner.
    if(session.actor.persona==Persona.Teacher&&requestedPage is WorkspacePage.Report){
        LaunchedEffect(requestedPage){state.switchRoot(SchoolTab.More)}
        return
    }
    // Legacy administrative academic links use the same published-only monitor
    // as the web application. Never mount a teacher mutation surface for Admin.
    val page=if(session.actor.persona==Persona.Admin && requestedPage.isLegacyAcademicPage())WorkspacePage.AcademicMonitor else requestedPage
    if(!rights.allows(page)){
        val deniedMode=remember(requestedPage){ScreenMode(ScreenKind.Offline)}
        BindAuthorizedExternalSurface(state,requestedPage,deniedMode)
        BackHandler(onBack=state::back)
        Box(Modifier.fillMaxSize().safeDrawingPadding().padding(horizontal = 16.dp), contentAlignment = Alignment.TopCenter) {
            Column(Modifier.widthIn(max = 420.dp).fillMaxWidth().verticalScroll(rememberScrollState()).padding(vertical = 16.dp)) {
                AsyncSurface<Unit>(AsyncState.Forbidden(state::back), standaloneRecovery = true) {}
            }
        }
        return
    }
    if(page is WorkspacePage.Import || page is WorkspacePage.Queue&&page.selection.key=="family_imports"){
        // Retired ordinary import UI; never mount a job screen or request job data.
        LaunchedEffect(requestedPage){state.switchRoot(SchoolTab.Students)}
        return
    }
    val publicationHasTabCaller=(page as? WorkspacePage.Publication)?.let{
        it.item!=null&&state.hasPublicationTabCaller(rights::allows)
    }==true
    val stopHasTabCaller=(page as? WorkspacePage.Stops)?.id!=null&&state.hasPublicationTabCaller(rights::allows)
    val reviewHasTabCaller=(page as? WorkspacePage.StopReviews)?.id!=null&&state.hasPublicationTabCaller(rights::allows)
    val staffAttendanceHasTabCaller=(page as? WorkspacePage.AttendanceHistory)?.let{it.child==null&&state.hasPublicationTabCaller(rights::allows)}==true
    val invitationHasTabCaller=page is WorkspacePage.Invitations&&state.hasPublicationTabCaller(rights::allows)
    val monitorHasTabCaller=page==WorkspacePage.AcademicMonitor&&state.hasPublicationTabCaller(rights::allows)
    val timetableHasTabCaller=page is WorkspacePage.Timetable&&state.hasPublicationTabCaller(rights::allows)
    val kind = workspaceScreenKind(page,state.hasTabCaller(),publicationHasTabCaller,stopHasTabCaller,reviewHasTabCaller,staffAttendanceHasTabCaller,invitationHasTabCaller,monitorHasTabCaller,timetableHasTabCaller,rights.persona==Persona.Admin)
    val mode = remember(session.actor, page, kind) { ScreenMode(kind) }
    BindAuthorizedExternalSurface(state,requestedPage,mode)
    if (page == WorkspacePage.Tabs) {
        CompositionLocalProvider(LocalScreenMode provides mode) { SchoolTabs(model,session,state,rights,roleAction,menuRead,studentsRootBrowse) }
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
                    Text(stringResource(R.string.comms_chats),style=MaterialTheme.typography.titleLarge)
                    val allowCompose=state.chatDrafts.canLeave(page.id)
                    ThreadInbox(model,state.inbox,{if(state.chatDrafts.canLeave(page.id))state.selectSplitThread(it)},
                        ChatThreadCounts(model,state.inbox.countRevision).archivedThreads,selectedThread=page.id,compose={
                            ContactInboxCompose(enabled=allowCompose,
                                directory={if(state.chatDrafts.canLeave(page.id))state.open(WorkspacePage.Directory)})
                        })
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
        WorkspacePage.Tabs -> SchoolTabs(model,session,state,rights,roleAction,menuRead,studentsRootBrowse)
        WorkspacePage.Profile -> ProfileScreen(model,state::back,securityReturn=state.profileSecurityReturn(session.actor),clearSecurityReturn={state.consumeProfileSecurityReturn(session.actor)},roleAction=roleAction){anchor->state.openProfileSecurity(session.actor,anchor)}
        WorkspacePage.Account -> LaunchedEffect(session.actor){state.replace(WorkspacePage.Profile)}
        WorkspacePage.Security -> SecurityScreen(model,close=state::back)
        is WorkspacePage.Credential -> SecurityScreen(model,page.action,close=state::back)
        WorkspacePage.Directory -> DirectoryScreen(model,state::openThread,state::openThreadWithDraft,state::back)
        is WorkspacePage.Thread -> ThreadScreen(model,page.id,state.chatDrafts,state::openReportSource,state::back)
        WorkspacePage.Updates -> {
            BackHandler(onBack=state::back)
            Column(Modifier.fillMaxSize().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                TextButton(onClick=state::back){Text(stringResource(R.string.back))}
                Text(stringResource(R.string.comms_feed),style=MaterialTheme.typography.headlineMedium)
                CommunicationFeed(model,session.actor.persona,{state.open(WorkspacePage.Broadcasts())},{state.open(WorkspacePage.Publication(PublicationSection.News,managed=true))},
                    state::openNewsCreateFromUpdates,returnFromNewsCreate=state.backToUpdatesNewsOptions,onNewsCreateFocusRestored=state::consumeUpdatesNewsReturn,
                    openNewsItem={state.open(WorkspacePage.Publication(PublicationSection.News,it))}, guardianChild=state.child.takeIf{session.actor.persona==Persona.Guardian})
            }
        }
        is WorkspacePage.MessageReports -> if(page.id==null){LaunchedEffect(page){state.replace(WorkspacePage.Notifications())}}else key(page.id){ReportQueue(model,state::back,state.reportBrowse(),state::storeReportBrowse,exactReport=page.id)}
        WorkspacePage.Bank -> BankSettings(model,state::back)
        is WorkspacePage.FeeSettings -> FeeSettings(model,page.student,state::back,if(rights.bank)({state.open(WorkspacePage.Bank)})else null)
        is WorkspacePage.IssueInvoices -> IssueInvoices(model,page.student,
            if(rights.bank) ({state.open(WorkspacePage.Bank)}) else null,
            {state.open(WorkspacePage.FeeSettings(it))}, {id,period->state.open(WorkspacePage.Invoices(id,period=period,family=page.family,all=page.family==null))},state::back,page.period,page.custom)
        is WorkspacePage.Invoices -> if(rights.persona==Persona.Guardian&&page.id==null){
            LaunchedEffect(page){val report=WorkspacePage.FinanceReport(page.student,page.period);state.replace(report);state.storeFinanceHistory(report,page.status in setOf("history","paid","cancelled"))}
        }else if(rights.persona==Persona.Admin&&page.id==null&&page.student==null&&!page.all&&(page.families||page.family!=null)&&page.status.isEmpty()){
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
            retainListContext=if(page.id==null&&rights.persona==Persona.Admin)({student,period,status,query->
                state.replace(page.copy(student=student,period=period,status=status,query=query))
            })else null,initialQuery=page.query,
            issueForMonth=if(rights.persona==Persona.Admin&&rights.billing)({month->state.open(WorkspacePage.IssueInvoices(page.student,month,page.family))})else null,
            openFamilyBrowse=if(rights.persona==Persona.Admin&&rights.invoiceViewer)({month->state.open(WorkspacePage.Invoices(period=month,families=true))})else null)
        is WorkspacePage.Payment -> RecordPayment(model,page.invoice,{state.open(WorkspacePage.Receipts(id=it))},
            {state.open(WorkspacePage.Receipts())},state::back)
        is WorkspacePage.Receipts -> if(page.id!=null)ReceiptDetails(model,page.id,
            {state.open(WorkspacePage.Invoices(id=it))},state::back,registerExit={guard->state.registerReceiptExit(page,guard)})
        else Reconciliation(model,{state.open(WorkspacePage.Receipts(id=it))},state::back,initialMonth=page.month)
        is WorkspacePage.FinanceReport -> FinanceReports(model,page.student,rights.receiptViewer,
            {state.open(WorkspacePage.Invoices(id=it))},{state.open(WorkspacePage.Receipts(id=it))},
            {state.open(WorkspacePage.StopReviews())},state::back,{student,period->state.open(WorkspacePage.Invoices(student=student,period=period))},
            if(rights.billing)({state.open(WorkspacePage.FeeSettings())})else null,page.period,if(rights.persona==Persona.Guardian)({student,period->state.replace(WorkspacePage.Invoices(student=student,period=period))})else null,
            openPreviewInvoice=if(rights.persona==Persona.Guardian)({id,student,period->
                val report=WorkspacePage.FinanceReport(student,period)
                state.replace(report);state.storeFinanceHistory(report,false);state.open(WorkspacePage.Invoices(id=id))
            })else null,
            retainedHistory=state.financeHistory(page),
            openHistoryDocument=if(rights.persona==Persona.Guardian)({id,receipt,student,period->
                val report=WorkspacePage.FinanceReport(student,period)
                state.replace(report);state.storeFinanceHistory(report,true)
                state.open(if(receipt)WorkspacePage.Receipts(id=id) else WorkspacePage.Invoices(id=id))
            })else null,
            retainedMonth=state.financeMonth(page),
            retainMonth={month->state.storeFinanceMonth(page,month)},
            openAdminInvoices=if(rights.persona==Persona.Admin&&rights.invoiceViewer)({month,status->state.open(WorkspacePage.Invoices(period=month,status=status,all=true))})else null,
            openPayment=if(rights.posting)({state.open(WorkspacePage.Payment())})else null,
            openCashbook=if(rights.persona==Persona.Admin&&rights.receiptViewer)({month->state.open(WorkspacePage.Receipts(month=month))})else null)
        is WorkspacePage.Stops -> StopQueue(model,page.id,page.student,rights.stopManager,
            {state.open(WorkspacePage.Stops(id=it))},state::back,state.stopBrowse(page),
            registerStopRequestExit={guard->state.registerStopRequestExit(page,guard)})
        is WorkspacePage.StopReviews -> StopReview(model,page.id,{state.open(WorkspacePage.StopReviews(it))},
            {state.open(WorkspacePage.Invoices(id=it))},{state.open(WorkspacePage.Receipts(id=it))},state::back,state.stopReviewBrowse(page),registerReviewExternalExit={guard->state.registerStopReviewExit(page,guard)})
        is WorkspacePage.Broadcasts -> {
            if (page.announcement != null) BroadcastThreadLink(model, page.announcement, { state.replace(WorkspacePage.Thread(it)) }, state::back)
            else if (session.actor.persona==Persona.Teacher)LaunchedEffect(Unit){ state.replace(WorkspacePage.Updates) }
            else if (session.actor.persona == Persona.Guardian) LaunchedEffect(Unit) { state.switchRoot(SchoolTab.Messages) }
            else BroadcastHub(model,state::back,state.broadcastBrowse(),registerExit={guard->state.registerBroadcastExit(guard)},storeBrowse=state::storeBroadcastBrowse)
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
        is WorkspacePage.Notifications -> key(page,session.actor){NotificationCenter(model,page.notice,state::openNoticeTarget,
            {state.open(WorkspacePage.Account)},state::back,state.noticeBrowse(page,session.actor),{position->state.storeNoticeBrowse(page,session.actor,position)},
            autoOpenConsumed=state.noticeAutoOpenConsumed(page,session.actor),consumeAutoOpen={state.consumeNoticeAutoOpen(page,session.actor)},
            targetAnchor=state.noticeTargetAnchor(page,session.actor),storeTargetAnchor={state.storeNoticeTargetAnchor(page,session.actor,it)},
            registerExit={guard->state.registerNoticeExit(page,guard)})}
        is WorkspacePage.Publication -> if(page.section==PublicationSection.News&&page.item==null&&(session.actor.persona==Persona.Teacher||session.actor.persona==Persona.Admin&&!page.create)){
            LaunchedEffect(page){state.replace(WorkspacePage.Updates)}
        }else SchoolPublicationScreen(model,page.section,page.item,state::back,initialCreate=page.create,initialManaged=page.managed,initialDay=page.day,initialClass=page.classId,
            browse=state.publicationNewsBrowse(page),registerCreateExit={guard->state.registerPublicationCreateExit(page,guard)})
        WorkspacePage.Calendar -> CalendarScreen(model,state::back,state.calendarBrowse(),state::storeCalendarBrowse,
            registerExit=state::registerCalendarExit)
        is WorkspacePage.Enrollment -> key(page,rights.school,rights.students){EnrollmentScreen(model,rights.school,rights.students,state::back,page.student,state.enrollmentBrowse(page),registerExit={guard->state.registerEnrollmentExit(page,guard)},openPupil=if(rights.students)({id->state.open(WorkspacePage.Family(student=id))})else null,openClassMonitor=if(rights.monitor)({year,room->state.open(WorkspacePage.ClassMonitor(year,room))})else null,openTimetable=if(rights.school||rights.academic)({year,room,day->state.open(WorkspacePage.Timetable(date=day,adminYear=year,adminClass=room))})else null,openAssignments=if(rights.school||rights.academic)({year,room->state.open(WorkspacePage.Assignments(SchoolWorkTarget.ClassAssignment(room,year)))})else null,manageTeachers=rights.school||rights.academic){position->state.storeEnrollmentBrowse(page,position)}}
        is WorkspacePage.AttendanceReview -> if(page.legacy)SupervisorAttendanceScreen(model,page.classId,page.date,close=state::back,legacyMode=true) else SupervisorLessonAttendanceEntry(model,page.date,state::back,{day->state.open(WorkspacePage.AttendanceReview(page.classId,day,legacy=true))},classId=page.classId){SupervisorAttendanceScreen(model,page.classId,page.date,close=state::back,legacyMode=true)}
        is WorkspacePage.TeacherAttendanceRecord -> TeacherLessonAttendanceDetail(model,page.slotId,page.date,state::back,history=true)
        is WorkspacePage.AttendanceHistory -> {
            val archived:@Composable (Boolean)->Unit={readOnly->AttendanceHistoryScreen(model,page.child,page.classId,page.rowId,
            {child,date->state.open(WorkspacePage.Excuse(child,date))},state::openThread,state::back,
            retainedHistory=state.attendanceFilter(page),
            retainHistory=if(rights.persona==Persona.Guardian)({value ->
                if (state.page == page) state.storeAttendanceFilter(page,value)
            })else null,
            onMissingInitialChild=if(rights.persona==Persona.Guardian)({state.discardDeniedAttendanceResume(page)})else null,
            registerStaffExit={guard->state.registerStaffHistoryExit(page,guard)},retainedStaffBrowse=state.staffHistoryBrowse(page),legacyReadOnly=readOnly)}
            if(page.child!=null)GuardianLessonHistoryEntry(model,page.child,page.rowId,state::back,{child,date->state.open(WorkspacePage.Excuse(child,date.takeIf{it.isNotBlank()}))}){archived(false)}
            else LessonGate(model,"/attendance/lesson-day",{validateNativeLessonDay(it)},{archived(false)}){_,_->archived(true)}
        }
        WorkspacePage.OfflineAttendance -> OfflineAttendanceScreen(model,session,state::back)
        is WorkspacePage.Excuse -> GuardianLessonExcuseEntry(model,page.child,page.date,state::back){FamilyExcuseScreen(model,page.child,page.date,state::back)}
        WorkspacePage.AcademicMonitor -> LaunchedEffect(requestedPage){state.replace(WorkspacePage.Enrollment())}
        is WorkspacePage.StudentMonitor -> AdminClassMonitorScreen(model,close=state::back,initialTarget=page.classId to page.studentId)
        is WorkspacePage.ClassMonitor -> AdminClassMonitorScreen(model,close=state::back,initialClassTarget=page.classId to page.yearId)
        is WorkspacePage.Exams -> ExamScreen(model,session.actor.persona,page.child,page.entry,state::back)
        is WorkspacePage.Evaluations -> EvaluationScreen(model,session.actor.persona,page.child,page.entry,state::back)
        is WorkspacePage.Unterricht -> UnterrichtScreen(model,page.slotId,page.date,state::back,
            openAttendance={slot,date->if(state.page==page&&model.session?.actor==session.actor)state.open(WorkspacePage.UnterrichtAttendance(slot,date))},
            openHomework={offering,lesson,date->if(state.page==page&&model.session?.actor==session.actor)state.open(WorkspacePage.Homework(offering=offering,create=true,lesson=lesson,contextDate=date))})
        is WorkspacePage.UnterrichtAttendance -> TeacherLessonAttendanceDetail(model,page.slotId,page.date,state::back)
        is WorkspacePage.AcademicWork -> if(rights.persona==Persona.Teacher){
            if(page.activity!=null)TeacherLegacyAcademicRecord(model,"activities",page.activity,state::back)
            else LaunchedEffect(page,session.actor){
                val context=page.context
                if(context!=null&&context.slotId.isNotBlank())state.replace(WorkspacePage.Unterricht(context.slotId,context.date))
                else if(context==null)state.replace(WorkspacePage.Unterricht())
                else state.replace(WorkspacePage.ResourceUnavailable())
            }
        }else TeachingActivityScreen(model,session.actor.persona,page.activity,state::back)
        is WorkspacePage.Report -> AsyncSurface<Unit>(AsyncState.Forbidden(state::back)){}
        is WorkspacePage.Curriculum -> if(rights.persona==Persona.Teacher){
            if(page.lesson!=null)TeacherLegacyAcademicRecord(model,"lessons",page.lesson,state::back)
            else LaunchedEffect(page,session.actor){state.replace(WorkspacePage.Unterricht())}
        }else CurriculumScreen(model,session.actor.persona,page.child,page.lesson,state::back)
        is WorkspacePage.Homework -> HomeworkScreen(model,session.actor.persona,page.child,page.work,
            {child,lesson->state.open(WorkspacePage.Curriculum(child,lesson))},{state.open(WorkspacePage.Gradebook(it,homeworkWorkspace=true))},state::openThread,state::back,
            initialOffering=page.offering,initialCreate=page.create,initialLesson=page.lesson,initialContextDate=page.contextDate,openCorrections=if(rights.persona==Persona.Teacher)({state.open(WorkspacePage.Gradebook(correctionsOnly=true,homeworkWorkspace=true))})else null)
        is WorkspacePage.Gradebook -> GradebookScreen(model,page.work,{state.open(WorkspacePage.Homework(work=it))},state::back,homeworkWorkspace=page.homeworkWorkspace,correctionsOnly=page.correctionsOnly)
        is WorkspacePage.Timetable -> TimetableScreen(model,session.actor.persona,page.child,state::back,page.date,
            retainedWeek=state.timetableWeek(page),retainedPicker=if(rights.persona==Persona.Admin)state.adminTimetablePicker(page)else null,
            retainWeek=if(rights.persona==Persona.Guardian)({value->state.storeTimetableWeek(page,value)})else null,
            retainedTeacherDate=if(rights.persona==Persona.Teacher)state.teacherTimetableDate(page)else null,
            retainTeacherDate=if(rights.persona==Persona.Teacher)({date->state.storeTeacherTimetableDate(page,date)})else null,
            registerEditorExit={guard->state.registerTimetableExit(page,guard)},initialAdminYear=page.adminYear,initialAdminClass=page.adminClass,
            openLesson=if(rights.persona==Persona.Teacher)({slot,date->
                if(state.page==page&&model.session?.actor==session.actor)state.open(WorkspacePage.Unterricht(slot,date))
            })else null)
        is WorkspacePage.Assignments -> StaffAssignmentsScreen(model,page.classTarget,rights.access,rights.school||rights.academic,
            openSecurity={state.open(WorkspacePage.Security)},openTimetable={state.open(WorkspacePage.Timetable())},close=state::back)
        is WorkspacePage.Invitations -> {
            // Legacy exact deep link: resolve one invitation and its authorized owner;
            // never mount the retired queue or fetch the unscoped list/batch.
            val exact=page.id?.takeIf{runCatching{java.util.UUID.fromString(it).toString()==it}.getOrDefault(false)}
            var attempt by remember(page,session.actor){mutableStateOf(0)}
            var read by remember(page,session.actor){mutableStateOf<AsyncState<Unit>>(AsyncState.InitialLoading(SkeletonShape.List))}
            LaunchedEffect(page,session.actor,attempt){
                if(exact==null){state.switchRoot(SchoolTab.Students);return@LaunchedEffect}
                try{
                    val invite=model.records("/invitations?id=$exact&limit=1").singleOrNull()
                    val guardian=invite?.takeIf{it.optString("id")==exact&&it.optString("kind")=="guardian"}?.optString("recipientId")
                    if(guardian==null||runCatching{java.util.UUID.fromString(guardian).toString()!=guardian}.getOrDefault(true)){
                        read=AsyncState.Forbidden(state::back);return@LaunchedEffect
                    }
                    val owner=decodeData(model.schoolRequest("/school/guardians/$guardian")){it as org.json.JSONObject}.data
                    if(state.page==page&&model.session?.actor==session.actor){
                        if(owner.optString("id")==guardian)state.replace(WorkspacePage.Family(guardian=guardian))
                        else read=AsyncState.Forbidden(state::back)
                    }
                }catch(e:kotlinx.coroutines.CancellationException){throw e}
                catch(e:HttpFailure){read=if(e.status in listOf(401,403,404))AsyncState.Forbidden(state::back)else AsyncState.Error({attempt++})}
                catch(_:Exception){read=AsyncState.Error({attempt++})}
            }
            AsyncSurface(read,standaloneRecovery=true){}
        }
        is WorkspacePage.Import -> Unit // Legacy route handled by the authorized root redirect above.
        is WorkspacePage.Family -> FamilyWorkspace(model,page,state::back,rights,state)
        WorkspacePage.AdminTasks -> AdminTasksScreen(model,state.adminTasksBrowse,{state.open(WorkspacePage.Queue(it))},state::back,
            openSingleAttendance=if(rights.attendance&&rights.academic)({target->state.openWork(target)})else null,
            singleAttendanceRoutingReady=rights.singleAttendanceRoutingReady,retrySingleAttendanceRouting=rights.retrySingleAttendanceRouting)
        is WorkspacePage.Queue -> SchoolWorkQueueScreen(model,page.selection,state.nativeWorkQueueBrowse(page.selection),state::openWork,state::back)
    }
    }
    }
    CompositionLocalProvider(LocalScreenMode provides mode) {
        // Keep the frame mounted while an inline editor registers or disposes.
        if (kind == ScreenKind.Browse) {
            val counts = ChatThreadCounts(model,state.inbox.countRevision)
            SchoolBrowseFrame(
                persona=session.actor.persona,active=state.activeTab(session.actor.persona),changeTab={next->
                    if (mode.showsNavigation) state.selectBrowseTab(next, session.actor.persona, rights::allows)
                },unreadMessages=counts.unread,mayManageStudents=rights.students,showNavigation=mode.showsNavigation,
                body=body,
            )
        } else body()
    }
}

@Composable
private fun BindAuthorizedExternalSurface(state:SchoolNavigation,requestedPage:WorkspacePage,mode:ScreenMode){
    DisposableEffect(state,requestedPage,mode){
        state.bindExternalRouteSurface(requestedPage,mode)
        onDispose{state.unbindExternalRouteSurface(requestedPage,mode)}
    }
    val ready=state.deferredExternalRouteReady
    LaunchedEffect(state,requestedPage,ready){
        if(ready)state.replayDeferredExternalRoute()
    }
}

private val Persona.workspaceLabel: Int
    get() = when (this) {
        Persona.Admin -> R.string.nav_admin
        Persona.Teacher -> R.string.nav_teacher_role
        Persona.Guardian -> R.string.nav_guardian_role
    }

@Composable
private fun ContactInboxCompose(enabled:Boolean=true,directory:()->Unit){
    val messageLabel=stringResource(R.string.comms_new_message)
    de.madrasty.app.ui.SchoolIconButton(
        onClick=directory,enabled=enabled,modifier=Modifier.testTag("contact-compose"),
    ){Icon(painterResource(R.drawable.ic_comms_add),contentDescription=messageLabel)}
}

private class StudentsRootBrowse {
    val scroll=ScrollState(0)
    val students=NativeStudentBrowse()
    val families=NativeStudentBrowse()
    val ungrouped=NativeStudentBrowse()
}

@Composable
private fun SchoolTabs(model:IdentityViewModel,session:SchoolSession,state:SchoolNavigation,rights:SchoolRights,roleAction:(() -> Unit)?,menuRead:AsyncState<Unit>,studentsRootBrowse:StudentsRootBrowse){
    val counts=ChatThreadCounts(model,state.inbox.countRevision)
    val inboxActive=state.tab==SchoolTab.Messages
    var homeRefresh by remember(session.actor) { mutableStateOf(0) }
    var homeRefreshing by remember(session.actor) { mutableStateOf(false) }
    var attendanceReselection by remember(session.actor) { mutableStateOf(0) }
    val guardian=session.actor.persona==Persona.Guardian
    val kinderScroll=remember(session.actor,state.tab){ScrollState(0)}
    val calendarBrowse=remember(session.actor){PublicationFeedState()}
    val calendarRootScroll=remember(session.actor){ScrollState(0)}
    val studentsRootScroll=studentsRootBrowse.scroll
    val studentsDirectory=studentsRootBrowse.students
    val familiesDirectory=studentsRootBrowse.families
    val ungroupedDirectory=studentsRootBrowse.ungrouped
    var readyChild by remember(session.actor,state.tab){mutableStateOf<String?>(null)}
    var focusedAction by remember(session.actor,state.tab,state.child){mutableStateOf<Int?>(null)}
    SchoolShell(session.actor,state.tab,{ next ->
        val child=readyChild
        if(guardian&&state.tab==SchoolTab.Children&&next!=SchoolTab.Children&&child!=null&&child==state.child){
            state.parkKinderBrowse(KinderBrowsePosition(child,kinderScroll.value,focusedAction))
        }
        if(state.tab==SchoolTab.Calendar&&next!=SchoolTab.Calendar&&calendarBrowse.selectedEventId==null)calendarBrowse.tabOffset=calendarRootScroll.value
        state.selectBrowseTab(next,session.actor.persona,rights::allows)
    },roleAction=roleAction,mayManageStudents=rights.students,scrollContent=!inboxActive && state.tab != SchoolTab.Attendance,unreadMessages=counts.unread,profileAction={state.open(WorkspacePage.Profile)},settingsAction=null,
        childrenRootScroll=kinderScroll.takeIf{guardian},studentsRootScroll=studentsRootScroll.takeIf{rights.students},calendarRootScroll=calendarRootScroll,
        onChildrenRootReselected={state.clearKinderBrowse();focusedAction=null},
        onCalendarReselected={
            if(calendarBrowse.selectedEventId!=null){calendarBrowse.selectedEventId=null;calendarBrowse.tabOffset=null;true}else false
        },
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
                openSingleAttendance=if(rights.attendance&&rights.academic)({target->state.openWork(target)})else null,
                singleAttendanceRoutingReady=rights.singleAttendanceRoutingReady,retrySingleAttendanceRouting=rights.retrySingleAttendanceRouting,
                openTasks=state::openAdminTasks,
                openStopNotices=if(rights.stopManager)({
                    val route=WorkspacePage.Stops()
                    val browse=state.stopBrowse(route)
                    if(browse.pausePeriod!="next"){browse.upcomingNotices=true;browse.pausePeriod="next";browse.depth=0;browse.offset=0;browse.rowId=null;browse.ready=false}
                    state.open(route)
                })else null,
                openFinance={state.open(WorkspacePage.FinanceReport())},
                openPayment=if(rights.posting)({state.open(WorkspacePage.Invoices(status="open",all=true))})else null,
                openAttendanceReview={state.open(WorkspacePage.AttendanceReview(date=it))},
                openOwnProfile={state.open(WorkspacePage.Profile)},
                openNewsItem={state.open(WorkspacePage.Publication(PublicationSection.News,it))},
                openEventItem={state.open(WorkspacePage.Publication(PublicationSection.Events,it))},
                createEvent={state.open(WorkspacePage.Publication(PublicationSection.Events,create=true))},
                openDirectory={state.open(WorkspacePage.Directory)},openSetup={state.open(WorkspacePage.Calendar)},
                openStudents=if(rights.students)({state.choose(SchoolTab.Students)})else null,
                openAdminClasses=if(rights.persona==Persona.Admin&&(rights.school||rights.students))({state.open(WorkspacePage.Enrollment())})else null,
                openAdminTeachers=if(rights.persona==Persona.Admin&&(rights.school||rights.academic))({state.open(WorkspacePage.Assignments())})else null,
                openAdminFinance=if(rights.persona==Persona.Admin&&rights.receiptViewer)({state.open(WorkspacePage.FinanceReport())})else if(rights.persona==Persona.Admin&&rights.billing)({state.open(WorkspacePage.Invoices(all=true))})else null,
                openAdminOutstanding=if(rights.persona==Persona.Admin&&rights.invoiceViewer)({month->state.open(WorkspacePage.Invoices(period=month,status="open",all=true))})else null,
                openAdminSchedule=if(rights.persona==Persona.Admin&&(rights.school||rights.academic))({day->state.open(WorkspacePage.Timetable(date=day))})else null,
                openAdminAttendance=if(rights.persona==Persona.Admin&&rights.attendance)({day->state.open(WorkspacePage.AttendanceReview(date=day))})else null,
                addGuardian={state.open(WorkspacePage.Family(addGuardian=true))},
                openEvents={state.choose(SchoolTab.Calendar)},
                openNews={state.open(WorkspacePage.Publication(PublicationSection.News))},
                openIssue={state.open(WorkspacePage.IssueInvoices())},
                openMore={state.choose(SchoolTab.More)},
                openAnnouncement={state.open(WorkspacePage.Broadcasts())},
                child=state.child,pickChild={state.child=it},
                openAttendance={classId,date->state.attendanceSlot=null;state.attendanceClass=classId;state.attendanceDate=date;state.tab=SchoolTab.Attendance},
                openLessonAttendance={slot,date->state.teacherAttendanceHistory=false;state.attendanceSlot=slot;state.attendanceClass=null;state.attendanceDate=date;state.tab=SchoolTab.Attendance},
                openSchedule={state.open(WorkspacePage.Timetable(it))},
                openTeachingFollowUp=if(rights.persona==Persona.Teacher)({context->if(context.slotId.isNotBlank()&&model.session?.actor==session.actor)state.open(WorkspacePage.Unterricht(context.slotId,context.date))})else null,
                openTeacherGrading=if(rights.persona==Persona.Teacher&&rights.allows(WorkspacePage.Gradebook()))({state.open(WorkspacePage.Gradebook(correctionsOnly=true,homeworkWorkspace=true))})else null,
                openTeacherUnterricht=if(rights.persona==Persona.Teacher)({state.open(WorkspacePage.Unterricht())})else null,
                 openUpdates={state.open(WorkspacePage.Updates)},
                 openGuardianUpdates={id->state.child=id;state.open(WorkspacePage.Updates)},
                 openNotificationPreferences={state.open(WorkspacePage.Account)},
                restoreTasksFocus=state.adminTasksHomeReturn,onTasksFocusRestored=state::consumeAdminTasksHomeReturn,
                 pullRefreshVersion=homeRefresh,
                 onRefreshSettled={homeRefreshing=false},
            )
            SchoolTab.Attendance -> TeacherLessonAttendanceEntry(model,state.attendanceClass,state.attendanceDate,state.attendanceSlot,{state.open(WorkspacePage.AttendanceHistory())},
                historySelected=state.teacherAttendanceHistory,selectHistory={history->if(!history){state.attendanceSlot=null;state.attendanceClass=null;state.attendanceDate=null};state.teacherAttendanceHistory=history},
                openHistoryLesson={slot,date->state.open(WorkspacePage.TeacherAttendanceRecord(slot,date))},
                openRecovery={state.open(WorkspacePage.OfflineAttendance)}){onLocked->DailySheetScreen(model,initialClass=state.attendanceClass,initialDate=state.attendanceDate,reselection=attendanceReselection,
                openOffline={state.open(WorkspacePage.OfflineAttendance)},onInteractionLocked=onLocked,
                onHistoryContext={classId,day->state.attendanceSlot=null;state.attendanceClass=classId;state.attendanceDate=day},openHistory={classId,rowId->
                    state.open(WorkspacePage.AttendanceHistory(classId=classId,rowId=rowId))})}
            SchoolTab.Children -> ChildrenScreen(model,
                openTimetable={state.open(WorkspacePage.Timetable(it))},openExcuse={state.open(WorkspacePage.Excuse(it))},
                openHistory={state.open(WorkspacePage.AttendanceHistory(child=it))},
                openCurriculum={state.open(WorkspacePage.Curriculum(it))},
                openHomework={state.open(WorkspacePage.Homework(it))},openEvaluations={state.open(WorkspacePage.Evaluations(it))},
                openExams={state.open(WorkspacePage.Exams(it))},
                openFinance={state.open(WorkspacePage.FinanceReport(student=it))},
                openStop={state.open(WorkspacePage.Stops(student=it))},
                rootScroll=kinderScroll.takeIf{guardian},requestedChild=state.child,
                selectChild={state.child=it},
                takeBrowsePosition=state::takeKinderBrowse,
                onChildReady={readyChild=it;if(it==null)state.clearKinderBrowse()else state.child=it},
                onKeyboardActionFocus={focusedAction=it},
                onScopeChanged={state.clearKinderBrowse();focusedAction=null;readyChild=null})
            SchoolTab.Students -> if(rights.students){
                FamiliesScreen(model,rootScroll=studentsRootScroll,studentsBrowse=studentsDirectory,familiesBrowse=familiesDirectory,ungroupedBrowse=ungroupedDirectory,openEnrollment={state.open(WorkspacePage.Enrollment(it))},openPayer=if(rights.billing)({state.open(WorkspacePage.FeeSettings(it))})else null,openInvoices=if(rights.invoiceViewer)({state.open(WorkspacePage.Invoices(student=it))})else null,openStops=if(rights.stopManager)({state.open(WorkspacePage.Stops(student=it))})else null,openOversight=if(rights.monitor)state::openStudentMonitor else null)
            }
            SchoolTab.Calendar -> SchoolPublicationScreen(model,PublicationSection.Events,null,{calendarBrowse.tabOffset=calendarRootScroll.value;state.choose(SchoolTab.Home)},embedded=true,browse=calendarBrowse,browseScroll=calendarRootScroll,
                registerCreateExit={guard->state.registerPublicationCreateExit(WorkspacePage.Tabs,guard)})
            SchoolTab.More -> SchoolManagement(model,session,state,rights,menuRead)
            SchoolTab.Messages -> Column(Modifier.fillMaxSize()) {
                ThreadInbox(model,state.inbox,state::openThread,counts.archivedThreads,onStartConversation={state.open(WorkspacePage.Directory)},compose={
                    ContactInboxCompose(directory={state.open(WorkspacePage.Directory)})
                })
            }
        }
    }
}

@Composable
private fun FamilyWorkspace(model:IdentityViewModel,page:WorkspacePage.Family,close:()->Unit,rights:SchoolRights,state:SchoolNavigation){
    val familyScroll=rememberScrollState()
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(familyScroll).padding(20.dp),
        verticalArrangement=Arrangement.spacedBy(8.dp)){
        FamiliesScreen(model,rootScroll=familyScroll,initialStudent=page.student,initialGuardian=page.guardian,initialLink=page.link,closeWorkspace=close,
            addGuardian=page.addGuardian,initialGroup=page.group,openEnrollment={state.open(WorkspacePage.Enrollment(it))},openPayer=if(rights.billing)({state.open(WorkspacePage.FeeSettings(it))})else null,openInvoices=if(rights.invoiceViewer)({state.open(WorkspacePage.Invoices(student=it))})else null,openStops=if(rights.stopManager)({state.open(WorkspacePage.Stops(student=it))})else null,openOversight=if(rights.monitor)state::openStudentMonitor else null)
    }
}

@Composable
private fun SchoolManagement(model:IdentityViewModel,session:SchoolSession,state:SchoolNavigation,rights:SchoolRights,menuRead:AsyncState<Unit>){
    if(rights.persona==Persona.Admin){
        if(menuRead !is AsyncState.Ready){AsyncSurface(menuRead,SkeletonShape.Settings){};return}
        PolishGroup {
            if(rights.allows(WorkspacePage.Enrollment()))OpenPage(state,WorkspacePage.Enrollment(),R.string.enrollments)
            if(rights.allows(WorkspacePage.Assignments()))OpenPage(state,WorkspacePage.Assignments(),R.string.staff_assignments)
            if(rights.allows(WorkspacePage.Timetable()))OpenPage(state,WorkspacePage.Timetable(),R.string.timetable_title)
            if(rights.allows(WorkspacePage.Calendar))AdminCalendarOpener(model,session.actor,state)
            if(rights.allows(WorkspacePage.FinanceReport()))OpenPage(state,WorkspacePage.FinanceReport(),R.string.parent_finance)
        }
        return
    }
    Column(Modifier.fillMaxWidth(), verticalArrangement=Arrangement.spacedBy(24.dp)) {
        if(rights.persona!=Persona.Teacher)SettingsGroup(R.string.settings_group_account) {
            if(rights.persona!=Persona.Teacher)add(ManagementEntry(R.string.drafts_on_device) { OpenPage(state,WorkspacePage.OfflineAttendance,R.string.drafts_on_device) })
        }
        if(menuRead !is AsyncState.Ready)AsyncSurface(menuRead,SkeletonShape.Settings){}
        if(rights.persona!=Persona.Admin){
            SettingsGroup(R.string.more_group_teaching) {
                if(rights.persona==Persona.Teacher)add(ManagementEntry(R.string.unterricht_title) { OpenPage(state,WorkspacePage.Unterricht(),R.string.unterricht_title) })
                if(rights.allows(WorkspacePage.Homework()))add(ManagementEntry(R.string.homework_title) { OpenPage(state,WorkspacePage.Homework(),R.string.homework_title) })
                if(rights.persona!=Persona.Teacher&&rights.allows(WorkspacePage.Gradebook()))add(ManagementEntry(R.string.gradebook_title) { OpenPage(state,WorkspacePage.Gradebook(),R.string.gradebook_title) })
                if(rights.allows(WorkspacePage.Exams()))add(ManagementEntry(R.string.exam_title) { OpenPage(state,WorkspacePage.Exams(),R.string.exam_title) })
                if(rights.allows(WorkspacePage.Evaluations()))add(ManagementEntry(R.string.evaluation_title) { OpenPage(state,WorkspacePage.Evaluations(),R.string.evaluation_title) })
            }
        }
        if(rights.persona!=Persona.Admin||rights.school||rights.students||rights.academic||rights.staffProvisioning||rights.attendance){
            SettingsGroup(if(rights.persona==Persona.Teacher)R.string.more_group_class_reports else R.string.settings_group_school) {
                if(rights.persona!=Persona.Admin){
                if(rights.persona!=Persona.Teacher){
                    if(rights.allows(WorkspacePage.AcademicWork()))add(ManagementEntry(R.string.academic_work) { OpenPage(state,WorkspacePage.AcademicWork(),R.string.academic_work) })
                    if(rights.allows(WorkspacePage.Curriculum()))add(ManagementEntry(R.string.curriculum_title) { OpenPage(state,WorkspacePage.Curriculum(),R.string.curriculum_title) })
                }
                }
                if(rights.allows(WorkspacePage.Timetable()))add(ManagementEntry(R.string.timetable_title) { OpenPage(state,WorkspacePage.Timetable(),R.string.timetable_title) })
                if(rights.allows(WorkspacePage.Assignments()))add(ManagementEntry(R.string.staff_assignments) { OpenPage(state,WorkspacePage.Assignments(),R.string.staff_assignments) })
                if(rights.persona!=Persona.Admin&&rights.attendance)add(ManagementEntry(R.string.attendance_review) { OpenPage(state,WorkspacePage.AttendanceReview(),R.string.attendance_review) })
                if(rights.school){
                    if(session.actor.persona==Persona.Admin)add(ManagementEntry(R.string.school_calendar) { AdminCalendarOpener(model,session.actor,state) })
                    else add(ManagementEntry(R.string.school_calendar) { OpenPage(state,WorkspacePage.Calendar,R.string.school_calendar) })
                }
                if(rights.school||rights.students)add(ManagementEntry(R.string.enrollments) { OpenPage(state,WorkspacePage.Enrollment(),R.string.enrollments) })
            }
        }
        if(rights.persona==Persona.Guardian){
            PolishGroup { OpenPage(state, WorkspacePage.Stops(), R.string.stop_title) }
        }
        if(rights.invoiceViewer||rights.bank||rights.receiptViewer){
            SettingsGroup(R.string.settings_group_finance) {
                if(rights.receiptViewer||rights.persona==Persona.Guardian)add(ManagementEntry(if(rights.persona==Persona.Guardian)R.string.parent_finance else R.string.finance_report_title) { OpenPage(state,WorkspacePage.FinanceReport(),if(rights.persona==Persona.Guardian)R.string.parent_finance else R.string.finance_report_title) })
                if(rights.invoiceViewer&&rights.persona!=Persona.Guardian)add(ManagementEntry(R.string.fee_invoices) { OpenPage(state,WorkspacePage.Invoices(),R.string.fee_invoices) })
                if(rights.receiptViewer)add(ManagementEntry(R.string.finance_cash_bank) { OpenPage(state,WorkspacePage.Receipts(),R.string.finance_cash_bank) })
                if(rights.billing&&rights.persona==Persona.Admin)add(ManagementEntry(R.string.fee_issue) { OpenPage(state,WorkspacePage.IssueInvoices(),R.string.fee_issue) })
                if(rights.billing)add(ManagementEntry(R.string.fee_settings) { OpenPage(state,WorkspacePage.FeeSettings(),R.string.fee_settings) })
                else if(rights.bank)add(ManagementEntry(R.string.fee_settings) { OpenPage(state,WorkspacePage.Bank,R.string.fee_settings) })
            }
        }
    }
}


private data class ManagementEntry(val label:Int, val content:@Composable () -> Unit)

@Composable
private fun SettingsGroup(label:Int, content:MutableList<ManagementEntry>.() -> Unit) {
    val sectionIcon = when (label) {
        R.string.settings_group_account -> R.drawable.ic_settings
        R.string.settings_group_school,R.string.more_group_teaching,R.string.more_group_class_reports -> R.drawable.ic_home
        R.string.settings_group_finance -> R.drawable.ic_comms_compose
        else -> R.drawable.ic_more
    }
    val entries = buildList(content)
    if(entries.isEmpty())return
    Column(verticalArrangement=Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth().padding(horizontal=16.dp),
            verticalAlignment=Alignment.CenterVertically,
            horizontalArrangement=Arrangement.spacedBy(12.dp)) {
            Icon(painterResource(sectionIcon), null, tint=MaterialTheme.colorScheme.primary)
            Text(stringResource(label), Modifier.semantics { heading() }.weight(1f),
                style=MaterialTheme.typography.titleLarge)
        }
        PolishGroup {
            entries.forEachIndexed { index, entry ->
                key(entry.label) {
                    if(index>0)HorizontalDivider(Modifier.padding(horizontal=16.dp))
                    entry.content()
                }
            }
        }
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
        trailing={Icon(painterResource(R.drawable.ic_chevron_end),null,modifier=Modifier.size(16.dp),tint=MaterialTheme.colorScheme.onSurfaceVariant)},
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
            trailing = { Icon(painterResource(R.drawable.ic_chevron_end), null, modifier=Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant) },
            onClick = { state.open(page) },
    )
}
