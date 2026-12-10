package de.madrasty.app.identity

import org.junit.Assert.*
import org.junit.Test

class FamilyFinanceNavigationTest {
    @Test fun listSearchMonthAndLoadedRowsSurviveDetailAndIssueBack(){
        val nav=SchoolNavigation()
        val list=WorkspacePage.Invoices()
        nav.open(list)
        val filters=nav.familyFinance.filters(list.family,list.period)
        filters.changePeriod("2027-01")
        filters.editSearch(" Family ")
        filters.applySearch()
        filters.recordRows("2027-01","Family","2026-12",50)
        val detail=WorkspacePage.Invoices(family="household",period="2027-01")
        nav.open(detail)
        val childPage=nav.familyFinance.filters(detail.family,detail.period)
        childPage.showChildPage("cursor")
        nav.open(WorkspacePage.IssueInvoices("child","2027-01","household",true))
        nav.back()
        assertEquals(detail,nav.page)
        assertSame(childPage,nav.familyFinance.filters(detail.family,detail.period))
        assertEquals("cursor",childPage.childCursor)
        nav.back()
        assertEquals(list,nav.page)
        val restored=nav.familyFinance.filters(list.family,list.period)
        assertSame(filters,restored)
        assertEquals("2027-01",restored.period)
        assertEquals(" Family ",restored.search)
        assertEquals("Family",restored.query)
        assertEquals(50,restored.loadedRows)
    }

    @Test fun newSearchOrMonthResetsPaginationAndStaleResultsCannotRestoreIt(){
        val nav=SchoolNavigation()
        val filters=nav.familyFinance.filters(null,null)
        filters.recordRows("2026-12","","2026-12",50)
        assertEquals(50,filters.loadedRows)
        filters.editSearch("Other")
        filters.applySearch()
        assertEquals(0,filters.loadedRows)
        filters.recordRows("2026-12","","2026-12",100)
        assertEquals(0,filters.loadedRows)
        filters.recordRows("2026-12","Other","2026-12",25)
        assertEquals(25,filters.loadedRows)
        filters.changePeriod("2027-01")
        assertEquals(0,filters.loadedRows)
        filters.recordRows("2026-12","Other","2026-12",100)
        assertEquals(0,filters.loadedRows)
        val child=nav.familyFinance.filters("family","2026-12")
        child.showChildPage("cursor")
        child.changePeriod("2027-01")
        assertNull(child.childCursor)
        assertNotSame(filters,SchoolNavigation().familyFinance.filters(null,null))
        assertEquals(0,SchoolNavigation().familyFinance.filters(null,null).loadedRows)
    }
}
