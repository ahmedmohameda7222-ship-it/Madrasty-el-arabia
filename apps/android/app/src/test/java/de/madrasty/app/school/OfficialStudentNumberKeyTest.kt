package de.madrasty.app.school

import org.junit.Assert.*
import org.junit.Test

class OfficialStudentNumberKeyTest {
    @Test fun comparisonMatchesNumericServerNormalizationWithoutChangingDisplay(){
        assertEquals("12",officialNumberComparisonKey(" ٠٠١٢ "))
        assertEquals("12",officialNumberComparisonKey("۰۰۱۲"))
        assertEquals("0",officialNumberComparisonKey("000"))
        assertEquals("QA-١",officialNumberComparisonKey(" QA-١ "))
        assertNotEquals(officialNumberComparisonKey("QA-١"),officialNumberComparisonKey("QA-1"))
        assertNotEquals(officialNumberComparisonKey("Abc"),officialNumberComparisonKey("abc"))
    }
    @Test fun duplicatesFlagAllRawFieldsAndIgnoreBlanks(){
        assertEquals(setOf("٠٠١٢","0012","۱۲"),localDuplicateOfficialNumbers(listOf(" ٠٠١٢ ","0012","۱۲","", " ","QA-1","QA-١")))
        assertTrue(localDuplicateOfficialNumbers(listOf("", " ","13","14","A1","a1")).isEmpty())
    }
}
