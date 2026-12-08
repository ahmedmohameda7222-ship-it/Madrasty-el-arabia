package de.madrasty.app.identity

import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolTab
import de.madrasty.app.comms.PublicationSection
import org.junit.Assert.assertEquals
import org.junit.Test

class WorkspaceTabOwnerTest {
    @Test fun childOwnedRoutesAreIndependentOfCallerAndPayerScope() {
        val pages = listOf(WorkspacePage.Timetable(), WorkspacePage.Report(), WorkspacePage.Exams(),
            WorkspacePage.Evaluations(), WorkspacePage.Homework(), WorkspacePage.AcademicWork(),
            WorkspacePage.Curriculum(), WorkspacePage.AttendanceHistory("child"), WorkspacePage.Excuse("child"),
            WorkspacePage.Stops(), WorkspacePage.FinanceReport(), WorkspacePage.FinanceReport("payer"),
            WorkspacePage.Invoices(), WorkspacePage.Invoices(id="invoice"), WorkspacePage.Receipts(id="receipt"))
        for (page in pages) for (caller in listOf(SchoolTab.Home, SchoolTab.More, SchoolTab.Calendar, SchoolTab.Children)) {
            assertEquals(SchoolTab.Children, workspaceTabOwner(page, Persona.Guardian, caller))
            assertEquals(caller, workspaceTabOwner(page, Persona.Admin, caller))
        }
    }

    @Test fun sharedPagesAndOverlaysRetainCallerContext() {
        for (page in listOf(WorkspacePage.Profile, WorkspacePage.Notifications(), WorkspacePage.Publication(PublicationSection.Events))) {
            assertEquals(SchoolTab.Children, workspaceTabOwner(page, Persona.Guardian, SchoolTab.Children))
            assertEquals(SchoolTab.Calendar, workspaceTabOwner(page, Persona.Guardian, SchoolTab.Calendar))
        }
        assertEquals(SchoolTab.Messages, workspaceTabOwner(WorkspacePage.Thread("id"), Persona.Guardian, SchoolTab.Children))
    }
}
