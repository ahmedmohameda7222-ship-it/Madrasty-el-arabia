package de.madrasty.app.identity

import de.madrasty.app.api.decodeData
import org.json.JSONArray
import org.json.JSONObject

/** The root authority is independent of the delegated grant-reading capability. */
internal data class SchoolCapabilityAccess(val keys: Set<String> = emptySet(), val rootAuthority: Boolean = false) {
    val mayManageStaffAccess: Boolean get() = rootAuthority && "access.manage" in keys
}

internal fun decodeSchoolCapabilityAccess(raw: String): SchoolCapabilityAccess {
    val keys = decodeData(raw) { value ->
        val array = value as JSONArray
        (0 until array.length()).map(array::getString).toSet()
    }.data
    // Older servers omit this metadata; unknown or malformed values must never
    // advertise root-only controls. Do not coerce strings to Boolean.
    val rootAuthority = JSONObject(raw).optJSONObject("meta")?.opt("mayManageStaffAccess") == true
    return SchoolCapabilityAccess(keys, rootAuthority)
}
