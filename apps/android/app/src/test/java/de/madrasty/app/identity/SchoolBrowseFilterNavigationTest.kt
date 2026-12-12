package de.madrasty.app.identity

import de.madrasty.app.attendance.CommittedAttendanceHistory
import de.madrasty.app.attendance.HistoryFilters
import de.madrasty.app.school.CommittedTimetableWeek
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTab
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SchoolBrowseFilterNavigationTest {
    @Test fun committedFiltersReturnOnlyWithTheirCleanRouteAndAreDiscardedOnBack() {
        val navigation=SchoolNavigation().apply{choose(SchoolTab.Children)}
        val finance=WorkspacePage.FinanceReport()
        val attendance=WorkspacePage.AttendanceHistory(child="qa-child")
        val timetable=WorkspacePage.Timetable(child="qa-child")
        val history=CommittedAttendanceHistory("qa-child","all",HistoryFilters())
        val week=CommittedTimetableWeek("qa-child","2026-12-14")

        fun roundTrip(route:WorkspacePage,commit:()->Unit,assertRetained:()->Unit,assertDiscarded:()->Unit){
            navigation.open(route)
            commit()
            navigation.selectBrowseTab(SchoolTab.Messages,Persona.Guardian){true}
            assertEquals(WorkspacePage.Tabs,navigation.page)
            navigation.selectBrowseTab(SchoolTab.Children,Persona.Guardian){true}
            assertEquals(route,navigation.page)
            assertRetained()
            navigation.back()
            assertEquals(WorkspacePage.Tabs,navigation.page)
            assertDiscarded()
        }
        roundTrip(finance,{navigation.storeFinanceMonth(finance,"2026-12")},
            {assertEquals("2026-12",navigation.financeMonth(finance))},{assertNull(navigation.financeMonth(finance))})
        roundTrip(attendance,{navigation.storeAttendanceFilter(attendance,history)},
            {assertEquals(history,navigation.attendanceFilter(attendance))},{assertNull(navigation.attendanceFilter(attendance))})
        roundTrip(timetable,{navigation.storeTimetableWeek(timetable,week)},
            {assertEquals(week,navigation.timetableWeek(timetable))},{assertNull(navigation.timetableWeek(timetable))})
    }

    @Test fun onlyARevokedRestoredGuardianAttendanceRouteIsDiscarded() {
        val navigation=SchoolNavigation().apply{choose(SchoolTab.Children);child="old"}
        val old=WorkspacePage.AttendanceHistory(child="old")
        val sibling=WorkspacePage.AttendanceHistory(child="allowed")
        navigation.open(old)
        navigation.discardDeniedAttendanceResume(old) // An explicit detail is not a restored tab.
        assertEquals(old,navigation.page)
        navigation.storeAttendanceFilter(old,CommittedAttendanceHistory("old","all",HistoryFilters()))
        navigation.selectBrowseTab(SchoolTab.Messages,Persona.Guardian){true}
        navigation.selectBrowseTab(SchoolTab.Children,Persona.Guardian){true}
        assertEquals(old,navigation.page)
        navigation.discardDeniedAttendanceResume(sibling)
        assertEquals(old,navigation.page)
        navigation.discardDeniedAttendanceResume(old)
        assertEquals(WorkspacePage.Tabs,navigation.page)
        assertNull(navigation.child)
        assertNull(navigation.attendanceFilter(old))
        navigation.child="allowed"
        navigation.open(sibling)
        navigation.selectBrowseTab(SchoolTab.Messages,Persona.Guardian){true}
        navigation.selectBrowseTab(SchoolTab.Children,Persona.Guardian){true}
        assertEquals(sibling,navigation.page)
        assertEquals("allowed",navigation.child)
    }

    @Test fun reselectionDeniedRestoreAndNewNavigationCannotRecoverOldCommittedState() {
        val navigation=SchoolNavigation().apply{choose(SchoolTab.Children)}
        val route=WorkspacePage.FinanceReport()
        navigation.open(route)
        navigation.storeFinanceMonth(route,"2026-12")
        navigation.selectBrowseTab(SchoolTab.Children,Persona.Guardian){true}
        assertEquals(WorkspacePage.Tabs,navigation.page)
        assertNull(navigation.financeMonth(route))

        navigation.open(route)
        navigation.storeFinanceMonth(route,"2026-11")
        navigation.selectBrowseTab(SchoolTab.Messages,Persona.Guardian){true}
        navigation.selectBrowseTab(SchoolTab.Children,Persona.Guardian){false}
        assertEquals(WorkspacePage.Tabs,navigation.page)
        assertNull(navigation.financeMonth(route))

        navigation.open(route)
        navigation.storeFinanceMonth(route,"2026-10")
        assertNull(SchoolNavigation().financeMonth(route))
    }
}
