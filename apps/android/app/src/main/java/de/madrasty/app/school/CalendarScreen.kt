package de.madrasty.app.school

import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.SchoolInputColors
import de.madrasty.app.ui.schoolOnDisabled
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.PolishDetailHeader
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.material3.AlertDialog
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.text.style.TextDirection
import de.madrasty.app.comms.MonthGrid
import de.madrasty.app.comms.SchoolCalendarMonthFocus
import java.time.YearMonth
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.formatSchoolDate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.util.Locale
import java.util.UUID

private data class Period(val id: String, val start: String, val end: String, val state: String, val days: Set<Int>, val revision: Int)
private data class Calendar(val settings: JSONObject?, val years: List<Period>)

private fun period(obj: JSONObject): Period {
    val days = obj.getJSONArray("teachingWeekdays")
    return Period(obj.getString("id"), obj.getString("startsOn"), obj.getString("endsExclusive"),
        obj.getString("state"), (0 until days.length()).map(days::getInt).toSet(), obj.getInt("revision"))
}

internal typealias SchoolCommandAttempts = MutableMap<String, Pair<String, String>>

internal suspend fun IdentityViewModel.schoolCommand(
    attempts: SchoolCommandAttempts, path: String, method: String, input: JSONObject,
    validate:(JSONObject)->Unit={},
): JSONObject {
    val serialized = input.toString()
    val id = "$method:$path"
    val key = attempts[id]?.takeIf { it.first == serialized }?.second ?: UUID.randomUUID().toString()
    attempts[id] = serialized to key
    try {
        return decodeData(schoolRequest(path, input, method, key)) { it as JSONObject }.data
            .also { validate(it);attempts.remove(id) }
    } catch (error: HttpFailure) {
        if (error.status < 500) attempts.remove(id)
        throw error
    }
}

// Only clean, actor-local browse metadata; no field values, reasons or API records.
internal data class CalendarBrowsePosition(val yearId:String?,val date:String="",val month:String="",val scope:String="",val scroll:Int=0,val focus:String?=null)

internal typealias CalendarExternalExit = (proceed:()->Unit,cancel:()->Unit)->Unit
private data class CalendarExternalRequest(val proceed:()->Unit,val cancel:()->Unit)
private data class CalendarDiscardRequest(
    val proceed:()->Unit,val cancel:(()->Unit)?,val origin:FocusRequester?,val requestedFocusKey:String?,
)

private class CalendarFocusTargets(private val onFocus:(String)->Unit){
    private val targets=mutableMapOf<String,FocusRequester>()
    fun restore(id:String)=targets[id]?.let{runCatching { it.requestFocus() }.getOrDefault(false)}==true
    @Composable fun requester(id:String,provided:FocusRequester?=null):FocusRequester{
        val fallback=remember(id){FocusRequester()}
        val requester=provided?:fallback
        DisposableEffect(id,requester){
            targets[id]=requester
            onDispose{if(targets[id]===requester)targets.remove(id)}
        }
        return requester
    }
    @Composable fun anchor(id:String,provided:FocusRequester?=null):Modifier{
        val requester=requester(id,provided)
        return Modifier.focusRequester(requester).onFocusChanged{if(it.isFocused)onFocus(id)}
    }
}

@Composable
internal fun CalendarScreen(model: IdentityViewModel, onClose: () -> Unit,
    initialBrowse:CalendarBrowsePosition?=null,storeBrowse:(CalendarBrowsePosition?)->Unit={},
    registerExit:(CalendarExternalExit?)->Unit={}) {
    val restoreBrowse=remember{initialBrowse}
    val scroll=rememberScrollState(initial=restoreBrowse?.scroll?:0)
    var restorePending by remember{mutableStateOf(restoreBrowse!=null)}
    var restoreDay by remember{mutableStateOf(restoreBrowse)}
    var daySettled by remember{mutableStateOf(false)}
    var settingsDirty by remember{mutableStateOf(false)}
    var yearDirty by remember{mutableStateOf(false)}
    var dayDirty by remember{mutableStateOf(false)}
    val dirty=settingsDirty||yearDirty||dayDirty
    var discardAction by remember{mutableStateOf<CalendarDiscardRequest?>(null)}
    var deferredExternal by remember{mutableStateOf<CalendarExternalRequest?>(null)}
    var dayAnchor by remember{mutableStateOf<CalendarBrowsePosition?>(null)}
    var focused by remember{mutableStateOf<String?>(restoreBrowse?.focus)}
    var restoreFocus by remember{mutableStateOf(restoreBrowse?.focus)}
    val fallbackFocus=remember{FocusRequester()}
    val focusTargets=remember{CalendarFocusTargets{focused=it}}
    val backFocus=remember{FocusRequester()}
    var restoreExitFocus by remember{mutableStateOf<FocusRequester?>(null)}
    var pending by remember{mutableStateOf(false)}
    val activityFocused=LocalWindowInfo.current.isWindowFocused
    fun currentDirty()=settingsDirty||yearDirty||dayDirty
    fun requestDiscard(action:()->Unit,changed:Boolean,origin:FocusRequester?=null,cancel:(()->Unit)?=null){
        if(pending||discardAction!=null)return
        if(changed)discardAction=CalendarDiscardRequest(action,cancel,origin,focused)
        else action()
    }
    fun requestCalendarBack(origin:FocusRequester?=null){
        requestDiscard(onClose,currentDirty(),origin=origin)
    }
    fun cancelDiscard(){
        val request=discardAction?:return
        discardAction=null
        request.cancel?.invoke()
        if(request.origin!=null)restoreExitFocus=request.origin
        else if(request.requestedFocusKey!=null)restoreFocus=request.requestedFocusKey
        else restoreExitFocus=fallbackFocus
    }
    fun requestExternal(proceed:()->Unit,cancel:()->Unit){
        if(pending||discardAction!=null){
            deferredExternal?.cancel?.invoke()
            deferredExternal=CalendarExternalRequest(proceed,cancel)
        }else requestDiscard(proceed,currentDirty(),cancel=cancel)
    }
    val externalHandler by rememberUpdatedState<CalendarExternalExit>(::requestExternal)
    DisposableEffect(Unit){
        registerExit{proceed,cancel->externalHandler(proceed,cancel)}
        onDispose{
            registerExit(null)
            deferredExternal?.cancel?.invoke();deferredExternal=null
            discardAction?.cancel?.invoke();discardAction=null
        }
    }
    LaunchedEffect(pending,discardAction,deferredExternal){
        if(!pending&&discardAction==null){
            val next=deferredExternal;deferredExternal=null
            if(next!=null)requestExternal(next.proceed,next.cancel)
        }
    }
    LaunchedEffect(restoreExitFocus,activityFocused){
        if(activityFocused)restoreExitFocus?.let{origin->
            withFrameNanos{}
            if(!runCatching { origin.requestFocus() }.getOrDefault(false))fallbackFocus.requestFocus()
            restoreExitFocus=null
        }
    }
    var rootRetrying by remember{mutableStateOf(false)}
    var rootRetryFocus by remember{mutableStateOf(false)}
    var state by remember { mutableStateOf<AsyncState<Calendar>>(AsyncState.InitialLoading()) }
    var attempt by remember { mutableStateOf(0) }
    var selected by remember { mutableStateOf(restoreBrowse?.yearId) }
    var yearReceipt by remember { mutableStateOf(false) }
    val changePending:(Boolean)->Unit={pending=it}
    val deny:(HttpFailure)->Boolean={error->
        if(error.status==401||error.status==403){settingsDirty=false;yearDirty=false;dayDirty=false;storeBrowse(null);state=AsyncState.Forbidden(onClose);selected=null;yearReceipt=false;true}else false
    }
    val requests = remember { mutableMapOf<String, Pair<String, String>>() }
    val locale = Locale.forLanguageTag(if (LocalConfiguration.current.locales[0].language == "de") "de" else "ar")
    BackHandler { requestCalendarBack() }

    LaunchedEffect(attempt) {
        if(state !is AsyncState.Error)state = AsyncState.InitialLoading()
        state = try {
            val settings = decodeData(model.schoolRequest("/school/settings")) { it as? JSONObject }.data
            val years = decodeData(model.schoolRequest("/school/years")) { body ->
                val list = body as JSONArray
                List(list.length()) { period(list.getJSONObject(it)) }
            }.data
            if(selected!=null && years.none { year->year.id==selected })selected=null
            AsyncState.Ready(Calendar(settings, years))
        } catch (error: CancellationException) { throw error }
        catch (error: HttpFailure) {
            if (error.status == 401 || error.status == 403) {storeBrowse(null);AsyncState.Forbidden(onClose)}
            else AsyncState.Error(retry = { attempt++ })
        } catch (_: Exception) {
            AsyncState.Error(retry = { attempt++ })
        } finally { rootRetrying=false }
    }
    LaunchedEffect(state is AsyncState.Ready,rootRetryFocus){
        if(state is AsyncState.Ready&&rootRetryFocus){withFrameNanos{};fallbackFocus.requestFocus();rootRetryFocus=false}
    }
    LaunchedEffect(state is AsyncState.Ready,daySettled,selected,restorePending){
        if(state is AsyncState.Ready&&(selected==null||daySettled)&&restorePending&&restoreBrowse!=null){
            withFrameNanos{}
            withTimeoutOrNull(1_500){snapshotFlow{scroll.maxValue}.first{it!=Int.MAX_VALUE&&it>=restoreBrowse.scroll}}
            withFrameNanos{}
            scroll.scrollTo(restoreBrowse.scroll.coerceIn(0,scroll.maxValue))
            restorePending=false;restoreDay=null
        }
    }
    LaunchedEffect(state is AsyncState.Ready,dirty,pending,selected,dayAnchor,focused,restorePending){
        if(state is AsyncState.Ready&&!dirty&&!pending&&!restorePending){
            snapshotFlow{scroll.value}.collect{offset->
                val anchor=dayAnchor?.takeIf{it.yearId==selected}?:CalendarBrowsePosition(selected)
                storeBrowse(anchor.copy(scroll=offset,focus=focused))
            }
        }else if(!restorePending||dirty||pending||state is AsyncState.Forbidden)storeBrowse(null)
    }
    LaunchedEffect(restoreFocus,restorePending,activityFocused,state is AsyncState.Ready,daySettled,selected){
        val target=restoreFocus
        if(!restorePending&&activityFocused&&state is AsyncState.Ready&&target!=null&&
            (target=="calendar-back"||target.startsWith("settings:")||target.startsWith("year-editor:")||target.startsWith("day-editor:"))&&
            (!target.startsWith("day-editor:")||selected==null||daySettled)){
            withFrameNanos{}
            if(!focusTargets.restore(target))fallbackFocus.requestFocus()
            restoreFocus=null
        }
    }
    fun selectYear(id:String?,origin:FocusRequester?=null){
        if(id==selected)return
        requestDiscard({selected=id;dayAnchor=null;daySettled=false;yearDirty=false;dayDirty=false;yearReceipt=false;restoreFocus=null;restorePending=false;restoreDay=null},yearDirty||dayDirty,origin=origin)
    }
    if(dirty||pending)ActiveTask(preventBack=pending)
    discardAction?.let{request->
        val title=stringResource(R.string.publish_unsaved_changes)
        val keep=stringResource(R.string.publish_keep_editing)
        val discard=stringResource(R.string.publish_discard_changes)
        val safeFocus=remember{FocusRequester()}
        AlertDialog(
            onDismissRequest={if(!pending)cancelDiscard()},title={Text(title)},shape=RoundedCornerShape(28.dp),
            properties=DialogProperties(dismissOnBackPress=!pending,dismissOnClickOutside=false),
            confirmButton={
                val dialogFocused=LocalWindowInfo.current.isWindowFocused
                var defaultAssigned by remember{mutableStateOf(false)}
                FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp,Alignment.End),verticalArrangement=Arrangement.spacedBy(12.dp)){
                    SchoolButton(keep,onClick={cancelDiscard()},enabled=!pending,modifier=Modifier.focusRequester(safeFocus).focusProperties{canFocus=!pending})
                    SchoolButton(discard,onClick={if(!pending){discardAction=null;request.proceed()}},enabled=!pending,variant=SchoolButtonVariant.Destructive)
                }
                LaunchedEffect(dialogFocused,pending){
                    if(dialogFocused&&!pending&&!defaultAssigned){withFrameNanos{};defaultAssigned=safeFocus.requestFocus()}
                }
            },
        )
    }
    Column(
        Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(scroll).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(24.dp),
    ) {
        PolishDetailHeader(R.string.school_calendar,{requestCalendarBack(backFocus)},backEnabled=!pending,
            backModifier=focusTargets.anchor("calendar-back",backFocus).testTag("calendar-screen-back"))
        Text(stringResource(R.string.school_calendar_context),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
        if(state is AsyncState.Error)CalendarReadRetry(rootRetrying){rootRetrying=true;rootRetryFocus=true;attempt++}
        else AsyncSurface(state,SkeletonShape.Calendar) { calendar ->
            SettingsForm(calendar.settings, pending=pending, changePending=changePending, deny=deny,
                onDirtyChange={settingsDirty=it},focus=focusTargets,headingModifier=focusTargets.anchor("settings",fallbackFocus).focusable(),
                command = { model.schoolCommand(requests, "/school/settings", "PATCH", it).also{confirmed->
                    state=AsyncState.Ready(calendar.copy(settings=confirmed))
                } })
            LaunchedEffect(restoreFocus,calendar.years,selected){
                if(restoreFocus=="settings"||selected==null&&(restoreFocus=="exceptions"||restoreFocus?.startsWith("day:")==true)||restoreFocus?.startsWith("year:")==true&&calendar.years.none{ "year:${it.id}"==restoreFocus }){
                    fallbackFocus.requestFocus();restoreFocus=null
                }
            }
            Column(verticalArrangement=Arrangement.spacedBy(8.dp)) {
                Text(stringResource(R.string.school_years), Modifier.semantics { heading() }, style = MaterialTheme.typography.titleLarge)
                val newYearFocus=remember{FocusRequester()}
                TextButton(onClick={selectYear(null,newYearFocus)},enabled=!pending,
                    modifier=focusTargets.anchor("year-editor:new",newYearFocus).heightIn(min=48.dp)) { Text(stringResource(R.string.school_new_year)) }
                val yearRow:@Composable (Int,Period)->Unit={index,year->
                    if(index>0)HorizontalDivider(Modifier.padding(start=16.dp))
                    val focus=remember{FocusRequester()}
                    val focusKey="year:${year.id}"
                    CalendarYearRow(year,locale,selected==year.id,!pending,focusTargets.anchor(focusKey,focus)){selectYear(year.id,focus)}
                    LaunchedEffect(restoreFocus,restorePending){if(!restorePending&&restoreFocus==focusKey){focus.requestFocus();restoreFocus=null}}
                }
                if(calendar.years.size>20){
                    val yearIndex=calendar.years.indexOfFirst{ "year:${it.id}"==restoreBrowse?.focus }.takeIf{it>=0}?:calendar.years.indexOfFirst{it.id==restoreBrowse?.yearId}.coerceAtLeast(0)
                    LazyColumn(Modifier.fillMaxWidth().heightIn(max=480.dp),state=rememberLazyListState(initialFirstVisibleItemIndex=yearIndex)){
                        itemsIndexed(calendar.years,key={_,year->year.id}){index,year->yearRow(index,year)}
                    }
                }else calendar.years.forEachIndexed { index, year -> key(year.id){yearRow(index,year)} }
            }
            val year = calendar.years.find { it.id == selected }
            key(year?.id) {
                YearForm(year,focus=focusTargets,onDirtyChange={yearDirty=it;if(it)yearReceipt=false}, pending=pending, changePending={busy->changePending(busy);if(busy)yearReceipt=false}, deny=deny, command = { input ->
                    val saved = period(model.schoolCommand(requests, year?.let { "/school/years/${it.id}" } ?: "/school/years",
                        if (year == null) "POST" else "PATCH", input))
                    selected = saved.id
                    state = AsyncState.Ready(calendar.copy(years = listOf(saved) + calendar.years.filter { it.id != saved.id }))
                    yearReceipt=true
                })
                if(yearReceipt)Text(stringResource(R.string.saved),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium)
                if (year != null) {
                    DayForm(model, year, requests, pending=pending, changePending=changePending, settings=calendar.settings,
                        initialBrowse=restoreDay?.takeIf{it.yearId==year.id},focus=focusTargets,onBrowse={dayAnchor=it},onDirtyChange={dayDirty=it},dirty=dayDirty,onSettled={daySettled=it},
                        requestDiscard={action,changed->requestDiscard(action,changed)},restoreFocus=restoreFocus.takeUnless{restorePending},onFocus={focused=it},onRestored={restoreFocus=null})
                }
            }
        }
    }
}

@Composable
private fun CalendarYearRow(year:Period,locale:Locale,isSelected:Boolean,enabled:Boolean,modifier:Modifier=Modifier,onClick:()->Unit) {
    val state=when(year.state){"active"->R.string.school_active;"closed"->R.string.school_closed;else->R.string.school_draft}
    TextButton(onClick=onClick,enabled=enabled,
        modifier=Modifier.fillMaxWidth().heightIn(min=72.dp).semantics { selected=isSelected }.then(modifier),
        contentPadding=PaddingValues(horizontal=16.dp,vertical=12.dp),
        colors=ButtonDefaults.textButtonColors(contentColor=if(isSelected)MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
            disabledContentColor=MaterialTheme.colorScheme.schoolOnDisabled)) {
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){
            Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)) {
                Text("${formatSchoolDate(year.start, locale)} – ${formatSchoolDate(year.end, locale)}",style=MaterialTheme.typography.titleMedium.copy(fontFeatureSettings="tnum"))
                Text(stringResource(state),style=MaterialTheme.typography.bodyMedium)
            }
            if(isSelected)Text("✓",Modifier.clearAndSetSemantics{},style=MaterialTheme.typography.titleMedium)
        }
    }
}

@Composable
private fun CalendarField(label:Int,value:String,enabled:Boolean=true,readOnly:Boolean=false,
    keyboardOptions:KeyboardOptions=KeyboardOptions.Default,modifier:Modifier=Modifier,errorMessage:String?=null,ltr:Boolean=false,edit:(String)->Unit) {
    OutlinedTextField(value,edit,Modifier.fillMaxWidth().heightIn(min=56.dp).then(modifier),
        label={Text(stringResource(label))},shape=SchoolInputShape(),colors=SchoolInputColors(),
        textStyle=if(ltr)MaterialTheme.typography.bodyLarge.copy(textDirection=TextDirection.Ltr)else MaterialTheme.typography.bodyLarge,singleLine=true,enabled=enabled,readOnly=readOnly,
        isError=errorMessage!=null,supportingText=errorMessage?.let{message-> {Text(message)}},keyboardOptions=keyboardOptions)
}

@Composable
private fun SettingsForm(initial: JSONObject?, pending:Boolean, changePending:(Boolean)->Unit, deny:(HttpFailure)->Boolean, onDirtyChange:(Boolean)->Unit,focus:CalendarFocusTargets,headingModifier:Modifier,command: suspend (JSONObject) -> JSONObject) {
    var arabic by remember { mutableStateOf(initial?.optString("nameAr").orEmpty()) }
    var german by remember { mutableStateOf(initial?.optString("nameDe").orEmpty()) }
    var timezone by remember { mutableStateOf(initial?.optString("timezone").orEmpty()) }
    var currency by remember { mutableStateOf(initial?.optString("currency").orEmpty()) }
    var due by remember { mutableStateOf(initial?.optString("dueDay").orEmpty()) }
    var revision by remember { mutableStateOf(initial?.optInt("revision") ?: 0) }
    fun settingsValues()=listOf(arabic,german,timezone,currency,due)
    var baseline by remember{mutableStateOf(settingsValues())}
    fun changed(){onDirtyChange(settingsValues()!=baseline)}
    Column(verticalArrangement=Arrangement.spacedBy(16.dp)) {
        Text(stringResource(R.string.school_settings), headingModifier.semantics { heading() }, style = MaterialTheme.typography.titleLarge)
        CalendarField(R.string.school_name_ar,arabic,enabled=!pending,modifier=focus.anchor("settings:name-ar")) { arabic=it;changed() }
        CalendarField(R.string.school_name_de,german,enabled=!pending,modifier=focus.anchor("settings:name-de")) { german=it;changed() }
        CalendarField(R.string.school_timezone, timezone, enabled=!pending,ltr=true,modifier=focus.anchor("settings:timezone")) { timezone=it;changed() }
        CalendarField(R.string.school_currency, currency, enabled=!pending,ltr=true,modifier=focus.anchor("settings:currency")) { currency=it.uppercase(Locale.ROOT).take(3);changed() }
        CalendarField(R.string.school_due,due,enabled=!pending,ltr=true,modifier=focus.anchor("settings:due"),keyboardOptions=KeyboardOptions(keyboardType=KeyboardType.Number)) { due=it.filter(Char::isDigit).take(2);changed() }
        Submit(enabled = !pending && arabic.isNotBlank() && german.isNotBlank() && timezone.isNotBlank() &&
            currency.length == 3 && (due.toIntOrNull() ?: 0) in 1..31,modifier=focus.anchor("settings:save"),onHttpFailure=deny,onPendingChange=changePending,receiptResetKey=listOf(arabic,german,timezone,currency,due)) {
            val input = JSONObject().put("nameAr", arabic.trim()).put("nameDe", german.trim()).put("timezone", timezone.trim())
                .put("currency", currency).put("dueDay", due.toInt()).put("revision", revision)
            revision=command(input).getInt("revision");baseline=settingsValues();onDirtyChange(false)
        }
    }
}

private val weekdays = listOf(R.string.school_week_1, R.string.school_week_2, R.string.school_week_3,
    R.string.school_week_4, R.string.school_week_5, R.string.school_week_6, R.string.school_week_7)

@Composable
private fun YearForm(year:Period?,focus:CalendarFocusTargets,pending:Boolean, changePending:(Boolean)->Unit, deny:(HttpFailure)->Boolean,onDirtyChange:(Boolean)->Unit, command: suspend (JSONObject) -> Unit) {
    var start by remember(year?.revision) { mutableStateOf(year?.start.orEmpty()) }
    var end by remember(year?.revision) { mutableStateOf(year?.end.orEmpty()) }
    var state by remember(year?.revision) { mutableStateOf(year?.state ?: "draft") }
    var days by remember(year?.revision) { mutableStateOf(year?.days ?: emptySet()) }
    val editable = year?.state != "closed"
    fun yearValues()=listOf(start,end,state,days)
    var baseline by remember(year?.revision){mutableStateOf(yearValues())}
    fun changed(){onDirtyChange(yearValues()!=baseline)}
    Column(verticalArrangement=Arrangement.spacedBy(16.dp)) {
    CalendarField(R.string.school_start, start, enabled=!pending, readOnly=!editable,ltr=true,modifier=focus.anchor("year-editor:start"),errorMessage=if(start.isNotEmpty()&&!validDate(start))stringResource(R.string.school_invalid_date)else null) { start=it;changed() }
    CalendarField(R.string.school_end, end, enabled=!pending, readOnly=!editable,ltr=true,modifier=focus.anchor("year-editor:end"),errorMessage=if(end.isNotEmpty()&&(!validDate(end)||validDate(start)&&end<=start))stringResource(R.string.school_invalid_date)else null) { end=it;changed() }
    val states = when (year?.state) {
        "active" -> listOf("active", "closed")
        "closed" -> listOf("closed")
        else -> listOf("draft", "active")
    }
    if(!editable)Text(stringResource(R.string.school_closed),style=MaterialTheme.typography.bodyLarge)
    else states.forEach { key ->
        val label = when (key) { "active" -> R.string.school_active; "closed" -> R.string.school_closed; else -> R.string.school_draft }
        FilterChip(selected = key == state, onClick = { state=key;changed() }, enabled = editable&&!pending,
            modifier=focus.anchor("year-editor:state:$key").heightIn(min=48.dp),label={Text(stringResource(label))},
            leadingIcon=if(key==state){{Text("✓",Modifier.clearAndSetSemantics{})}}else null)
    }
    Text(stringResource(R.string.school_weekdays),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
    Column(verticalArrangement=Arrangement.spacedBy(0.dp)) {
    weekdays.forEachIndexed { index, label ->
        val day = index + 1
        val selected = day in days
        Row(
            modifier=focus.anchor("year-editor:weekday:$day").fillMaxWidth().heightIn(min=48.dp).toggleable(
                value = selected,
                enabled = editable&&!pending,
                role = Role.Checkbox,
                onValueChange = { active -> days=if(active)days+day else days-day;changed() },
            ).padding(horizontal = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Checkbox(checked = selected, onCheckedChange = null, enabled = editable&&!pending)
            Text(stringResource(label))
        }
    }
    }
    if (editable) {
        Submit(enabled = !pending && validDate(start) && validDate(end) && start < end && days.isNotEmpty(),
            modifier=focus.anchor("year-editor:save"),success=null,onHttpFailure=deny,onPendingChange=changePending) {
            val input = JSONObject().put("startsOn", start).put("endsExclusive", end).put("state", state)
                .put("teachingWeekdays", JSONArray(days.sorted()))
            year?.let { input.put("revision", it.revision) }
            command(input);baseline=yearValues();onDirtyChange(false)
        }
    }
    }
}

@Composable
private fun CalendarReadRetry(busy:Boolean,retry:()->Unit){
    val focus=remember{FocusRequester()}
    var requested by remember{mutableStateOf(false)}
    Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
    SchoolButton(stringResource(R.string.retry),{requested=true;retry()},modifier=Modifier.focusRequester(focus),busy=busy,reserveBusy=true)
    LaunchedEffect(busy){if(!busy&&requested)focus.requestFocus()}
}

private fun schoolCalendarDate(settings:JSONObject?):LocalDate = LocalDate.now(runCatching{ZoneId.of(settings?.optString("timezone").orEmpty())}.getOrElse{ZoneId.of("Europe/Berlin")})
private fun exceptionScope(value:JSONObject)=if(value.isNull("classId"))"" else value.getString("classId")
private fun calendarMonthSummary(year:Period,month:YearMonth,saved:List<JSONObject>,scope:String):JSONArray = JSONArray().apply{
    val byDate=saved.groupBy{it.getString("schoolDate")}
    for(index in 1..month.lengthOfMonth()){
        val day=month.atDay(index)
        val iso=day.toString()
        if(iso<year.start||iso>=year.end)continue
        val records=byDate[iso].orEmpty()
        val entry=records.firstOrNull{exceptionScope(it)==scope}?:records.firstOrNull{exceptionScope(it).isEmpty()}
        put(JSONObject().put("date",iso).put("teaching",entry?.getBoolean("teaching")?: (day.dayOfWeek.value in year.days))
            .put("exception",entry!=null).put("scoped",records.any{exceptionScope(it).isNotEmpty()}))
    }
}

@Composable
private fun DayForm(model: IdentityViewModel, year: Period, attempts: MutableMap<String, Pair<String, String>>, pending:Boolean, changePending:(Boolean)->Unit,
    settings:JSONObject?,initialBrowse:CalendarBrowsePosition?,focus:CalendarFocusTargets,onBrowse:(CalendarBrowsePosition?)->Unit,onDirtyChange:(Boolean)->Unit,dirty:Boolean,onSettled:(Boolean)->Unit,
    requestDiscard:(()->Unit,Boolean)->Unit,restoreFocus:String?,onFocus:(String)->Unit,onRestored:()->Unit) {
    var rows by remember { mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading()) }
    var reload by remember { mutableStateOf(0) }
    var dayRetrying by remember{mutableStateOf(false)}
    var retryFocus by remember{mutableStateOf(false)}
    val headingFocus=remember{FocusRequester()}
    val today=schoolCalendarDate(settings)
    val startMonth=YearMonth.from(LocalDate.parse(year.start))
    val endMonth=YearMonth.from(LocalDate.parse(year.end).minusDays(1))
    var month by remember{mutableStateOf(runCatching{YearMonth.parse(initialBrowse?.month.orEmpty())}.getOrElse{YearMonth.from(today)}.coerceIn(startMonth,endMonth))}
    var date by remember { mutableStateOf("") }
    var reason by remember { mutableStateOf("") }
    var teaching by remember { mutableStateOf(false) }
    var classId by remember { mutableStateOf("") }
    var classes by remember { mutableStateOf(emptyList<JSONObject>()) }
    val locale = LocalConfiguration.current.locales[0].language
    val path = "/school/years/${year.id}/days"
    fun dayValues()=listOf(date,reason,classId,teaching)
    var baseline by remember{mutableStateOf(dayValues())}
    fun changed(){onDirtyChange(dayValues()!=baseline)}
    fun clearDaySelection(){date="";reason="";classId="";teaching=false;baseline=dayValues();onDirtyChange(false);onBrowse(null)}
    val deny:(HttpFailure)->Boolean={error->
        if(error.status==401||error.status==403){classes=emptyList();clearDaySelection();rows=AsyncState.Forbidden();true}else false
    }
    LaunchedEffect(reload) {
        if(rows !is AsyncState.Error)rows=AsyncState.InitialLoading(SkeletonShape.Calendar)
        rows = try {
            classes = model.records("/school/classes?yearId=${year.id}&limit=100")
            val result = decodeData(model.schoolRequest(path)) { body ->
                val list = body as JSONArray
                List(list.length()) { list.getJSONObject(it) }
            }.data
            if(initialBrowse!=null&&date.isEmpty()){
                val allowedScope=initialBrowse.scope.takeIf{candidate->candidate.isEmpty()||classes.any{it.getString("id")==candidate}}?:""
                classId=allowedScope
                date=initialBrowse.date.takeIf{validDate(it)&&it>=year.start&&it<year.end}.orEmpty()
                val existing=result.firstOrNull{it.getString("schoolDate")==date&&exceptionScope(it)==classId}
                reason=existing?.getString("reason").orEmpty();teaching=existing?.getBoolean("teaching")?:false;baseline=dayValues()
            }
            AsyncState.Ready(result)
        } catch (error: CancellationException) { throw error }
        catch (error: HttpFailure) {
            classes=emptyList()
            if (error.status == 401 || error.status == 403) { clearDaySelection();AsyncState.Forbidden() }
            else AsyncState.Error(retry = { reload++ })
        } catch (_: Exception) { classes=emptyList();AsyncState.Error(retry = { reload++ }) }
        finally{dayRetrying=false}
    }
    LaunchedEffect(year.start,year.end){
        month=month.coerceIn(startMonth,endMonth)
        if(!dirty&&date.isNotEmpty()&&(date<year.start||date>=year.end))clearDaySelection()
    }
    LaunchedEffect(rows is AsyncState.Ready,rows is AsyncState.Forbidden,rows is AsyncState.Error){onSettled(rows !is AsyncState.InitialLoading)}
    LaunchedEffect(rows is AsyncState.Ready,date,month,classId,dirty){
        if(rows is AsyncState.Ready&&!dirty)onBrowse(CalendarBrowsePosition(year.id,date,month.toString(),classId))else onBrowse(null)
    }
    LaunchedEffect(rows is AsyncState.Ready,retryFocus){if(rows is AsyncState.Ready&&retryFocus){withFrameNanos{};headingFocus.requestFocus();retryFocus=false}}
    Column(verticalArrangement=Arrangement.spacedBy(16.dp)) {
    Text(stringResource(R.string.school_exceptions), Modifier.focusRequester(headingFocus).onFocusChanged{if(it.isFocused)onFocus("exceptions")}.focusable().semantics{heading()},style = MaterialTheme.typography.titleLarge)
    if(rows is AsyncState.Error)CalendarReadRetry(dayRetrying){dayRetrying=true;retryFocus=true;reload++}
    else AsyncSurface(rows,SkeletonShape.Calendar) { saved ->
        fun editScope(id:String){if(id!=classId){classId=id;changed()}}
        fun pick(iso:String,scope:String){
            if(iso==date&&scope==classId){if(validDate(iso))month=YearMonth.from(LocalDate.parse(iso)).coerceIn(startMonth,endMonth);return}
            requestDiscard({
                date=iso;classId=scope
                val existing=saved.firstOrNull{it.getString("schoolDate")==iso&&exceptionScope(it)==scope}
                reason=existing?.getString("reason").orEmpty();teaching=existing?.getBoolean("teaching")?:false
                if(validDate(iso))month=YearMonth.from(LocalDate.parse(iso)).coerceIn(startMonth,endMonth)
                baseline=dayValues();onDirtyChange(false)
            },dirty)
        }
        val gridLocale=Locale.forLanguageTag(if(locale=="de")"de" else "ar")
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){
            SchoolButton(stringResource(R.string.publish_previous_month),{month=month.minusMonths(1)},enabled=!pending&&month>startMonth,modifier=focus.anchor("day-editor:previous-month").weight(1f))
            SchoolButton(stringResource(R.string.publish_next_month),{month=month.plusMonths(1)},enabled=!pending&&month<endMonth,modifier=focus.anchor("day-editor:next-month").weight(1f))
        }
        Text(month.format(DateTimeFormatter.ofPattern("LLLL yyyy",gridLocale)),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
        if(today.toString()>=year.start&&today.toString()<year.end)SchoolButton(stringResource(R.string.publish_today),{onFocus("day-editor:today");pick(today.toString(),classId)},enabled=!pending,modifier=focus.anchor("day-editor:today"))
        val summary=remember(year,month,saved,classId){calendarMonthSummary(year,month,saved,classId)}
        val pickerRequester=focus.requester("day-editor:picker")
        val restoreGridDate=restoreFocus?.takeIf{it.startsWith("grid:")}?.substringAfter(':')?.let{runCatching{LocalDate.parse(it)}.getOrNull()}
        val receiveMonthFocus=SchoolCalendarMonthFocus(pickerRequester,restoreGridDate,
            pickerFocused={onFocus("day-editor:picker")},onSchoolDateFocus={day->onFocus("grid:$day")},
            restored={restored->if(!restored)headingFocus.requestFocus();onRestored()})
        MonthGrid(gridLocale,month,runCatching{LocalDate.parse(date)}.getOrNull(),today,summary,schoolCalendar=true,enabled=!pending,
            allowedDate={it.toString()>=year.start&&it.toString()<year.end},calendarFocus=receiveMonthFocus){pick(it.toString(),classId)}
        LaunchedEffect(restoreFocus,saved){
            if(restoreFocus=="exceptions"||restoreFocus?.startsWith("day:")==true&&saved.none{"day:${it.getString("id")}"==restoreFocus}){headingFocus.requestFocus();onRestored()}
        }
        if (saved.isEmpty()) Text(stringResource(R.string.empty),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
        Column(verticalArrangement=Arrangement.spacedBy(0.dp)) {
        val savedRow:@Composable (Int,JSONObject)->Unit={index,value->
            val focus=remember{FocusRequester()}
            val focusKey="day:${value.getString("id")}"
            if(index>0)HorizontalDivider(Modifier.padding(start=16.dp))
            val day = value.getString("schoolDate")
            TextButton(onClick = {
                onFocus(focusKey)
                requestDiscard({
                    date = day
                    classId = if (value.isNull("classId")) "" else value.getString("classId")
                    reason = value.getString("reason")
                    teaching = value.getBoolean("teaching")
                    month=YearMonth.from(LocalDate.parse(day)).coerceIn(startMonth,endMonth);baseline=dayValues();onDirtyChange(false)
                },dirty)
            }, enabled=!pending,modifier=Modifier.fillMaxWidth().heightIn(min=72.dp).focusRequester(focus).onFocusChanged{if(it.isFocused)onFocus(focusKey)}.semantics{selected=date==day&&classId==exceptionScope(value)},
                contentPadding=PaddingValues(horizontal=16.dp,vertical=12.dp),
                colors=ButtonDefaults.textButtonColors(contentColor=MaterialTheme.colorScheme.onSurface,disabledContentColor=MaterialTheme.colorScheme.schoolOnDisabled)) {
                Column(Modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(4.dp)) {
                    Text("$day · ${stringResource(if (value.getBoolean("teaching")) R.string.school_teaching else R.string.school_cancelled)}",style=MaterialTheme.typography.titleMedium.copy(fontFeatureSettings="tnum"))
                    Text(value.getString("reason"), style = MaterialTheme.typography.bodyMedium)
                    val scopeLabel=classes.firstOrNull{it.getString("id")==exceptionScope(value)}?.let{classLabel(it,locale)}
                    Text(scopeLabel?:stringResource(if(exceptionScope(value).isEmpty())R.string.whole_school else R.string.school_class_exception),style=MaterialTheme.typography.bodyMedium)
                    if(date==day&&classId==exceptionScope(value))Text("✓",Modifier.clearAndSetSemantics{},color=MaterialTheme.colorScheme.primary)
                }
            }
            LaunchedEffect(restoreFocus){if(restoreFocus==focusKey){focus.requestFocus();onRestored()}}
        }
        if(saved.size>20){
            val index=saved.indexOfFirst{"day:${it.getString("id")}"==restoreFocus}.takeIf{it>=0}?:saved.indexOfFirst{it.getString("schoolDate")==date&&exceptionScope(it)==classId}.coerceAtLeast(0)
            LazyColumn(Modifier.fillMaxWidth().heightIn(max=480.dp),state=rememberLazyListState(initialFirstVisibleItemIndex=index)){
                itemsIndexed(saved,key={_,value->value.getString("id")}){i,value->savedRow(i,value)}
            }
        }else saved.forEachIndexed { index, value -> key(value.getString("id")){savedRow(index,value)} }
        }
        if (year.state != "closed") {
            CalendarField(R.string.school_day, date, enabled=!pending,ltr=true,modifier=focus.anchor("day-editor:date"),errorMessage=if(date.isNotEmpty()&&(!validDate(date)||date<year.start||date>=year.end))stringResource(R.string.school_invalid_date)else null) { date=it;changed();if(validDate(it))month=YearMonth.from(LocalDate.parse(it)).coerceIn(startMonth,endMonth) }
            Column(verticalArrangement=Arrangement.spacedBy(8.dp)) {
                FilterChip(classId.isEmpty(), { editScope("") }, enabled=!pending,modifier=focus.anchor("day-editor:scope:whole").heightIn(min=48.dp),label={Text(stringResource(R.string.whole_school))},leadingIcon=if(classId.isEmpty()){{Text("✓",Modifier.clearAndSetSemantics{})}}else null)
                val classRow:@Composable (JSONObject)->Unit={item->
                    val id=item.getString("id")
                    FilterChip(classId==id,{editScope(id)},enabled=!pending,modifier=focus.anchor("day-editor:scope:$id").heightIn(min=48.dp),label={Text(classLabel(item,locale))},leadingIcon=if(classId==id){{Text("✓",Modifier.clearAndSetSemantics{})}}else null)
                }
                if(classes.size>20)LazyColumn(Modifier.fillMaxWidth().heightIn(max=480.dp),state=rememberLazyListState(initialFirstVisibleItemIndex=classes.indexOfFirst{it.getString("id")==classId}.coerceAtLeast(0))){
                    itemsIndexed(classes,key={_,item->item.getString("id")}){_,item->classRow(item)}
                }else classes.forEach{item->key(item.getString("id")){classRow(item)}}
            }
            CalendarField(R.string.school_reason,reason,enabled=!pending,modifier=focus.anchor("day-editor:reason"),errorMessage=if(dirty&&reason.isBlank())stringResource(R.string.school_required_reason)else null) { reason=it;changed() }
            Row(focus.anchor("day-editor:teaching").fillMaxWidth().heightIn(min=48.dp).toggleable(value=teaching,enabled=!pending,role=Role.Checkbox,onValueChange={teaching=it;changed()}).padding(horizontal=12.dp),
                horizontalArrangement=Arrangement.spacedBy(12.dp),verticalAlignment = Alignment.CenterVertically) {
                Checkbox(teaching, onCheckedChange=null, enabled=!pending)
                Text(stringResource(if (teaching) R.string.school_teaching else R.string.school_cancelled))
            }
            Submit(enabled = !pending && validDate(date) && date >= year.start && date < year.end && reason.isNotBlank(),modifier=focus.anchor("day-editor:save"),onHttpFailure=deny,onPendingChange=changePending,receiptResetKey=listOf(date,reason,teaching,classId)) {
                val revision = saved.find { it.getString("schoolDate") == date && (if (it.isNull("classId")) "" else it.getString("classId")) == classId }?.getInt("revision") ?: 0
                val change = model.schoolCommand(attempts, "$path/$date", "PUT", JSONObject().put("teaching", teaching)
                    .put("reason", reason.trim()).put("revision", revision).put("classId", classId.ifEmpty { null } ?: JSONObject.NULL))
                rows = AsyncState.Ready((saved.filter { it.getString("id") != change.getString("id") } + change)
                    .sortedBy { it.getString("schoolDate") });baseline=dayValues();onDirtyChange(false)
            }
        }
    }
    }
}

private fun validDate(value: String) = value.length == 10 && runCatching { LocalDate.parse(value) }.isSuccess

@Composable
internal fun Field(label: Int, value: String, editable: Boolean = true,errorMessage:String?=null,edit: (String) -> Unit) {
    OutlinedTextField(value, edit, Modifier.fillMaxWidth(), label = { Text(stringResource(label)) }, shape = SchoolInputShape(),
        singleLine=true,enabled=editable,isError=errorMessage!=null,supportingText=errorMessage?.let{message->{Text(message)}})
}

@Composable
internal fun Submit(enabled: Boolean, label: Int = R.string.school_save, success: Int? = R.string.saved, modifier:Modifier=Modifier, onHttpFailure:((HttpFailure)->Boolean)?=null, variant:SchoolButtonVariant=SchoolButtonVariant.Primary, onPendingChange:((Boolean)->Unit)?=null, busyLabel:String?=null, receiptResetKey:Any?=Unit, failureLabel:Int=R.string.generic_error, action: suspend () -> Unit) {
    val scope = rememberCoroutineScope()
    var pending by remember { mutableStateOf(false) }
    var status by remember(receiptResetKey) { mutableStateOf<Int?>(null) }
    SchoolButton(label=stringResource(label),enabled=enabled,modifier=modifier,variant=variant,
        busy=pending,reserveBusy=true,busyLabel=busyLabel,onClick={ scope.launch {
        if(pending)return@launch
        pending = true
        onPendingChange?.invoke(pending)
        status = null
        try { action(); status = success }
        catch (error: CancellationException) { throw error }
        catch (error: HttpFailure) { status = if(onHttpFailure?.invoke(error)==true) null else if (error.status == 409) R.string.conflict else failureLabel }
        catch (_: Exception) { status = failureLabel }
        finally { pending = false; onPendingChange?.invoke(pending) }
    } })
    status?.let { Text(stringResource(it), Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        style=MaterialTheme.typography.bodyMedium,
        color=if(it==R.string.conflict||it==R.string.generic_error||it==failureLabel) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurface) }
}
