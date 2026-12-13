package de.madrasty.app.school

import android.os.SystemClock
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.widthIn
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.util.VelocityTracker
import de.madrasty.app.ui.releaseSchoolDrag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import de.madrasty.app.ui.SkeletonShape
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.width
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.ui.Alignment
import de.madrasty.app.ui.PolishDateField
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.runtime.snapshotFlow
import de.madrasty.app.ui.LocalScreenMode
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import de.madrasty.app.R
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.loadAccountSurface
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.ScopeOption
import de.madrasty.app.ui.GuardianChildPicker
import de.madrasty.app.ui.rememberAuthorizedGuardianChild
import de.madrasty.app.ui.isolate
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.DayOfWeek
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.util.Locale

internal data class CommittedTimetableWeek(val child:String,val date:String)

@Composable
internal fun TimetableScreen(
    model: IdentityViewModel, persona: Persona, initialChild: String?, close: () -> Unit, initialDate:String?=null,
    retainedWeek:CommittedTimetableWeek?=null, retainWeek:((CommittedTimetableWeek)->Unit)?=null,
) {
    val language = LocalConfiguration.current.locales[0].language
    var refresh by remember { mutableStateOf(0) }
    var classId by remember { mutableStateOf("") }
    var yearId by remember { mutableStateOf("") }
    var editId by remember { mutableStateOf<String?>(null) }
    var editDate by remember { mutableStateOf<String?>(null) }
    var editor by remember { mutableStateOf(false) }
    val pageScroll=rememberScrollState()
    val frameMode=LocalScreenMode.current
    var occurrenceCallerScroll by remember { mutableStateOf<Int?>(null) }
    var restoreCallerScroll by remember { mutableStateOf<Int?>(null) }
    fun traceCaller(stage:String,requested:Int?){
        if(de.madrasty.app.BuildConfig.APPLICATION_ID=="de.madrasty.app.nativeqa"){
            android.util.Log.e("MadrastyNativeQA","Timetable anchor $stage requested=$requested "+
                "value=${pageScroll.value} max=${pageScroll.maxValue} inProgress=${pageScroll.isScrollInProgress}")
        }
    }
    fun closeEditor(){
        traceCaller("close",occurrenceCallerScroll)
        restoreCallerScroll=occurrenceCallerScroll
        occurrenceCallerScroll=null
        editor=false
        editId=null
        editDate=null
    }
    LaunchedEffect(editor,restoreCallerScroll){
        val caller=restoreCallerScroll
        if(!editor&&caller!=null){
            // Removing the inline editor also returns the Browse navigation
            // bar. During that intermediate layout the scroll range is smaller
            // and an immediate scrollTo permanently clamps the old anchor.
            // Observe the actual restored range, rather than a fixed sleep.
            withTimeoutOrNull(1_500) {
                snapshotFlow {
                    frameMode?.editing != true && pageScroll.maxValue != Int.MAX_VALUE &&
                        pageScroll.maxValue >= caller
                }.first { it }
            }
            withFrameNanos{}
            if(!editor&&restoreCallerScroll==caller){
                traceCaller("before-scroll",caller)
                pageScroll.scrollTo(caller.coerceAtMost(pageScroll.maxValue))
                traceCaller("after-scroll",caller)
                restoreCallerScroll=null
            }
        }
    }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    BackHandler {
        if (editor) closeEditor() else close()
    }
    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_RESUME) refresh++ }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer) }
    }
    val children = scheduleRead(if (persona == Persona.Guardian) "/me/children?limit=100" else null, refresh, model::records)
    val available = (children as? AsyncState.Ready)?.content
    val choices=available?.map{ScopeOption(it.getString("id"),it.getString("displayName"))}
    val selection=rememberAuthorizedGuardianChild(choices,initialChild,persona==Persona.Guardian)
    val child=selection.id
    var date by rememberSaveable(initialDate,child) {
        mutableStateOf(retainedWeek?.takeIf{it.child==child}?.date ?: initialDate.orEmpty())
    }
    val adminYears = scheduleRead(if (persona == Persona.Admin) "/school/years" else null,refresh,model::records)
    val activeYear=(adminYears as? AsyncState.Ready)?.content?.firstOrNull { it.getString("state") == "active" }
        ?: (adminYears as? AsyncState.Ready)?.content?.firstOrNull { it.getString("state") != "closed" }
    val selectedYear=yearId.ifEmpty { activeYear?.getString("id").orEmpty() }
    val adminClasses = scheduleRead(if (persona == Persona.Admin && selectedYear.isNotEmpty())
        "/school/classes?yearId=$selectedYear&limit=100" else null,refresh,model::records)
    val query = buildList {
        if (date.isNotBlank()) add("weekOf=$date")
        if (classId.isNotBlank()) add("classId=$classId")
        if (child != null) add("childId=$child")
    }.joinToString("&")
    val path = if ((persona == Persona.Guardian && child == null) ||
        (persona == Persona.Admin && classId.isEmpty())) null else "/school/timetable?$query"
    val week = scheduleRead(path,refresh,model::timetableObject)
    val monday = (week as? AsyncState.Ready)?.content?.getString("weekOf")

    fun openWeek(selected: String) {
        date = selected
        if(child!=null)retainWeek?.invoke(CommittedTimetableWeek(child,selected))
    }
    fun saved(starts: String?) {
        if (starts != null) openWeek(starts)
        occurrenceCallerScroll=null
        editId = null
        editDate = null
        editor = false
        refresh++
    }

    Column(
        Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(pageScroll).padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        TextButton(onClick = close) { Text(stringResource(R.string.back)) }
        Text(stringResource(R.string.timetable_title),style=MaterialTheme.typography.headlineMedium)
        if (persona == Persona.Guardian) AsyncSurface(children) { rows ->
            if (rows.isEmpty()) Text(stringResource(R.string.empty))
            else GuardianChildPicker(rows.map{ScopeOption(it.getString("id"),it.getString("displayName"))},child,stringResource(R.string.timetable_child),selection.choose)
        }
        if (persona == Persona.Admin && classId.isEmpty()) {
            Text(if (language == "de") "Klasse auswählen" else "اختار الفصل",
                style=MaterialTheme.typography.titleLarge)
            AsyncSurface(adminYears) { years ->
                years.forEach { year ->
                    val id=year.getString("id")
                    FilterChip(selectedYear==id,onClick={yearId=id},label={
                        Text(isolate("${year.getString("startsOn")} – ${year.getString("endsExclusive")}"))
                    })
                }
            }
            AsyncSurface(adminClasses) { classes ->
                if (classes.isEmpty()) Text(if (language=="de") "Keine Klassen" else "لا توجد فصول")
                classes.forEach { classroom ->
                    val id=classroom.getString("id")
                    TextButton(onClick={classId=id;date=""}) {
                        Text(isolate(classroom.getString("code"))+" · "+
                            isolate(classroom.getString(if(language=="de")"nameDe" else "nameAr"))+" ›")
                    }
                }
            }
        }
        if (path != null) {
            val currentMonday=monday
            val paging=if(currentMonday==null||editor)Modifier else Modifier.pointerInput(currentMonday,language){
                var distance=0f
                var lastMotion=0L
                val speed=VelocityTracker()
                detectHorizontalDragGestures(
                    onDragStart={distance=0f;lastMotion=0L;speed.resetTracking()},
                    onDragCancel={distance=0f},
                    onHorizontalDrag={change,dx->
                        change.consume();distance+=dx;lastMotion=change.uptimeMillis
                        speed.addPosition(change.uptimeMillis,change.position)
                    },
                    onDragEnd={
                        val velocity=if(SystemClock.uptimeMillis()-lastMotion in 0L..80L)speed.calculateVelocity().x else 0f
                        if(releaseSchoolDrag(distance,size.width*.25f,10.dp.toPx(),velocity,800.dp.toPx())){
                            val next=(if(language=="ar")distance else -distance)>0
                            openWeek(LocalDate.parse(currentMonday).plusWeeks(if(next)1 else -1).toString())
                        }
                    },
                )
            }
            val previousLabel=stringResource(R.string.timetable_previous)
            val nextLabel=stringResource(R.string.timetable_next)
            Row(Modifier.fillMaxWidth().then(paging),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.SpaceBetween){
                TextButton(enabled=monday!=null,modifier=Modifier.widthIn(min=48.dp).heightIn(min=48.dp).semantics{contentDescription=previousLabel},
                    onClick={monday?.let{openWeek(LocalDate.parse(it).minusWeeks(1).toString())}}){
                    Text(if(language=="ar")"›" else "‹",style=MaterialTheme.typography.headlineSmall)
                }
                Text(monday?.let{val first=LocalDate.parse(it);val format=DateTimeFormatter.ofPattern("d MMM",Locale.forLanguageTag(language));first.format(format)+" – "+first.plusDays(6).format(format)}?:"…",Modifier.weight(1f),style=MaterialTheme.typography.titleMedium)
                TextButton(enabled=monday!=null,modifier=Modifier.widthIn(min=48.dp).heightIn(min=48.dp).semantics{contentDescription=nextLabel},
                    onClick={monday?.let{openWeek(LocalDate.parse(it).plusWeeks(1).toString())}}){
                    Text(if(language=="ar")"‹" else "›",style=MaterialTheme.typography.headlineSmall)
                }
            }
            TextButton(enabled=date.isNotEmpty(),onClick={openWeek("")}){Text(stringResource(R.string.timetable_current))}
            PolishDateField(R.string.timetable_date,date.ifEmpty{monday.orEmpty()}){if(timetableDate(it))openWeek(it)}
            if (persona == Persona.Admin) {
                if (classId.isNotEmpty()) TextButton(onClick = {
                    occurrenceCallerScroll=null;restoreCallerScroll=null
                    classId="";editor=false;editId=null;editDate=null
                }) { Text(stringResource(R.string.timetable_all_classes)) }
                TextButton(onClick = {
                    if(editor)closeEditor() else { editId=null;editor=true }
                }) { Text(stringResource(R.string.timetable_build)) }
                if (editor) {
                    val slot = editId
                    if (slot == null) TimetableEditor(model,language,null,null,classId,selectedYear,{ classId = it },::saved,::closeEditor)
                    else key(slot) {
                        val detail = scheduleRead("/school/timetable/$slot?date=${editDate.orEmpty()}",refresh,model::timetableObject)
                        AsyncSurface(detail,SkeletonShape.Detail) { record ->
                            key(record.getInt("revision")) {
                                TimetableEditor(model,language,record,editDate,classId,selectedYear,{ classId = it },::saved,::closeEditor)
                            }
                        }
                    }
                }
            }
            AsyncSurface(week,SkeletonShape.Calendar) { data ->
                WeekRows(data,language,if (persona == Persona.Admin) {
                    { id,occurrence ->
                        occurrenceCallerScroll=pageScroll.value
                        traceCaller("open-existing",occurrenceCallerScroll)
                        restoreCallerScroll=null
                        editId=id;editDate=occurrence;editor=true
                    }
                } else null,guardian=persona==Persona.Guardian)
            }
        }
    }
}

@Composable
internal fun WeekRows(week: JSONObject, language: String, edit: ((String,String) -> Unit)? = null, guardian:Boolean=false) {
    val days = week.getJSONArray("days").tableRows()
    val lessons = week.getJSONArray("slots").tableRows()
    val formatter = DateTimeFormatter.ofPattern("EEEE, d MMMM",Locale.forLanguageTag(language))
    var picked by rememberSaveable(week.getString("weekOf")){mutableStateOf<String?>(null)}
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val scroll = maxWidth < 360.dp
        val stripState = rememberScrollState()
        Row(if(scroll)Modifier.horizontalScroll(stripState) else Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(4.dp)){
            days.forEach{day->
                val date=day.getString("date");val local=LocalDate.parse(date)
                val width=if(scroll)Modifier.width(48.dp) else Modifier.weight(1f)
                TextButton(onClick={picked=if(picked==date)null else date},modifier=width.heightIn(min=56.dp).semantics {
                    contentDescription=local.format(formatter)
                    selected=picked==date
                },contentPadding=androidx.compose.foundation.layout.PaddingValues(0.dp)){
                    Column(horizontalAlignment=Alignment.CenterHorizontally){
                        Text(local.dayOfWeek.getDisplayName(TextStyle.SHORT,Locale.forLanguageTag(language)),style=MaterialTheme.typography.labelSmall)
                        Text(local.dayOfMonth.toString(),color=if(picked==date)MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface)
                        Text(if(lessons.any{it.getString("date")==date&&it.getBoolean("teaching")})"•" else " ",color=MaterialTheme.colorScheme.primary)
                    }
                }
            }
        }
    }
    days.filter{picked==null||it.getString("date")==picked}.forEach { day ->
        val date = day.getString("date")
        HorizontalDivider()
        Text(LocalDate.parse(date).format(formatter),style=MaterialTheme.typography.titleLarge)
        val anyTeaching=day.getBoolean("teaching") || lessons.any { it.getString("date")==date && it.getBoolean("teaching") }
        if (!anyTeaching) Text(stringResource(R.string.timetable_closed))
        val scheduled=lessons.filter{it.getString("date")==date}.sortedBy{it.getInt("start")}
        if(anyTeaching&&scheduled.isEmpty())Text(stringResource(R.string.timetable_empty))
        scheduled.forEach { row -> key(date,row.getString("id")) {
            val suffix = if (language == "de") "De" else "Ar"
            val hours = "${formatMinutes(row.getInt("start"))} – ${formatMinutes(row.getInt("end"))}"
            Row(Modifier.fillMaxWidth().padding(vertical=8.dp),horizontalArrangement=Arrangement.spacedBy(12.dp)){
                Text(isolate(hours),Modifier.widthIn(min=76.dp,max=120.dp),style=MaterialTheme.typography.bodySmall.copy(fontFeatureSettings="tnum"))
                Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)){
                    Text(isolate(row.getString("subjectName$suffix")),style=MaterialTheme.typography.titleMedium)
                    val room=row.optString("roomName$suffix").takeIf{it.isNotBlank()&&it!="null"}?:row.optString("roomCode")
                    val teacher=row.optString("teacherName").takeIf{it.isNotBlank()&&it!="null"}
                    Text(listOfNotNull(row.getString("className$suffix").takeUnless{guardian},room.takeIf{it.isNotBlank()},teacher).joinToString(" · ",transform=::isolate),style=MaterialTheme.typography.bodySmall)
                    if(row.getBoolean("substitute"))Text(stringResource(R.string.timetable_substitute))
                    if(!row.getBoolean("teaching"))Text(stringResource(R.string.timetable_closed))
                    if(edit!=null)TextButton(onClick={edit(row.getString("id"),date)}){Text(stringResource(R.string.timetable_edit))}
                }
            }
        } }
    }
}

@Composable
internal fun <T> scheduleRead(path: String?,refresh: Int,fetch: suspend (String) -> T): AsyncState<T> {
    var retry by remember(path) { mutableStateOf(0) }
    var state by remember(path,refresh) { mutableStateOf<AsyncState<T>>(AsyncState.InitialLoading()) }
    LaunchedEffect(path,refresh,retry) {
        if (path != null) {
            state = AsyncState.InitialLoading()
            state = loadAccountSurface({ retry++ }) { fetch(path) }
        }
    }
    return state
}

internal suspend fun IdentityViewModel.timetableObject(path: String) =
    decodeData(schoolRequest(path)) { it as JSONObject }.data
internal fun JSONArray.tableRows() = List(length(),::getJSONObject)
internal fun timetableDate(value: String) = value.length == 10 && runCatching { LocalDate.parse(value) }.isSuccess
internal fun formatMinutes(value: Int) = String.format(Locale.ROOT,"%02d:%02d",value / 60,value % 60)
internal fun timetableDay(day: Int,language: String) = DayOfWeek.of(day).getDisplayName(TextStyle.FULL,Locale.forLanguageTag(language))
