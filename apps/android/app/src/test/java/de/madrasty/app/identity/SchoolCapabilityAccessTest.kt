package de.madrasty.app.identity

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class SchoolCapabilityAccessTest {
    @Test fun delegatedReadAuthorityCannotEnableRootOnlyEditing() {
        val access = decodeSchoolCapabilityAccess("""{"data":["access.manage","school.manage"],"meta":{"mayManageStaffAccess":false}}""")
        assertEquals(setOf("access.manage", "school.manage"), access.keys)
        assertFalse(access.mayManageStaffAccess)
    }

    @Test fun rootWithAccessCapabilityCanManageStaff() {
        assertTrue(decodeSchoolCapabilityAccess("""{"data":["access.manage"],"meta":{"mayManageStaffAccess":true}}""").mayManageStaffAccess)
    }

    @Test fun missingMalformedOrInsufficientAuthorityFailsClosed() {
        for (raw in listOf(
            """{"data":["access.manage"]}""",
            """{"data":["access.manage"],"meta":{"mayManageStaffAccess":"true"}}""",
            """{"data":["access.manage"],"meta":{"mayManageStaffAccess":null}}""",
            """{"data":["school.manage"],"meta":{"mayManageStaffAccess":true}}""",
            """{"data":[],"meta":{"mayManageStaffAccess":false}}"""
        )) assertFalse(raw, decodeSchoolCapabilityAccess(raw).mayManageStaffAccess)
    }
}
