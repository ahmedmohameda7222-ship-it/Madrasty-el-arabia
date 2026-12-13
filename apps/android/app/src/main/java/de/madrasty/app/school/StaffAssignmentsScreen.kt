package de.madrasty.app.school

import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.SchoolSearchField
import de.madrasty.app.ui.SchoolInputShape
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.ExistingAdminAccount
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.PasswordField
import de.madrasty.app.identity.meetsNewPasswordRequirements
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate

@Composable
private fun StaffContactField(label:Int,value:String,keyboard:KeyboardType,enabled:Boolean=true,edit:(String)->Unit){
    OutlinedTextField(value,edit,Modifier.fillMaxWidth(),label={Text(stringResource(label))},
        shape=SchoolInputShape(),singleLine=true,enabled=enabled,keyboardOptions=KeyboardOptions(keyboardType=keyboard))
}

private val actionLabels = mapOf(
    "attendance.read" to R.string.assignment_attendance_read, "attendance.mark" to R.string.assignment_attendance_mark,
    "attendance.approve" to R.string.assignment_attendance_approve, "academics.plan" to R.string.assignment_academics_plan,
    "academics.log" to R.string.assignment_academics_log, "academics.grade" to R.string.assignment_academics_grade,
    "academics.publish" to R.string.assignment_academics_publish, "comms.class" to R.string.assignment_comms_class,
)

@Composable
fun StaffAssignmentsScreen(model: IdentityViewModel, initial: SchoolWorkTarget.ClassAssignment? = null,
    canCreateAdmin: Boolean = false, canEditStaff: Boolean = true, openSecurity: (() -> Unit)? = null, close: () -> Unit) {
    if (!canEditStaff) {
        BackHandler(onBack = close)
        Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)) {
            TextButton(onClick = close) { Text(stringResource(R.string.back)) }
            Text(stringResource(R.string.staff_assignments), style = MaterialTheme.typography.headlineMedium)
            DirectStaffAccountForm(model, "teacher", false) {}
        }
        return
    }
    val commands = remember { mutableMapOf<String, Pair<String, String>>() }
    var reload by remember { mutableStateOf(0) }
    var assigning by remember(initial) { mutableStateOf(initial != null) }
    var query by remember { mutableStateOf("") }
    var search by remember { mutableStateOf("") }
    var selected by remember { mutableStateOf<JSONObject?>(null) }
    var newStaff by remember { mutableStateOf<String?>(null) }
    var people by remember { mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading()) }
    var next by remember { mutableStateOf<String?>(null) }
    BackHandler(onBack = close)
    LaunchedEffect(reload, query) {
        people = assignmentLoad({ reload++ }) {
            val page = staffPage(model, query)
            next = page.nextCursor
            selected = page.data.firstOrNull { it.getString("id") == selected?.getString("id") }
            page.data
        }
    }
    Column(
        Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        TextButton(onClick = close) { Text(stringResource(R.string.back)) }
        Text(stringResource(R.string.staff_assignments), style = MaterialTheme.typography.headlineMedium)
        Choice(!assigning, R.string.staff_profiles) { assigning = false }
        Choice(assigning, R.string.class_assignments) { assigning = true }
        SchoolSearchField(R.string.staff_find, search, { search = it.take(120) },
            onClear = { search = ""; query = "" }) { query = search.trim() }
        TextButton(onClick = { query = search.trim() }) { Text(stringResource(R.string.staff_search)) }
        AsyncSurface(people) { rows ->
            if (assigning) ClassAssignments(model, commands, rows.filterNot { it.isNull("accountId") || it.getBoolean("disabled") }, initial)
            else {
                rows.forEach { row ->
                    FilterChip(
                        selected?.getString("id") == row.getString("id"),
                        onClick = { selected = row; newStaff = null },
                        label = {
                            Column {
                                Text(isolate(row.getString("displayName")))
                                StaffMembershipLabel(row)
                            }
                        },
                    )
                }
                TextButton(onClick = { selected = null; newStaff = "teacher" }) { Text(stringResource(R.string.staff_add)) }
                if (canCreateAdmin) {
                    TextButton(onClick = { selected = null; newStaff = "choose" }, modifier = Modifier.testTag("staff-create-admin-role")) {
                        Text(stringResource(R.string.staff_add_admin))
                    }
                }
                val clearForm = { newStaff = null }
                val saved: () -> Unit = { selected = null; newStaff = null; search = ""; query = ""; reload++ }
                when (newStaff) {
                    "choose" -> {
                        TextButton(onClick = { newStaff = "existing" }) { Text(stringResource(R.string.staff_existing_account)) }
                        TextButton(onClick = { newStaff = "admin" }) { Text(stringResource(R.string.staff_new_account)) }
                        TextButton(onClick = clearForm, modifier = Modifier.heightIn(min = 48.dp)) { Text(stringResource(R.string.cancel)) }
                    }
                    "existing" -> ExistingAdminAccount(model, clearForm, saved)
                    "teacher", "admin" -> newStaff?.let { role -> key(role) {
                        DirectStaffAccountForm(model, role, true, cancel = clearForm, saved = saved)
                    } }
                    else -> selected?.let { row -> key(row.getString("id"), row.optInt("revision")) {
                        val membership = row.optJSONObject("membership")
                        val status = membership?.optString("status")
                        if (status != "deleted" && (membership?.optBoolean("wasAdmin") != true || canCreateAdmin)) {
                            StaffProfileForm(model, commands, row, canCreateAdmin) { selected = it; reload++ }
                        }
                        if (membership?.optBoolean("canManage") == true && status != "deleted") {
                            StaffLifecycleActions(model, commands, row.getString("accountId"), membership,
                                canCreateAdmin, openSecurity, refreshed = { reload++ })
                        }
                    } }
                }
            }
            next?.let { cursor ->
                Submit(true, R.string.staff_more) {
                    val page = staffPage(model, query, cursor)
                    next = page.nextCursor
                    people = AsyncState.Ready(rows + page.data)
                }
            }
        }
    }
}

@Composable
private fun StaffMembershipLabel(row: JSONObject) {
    val membership = row.optJSONObject("membership")
    val roles = membership?.optJSONArray("personas")
    if (roles != null) {
        val roleLabels = List(roles.length()) { index ->
            stringResource(when (roles.getString(index)) {
                "admin" -> if (membership.optBoolean("isRoot")) R.string.staff_root_admin else R.string.persona_admin
                "guardian" -> R.string.nav_guardian_role
                else -> R.string.staff_role_teacher
            })
        }
        val state = when (membership.optString("status")) {
            "deleted" -> R.string.staff_deleted
            "disabled" -> R.string.staff_inactive
            else -> if (roleLabels.isEmpty()) R.string.staff_inactive else null
        }
        val label = (roleLabels + listOfNotNull(state?.let { stringResource(it) })).joinToString(" · ")
        if (label.isNotEmpty()) Text(label, style = MaterialTheme.typography.bodySmall)
    }
}

@Composable
private fun StaffLifecycleActions(model: IdentityViewModel, commands: MutableMap<String, Pair<String, String>>,
    accountId: String, membership: JSONObject, isRoot: Boolean, openSecurity: (() -> Unit)?, refreshed: () -> Unit) {
    val scope = rememberCoroutineScope()
    var choice by remember(accountId, membership.getInt("revision")) { mutableStateOf<Pair<String, Int>?>(null) }
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<Int?>(null) }
    val status = membership.getString("status")
    val roles = membership.getJSONArray("personas")
    val adminEnabled = (0 until roles.length()).any { roles.getString(it) == "admin" }
    val actions = buildList {
        if (isRoot && status == "active" && membership.getBoolean("wasAdmin")) {
            add(if (adminEnabled) "adminOff" to R.string.staff_admin_disable else "adminOn" to R.string.staff_admin_enable)
        }
        if (status == "active") add("deactivate" to R.string.account_suspend)
        if (membership.getBoolean("canReactivate")) add("reactivate" to R.string.staff_account_enable)
        add("delete" to R.string.staff_account_delete)
    }
    actions.forEach { action ->
        TextButton(onClick = { error = null; choice = action }, enabled = !busy) { Text(stringResource(action.second)) }
    }
    choice?.let { (action, label) ->
        AlertDialog(
            onDismissRequest = { if (!busy) choice = null },
            title = { Text(stringResource(label)) },
            text = { if (action == "delete") Text(stringResource(R.string.staff_delete_explanation)) },
            confirmButton = {
                TextButton(enabled = !busy, onClick = {
                    busy = true
                    scope.launch {
                        try {
                            val body = JSONObject().put("revision", membership.getInt("revision"))
                            if (action == "adminOff" || action == "adminOn") {
                                model.schoolCommand(commands, "/staff/$accountId/admin-membership", "PATCH", body.put("enabled", action == "adminOn"))
                            } else {
                                model.schoolCommand(commands, "/staff/$accountId/account-lifecycle", "POST", body.put("action", action))
                            }
                            choice = null
                            refreshed()
                        } catch (problem: CancellationException) {
                            throw problem
                        } catch (problem: Exception) {
                            choice = null
                            error = when ((problem as? HttpFailure)?.status) {
                                403 -> R.string.access_reauth
                                409 -> { refreshed(); R.string.conflict }
                                else -> R.string.generic_error
                            }
                        } finally {
                            busy = false
                        }
                    }
                }) { Text(stringResource(R.string.confirm)) }
            },
            dismissButton = { TextButton(enabled = !busy, onClick = { choice = null }) { Text(stringResource(R.string.cancel)) } },
        )
    }
    error?.let { Text(stringResource(it), color = MaterialTheme.colorScheme.error) }
    if (error == R.string.access_reauth && openSecurity != null) {
        TextButton(onClick = openSecurity) { Text(stringResource(R.string.security)) }
    }
}

private suspend fun staffPage(model: IdentityViewModel, query: String, cursor: String? = null) =
    decodeData(model.schoolRequest("/school/staff?limit=100&query=${Uri.encode(query)}" +
        (cursor?.let { "&cursor=$it" } ?: ""))) { value -> (value as JSONArray).objects() }

/** Use the same direct Auth provisioning endpoint as the web client. Passwords
 * stay in ephemeral form state, never in the idempotency-attempt map. */
@Composable
private fun DirectStaffAccountForm(model: IdentityViewModel, role: String,
    canAssignClass: Boolean, cancel: (() -> Unit)? = null, saved: () -> Unit) {
    ActiveTask()
    val language = if (LocalConfiguration.current.locales[0].language == "de") "de" else "ar"
    var saving by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var repeatedPassword by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var locale by remember { mutableStateOf(language) }
    var assign by remember { mutableStateOf(false) }
    var year by remember { mutableStateOf("") }
    var classroom by remember { mutableStateOf("") }
    var yearRetry by remember { mutableStateOf(0) }
    var classRetry by remember { mutableStateOf(0) }
    var years by remember { mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading()) }
    var classes by remember { mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading()) }
    LaunchedEffect(assign, yearRetry) {
        if (assign) years = assignmentLoad({ yearRetry++ }) {
            model.records("/school/years").filter { it.getString("state") != "closed" }
        }
    }
    LaunchedEffect(assign, year, classRetry) {
        if (assign && year.isNotEmpty()) classes = assignmentLoad({ classRetry++ }) {
            model.records("/school/classes?yearId=${Uri.encode(year)}&limit=100")
        }
    }
    HorizontalDivider()
    Text(stringResource(R.string.staff_create_account), style = MaterialTheme.typography.titleLarge)
    Text(stringResource(if (role == "admin") R.string.staff_role_admin else R.string.staff_role_teacher))
    Field(R.string.staff_name, name, !saving) { name = it.take(200) }
    StaffContactField(R.string.staff_email,email,KeyboardType.Email,!saving) { email = it.take(254) }
    PasswordField(password, { password = it.take(128) }, R.string.password, !saving)
    Text(stringResource(R.string.password_requirements), style = MaterialTheme.typography.bodySmall)
    PasswordField(repeatedPassword, { repeatedPassword = it.take(128) }, R.string.password_repeat, !saving)
    Text(stringResource(R.string.staff_permanent_password))
    StaffContactField(R.string.staff_phone,phone,KeyboardType.Phone,!saving) { phone = it.take(48) }
    Choice(locale == "ar", R.string.language_ar) { if (!saving) locale = "ar" }
    Choice(locale == "de", R.string.language_de) { if (!saving) locale = "de" }
    if (role == "teacher" && canAssignClass) {
        Choice(assign, R.string.staff_optional_class) {
            if (!saving) { assign = !assign; year = ""; classroom = "" }
        }
        if (assign) {
            AsyncSurface(years) { rows -> rows.forEach { row ->
                val id = row.getString("id")
                FilterChip(year == id, {
                    if (!saving && year != id) { year = id; classroom = ""; classes = AsyncState.InitialLoading() }
                }, label = { Text(isolate("${row.getString("startsOn")} – ${row.getString("endsExclusive")}")) })
            } }
            if (year.isNotEmpty()) AsyncSurface(classes) { rows -> rows.forEach { row ->
                val id = row.getString("id")
                FilterChip(classroom == id, { classroom = id }, enabled = !saving, label = { Text(classLabel(row, language)) })
            } }
        }
    }
    if (role == "admin") Text(stringResource(R.string.staff_admin_fixed_rights))
    val valid = name.isNotBlank() && android.util.Patterns.EMAIL_ADDRESS.matcher(email.trim()).matches()
        && meetsNewPasswordRequirements(password) && password == repeatedPassword
        && (!assign || classroom.isNotEmpty())
    Submit(valid && !saving, R.string.staff_create_account, modifier = Modifier.testTag("staff-create-submit")) {
        saving = true
        val submittedRole = role
        try {
            val input = JSONObject().put("role", submittedRole).put("displayName", name.trim())
                .put("email", email.trim().lowercase(java.util.Locale.ROOT)).put("password", password)
                .put("workPhone", nullable(phone))
                .put("correspondenceLocale", locale)
                .put("capabilities", JSONArray(if (role == "admin") listOf(
                    "school.manage", "students.manage", "staff.invite", "attendance.supervise", "academics.supervise",
                    "comms.publish", "finance.read", "finance.issue", "finance.post", "finance.export", "bank.configure"
                ) else emptyList<String>()))
            if (role == "teacher" && assign && canAssignClass) input.put("assignment",
                JSONObject().put("classId", classroom).put("kind", "primary").put("subjectId", JSONObject.NULL))
            val created = decodeData(model.schoolRequest("/staff/provision", input, "POST")) { it as JSONObject }.data
            check(created.getString("role") == submittedRole)
            java.util.UUID.fromString(created.getString("accountId"))
            java.util.UUID.fromString(created.getString("staffId"))
            password = ""; repeatedPassword = ""; name = ""; email = ""; phone = ""; assign = false; year = ""; classroom = ""
            saved()
        } finally { saving = false }
    }
    cancel?.let {
        // The form already spaces siblings by 8dp. Keep the extra 4dp
        // outside the secondary hit region so the independent actions are 12dp apart.
        Column(Modifier.padding(top = 4.dp)) {
            TextButton(onClick = it, enabled = !saving, modifier = Modifier.heightIn(min = 48.dp)) {
                Text(stringResource(R.string.cancel))
            }
        }
    }
}

@Composable
private fun StaffProfileForm(model: IdentityViewModel, commands: SchoolCommandAttempts, item: JSONObject, canManageRole: Boolean, saved: (JSONObject) -> Unit) {
    ActiveTask()
    var name by remember { mutableStateOf(item.present("displayName")) }
    var role by remember { mutableStateOf(item.getString("role")) }
    var ar by remember { mutableStateOf(item.present("titleAr")) }
    var de by remember { mutableStateOf(item.present("titleDe")) }
    var email by remember { mutableStateOf(item.present("workEmail")) }
    var phone by remember { mutableStateOf(item.present("workPhone")) }
    var account by remember { mutableStateOf(item.present("accountId")) }
    var from by remember { mutableStateOf(item.present("activeFrom")) }
    var until by remember { mutableStateOf(item.present("activeUntil")) }
    var candidates by remember { mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading()) }
    var reload by remember { mutableStateOf(0) }
    LaunchedEffect(reload) { candidates = assignmentLoad({ reload++ }) { model.records("/school/staff/accounts") } }
    HorizontalDivider()
    Field(R.string.staff_name, name) { name = it.take(200) }
    if (canManageRole) {
        Choice(role == "teacher", R.string.staff_role_teacher) { role = "teacher" }
        Choice(role == "admin", R.string.staff_role_admin) { role = "admin" }
    } else Text(stringResource(if (role == "admin") R.string.staff_role_admin else R.string.staff_role_teacher))
    Field(R.string.staff_title_ar, ar) { ar = it.take(120) }
    Field(R.string.staff_title_de, de) { de = it.take(120) }
    StaffContactField(R.string.staff_email,email,KeyboardType.Email) { email = it.take(254) }
    StaffContactField(R.string.staff_phone,phone,KeyboardType.Phone) { phone = it.take(48) }
    if (item.present("accountId").isEmpty()) AsyncSurface(candidates) { rows ->
        Text(stringResource(R.string.staff_account))
        Choice(account.isEmpty(), R.string.staff_no_account) { account = "" }
        rows.forEach { row ->
            val id = row.getString("accountId")
            FilterChip(account == id, onClick = { account = id }, label = { Text(isolate(row.getString("displayName"))) })
        }
    }
    Field(R.string.assignment_from, from) { from = it.take(10) }
    Field(R.string.assignment_until, until) { until = it.take(10) }
    Submit(name.isNotBlank() && ar.isNotBlank() && de.isNotBlank() && schoolDate(from) && (until.isEmpty() || dateRange(from, until))) {
        val input = JSONObject().put("displayName", name.trim()).put("role", role).put("titleAr", ar.trim()).put("titleDe", de.trim())
            .put("workEmail", nullable(email)).put("workPhone", nullable(phone)).put("accountId", nullable(account))
            .put("activeFrom", from).put("activeUntil", nullable(until))
        input.put("revision", item.getInt("revision"))
        saved(model.schoolCommand(commands, "/school/staff/${item.getString("id")}", "PATCH", input))
    }
}

@Composable
private fun ClassAssignments(model: IdentityViewModel, commands: SchoolCommandAttempts, people: List<JSONObject>, initial: SchoolWorkTarget.ClassAssignment?) {
    val de = LocalConfiguration.current.locales[0].language == "de"
    var year by remember(initial) { mutableStateOf(initial?.yearId.orEmpty()) }
    var classId by remember(initial) { mutableStateOf(initial?.classId.orEmpty()) }
    var reload by remember { mutableStateOf(0) }
    var retry by remember { mutableStateOf(0) }
    var years by remember { mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading()) }
    var classes by remember { mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading()) }
    var subjects by remember { mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading()) }
    var assignments by remember { mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading()) }
    LaunchedEffect(retry) {
        years = assignmentLoad({ retry++ }) { model.records("/school/years") }
        subjects = assignmentLoad({ retry++ }) { model.records("/school/subjects") }
    }
    LaunchedEffect(year,retry) {
        if (year.isNotEmpty()) classes = assignmentLoad({ retry++ }) { model.records("/school/classes?yearId=$year&limit=100") }
    }
    LaunchedEffect(classId,reload) {
        if (classId.isNotEmpty()) assignments = assignmentLoad({ reload++ }) { model.records("/school/classes/$classId/assignments") }
    }
    Text(stringResource(R.string.choose_year))
    AsyncSurface(years) { rows ->
        rows.forEach { row ->
            val id = row.getString("id")
            FilterChip(year == id, onClick = {
                if (year != id) { year = id; classId = ""; classes = AsyncState.InitialLoading() }
            }, label = { Text(isolate("${row.getString("startsOn")} – ${row.getString("endsExclusive")}")) })
        }
        if (year.isNotEmpty()) {
            Text(stringResource(R.string.choose_class))
            AsyncSurface(classes) { options ->
                options.forEach { row ->
                    val id = row.getString("id")
                    FilterChip(classId == id, onClick = {
                        if (classId != id) { classId = id; assignments = AsyncState.InitialLoading() }
                    }, label = { Text(classLabel(row, if (de) "de" else "ar")) })
                }
            }
        }
    }
    if (classId.isNotEmpty()) key(classId) {
        val base = "/school/classes/$classId/assignments"
        var create by remember { mutableStateOf(false) }
        TextButton(onClick = { create = !create }) { Text(stringResource(R.string.assignment_add)) }
        if (create) AsyncSurface(subjects) { catalog ->
            DatedAssignmentForm(people, catalog, de, actionLabels.keys, "new") { body ->
                model.schoolCommand(commands, base, "POST", body)
                create = false
                reload++
            }
        }
        AsyncSurface(assignments) { rows ->
            rows.forEach { row -> key(row.getString("id"),row.getInt("revision")) {
                AssignmentRow(model, commands, row, people, de) { reload++ }
            } }
        }
    }
}

@Composable
private fun AssignmentRow(model: IdentityViewModel, commands: SchoolCommandAttempts, row: JSONObject, people: List<JSONObject>, de: Boolean, saved: () -> Unit) {
    var operation by remember { mutableStateOf("") }
    val path = "/school/assignments/${row.getString("id")}"
    HorizontalDivider()
    AssignmentDetails(row,de)
    row.getJSONArray("substitutes").objects().forEach { entry ->
        Text(stringResource(R.string.assignment_substitute))
        Text(isolate(entry.getString("staffName")))
        Text(isolate("${entry.getString("from")} – ${entry.getString("untilExclusive")}"))
    }
    if (row.getBoolean("revoked")) return
    listOf("end" to R.string.assignment_end, "replace" to R.string.assignment_replace,
        "substitute" to R.string.assignment_substitute, "revoke" to R.string.assignment_revoke).forEach { (key,label) ->
        Choice(operation == key,label) { operation = if (operation == key) "" else key }
    }
    val revision = row.getInt("revision")
    when (operation) {
        "end" -> {
            var until by remember { mutableStateOf(row.getString("untilExclusive")) }
            Field(R.string.assignment_until, until) { until = it.take(10) }
            Submit(dateRange(row.getString("from"),until)) {
                model.schoolCommand(commands,path,"PATCH",JSONObject().put("revision",revision).put("untilExclusive",until))
                saved()
            }
        }
        "revoke" -> Submit(true,R.string.assignment_revoke) {
            model.schoolCommand(commands,path,"PATCH",JSONObject().put("revision",revision).put("revoke",true))
            saved()
        }
        "replace", "substitute" -> key(operation) {
            val actions = row.getJSONArray("capabilities").strings().toSet()
            DatedAssignmentForm(people, emptyList(), de, actions, operation) { body ->
                if (operation == "replace") model.schoolCommand(commands,path,"PATCH",JSONObject().put("revision",revision).put("replacement",body))
                else model.schoolCommand(commands,"$path/substitutes","POST",body.put("revision",revision))
                saved()
            }
        }
    }
}

@Composable
private fun DatedAssignmentForm(
    people: List<JSONObject>, subjects: List<JSONObject>, de: Boolean, actions: Set<String>, mode: String,
    save: suspend (JSONObject) -> Unit,
) {
    ActiveTask()
    var staff by remember { mutableStateOf("") }
    var kind by remember { mutableStateOf("primary") }
    var subject by remember { mutableStateOf("") }
    var from by remember { mutableStateOf("") }
    var until by remember { mutableStateOf("") }
    var capabilities by remember { mutableStateOf(emptySet<String>()) }
    Text(stringResource(R.string.staff_profiles))
    people.forEach { row ->
        val id = row.getString("id")
        FilterChip(staff == id, onClick = { staff = id }, label = { Text(isolate(row.getString("displayName"))) })
    }
    if (mode == "new") {
        Choice(kind == "primary",R.string.assignment_primary) { kind = "primary" }
        Choice(kind == "subject",R.string.assignment_subject) { kind = "subject" }
        if (kind == "subject") subjects.forEach { row ->
            val id = row.getString("id")
            FilterChip(subject == id, onClick = { subject = id }, label = { Text(isolate(row.getString(if (de) "nameDe" else "nameAr"))) })
        }
    }
    Field(R.string.assignment_from,from) { from = it.take(10) }
    if (mode != "replace") Field(R.string.assignment_until,until) { until = it.take(10) }
    Text(stringResource(R.string.assignment_rights))
    actionLabels.filterKeys { it in actions }.forEach { (cap,label) ->
        Choice(cap in capabilities,label) { capabilities = if (cap in capabilities) capabilities - cap else capabilities + cap }
    }
    Submit(staff.isNotEmpty() && capabilities.isNotEmpty() && schoolDate(from) &&
        (mode == "replace" || dateRange(from,until)) && (mode != "new" || kind == "primary" || subject.isNotEmpty())) {
        val body = JSONObject().put("staffId",staff).put("from",from).put("capabilities",JSONArray(capabilities.toList()))
        if (mode != "replace") body.put("untilExclusive",until)
        if (mode == "new") body.put("kind",kind).put("subjectId",if (kind == "subject") subject else JSONObject.NULL)
        save(body)
    }
}

@Composable
fun TeachingSummary(model: IdentityViewModel, classId: String? = null) {
    val de = LocalConfiguration.current.locales[0].language == "de"
    var attempt by remember { mutableStateOf(0) }
    var state by remember { mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading()) }
    LaunchedEffect(attempt,classId) {
        state = AsyncState.InitialLoading()
        state = assignmentLoad({ attempt++ }) {
            model.records("/me/teaching").filter { classId == null || it.getString("classId") == classId }
        }
    }
    Text(stringResource(R.string.teaching_overview), style = MaterialTheme.typography.titleLarge)
    AsyncSurface(state) { rows ->
        if (rows.isEmpty()) Text(stringResource(R.string.no_teaching_assignments))
        rows.forEach { AssignmentDetails(it,de) }
    }
}

@Composable
private fun AssignmentDetails(row: JSONObject, de: Boolean) {
    val subject = row.present(if (de) "subjectNameDe" else "subjectNameAr")
    val className = row.getString(if (de) "classNameDe" else "classNameAr")
    Text(isolate(className), style = MaterialTheme.typography.titleMedium)
    Text(subject.ifEmpty { stringResource(R.string.assignment_primary) })
    Text(isolate("${row.getString("from")} – ${row.getString("untilExclusive")}"))
    if (row.optBoolean("substitute")) Text(stringResource(R.string.assignment_substitute))
    if (row.optBoolean("revoked")) Text(stringResource(R.string.assignment_revoked))
    row.getJSONArray("capabilities").strings().forEach { actionLabels[it]?.let { id -> Text(stringResource(id)) } }
}

@Composable
private fun Choice(chosen: Boolean, label: Int, choose: () -> Unit) {
    FilterChip(chosen, onClick = choose, label = { Text(stringResource(label)) })
}

private fun JSONObject?.present(key: String) = if (this == null || isNull(key)) "" else getString(key)
private fun JSONArray.objects() = List(length(), ::getJSONObject)
private fun JSONArray.strings() = List(length(), ::getString)
private fun nullable(value: String): Any = value.trim().takeIf(String::isNotEmpty) ?: JSONObject.NULL
private fun schoolDate(date: String) = date.length == 10 && runCatching { LocalDate.parse(date) }.isSuccess
private fun dateRange(from: String, until: String) = schoolDate(from) && schoolDate(until) && from < until

private suspend fun <T> assignmentLoad(retry: () -> Unit, action: suspend () -> T): AsyncState<T> =
    try { AsyncState.Ready(action()) }
    catch (error: CancellationException) { throw error }
    catch (error: HttpFailure) {
        if (error.status in listOf(401,403,404)) AsyncState.Forbidden() else AsyncState.Error(retry = retry)
    } catch (_: Exception) { AsyncState.Error(retry = retry) }
