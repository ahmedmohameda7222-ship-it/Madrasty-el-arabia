package de.madrasty.app.school

import org.junit.Assert.*
import org.junit.Test

class ImportDiagnosticExportTest {
    @Test fun onlyAuthoritativeCodesAndKnownFieldNamesAreExported(){
        val csv=importDiagnosticCsv(listOf(ImportDiagnostic(2,"invalid_value","email"),ImportDiagnostic(2,"formula","childKey"),ImportDiagnostic(3,"guardian_email_collision","=HYPERLINK(\"private\")"),ImportDiagnostic(4,"private@example.invalid","childName"),ImportDiagnostic(-1,"formula","childKey")))
        assertEquals("Row,Reason,Field\r\n2,invalid_value,email\r\n2,formula,childKey\r\n3,guardian_email_collision,",csv)
        assertFalse(csv.contains("private"))
    }
}
