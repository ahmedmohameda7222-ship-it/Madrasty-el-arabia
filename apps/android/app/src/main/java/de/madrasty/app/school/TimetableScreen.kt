package de.madrasty.app.school

import android.net.Uri
import androidx.compose.foundation.clickable
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.LiveRegionMode
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.ui.PolishDetailHeader
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.formatSchoolDate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.collect
import androidx.compose.foundation.layout.widthIn
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import de.madrasty.app.ui.SkeletonShape
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.heightIn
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
import androidx.compose.ui.platform.testTag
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
import java.time.Instant
import java.time.ZoneId
import java.time.LocalDate
import java.time.DayOfWeek
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.util.Locale

internal data class TimetableOccurrenceScope(val slotId:String,val classId:String,val yearId:String,val date:String)

internal data class CommittedTimetableWeek(val child:String,val date:String,val day:String?=null)

internal class TimetablePickerBrowse{
    var year by mutableStateOf("")
    var savedYear by mutableStateOf("")
    var returnClass by mutableStateOf<String?>(null)
    var offset by mutableIntStateOf(0)
    var ready by mutableStateOf(false)
    fun clear(){savedYear="";returnClass=null;offset=0;ready=false}
}
internal data class PickerResult<T>(val value:AsyncState<T>,val current:Boolean,val settled:Boolean)
@Composable
internal fun <T> timetablePickerRead(model:IdentityViewModel,path:String?,generation:Int,expectedPersona:Persona=Persona.Admin,paused:Boolean=false,fetch:suspend(String)->T):PickerResult<T>{
    val actor=model.session?.actor
    var attempt by remember(actor,path){mutableIntStateOf(0)}
    var state by remember(actor,path){mutableStateOf<AsyncState<T>>(AsyncState.InitialLoading())}
    var confirmedGeneration by remember(actor,path){mutableStateOf<Int?>(null)}
    var settledGeneration by remember(actor,path){mutableStateOf<Int?>(null)}
    var settledAttempt by remember(actor,path){mutableStateOf<Int?>(null)}
    var time by remember(actor,path){mutableStateOf<String?>(null)}
    val retry={attempt++;Unit}
    LaunchedEffect(actor,path,generation,attempt,paused){
        if(path==null||paused)return@LaunchedEffect
        if(actor?.persona!=expectedPersona){
            state=AsyncState.Forbidden();settledGeneration=generation;settledAttempt=attempt;return@LaunchedEffect
        }
        val older=(state as? AsyncState.WithContent)?.content
        val at=time
        if(older!=null)state=AsyncState.Refreshing(older,at)
        try{
            val value=fetch(path)
            if(model.session?.actor!=actor)return@LaunchedEffect
            time=Instant.now().toString();confirmedGeneration=generation;state=AsyncState.Ready(value)
            settledGeneration=generation;settledAttempt=attempt
        }catch(cancelled:CancellationException){throw cancelled}
        catch(error:Exception){
            if(model.session?.actor!=actor)return@LaunchedEffect
            confirmedGeneration=null
            state=when{
                error is HttpFailure&&error.status in listOf(401,403,404)->{time=null;AsyncState.Forbidden()}
                older!=null&&at!=null->AsyncState.Stale(older,at,retry)
                !model.hasValidatedNetwork()->AsyncState.Offline(retry)
                else->AsyncState.Error(retry)
            }
            settledGeneration=generation;settledAttempt=attempt
        }
    }
    val settled=!paused&&settledGeneration==generation&&settledAttempt==attempt
    return PickerResult(state,state is AsyncState.Ready&&confirmedGeneration==generation&&settled,settled)
}

private fun validateCivilWeek(data:JSONObject,date:String):List<JSONObject>{
    val parsedMonday=LocalDate.parse(data.getString("weekOf"))
    val effectiveMonday=date.takeIf(::timetableDate)?.let{LocalDate.parse(it).with(java.time.temporal.TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))}
    val days=data.getJSONArray("days").tableRows()
    if(parsedMonday.dayOfWeek!=DayOfWeek.MONDAY||effectiveMonday!=null&&parsedMonday!=effectiveMonday||
        days.size!=7||days.withIndex().any{(index,day)->day.getString("date")!=parsedMonday.plusDays(index.toLong()).toString()})
        throw HttpFailure(404,null)
    return days
}

@Composable
internal fun TimetableScreen(
    model: IdentityViewModel, persona: Persona, initialChild: String?, close: () -> Unit, initialDate:String?=null,
    retainedWeek:CommittedTimetableWeek?=null, retainWeek:((CommittedTimetableWeek)->Unit)?=null,retainedPicker:TimetablePickerBrowse?=null,
    retainedTeacherDate:String?=null,retainTeacherDate:((String)->Unit)?=null,
    registerEditorExit:(TimetableTaskExit?)->Unit={},
    openLesson:((String,String)->Unit)?=null,initialAdminYear:String?=null,initialAdminClass:String?=null,
) {
    val language = LocalConfiguration.current.locales[0].language
    var refresh by remember { mutableStateOf(0) }
    var classId by remember { mutableStateOf("") }
    val actor=model.session?.actor
    val picker=retainedPicker?:remember(actor){TimetablePickerBrowse()}
    val pickerHeadingFocus=remember(actor){FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    var editScope by remember(actor){mutableStateOf<TimetableOccurrenceScope?>(null)}
    var returnOccurrence by remember(actor){mutableStateOf<TimetableOccurrenceScope?>(null)}
    var occurrenceReceipt by remember(actor){mutableStateOf(false)}
    val occurrenceFallback=remember(actor){FocusRequester()}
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
        returnOccurrence=editScope
        editor=false
        editScope=null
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
    fun navigateBack(){
        if(editor)closeEditor() else if(persona==Persona.Admin&&classId.isNotEmpty()&&initialAdminClass==null)classId="" else close()
    }
    BackHandler(onBack=::navigateBack)
    fun savedOccurrence(receiptId:String){
        val opening=editScope
        closeEditor();refresh++
        returnOccurrence=opening?.copy(slotId=receiptId)
        occurrenceReceipt=true
    }
    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, event -> if (event == Lifecycle.Event.ON_RESUME) refresh++ }
        lifecycle.addObserver(observer)
        onDispose { lifecycle.removeObserver(observer) }
    }
    val pickerGeneration=refresh+model.attendanceNetworkRevision
    val guardianChildrenRead=timetablePickerRead(model,"/me/children?limit=100".takeIf{persona==Persona.Guardian},
        pickerGeneration,expectedPersona=Persona.Guardian,fetch=model::records)
    val available=(guardianChildrenRead.value as? AsyncState.WithContent)?.content
    val choices=available?.map{ScopeOption(it.getString("id"),it.getString("displayName"))}
    var guardianRequestedChild by rememberSaveable(actor,initialChild){mutableStateOf(retainedWeek?.child?:initialChild)}
    val guardianLinkMissing=choices!=null&&guardianRequestedChild?.let{target->choices.none{it.id==target}}==true
    var guardianConfirmedChild by remember(actor,initialChild){mutableStateOf<String?>(null)}
    val canBindGuardian=guardianChildrenRead.current||(guardianConfirmedChild!=null&&guardianRequestedChild==guardianConfirmedChild)
    val selection=rememberAuthorizedGuardianChild(choices,guardianRequestedChild,
        persona==Persona.Guardian&&!guardianLinkMissing&&canBindGuardian)
    val child=selection.id?.takeIf{guardianChildrenRead.current||it==guardianConfirmedChild}
    LaunchedEffect(guardianChildrenRead.current,guardianChildrenRead.value,child,guardianLinkMissing){
        if(guardianChildrenRead.value is AsyncState.Forbidden||guardianLinkMissing)guardianConfirmedChild=null
        else if(persona==Persona.Guardian&&guardianChildrenRead.current&&child!=null){
            guardianConfirmedChild=child
            if(guardianRequestedChild==null)guardianRequestedChild=child
        }
    }
    // Week is calendar context, not child-owned data. Keep it across an
    // authorized child switch; the data read remains actor/child/date scoped.
    var date by rememberSaveable(initialDate,if(persona==Persona.Guardian)actor else child) {
        mutableStateOf(when(persona){
            Persona.Teacher->retainedTeacherDate?.takeIf{it.isEmpty()||timetableDate(it)}?:initialDate.orEmpty()
            Persona.Guardian->retainedWeek?.date?.takeIf{it.isEmpty()||timetableDate(it)}
                ?: initialDate?.takeIf(::timetableDate).orEmpty()
            else->initialDate.orEmpty()
        })
    }
    val adminYears=timetablePickerRead(model,if(persona==Persona.Admin)"/school/years" else null,pickerGeneration,fetch=model::records)
    val offeredYears=(adminYears.value as? AsyncState.WithContent)?.content.orEmpty()
    val first=if(persona==Persona.Admin&&initialAdminYear!=null)offeredYears.find{it.getString("id")==initialAdminYear}else offeredYears.find{it.getString("id")==picker.year}?:offeredYears.firstOrNull{it.getString("state")=="active"}
        ?:offeredYears.firstOrNull{it.getString("state")!="closed"}?:offeredYears.firstOrNull()
    val selectedYear=first?.getString("id").orEmpty()
    val adminClasses=timetablePickerRead(model,selectedYear.takeIf{persona==Persona.Admin&&it.isNotBlank()}?.let{
        "/school/classes?yearId=${Uri.encode(it)}&limit=100"
    },pickerGeneration){path->
        model.records(path).also{rows->if(rows.any{row->row.getString("yearId")!=selectedYear})throw HttpFailure(404,null)}
    }
    val currentPicker=adminYears.current&&adminClasses.current&&selectedYear.isNotBlank()
    var restoredPicker by remember(actor,selectedYear){mutableStateOf(false)}
    LaunchedEffect(persona,classId,currentPicker,restoredPicker,picker.returnClass){
        if(persona==Persona.Admin&&classId.isEmpty()&&currentPicker){
            if(!restoredPicker){withFrameNanos{};pageScroll.scrollTo(if(picker.savedYear==selectedYear)picker.offset else 0);restoredPicker=true}
            picker.ready=true;picker.savedYear=selectedYear
            if(picker.returnClass==null)snapshotFlow{pageScroll.value}.collect{picker.offset=it}
        }else picker.ready=false
    }
    if(adminYears.value is AsyncState.Forbidden||adminClasses.value is AsyncState.Forbidden)LaunchedEffect(adminYears.value,adminClasses.value){picker.clear()}
    LaunchedEffect(persona,initialAdminClass,initialAdminYear,adminClasses.current){
        if(persona==Persona.Admin&&initialAdminClass!=null&&initialAdminYear==selectedYear&&adminClasses.current&&
            (adminClasses.value as? AsyncState.Ready)?.content?.any{it.getString("id")==initialAdminClass&&it.getString("yearId")==initialAdminYear}==true){classId=initialAdminClass}
    }
    val query = buildList {
        if(timetableDate(date))add("weekOf=${Uri.encode(date)}")
        if (persona == Persona.Admin && classId.isNotBlank()) add("classId=${Uri.encode(classId)}")
        if (persona == Persona.Guardian && child != null) add("childId=${Uri.encode(child)}")
    }.joinToString("&")
    val path = if ((persona == Persona.Guardian && child == null) ||
        (persona == Persona.Admin && classId.isEmpty())) null else "/school/timetable?$query"
    val adminWeekRead=if(persona==Persona.Admin)timetablePickerRead(model,path,pickerGeneration){url->
        val data=model.timetableObject(url)
        val days=validateCivilWeek(data,date)
        if(data.getJSONArray("slots").tableRows().any{occurrence->
            occurrence.getString("classId")!=classId||days.none{it.getString("date")==occurrence.getString("date")}
        })throw HttpFailure(404,null)
        data
    }else null
    val teacherWeekRead=if(persona==Persona.Teacher)timetablePickerRead(model,path,pickerGeneration,expectedPersona=Persona.Teacher){url->
        val data=model.timetableObject(url)
        val days=validateCivilWeek(data,date)
        if(data.getJSONArray("slots").tableRows().any{occurrence->days.none{it.getString("date")==occurrence.getString("date")}})
            throw HttpFailure(404,null)
        data
    }else null
    val guardianWeekRead=if(persona==Persona.Guardian)timetablePickerRead(model,path,pickerGeneration,expectedPersona=Persona.Guardian){url->
        val data=model.timetableObject(url)
        val days=validateCivilWeek(data,date)
        if(data.getJSONArray("slots").tableRows().any{occurrence->days.none{it.getString("date")==occurrence.getString("date")}})
            throw HttpFailure(404,null)
        data
    }else null
    val week=adminWeekRead?.value?:teacherWeekRead?.value?:guardianWeekRead?.value?:AsyncState.Forbidden()
    val currentAdminWeek=persona!=Persona.Admin||adminWeekRead?.current==true
    val currentTeacherWeek=persona!=Persona.Teacher||teacherWeekRead?.current==true
    val guardianControlsCurrent=persona!=Persona.Guardian||(guardianChildrenRead.current&&guardianWeekRead?.current==true)
    val weekControlsCurrent=currentAdminWeek&&currentTeacherWeek&&guardianControlsCurrent
    // A settled missing/failed week must not trap a confirmed child in that
    // date. Permit another read only for a currently authorized child.
    val guardianCanJump=guardianChildrenRead.current&&child!=null&&!guardianLinkMissing&&guardianWeekRead?.settled==true
    val teacherCanJump=persona==Persona.Teacher&&teacherWeekRead?.settled==true
    val showDateRecovery=if(persona==Persona.Guardian)guardianCanJump else if(persona==Persona.Teacher)teacherCanJump else true
    val confirmedAdminRoom=if(persona==Persona.Admin&&adminClasses.current)
        (adminClasses.value as? AsyncState.Ready)?.content?.find{it.getString("id")==classId} else null
    val monday=(week as? AsyncState.WithContent)?.content?.getString("weekOf")
    fun chooseGuardianChild(id:String){
        if(guardianChildrenRead.current&&choices.orEmpty().any{it.id==id}&&id!=child){
            // Preserve the actual server-confirmed Monday even if this was
            // the implicit current week and the school date changes.
            date=monday?.takeIf(::timetableDate)?:date
            guardianRequestedChild=id
            retainWeek?.invoke(CommittedTimetableWeek(id,date))
        }
    }
    val showWeekControls=persona!=Persona.Admin||!editor

    var buildReceipt by remember(actor){mutableStateOf(false)}
    var buildReceiptRestored by remember(actor){mutableStateOf(false)}
    val receiptFocus=remember{FocusRequester()}
    val savedMessage=stringResource(R.string.saved)
    LaunchedEffect(buildReceipt,buildReceiptRestored,monday,weekControlsCurrent,windowFocused){
        if(buildReceipt&&!buildReceiptRestored&&monday!=null&&weekControlsCurrent&&windowFocused){
            pageScroll.scrollTo(0);withFrameNanos{};buildReceiptRestored=receiptFocus.requestFocus()
        }
    }
    fun openWeek(selected: String) {
        if(persona==Persona.Guardian&&!guardianCanJump||persona==Persona.Teacher&&!teacherCanJump)return
        val requested = selected.takeIf(::timetableDate)?.let{
            LocalDate.parse(it).with(java.time.temporal.TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).toString()
        }.orEmpty()
        if(requested==date)return
        buildReceipt=false;occurrenceReceipt=false;returnOccurrence=null
        date = requested
        if(persona==Persona.Teacher)retainTeacherDate?.invoke(date)
        if(child!=null)retainWeek?.invoke(CommittedTimetableWeek(child,date))
    }
    fun saved(starts: String?) {
        if (starts != null) openWeek(starts)
        occurrenceCallerScroll=null
        editScope=null
        returnOccurrence=null
        editor = false
        refresh++
    }

    BoxWithConstraints(Modifier.fillMaxSize().safeDrawingPadding().imePadding(),contentAlignment=Alignment.TopCenter){
    val inset=when{maxWidth<600.dp->16.dp;maxWidth<840.dp->24.dp;else->32.dp}
    val browseWidth=if(editor)Modifier.widthIn(max=640.dp+inset*2) else Modifier.widthIn(max=760.dp+inset*2)
    Column(
        browseWidth.fillMaxSize().verticalScroll(pageScroll).padding(horizontal=inset,vertical=16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if(!editor){
        if(persona==Persona.Admin&&classId.isEmpty())PolishDetailHeader(R.string.timetable_title,close,backModifier=Modifier.focusRequester(pickerHeadingFocus))
        else if(persona!=Persona.Admin)PolishDetailHeader(R.string.timetable_title,::navigateBack)
        else{
            TextButton(onClick = close) { Text(stringResource(R.string.back)) }
            Text(stringResource(R.string.timetable_title),style=MaterialTheme.typography.headlineMedium)
        }
        if(persona==Persona.Admin)Text(stringResource(R.string.timetable_weekly_context),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if(persona==Persona.Guardian) AsyncSurface(guardianChildrenRead.value,SkeletonShape.List){rows->
            if(guardianLinkMissing){
                AsyncSurface<Unit>(AsyncState.Forbidden()){}
                if(guardianChildrenRead.current&&rows.isNotEmpty())
                    GuardianChildPicker(choices.orEmpty(),null,stringResource(R.string.timetable_child),::chooseGuardianChild)
            }else if(rows.isEmpty())AsyncSurface<Unit>(AsyncState.Empty()){}
            else if(guardianChildrenRead.current)
                GuardianChildPicker(choices.orEmpty(),child,stringResource(R.string.timetable_child),::chooseGuardianChild)
            else choices?.firstOrNull{it.id==child}?.let{
                Text(isolate(it.label),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
            }
        }
        if (persona==Persona.Admin&&classId.isEmpty()&&initialAdminClass!=null){
            when{
                adminYears.value is AsyncState.Forbidden||adminClasses.value is AsyncState.Forbidden->AsyncSurface<Unit>(AsyncState.Forbidden()){}
                adminYears.current&&selectedYear.isEmpty()->AsyncSurface<Unit>(AsyncState.Forbidden()){}
                adminClasses.current&&(adminClasses.value as? AsyncState.Ready)?.content?.none{it.getString("id")==initialAdminClass&&it.getString("yearId")==initialAdminYear}==true->AsyncSurface<Unit>(AsyncState.Forbidden()){}
                !adminYears.current->AsyncSurface(adminYears.value,SkeletonShape.List){}
                else->AsyncSurface(adminClasses.value,SkeletonShape.List){}
            }
        }else if (persona == Persona.Admin && classId.isEmpty()) {
            Text(if (language == "de") "Klasse auswählen" else "اختار الفصل",
                style=MaterialTheme.typography.titleLarge)
            val displayLocale=Locale.forLanguageTag(language)
            BoxWithConstraints(Modifier.fillMaxWidth(),contentAlignment=Alignment.TopCenter){
                Column(Modifier.widthIn(max=760.dp).fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(12.dp)){
                    AsyncSurface(adminYears.value,SkeletonShape.List){years->
                        if(years.isEmpty())AsyncSurface<Unit>(AsyncState.Empty()){}
                        else PolishGroup{
                            FlowRow(Modifier.fillMaxWidth().padding(16.dp),horizontalArrangement=Arrangement.spacedBy(8.dp)){
                                years.forEach{year->
                                    val id=year.getString("id")
                                    FilterChip(selectedYear==id,enabled=adminYears.current,onClick={if(adminYears.current){picker.year=id;picker.clear()}},label={
                                        Text(isolate(formatSchoolDate(year.getString("startsOn"),displayLocale))+" – "+isolate(formatSchoolDate(year.getString("endsExclusive"),displayLocale)))
                                    })
                                }
                            }
                        }
                    }
                    if(selectedYear.isNotEmpty())AsyncSurface(adminClasses.value,SkeletonShape.List){classes->
                        if(classes.isEmpty())AsyncSurface<Unit>(AsyncState.Empty(filtered=picker.year.isNotEmpty())){}
                        val target=picker.returnClass
                        if(target!=null&&currentPicker&&classes.none{it.optString("id")==target})LaunchedEffect(target,windowFocused){
                            if(windowFocused){withFrameNanos{};if(pickerHeadingFocus.requestFocus())picker.returnClass=null}
                        }
                        classes.forEach{room->
                            val id=room.getString("id")
                            key(id){
                                val pickerRowFocus=remember{FocusRequester()}
                                PolishGroup{
                                    Column(Modifier.fillMaxWidth().padding(horizontal=8.dp)){
                                        SchoolButton(classLabel(room,language),{
                                            if(currentPicker){picker.ready=false;picker.returnClass=id;picker.offset=pageScroll.value;classId=id;date=""}
                                        },enabled=currentPicker,modifier=Modifier.fillMaxWidth().heightIn(min=56.dp).focusRequester(pickerRowFocus))
                                    }
                                }
                                if(target==id&&currentPicker)LaunchedEffect(target,windowFocused){
                                    if(windowFocused&&picker.savedYear==selectedYear){withFrameNanos{};pageScroll.scrollTo(picker.offset);if(pickerRowFocus.requestFocus())picker.returnClass=null}
                                }
                            }
                        }
                    }
                }
            }
        }
        if (path != null) {
            if(showWeekControls&&(persona!=Persona.Teacher||monday!=null)){
            if(buildReceipt)Text(savedMessage,Modifier.focusRequester(receiptFocus).focusable().semantics{liveRegion=LiveRegionMode.Polite})
            if(occurrenceReceipt)Text(savedMessage,Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            confirmedAdminRoom?.let{room->Text(classLabel(room,language),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)}
            val previousLabel=stringResource(R.string.timetable_previous)
            val nextLabel=stringResource(R.string.timetable_next)
            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.SpaceBetween){
                TextButton(enabled=monday!=null&&weekControlsCurrent,modifier=Modifier.widthIn(min=48.dp).heightIn(min=48.dp).semantics{contentDescription=previousLabel},
                    onClick={monday?.let{openWeek(LocalDate.parse(it).minusWeeks(1).toString())}}){
                    Text(if(language=="ar")"›" else "‹",style=MaterialTheme.typography.headlineSmall)
                }
                val pickerMonday=monday?:date.takeIf(::timetableDate)?.let{
                    LocalDate.parse(it).with(java.time.temporal.TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).toString()
                }
                val interval=pickerMonday?.let{
                    val first=LocalDate.parse(it)
                    val locale=Locale.forLanguageTag(language)
                    formatSchoolDate(first.toString(),locale)+" – "+formatSchoolDate(first.plusDays(6).toString(),locale)
                }?:stringResource(R.string.timetable_choose_week)
                    key(child){
                        val rangeFocus=if(persona==Persona.Admin)occurrenceFallback else remember{FocusRequester()}
                        PolishDateField(R.string.timetable_choose_week,pickerMonday.orEmpty(),clearable=false,
                            modifier=Modifier.weight(1f).focusRequester(rangeFocus).testTag(if(persona==Persona.Guardian)"guardian-timetable-week" else if(persona==Persona.Admin)"admin-timetable-week" else if(currentTeacherWeek)"teacher-timetable-ready" else "teacher-timetable-week"),
                            enabled=showDateRecovery,adaptiveDialog=true,restoreFocus=rangeFocus,
                            triggerDisplay=isolate(interval),resetLabel=R.string.timetable_current,onReset={openWeek("")}){
                            if(timetableDate(it))openWeek(it)
                        }
                    }
                TextButton(enabled=monday!=null&&weekControlsCurrent,modifier=Modifier.widthIn(min=48.dp).heightIn(min=48.dp).semantics{contentDescription=nextLabel},
                    onClick={monday?.let{openWeek(LocalDate.parse(it).plusWeeks(1).toString())}}){
                    Text(if(language=="ar")"‹" else "›",style=MaterialTheme.typography.headlineSmall)
                }
            }
            if(persona==Persona.Guardian&&guardianChildrenRead.current&&week is AsyncState.Forbidden)
                SchoolButton(stringResource(R.string.retry),{refresh++})
            }
            if (persona == Persona.Admin) {
                if(showWeekControls&&classId.isNotEmpty()&&initialAdminClass==null) TextButton(onClick = {
                    buildReceipt=false;occurrenceReceipt=false;returnOccurrence=null;occurrenceCallerScroll=null;restoreCallerScroll=null
                    classId="";editor=false;editScope=null
                }) { Text(stringResource(R.string.timetable_all_classes)) }
                if(showWeekControls&&first?.getString("state")=="active")TextButton(enabled=currentAdminWeek,onClick = {
                    if(currentAdminWeek&&first?.getString("state")=="active"){buildReceipt=false;occurrenceReceipt=false;occurrenceCallerScroll=pageScroll.value;editScope=null;editor=true}
                }) { Text(if(language=="de")"+ Unterricht" else "+ حصة") }
                if (editor) {
                    val scope=editScope
                    if(scope==null)TimetableEditor(model,language,null,null,classId,selectedYear,{classId=it},::saved,::closeEditor,
                        registerExit=registerEditorExit,detailGeneration=refresh,buildSaved={receiptYear,receiptClass,starts->
                            if(picker.savedYear!=receiptYear)picker.clear()
                            picker.year=receiptYear;picker.savedYear=receiptYear;picker.returnClass=receiptClass
                            classId=receiptClass;saved(starts);buildReceiptRestored=false;buildReceipt=true
                        })
                    else key(scope){
                        val occurrenceDetailRead=timetablePickerRead(model,
                            "/school/timetable/${Uri.encode(scope.slotId)}?date=${Uri.encode(scope.date)}",pickerGeneration){url->
                            val record=model.timetableObject(url)
                            val day=LocalDate.parse(scope.date)
                            if(record.getString("id")!=scope.slotId||record.getString("classId")!=scope.classId||
                                record.getString("yearId")!=scope.yearId||record.getInt("weekday")!=day.dayOfWeek.value||
                                scope.date<record.getString("from")||scope.date>=record.getString("untilExclusive")||
                                record.getInt("revision")<1)throw HttpFailure(404,null)
                            record
                        }
                        if(occurrenceDetailRead.value !is AsyncState.WithContent)
                            PolishDetailHeader(R.string.timetable_edit,::closeEditor)
                        AsyncSurface(occurrenceDetailRead.value,SkeletonShape.Detail){record->
                            val detailWritable=occurrenceDetailRead.current&&adminYears.current&&adminClasses.current&&
                                scope.yearId==selectedYear&&first?.getString("state")=="active"&&confirmedAdminRoom!=null&&!record.getBoolean("canceled")
                            var detailEpoch by remember(scope){mutableIntStateOf(0)}
                            key(detailEpoch){
                                TimetableEditor(model,language,record,scope.date,classId,selectedYear,{classId=it},::saved,::closeEditor,
                                    registerExit=registerEditorExit,writable=detailWritable,occurrenceSaved=::savedOccurrence,
                                    reloadLatest={detailEpoch++},refreshSource={refresh++},detailGeneration=refresh)
                            }
                        }
                    }
                }
            }
            if(persona==Persona.Teacher&&week is AsyncState.InitialLoading)Text(if(language=="de")"Wochenplan wird geladen" else "جارٍ تحميل الجدول",Modifier.testTag("teacher-timetable-loading"))
            if(showWeekControls)AsyncSurface(week,SkeletonShape.Calendar) { data ->
                val returnTarget=returnOccurrence?.takeIf{restoreCallerScroll==null&&windowFocused&&currentAdminWeek&&it.classId==classId}
                if(returnTarget!=null&&data.getJSONArray("slots").tableRows().none{
                    it.getString("id")==returnTarget.slotId&&it.getString("date")==returnTarget.date
                })LaunchedEffect(returnTarget){withFrameNanos{};if(occurrenceFallback.requestFocus())returnOccurrence=null}
                if(persona==Persona.Guardian)GuardianWeekRows(data,language)
                else if(persona==Persona.Teacher)GuardianWeekRows(data,language,teacher=true,openLesson=if(currentTeacherWeek)openLesson else null)
                else WeekRows(data,language,if (persona==Persona.Admin&&currentAdminWeek&&!editor&&first?.getString("state")=="active") {
                    editSlot@{ id,occurrence ->
                        val confirmedAdminSlot=data.getJSONArray("slots").tableRows().any{it.getString("id")==id&&it.getString("date")==occurrence&&it.getString("classId")==classId}
                        if(!confirmedAdminSlot||!currentAdminWeek||confirmedAdminRoom==null||selectedYear.isEmpty()||!timetableDate(occurrence))return@editSlot
                        occurrenceCallerScroll=pageScroll.value
                        traceCaller("open-existing",occurrenceCallerScroll)
                        restoreCallerScroll=null
                        buildReceipt=false;occurrenceReceipt=false;returnOccurrence=null
                        editScope=TimetableOccurrenceScope(id,classId,selectedYear,occurrence);editor=true
                    }
                } else null,
                    restoreOccurrence=returnTarget,onRestored={returnOccurrence=null})
            }
        }
    }
    }
}

// Parent timetable lists only the actual signed occurrence projection.
@Composable
private fun GuardianWeekRows(week:JSONObject,language:String,teacher:Boolean=false,openLesson:((String,String)->Unit)?=null){
    val tag=if(teacher)"teacher" else "guardian"
    val suffix=if(language=="de")"De" else "Ar"
    val formatter=DateTimeFormatter.ofPattern("EEEE, d MMMM",Locale.forLanguageTag(language))
    val groups=guardianTimetableGroups(week.getJSONArray("slots").tableRows())
    if(groups.isEmpty()){
        Text(stringResource(R.string.timetable_week_empty),Modifier.testTag("$tag-timetable-empty"),style=MaterialTheme.typography.bodyMedium)
    }
    groups.forEach{(date,slots)->
        key(date){
            Text(LocalDate.parse(date).format(formatter),Modifier.semantics{heading()}.testTag("$tag-timetable-day-$date"),style=MaterialTheme.typography.titleLarge)
            PolishGroup{
                Column(Modifier.fillMaxWidth().padding(horizontal=12.dp)){
                    slots.forEachIndexed{index,row->
                        key(row.getString("id"),row.getInt("start")){
                            if(index>0)HorizontalDivider()
                            val hours="${formatMinutes(row.getInt("start"))} – ${formatMinutes(row.getInt("end"))}"
                            val room=row.optString("roomName$suffix").takeIf{it.isNotBlank()&&it!="null"}
                                ?:row.optString("roomCode").takeIf{it.isNotBlank()&&it!="null"}
                            val person=if(teacher)row.getString("className$suffix") else row.optString("teacherName").takeIf{it.isNotBlank()&&it!="null"}
                            val id=row.getString("id")
                            val actionable=teacher&&openLesson!=null&&row.getBoolean("teaching")
                            val text: @Composable () -> Unit = {
                                Text(isolate(hours),style=MaterialTheme.typography.labelMedium.copy(fontFeatureSettings="tnum"))
                                Text(isolate(row.getString("subjectName$suffix")),style=MaterialTheme.typography.titleMedium)
                                listOfNotNull(person,room).takeIf{it.isNotEmpty()}?.let{
                                    Text(it.joinToString(" · ",transform=::isolate),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                                if(row.getBoolean("substitute"))Text(stringResource(R.string.timetable_substitute),style=MaterialTheme.typography.labelMedium)
                                if(!row.getBoolean("teaching"))Text(stringResource(R.string.timetable_closed),style=MaterialTheme.typography.labelMedium)
                            }
                            val rowTag=Modifier.testTag("$tag-timetable-slot-$date-$id")
                            if(teacher){
                                val action=if(actionable)Modifier.clickable(role=Role.Button){openLesson?.invoke(id,date)}.heightIn(min=56.dp) else Modifier
                                Row(Modifier.fillMaxWidth().then(action).then(rowTag).padding(vertical=12.dp),
                                    verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(12.dp)){
                                    Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)){text()}
                                    if(actionable)Text(if(language=="ar")"‹" else "›",Modifier.clearAndSetSemantics{},
                                        style=MaterialTheme.typography.headlineSmall,color=MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }else Column(Modifier.fillMaxWidth().then(rowTag).padding(vertical=12.dp),
                                verticalArrangement=Arrangement.spacedBy(4.dp)){text()}
                        }
                    }
                }
            }
        }
    }
}

@Composable
internal fun WeekRows(week: JSONObject, language: String, edit: ((String,String) -> Unit)? = null,
    restoreOccurrence:TimetableOccurrenceScope?=null,onRestored:()->Unit={}) {
    val suffix=if(language=="de")"De" else "Ar"
    val formatter=DateTimeFormatter.ofPattern("EEEE, d MMMM",Locale.forLanguageTag(language))
    val groups=guardianTimetableGroups(week.getJSONArray("slots").tableRows())
    val today=runCatching{LocalDate.now(ZoneId.of(week.getString("timezone"))).toString()}.getOrNull()
    if(groups.isEmpty())Text(stringResource(R.string.timetable_week_empty),Modifier.testTag("admin-timetable-empty"))
    groups.forEach{(date,slots)->key(date){
        Text(LocalDate.parse(date).format(formatter),Modifier.semantics{heading()}.testTag("admin-timetable-day-$date"),style=MaterialTheme.typography.titleLarge)
        PolishGroup{
            Column(Modifier.fillMaxWidth().padding(horizontal=12.dp)){
                slots.forEachIndexed{index,row->key(row.getString("id"),row.getInt("start")){
                    if(index>0)HorizontalDivider()
                    val id=row.getString("id")
                    val hours="${formatMinutes(row.getInt("start"))} – ${formatMinutes(row.getInt("end"))}"
                    val room=row.optString("roomName$suffix").takeIf{it.isNotBlank()&&it!="null"}?:row.optString("roomCode")
                    val teacher=row.optString("teacherName").takeIf{it.isNotBlank()&&it!="null"}
                    Column(Modifier.fillMaxWidth().padding(vertical=12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                        Text(isolate(hours),style=MaterialTheme.typography.labelMedium.copy(fontFeatureSettings="tnum"))
                        Text(isolate(row.getString("subjectName$suffix")),style=MaterialTheme.typography.titleMedium)
                        Text(listOfNotNull(teacher,room.takeIf{it.isNotBlank()}).joinToString(" · ",transform=::isolate),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
                        if(row.getBoolean("substitute"))Text(stringResource(R.string.timetable_substitute))
                        if(!row.getBoolean("teaching"))Text(stringResource(R.string.timetable_closed))
                        if(edit!=null&&today!=null&&date>=today){
                            val focus=remember{FocusRequester()}
                            TextButton(onClick={edit(id,date)},modifier=Modifier.heightIn(min=48.dp).focusRequester(focus)){
                                Text(stringResource(R.string.timetable_edit))
                            }
                            if(restoreOccurrence?.slotId==id&&restoreOccurrence.date==date)
                                LaunchedEffect(restoreOccurrence){withFrameNanos{};if(focus.requestFocus())onRestored()}
                        }
                    }
                }}
            }
        }
    }}
}

@Composable
internal fun <T> scheduleRead(path: String?,refresh: Int,fetch: suspend (String) -> T,
    retainConfirmed:Boolean=false,retainedScope:Any?=null): AsyncState<T> {
    var retry by remember(path,retainedScope) { mutableStateOf(0) }
    var state by remember(path,retainedScope,if(retainConfirmed)0 else refresh) { mutableStateOf<AsyncState<T>>(AsyncState.InitialLoading()) }
    var confirmedAt by remember(path,retainedScope) { mutableStateOf("") }
    LaunchedEffect(path,refresh,retry,retainedScope,retainConfirmed) {
        if (path != null) {
            val previous=(state as? AsyncState.WithContent)?.content
            state=if(retainConfirmed&&previous!=null&&confirmedAt.isNotBlank())AsyncState.Refreshing(previous,confirmedAt) else AsyncState.InitialLoading()
            state=when(val next=loadAccountSurface({retry++}){fetch(path)}){
                is AsyncState.Ready->{if(retainConfirmed)confirmedAt=Instant.now().toString();next}
                is AsyncState.Error->if(retainConfirmed&&previous!=null&&confirmedAt.isNotBlank())AsyncState.Stale(previous,confirmedAt){retry++} else next
                is AsyncState.Forbidden->{confirmedAt="";next}
                else->next
            }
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
