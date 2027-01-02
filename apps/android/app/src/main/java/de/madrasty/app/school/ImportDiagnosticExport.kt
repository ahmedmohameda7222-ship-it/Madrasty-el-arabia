package de.madrasty.app.school

internal data class ImportDiagnostic(val row:Int,val reason:String,val field:String?)
private val diagnosticReasons=setOf("invalid_value","identifier_needs_text","formula","student_number_unknown","student_number_taken","source_key_mismatch","identity_fields_differ","conflicting_rows","link_revoked","guardian_email_collision","decision_required","inactive_student","payer_conflict","payer_missing")
private val diagnosticFields=setOf("familyKey","familyName","childKey","studentNumber","childName","guardianKey","guardianName","email","communicationLocale","payerCandidate","studentOfficialNumber","studentGivenName","studentFamilyName","studentNationality","studentGender","studentHomeLanguage","studentPickupNote","studentRawContactEmails","studentRawContactPhones","studentRawFatherName","studentRawMotherName","studentRawAddress")

// Deliberately never serialise record values, IDs, names, email, or formulas.
internal fun importDiagnosticCsv(items:List<ImportDiagnostic>):String {
    val rows=items.filter{it.row>0&&it.reason in diagnosticReasons}.distinct().map{item->
        "${item.row},${item.reason},${item.field?.takeIf{it in diagnosticFields}.orEmpty()}"
    }.distinct()
    return (listOf("Row,Reason,Field")+rows).joinToString("\r\n")
}
