package de.madrasty.app.comms

import org.junit.Assert.assertEquals
import org.junit.Test

class PublicationDraftExitTest {
    private val initial = PublicationDraftSnapshot(null,"de","","","","",true,false,"2026-12-06","09:00","2026-12-06","10:00")

    @Test fun cleanDraftCanLeaveWithoutWarning() {
        val guard = PublicationDraftExit(initial)
        assertEquals(PublicationExit.Leave,guard.request(initial,false))
    }
    @Test fun changesToAudienceCopyOrTimingRequireDiscardConfirmation() {
        val guard = PublicationDraftExit(initial)
        for (changed in listOf(initial.copy(audience="school"),initial.copy(sourceLocale="ar"),initial.copy(titleAr="عنوان"),initial.copy(bodyDe="Entwurf"),initial.copy(allDay=false),initial.copy(hasEnd=true),initial.copy(startDate="2026-12-07"),initial.copy(endTime="11:00"))) {
            assertEquals(PublicationExit.ConfirmDiscard,guard.request(changed,false))
        }
        assertEquals(PublicationExit.Leave,guard.request(initial,false))
    }
    @Test fun pendingSavePreventsExitAndFailedSaveDoesNotClearChanges() {
        val guard=PublicationDraftExit(initial)
        val changed=initial.copy(titleDe="Elternabend")
        assertEquals(PublicationExit.Stay,guard.request(initial,true))
        assertEquals(PublicationExit.Stay,guard.request(changed,true))
        assertEquals(PublicationExit.ConfirmDiscard,guard.request(changed,false))
    }
    @Test fun acknowledgedSaveUpdatesBaselineButLaterChangesStillRequireConfirmation() {
        val guard=PublicationDraftExit(initial)
        val saved=initial.copy(audience="school",titleDe="Elternabend",bodyDe="Termin")
        guard.saved(saved)
        assertEquals(PublicationExit.Leave,guard.request(saved,false))
        assertEquals(PublicationExit.ConfirmDiscard,guard.request(saved.copy(bodyDe="Neuer Termin"),false))
    }
}
