package de.madrasty.app.school

import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.SkeletonShape
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.clickable
import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.Button
import androidx.compose.material3.ListItem
import androidx.compose.runtime.saveable.rememberSaveable
import kotlinx.coroutines.delay
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.platform.LocalInputModeManager
import de.madrasty.app.identity.KinderBrowsePosition
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.api.WirePage
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.ScopeOption
import de.madrasty.app.ui.GuardianChildPicker
import de.madrasty.app.ui.rememberAuthorizedGuardianChild
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.CancellationException
import org.json.JSONArray
import org.json.JSONObject

private typealias Picker = AsyncState<WirePage<List<JSONObject>>>

@Composable
fun FamiliesScreen(model: IdentityViewModel, initialStudent: String? = null,
    initialGuardian: String? = null, initialLink: String? = null, addGuardian: Boolean = false,
    openEnrollment: (String)->Unit = {},openImport:(()->Unit)?=null,openPayer:((String)->Unit)?=null,openInvoices:((String)->Unit)?=null,openStops:((String)->Unit)?=null,initialGroup:String?=null,
    closeWorkspace:(()->Unit)?=null,
) {
    var mode by rememberSaveable(initialGuardian) { mutableStateOf(if(initialGuardian!=null)"guardians" else "students") }
    var target by rememberSaveable(initialGuardian,initialStudent) { mutableStateOf(initialGuardian ?: initialStudent) }
    var wizard by rememberSaveable(addGuardian) { mutableStateOf(addGuardian) }
    var group by rememberSaveable(initialGroup) { mutableStateOf(initialGroup) }
    var forStudent by rememberSaveable { mutableStateOf<String?>(null) }
    val requests=remember{mutableMapOf<String,Pair<String,String>>()}
    // The external route owns the entry boundary; nested family steps
    // retain their existing local Back behavior. Both system and visible
    // Back use this one dispatcher instead of competing wrapper controls.
    val atEntry=closeWorkspace!=null&&when{
        wizard -> addGuardian
        target!=null -> group==null&&(target==initialStudent||target==initialGuardian)
        group!=null -> group==initialGroup||addGuardian
        else -> mode!="guardians"||forStudent==null
    }
    fun back(){
        if(atEntry){closeWorkspace?.invoke();return}
        when{wizard->wizard=false;target!=null->target=null;group!=null->group=null;mode=="guardians"->{mode="families";forStudent=null};else->closeWorkspace?.invoke()}
    }
    BackHandler(enabled=closeWorkspace!=null||wizard||target!=null||group!=null||mode=="guardians"){back()}
    if(wizard){TextButton(onClick={back()},modifier=Modifier.testTag("family-wizard-exit")){Text(stringResource(R.string.back))};FamilyWizard(model,openPayer!=null,requests){wizard=false;group=it;mode="families"};return}
    if(target!=null){
        TextButton(onClick={back()}){Text(stringResource(R.string.back))}
        val id=target!!
        key(mode,id){FamilyRecord(model,mode,id,requests,initialLink,forStudent,openEnrollment,pickGuardian={forStudent=id;mode="guardians";target=null;group=null},openGroup={group=it;target=null;mode="families"},openGuardian={mode="guardians";target=it}){target=it}}
        if(mode=="students"&&openPayer!=null)TextButton(onClick={openPayer(id)}){Text(fm("Zahlungspflichtige Person","مسؤول السداد"))}
        if(mode=="students"&&openInvoices!=null)TextButton(onClick={openInvoices(id)},modifier=Modifier.heightIn(min=48.dp)){Text(stringResource(R.string.fee_invoices))}
        if(mode=="students"&&openStops!=null)TextButton(onClick={openStops(id)},modifier=Modifier.heightIn(min=48.dp)){Text(stringResource(R.string.stop_title))}
        return
    }
    if(group!=null){
        TextButton(onClick={back()}){Text(stringResource(R.string.back))}
        key(group){FamilyGroupScreen(model,group!!,requests,openPayer){kind,id->mode=kind;target=id}}
        return
    }
    var overview by remember { mutableStateOf<JSONObject?>(null) }
    LaunchedEffect(mode){overview=try{item(model,"/school/families/summary")}catch(e:CancellationException){throw e}catch(_:Exception){null}}
    Text(fm("Schüler und Familien","الطلاب والأسر"),style=MaterialTheme.typography.titleLarge)
    overview?.let{Text(fm("Aktive Schüler: ","الطلاب النشطون: ")+it.optInt("activeStudents")+" · "+fm("Familien: ","الأسر: ")+it.optInt("families"))}
    Button(onClick={wizard=true},modifier=Modifier.fillMaxWidth()){Text(fm("+ Neue Familie","+ أسرة جديدة"))}
    if(openImport!=null)TextButton(onClick=openImport){Text(stringResource(R.string.import_families))}
    Row(horizontalArrangement=Arrangement.spacedBy(8.dp)){
        FilterChip(mode=="students",onClick={mode="students";forStudent=null},label={Text(stringResource(R.string.nav_students))})
        FilterChip(mode=="families",onClick={mode="families";forStudent=null},label={Text(stringResource(R.string.families))})
    }
    if(mode=="guardians"||closeWorkspace!=null)TextButton(onClick={back()}){Text(stringResource(R.string.back))}
    if(mode=="guardians")Text(fm("Sorgeberechtigte ohne Familiengruppe","أولياء الأمور بدون أسرة"))
    key(mode){RecordPicker(model,mode,ungrouped=mode=="guardians"&&forStudent==null){row->if(mode=="families")group=row.getString("id") else target=row.getString("id")}}
    if(mode=="families")TextButton(onClick={mode="guardians"}){Text(fm("Sorgeberechtigte ohne Familiengruppe","أولياء الأمور بدون أسرة"))}
}

@Composable
internal fun RecordPicker(model: IdentityViewModel, mode: String, ungrouped:Boolean=false,exclude:Set<String> = emptySet(), select: (JSONObject) -> Unit) {
    var query by rememberSaveable { mutableStateOf("") }
    var filter by rememberSaveable { mutableStateOf("") }
    var status by rememberSaveable { mutableStateOf("") }
    var classId by rememberSaveable { mutableStateOf("") }
    var classes by remember { mutableStateOf(emptyList<JSONObject>()) }
    val language=LocalConfiguration.current.locales[0].language
    LaunchedEffect(mode){if(mode=="students")classes=try{model.records("/school/classes?limit=100")}catch(e:CancellationException){throw e}catch(_:Exception){emptyList()}}
    var generation by remember { mutableStateOf(0) }
    var after by remember { mutableStateOf<String?>(null) }
    var currentRows by remember { mutableStateOf(emptyList<JSONObject>()) }
    var state by remember { mutableStateOf<Picker>(AsyncState.InitialLoading()) }
    LaunchedEffect(query){delay(250);if(filter!=query.trim()){filter=query.trim();after=null;currentRows=emptyList();generation++}}
    LaunchedEffect(status,classId){after=null;currentRows=emptyList();generation++}
    LaunchedEffect(generation) {
        state = AsyncState.InitialLoading()
        state = try {
            val cursor = after?.let { "&cursor=${Uri.encode(it)}" }.orEmpty()
            val page = listPage(model, "/school/$mode?query=${Uri.encode(filter)}&sort=name${if(ungrouped) "&ungrouped=true" else ""}${if(mode=="students"&&status.isNotEmpty())"&state=$status" else ""}${if(mode=="students"&&classId.isNotEmpty())"&classId=$classId" else ""}$cursor")
            currentRows = if (after == null) page.data else currentRows + page.data
            AsyncState.Ready(page.copy(data = currentRows))
        } catch (error: CancellationException) { throw error }
        catch (error: HttpFailure) {
            if (error.status in listOf(401, 403)) AsyncState.Forbidden()
            else AsyncState.Error(retry = { generation++ })
        } catch (_: Exception) { AsyncState.Error(retry = { generation++ }) }
    }
    Field(R.string.family_query, query) { query = it }
    TextButton(onClick = { filter = query.trim(); after = null; currentRows = emptyList(); generation++ }) {
        Text(stringResource(R.string.search_family))
    }
    if(mode=="students"){
        FamilyChoice(fm("Status","الحالة"),status,listOf("" to fm("Alle","الكل"),"active" to fm("Aktiv","نشط"),"inactive" to fm("Inaktiv","غير نشط"))){status=it}
        FamilyChoice(fm("Klasse","الفصل"),classId,listOf("" to fm("Alle","الكل"),"none" to fm("Ohne Klasse","بدون فصل"))+classes.map{it.getString("id") to classLabel(it,language)}){classId=it}
    }
    AsyncSurface(state,SkeletonShape.Directory) { page ->
        if (page.data.isEmpty()) Text(stringResource(if (filter.isEmpty()) R.string.empty else R.string.filtered_empty))
        page.data.filter{it.getString("id") !in exclude}.forEach { row ->
            ListItem(modifier=Modifier.fillMaxWidth().clickable{select(row)},headlineContent={Text(isolate(row.getString("displayName")))},supportingContent={
                if(row.has("studentNumber"))Text(row.getString("studentNumber")+" · "+(row.optJSONObject("currentClass")?.let{classLabel(it,LocalConfiguration.current.locales[0].language)}?:fm("Ohne Klasse","بدون فصل")))
                else if(row.has("childCount"))Text(fm("Kinder: ","الأطفال: ")+row.optInt("childCount")+" · "+fm("Sorgeberechtigte: ","أولياء الأمور: ")+row.optInt("guardianCount"))
                else Text(if(row.optBoolean("linkedAccount"))fm("Konto verbunden","حساب مرتبط")else fm("Kein Konto","بدون حساب"))
            })
            HorizontalDivider()
        }
        page.nextCursor?.let { cursor -> TextButton(onClick = { after = cursor; generation++ }) {
            Text(stringResource(R.string.staff_more))
        } }
    }
}

@Composable
private fun FamilyRecord(model: IdentityViewModel, mode: String, id: String,
    requests: MutableMap<String, Pair<String, String>>, focusLink: String?, forStudent:String?,
    openEnrollment:(String)->Unit, pickGuardian:()->Unit,openGroup:(String)->Unit={},openGuardian:(String)->Unit={}, saved: (String) -> Unit,
) {
    var generation by remember { mutableStateOf(0) }
    var value by remember { mutableStateOf<AsyncState<JSONObject>>(AsyncState.InitialLoading()) }
    val new = id == "new"
    val isStudent = mode == "students"
    val path = if (new) "/school/$mode" else "/school/$mode/$id"
    LaunchedEffect(generation) {
        value = try {
            AsyncState.Ready(if (new) JSONObject() else item(model, path))
        } catch (error: CancellationException) { throw error }
        catch (error: HttpFailure) {
            if (error.status in listOf(401, 403, 404)) AsyncState.Forbidden()
            else AsyncState.Error(retry = { generation++ })
        } catch (_: Exception) { AsyncState.Error(retry = { generation++ }) }
    }
    Text(stringResource(if (isStudent) R.string.student_profile else R.string.guardian_profile),
        Modifier.semantics { heading() }, style = MaterialTheme.typography.titleLarge)
    AsyncSurface(value,SkeletonShape.Detail) { record ->
        key(record.optInt("revision")) {
            ProfileForm(record, isStudent, new) { input ->
                val response = model.schoolCommand(requests, path, if (new) "POST" else "PATCH", input)
                saved(response.getString("id"))
                if (!new) generation++
            }
        }
        if (!new) record.optJSONArray("familyGroups")?.objects()?.takeIf { it.isNotEmpty() }?.let { groups ->
            PolishGroup {
                groups.forEachIndexed { index, group ->
                    if (index > 0) HorizontalDivider(Modifier.padding(start=16.dp))
                    PolishRow(title=isolate(group.getString("displayName"))) { openGroup(group.getString("id")) }
                }
            }
        }
        if (!new && isStudent) {
            record.optJSONObject("currentClass")?.let{Text(classLabel(it,LocalConfiguration.current.locales[0].language))}
            record.optJSONArray("guardianRelationships")?.objects()?.takeIf { it.isNotEmpty() }?.let { relationships ->
                PolishGroup {
                    relationships.forEachIndexed { index, relationship ->
                        if (index > 0) HorizontalDivider(Modifier.padding(start=16.dp))
                        PolishRow(
                            title=isolate(relationship.optString("guardianName")),
                            subtitle=familyLinkLabel(relationship.optString("state")),
                        ) { openGuardian(relationship.getString("guardianId")) }
                    }
                }
            }
            TextButton(onClick=pickGuardian) { Text(stringResource(R.string.choose_guardian_for_student)) }
            TextButton(onClick={openEnrollment(id)}) { Text(stringResource(R.string.place_students)) }
        }
        if (!new && !isStudent) RelationshipEditor(model, record, requests, focusLink,forStudent) { generation++ }
    }
}

@Composable
private fun ProfileForm(record: JSONObject, student: Boolean, new: Boolean, command: suspend (JSONObject) -> Unit) {
    ActiveTask()
    val uiLocale = if (LocalConfiguration.current.locales[0].language == "de") "de" else "ar"
    var name by remember { mutableStateOf(record.optString("displayName")) }
    var state by remember { mutableStateOf(record.optString("state", "active")) }
    var email by remember { mutableStateOf(record.stringOrEmpty("contactEmail")) }
    var phone by remember { mutableStateOf(record.stringOrEmpty("contactPhone")) }
    var locale by remember { mutableStateOf(record.optString("correspondenceLocale", uiLocale)) }

    var birth by remember { mutableStateOf(record.stringOrEmpty("birthDate")) }
    var address by remember { mutableStateOf(record.stringOrEmpty("emergencyAddress")) }
    if(!new)Field(R.string.profile_birth,birth){birth=it}
    if(!new&&!student)Field(R.string.profile_address,address){address=it}
    if (student && !new) Text("${stringResource(R.string.student_number)} · \u2066${record.getString("studentNumber")}\u2069")
    Field(R.string.family_name, name) { name = it }
    if (student && !new) {
        FilterChip(state == "active", { state = "active" }, label = { Text(stringResource(R.string.record_active)) })
        FilterChip(state == "inactive", { state = "inactive" }, label = { Text(stringResource(R.string.record_inactive)) })
    }
    if (!student) {
        Field(R.string.guardian_email, email, editable = !record.optBoolean("linkedAccount")) { email = it }
        if (record.optBoolean("linkedAccount")) Text(stringResource(R.string.activated_email))
        Field(R.string.guardian_phone, phone) { phone = it }
        Text(stringResource(R.string.guardian_locale))
        FilterChip(locale == "ar", { locale = "ar" }, label = { Text("العربية") })
        FilterChip(locale == "de", { locale = "de" }, label = { Text("Deutsch") })
    }
    Submit(enabled = name.trim().length in 1..200 && phone.length <= 48 && email.length <= 254 && validFamilyBirth(birth) && address.length<=500) {
        val input = JSONObject().put("displayName", name.trim())
        if (!new) input.put("revision", record.getInt("revision")).put("birthDate",birth.trim().takeIf{it.isNotEmpty()}?:JSONObject.NULL)
        if(!new&&!student)input.put("emergencyAddress",address.trim().takeIf{it.isNotEmpty()}?:JSONObject.NULL)
        if (student && !new) input.put("state", state)
        if (!student) {
            input.put("contactEmail", email.trim().takeIf { it.isNotEmpty() } ?: JSONObject.NULL)
                .put("contactPhone", phone.trim().takeIf { it.isNotEmpty() } ?: JSONObject.NULL)
                .put("correspondenceLocale", locale)
        }
        command(input)
    }
}

@Composable
private fun RelationshipEditor(model: IdentityViewModel, record: JSONObject,
    requests: MutableMap<String, Pair<String, String>>, focusLink: String?, forStudent:String?, changed: () -> Unit,
) {
    var picker by remember { mutableStateOf(false) }
    var selected by remember { mutableStateOf<JSONObject?>(null) }
    var dialog by remember { mutableStateOf<Pair<JSONObject, String>?>(null) }
    var reason by remember { mutableStateOf("") }
    var immediate by remember { mutableStateOf(false) }
    LaunchedEffect(forStudent) {
        if (forStudent != null) {
            try {
                selected = item(model,"/school/students/$forStudent")
                picker = true
            } catch (error: CancellationException) { throw error }
            catch (_: Exception) { picker = true }
        }
    }

    Text(stringResource(R.string.family_links), style = MaterialTheme.typography.titleLarge)
    val records = record.getJSONArray("links").objects().sortedBy { it.getString("id") != focusLink }
    if (!record.getBoolean("linkedAccount") && !record.isNull("contactEmail") && records.any { it.getString("state") == "approved" }) {
        Submit(true, R.string.invite_queue) {
            model.schoolCommand(requests, "/invitations", "POST", JSONObject().put("kind", "guardian")
                .put("recipientId", record.getString("id")).put("locale", record.getString("correspondenceLocale")))
        }
    }
    if (records.isEmpty()) Text(stringResource(R.string.empty))
    records.forEach { value ->
        val state = value.getString("state")
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("${isolate(value.getString("studentName"))} · \u2066${value.getString("studentNumber")}\u2069")
            Text(stringResource(when (state) { "approved" -> R.string.approved_link; "revoked" -> R.string.revoked_link; else -> R.string.pending_link }))
            if (state == "pending") TextButton(onClick = { reason = ""; dialog = value to "approve" }) {
                Text(stringResource(R.string.approve_link))
            }
            if (state != "revoked") TextButton(onClick = { reason = ""; dialog = value to "revoke" }) {
                Text(stringResource(R.string.revoke_link))
            }
        }
        HorizontalDivider()
    }
    TextButton(onClick = { picker = !picker; selected = null; reason = "" }) {
        Text(stringResource(if (picker) R.string.close else R.string.create_link))
    }
    if (picker) {
        RecordPicker(model, "students") { selected = it; reason = ""; immediate = false }
        val student = selected
        if (student != null) {
            Text(isolate(student.getString("displayName")))
            Text(isolate(student.getString("studentNumber")))
            FilterChip(immediate, onClick = { immediate = !immediate },
                label = { Text(stringResource(R.string.immediate_link)) })
            if (immediate) Field(R.string.link_reason, reason) { reason = it }
            Submit(enabled = !immediate || reason.trim().length in 1..400) {
                val data = JSONObject().put("guardianId", record.getString("id")).put("studentId", student.getString("id"))
                if (immediate) data.put("approvalReason", reason.trim())
                model.schoolCommand(requests, "/school/guardian-links", "POST", data)
                picker = false
                selected = null
                immediate = false
                changed()
            }
        }
    }
    val action = dialog
    if (action != null) {
        val (child, operation) = action
        AlertDialog(
            onDismissRequest = { dialog = null },
            title = { Text(stringResource(if (operation == "approve") R.string.approve_link else R.string.revoke_link)) },
            text = { Column {
                Text(isolate(child.getString("studentName")))
                OutlinedTextField(reason, { reason = it }, label = { Text(stringResource(R.string.link_reason)) }, shape = SchoolInputShape())
            } },
            confirmButton = { Submit(enabled = reason.trim().length in 1..400) {
                model.schoolCommand(requests, "/school/guardian-links/${child.getString("id")}/$operation",
                    "POST", JSONObject().put("revision", child.getInt("revision")).put("reason", reason.trim()))
                dialog = null
                changed()
            } },
            dismissButton = { TextButton(onClick = { dialog = null }) { Text(stringResource(R.string.cancel)) } },
        )
    }
}

@Composable
internal fun ChildrenScreen(model: IdentityViewModel,
    openTimetable: (String) -> Unit, openExcuse: (String) -> Unit, openHistory: (String) -> Unit, openCurriculum:(String)->Unit, openActivities:(String)->Unit, openHomework:(String)->Unit, openEvaluations:(String)->Unit, openExams:(String)->Unit, openReport:(String)->Unit, openInvoices:(String)->Unit, openFinance:(String)->Unit, openStop:(String)->Unit,
    openNews:()->Unit, openEvents:()->Unit,
    openOffline:(()->Unit)?=null,
    rootScroll:ScrollState?=null,
    takeBrowsePosition:((String)->KinderBrowsePosition?)?=null,
    onChildReady:(String?)->Unit={},
    onKeyboardActionFocus:(Int)->Unit={},
    onScopeChanged:()->Unit={},
) {
    var state by remember { mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading()) }
    var count by remember { mutableStateOf(0) }
    LaunchedEffect(count) {
        state = try {
            val path = "/me/children?limit=100"
            val children = mutableListOf<JSONObject>()
            val seen = mutableSetOf<String>()
            var cursor: String? = null
            do {
                val page = listPage(model, path + (cursor?.let { "&cursor=${Uri.encode(it)}" } ?: ""))
                children.addAll(page.data)
                cursor = page.nextCursor
                if (cursor != null) check(seen.add(cursor))
            } while (cursor != null)
            AsyncState.Ready(children)
        } catch (error: CancellationException) { throw error }
        catch (error: HttpFailure) {
            if (error.status in listOf(401,403,404)) AsyncState.Forbidden() else AsyncState.Error(retry = { count++ })
        } catch (_: Exception) { AsyncState.Error(retry = { count++ }) }
    }
    AsyncSurface(state,SkeletonShape.Directory) { records ->
        if (records.isEmpty()) Text(stringResource(R.string.empty))
        // Keep access to locally stored drafts, which is not a family-finance shortcut.
        openOffline?.let{open->
            PolishGroup {
                PolishRow(title=stringResource(R.string.drafts_on_device),
                    leading={Icon(painterResource(R.drawable.ic_attendance),null,Modifier.size(20.dp),tint=MaterialTheme.colorScheme.primary)},
                    trailing={Icon(painterResource(R.drawable.ic_comms_back),null,Modifier.size(18.dp).rotate(180f))},onClick=open)
            }
        }
        val choices = records.map { ScopeOption(it.getString("id"), it.getString("displayName")) }
        val selection = rememberAuthorizedGuardianChild(choices, null)
        val activeChild=selection.id
        var returnFocus by remember(activeChild){mutableStateOf<Int?>(null)}
        LaunchedEffect(activeChild,rootScroll){
            onChildReady(activeChild)
            val position=activeChild?.let{takeBrowsePosition?.invoke(it)}
            if(rootScroll!=null&&position!=null){
                // The loading skeleton can temporarily clamp the shell scroll
                // to zero. Wait for the actual authorized body to be laid out.
                if(position.scroll>0){
                    withTimeoutOrNull(1_000){
                        snapshotFlow{rootScroll.maxValue}.first{it in 1 until Int.MAX_VALUE}
                    }
                    rootScroll.scrollTo(position.scroll.coerceAtMost(rootScroll.maxValue))
                }
                withFrameNanos{}
                returnFocus=position.focusedAction
            }
        }
        val onReturnFocused={returnFocus=null}
        records.firstOrNull { it.getString("id") == selection.id }?.let { child ->
                val language = LocalConfiguration.current.locales[0].language
                val id = child.getString("id")
                PolishGroup {
                    Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        GuardianChildPicker(choices,id,child.getString("displayName")){next->
                            if(next!=id)onScopeChanged()
                            selection.choose(next)
                        }
                        Text(
                            "${stringResource(R.string.student_number)} · \u2066${child.getString("studentNumber")}\u2069",
                            style = MaterialTheme.typography.bodySmall,
                        )
                        child.optJSONObject("currentClass")?.let {
                            Text(classLabel(it, language), style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
                ChildActionGroup(fm("Lernen", "التعلّم"), listOf(
                    ChildAction(R.string.timetable_title, R.drawable.ic_calendar) { openTimetable(id) },
                    ChildAction(R.string.report_title, R.drawable.ic_comms_compose) { openReport(id) },
                    ChildAction(R.string.exam_title, R.drawable.ic_attendance) { openExams(id) },
                    ChildAction(R.string.evaluation_title, R.drawable.ic_attendance) { openEvaluations(id) },
                    ChildAction(R.string.homework_title, R.drawable.ic_comms_compose) { openHomework(id) },
                    ChildAction(R.string.academic_activities, R.drawable.ic_people) { openActivities(id) },
                    ChildAction(R.string.curriculum_title, R.drawable.ic_home) { openCurriculum(id) },
                ),returnFocus,onKeyboardActionFocus,onReturnFocused)
                ChildActionGroup(stringResource(R.string.nav_attendance), listOf(
                    ChildAction(R.string.history_title, R.drawable.ic_attendance) { openHistory(id) },
                    ChildAction(R.string.excuse_title, R.drawable.ic_comms_compose) { openExcuse(id) },
                ),returnFocus,onKeyboardActionFocus,onReturnFocused)
                ChildActionGroup(fm("Zahlungen und Teilnahme", "الرسوم والقيد"), listOf(
                    ChildAction(R.string.parent_finance, R.drawable.ic_comms_compose) { openFinance(id) },
                    ChildAction(R.string.stop_title, R.drawable.ic_calendar) { openStop(id) },
                ),returnFocus,onKeyboardActionFocus,onReturnFocused)
                ChildActionGroup(fm("Schule", "المدرسة"), listOf(
                    ChildAction(R.string.school_news, R.drawable.ic_messages, openNews),
                    ChildAction(R.string.school_events, R.drawable.ic_calendar, openEvents),
                ),returnFocus,onKeyboardActionFocus,onReturnFocused)
        }
    }
}

@Composable
internal fun GuardianChildDirectory(choices: List<ScopeOption>, selectedId: String?, choose: (String) -> Unit) {
    GuardianChildPicker(choices,selectedId,fm("Kind auswählen","اختر الطفل"),choose)
}

private data class ChildAction(val title: Int, val icon: Int, val open: () -> Unit)

@Composable
private fun ChildActionGroup(
    title:String,actions:List<ChildAction>,returnFocus:Int?,
    onKeyboardActionFocus:(Int)->Unit,onReturnFocused:()->Unit,
) {
    val inputMode=LocalInputModeManager.current
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(title, Modifier.semantics { heading() }, style = MaterialTheme.typography.titleMedium)
        PolishGroup {
            actions.forEachIndexed { index, action ->
                if (index > 0) HorizontalDivider(Modifier.padding(start = 52.dp, end = 16.dp))
                val requester=remember(action.title){FocusRequester()}
                LaunchedEffect(returnFocus,requester){
                    if(returnFocus==action.title){
                        if(inputMode.inputMode==InputMode.Keyboard)requester.requestFocus()
                        onReturnFocused()
                    }
                }
                PolishRow(
                    title = stringResource(action.title),
                    leading = { Icon(painterResource(action.icon), null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.primary) },
                    trailing = { Icon(painterResource(R.drawable.ic_comms_back), null, Modifier.size(18.dp).rotate(180f)) },
                    modifier = Modifier.focusRequester(requester).onFocusChanged{focus->
                        if(focus.isFocused&&inputMode.inputMode==InputMode.Keyboard)onKeyboardActionFocus(action.title)
                    },
                    onClick = action.open,
                )
            }
        }
    }
}

private suspend fun listPage(model: IdentityViewModel, path: String) =
    decodeData(model.schoolRequest(path)) { (it as JSONArray).objects() }
private suspend fun item(model: IdentityViewModel, path: String) =
    decodeData(model.schoolRequest(path)) { it as JSONObject }.data
private fun JSONArray.objects() = List(length(), ::getJSONObject)
private fun JSONObject.stringOrEmpty(key: String) = if (isNull(key)) "" else optString(key)
