package de.madrasty.app.comms

/** Unsaved changes are distinct from an acknowledged server-side draft. */
internal data class PublicationDraftSnapshot(
    val audience:String?, val sourceLocale:String,
    val titleAr:String, val bodyAr:String, val titleDe:String, val bodyDe:String,
    val allDay:Boolean, val hasEnd:Boolean,
    val startDate:String, val startTime:String, val endDate:String, val endTime:String,
    val reminderEnabled:Boolean=false,
)

internal enum class PublicationExit { Leave, ConfirmDiscard, Stay }

internal class PublicationDraftExit(initial:PublicationDraftSnapshot){
    private var baseline=initial
    fun saved(snapshot:PublicationDraftSnapshot){baseline=snapshot}
    fun request(current:PublicationDraftSnapshot,busy:Boolean):PublicationExit=when{
        busy -> PublicationExit.Stay
        current!=baseline -> PublicationExit.ConfirmDiscard
        else -> PublicationExit.Leave
    }
}
