package de.madrasty.app.school

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.ui.draw.rotate
import de.madrasty.app.ui.Persona
import androidx.compose.foundation.focusable
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.text.style.TextDirection
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.ui.SkeletonShape
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withTimeoutOrNull
import de.madrasty.app.ui.ActiveTask
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.isolate
import de.madrasty.app.ui.formatSchoolDate
import java.util.Locale
import de.madrasty.app.ui.PolishDetailHeader
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.SchoolInputColors
import de.madrasty.app.ui.SchoolIconButton
import de.madrasty.app.ui.ConfirmedAt
import java.time.Instant
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate

// Navigation metadata only: no records, form drafts, or request payloads are parked.
internal typealias EnrollmentExternalExit = (() -> Unit, () -> Unit) -> Unit
internal data class EnrollmentRosterAnchor(val day:String, val pages:Int=1, val historyStudent:String?=null,val search:String?=null)
internal data class EnrollmentListAnchor(val key:String,val offset:Int)
internal data class EnrollmentBrowsePosition(val year:String, val classId:String, val day:EnrollmentRosterAnchor?=null, val scroll:Int=0, val focus:String?=null,
    val lists:Map<String,EnrollmentListAnchor> = emptyMap(),val manageClasses:Boolean=false,val manageEnrollment:Boolean=false)

private class EnrollmentInteraction(initial:EnrollmentBrowsePosition?) {
    val drafts=mutableStateMapOf<Any,()->Unit>()
    private var operations by mutableStateOf(0)
    val pending get()=operations>0
    val concurrentOperation get()=operations>1
    var denied by mutableStateOf(false)
    var discardAction by mutableStateOf<(() -> Unit)?>(null)
        private set
    private var discardCancellation:(()->Unit)?=null
    var deferredExternal by mutableStateOf<Pair<()->Unit,()->Unit>?>(null)
        private set
    var focused by mutableStateOf(initial?.focus)
    var restoreFocus by mutableStateOf<String?>(null)
    val focusTargets=mutableStateMapOf<String,FocusRequester>()
    val listAnchors=mutableStateMapOf<String,EnrollmentListAnchor>().apply{putAll(initial?.lists.orEmpty())}
    var transferOpen by mutableStateOf(false)
    var closeTransfer:(()->Unit)?=null
    fun changePending(value:Boolean){operations=(operations+if(value)1 else -1).coerceAtLeast(0)}
    fun deny(error:HttpFailure):Boolean {
        if(error.status !in listOf(401,403,404))return false
        denied=true;discardAction=null;discardCancellation?.invoke();discardCancellation=null;drafts.clear();return true
    }
    fun request(action:()->Unit){
        if(pending)return
        if(discardAction!=null)return
        decide(action,null)
    }
    private fun decide(action:()->Unit,cancel:(()->Unit)?){
        if(drafts.isNotEmpty()&&!denied){
            discardCancellation=cancel
            discardAction={drafts.values.toList().forEach{it()};drafts.clear();action()}
        }else action()
    }
    fun requestExternal(proceed:()->Unit,cancel:()->Unit){
        if(pending||discardAction!=null){deferredExternal?.second?.invoke();deferredExternal=proceed to cancel}
        else decide(proceed,cancel)
    }
    fun resumeExternal(){if(!pending&&discardAction==null){val next=deferredExternal;deferredExternal=null;next?.let{decide(it.first,it.second)}}}
    fun cancelExternal(){deferredExternal?.second?.invoke();deferredExternal=null;discardCancellation?.invoke();discardCancellation=null;discardAction=null}
    fun confirmDiscard(){val action=discardAction;discardAction=null;discardCancellation=null;action?.invoke()}
    fun cancelDiscard(){discardAction=null;discardCancellation?.invoke();discardCancellation=null;restoreFocus=focused?:"heading"}
}
private val LocalEnrollmentInteraction=compositionLocalOf<EnrollmentInteraction>{error("Enrollment interaction owner missing")}

@Composable
private fun EnrollmentDraft(dirty:Boolean,discard:()->Unit){
    val interaction=LocalEnrollmentInteraction.current
    val token=remember{Any()}
    val latestDiscard by rememberUpdatedState(discard)
    val reset=remember(token){ { latestDiscard() } }
    SideEffect{if(dirty&&!interaction.denied)interaction.drafts[token]=reset else interaction.drafts.remove(token)}
    DisposableEffect(interaction,token){onDispose{interaction.drafts.remove(token)}}
}

@Composable
private fun EnrollmentFocus(id:String):Modifier {
    val interaction=LocalEnrollmentInteraction.current
    val requester=remember(id){FocusRequester()}
    DisposableEffect(interaction,id,requester){interaction.focusTargets[id]=requester;onDispose{if(interaction.focusTargets[id]===requester)interaction.focusTargets.remove(id)}}
    return Modifier.focusRequester(requester).onFocusChanged{if(it.isFocused)interaction.focused=id}
}

@Composable
private fun <T> EnrollmentRows(values:List<T>,identity:(T)->String,modifier:Modifier=Modifier,focusPrefix:String="",listKey:String?=null,row:@Composable (Int,T)->Unit){
    val interaction=LocalEnrollmentInteraction.current
    if(values.size>20){
        fun focusIndex(focus:String?)=if(focus==null||focusPrefix.isEmpty())-1 else values.indexOfFirst{value->
            focus=="$focusPrefix${identity(value)}"||(focusPrefix=="roster:"&&focus.substringAfter(':')==identity(value))}
        val anchor=listKey?.let{interaction.listAnchors[it]}
        val anchorIndex=values.indexOfFirst{identity(it)==anchor?.key}
        val index=if(anchorIndex>=0)anchorIndex else focusIndex(interaction.focused).coerceAtLeast(0)
        val list=rememberLazyListState(initialFirstVisibleItemIndex=index,initialFirstVisibleItemScrollOffset=if(anchorIndex>=0)anchor?.offset?:0 else 0)
        LazyColumn(modifier.fillMaxWidth().heightIn(max=480.dp),state=list){
            itemsIndexed(values,key={_,value->identity(value)}){i,value->row(i,value)}
        }
        val currentValues by rememberUpdatedState(values)
        val currentIdentity by rememberUpdatedState(identity)
        LaunchedEffect(list,listKey){if(listKey!=null)snapshotFlow{list.firstVisibleItemIndex to list.firstVisibleItemScrollOffset}.collect{(i,offset)->
            currentValues.getOrNull(i)?.let{interaction.listAnchors[listKey]=EnrollmentListAnchor(currentIdentity(it),offset)}
        }}
        LaunchedEffect(interaction.restoreFocus,values){val i=focusIndex(interaction.restoreFocus);if(i>=0&&i !in list.layoutInfo.visibleItemsInfo.map{it.index})list.scrollToItem(i)}
        DisposableEffect(listKey){onDispose{if(listKey!=null)interaction.listAnchors.remove(listKey)}}
    }else Column(modifier.fillMaxWidth()){values.forEachIndexed{i,value->key(identity(value)){row(i,value)}}}
}

@Composable
private fun EnrollmentSubmit(enabled:Boolean,label:Int=R.string.school_save,success:Int?=R.string.saved,
    variant:SchoolButtonVariant=SchoolButtonVariant.Primary,modifier:Modifier=Modifier,receiptResetKey:Any?=Unit,
    write:Boolean=success!=null,onFieldFailure:((HttpFailure)->Boolean)?=null,action:suspend ()->Unit){
    val interaction=LocalEnrollmentInteraction.current
    Submit(enabled && !interaction.pending,label,success,modifier=modifier,onHttpFailure={error->interaction.deny(error)||onFieldFailure?.invoke(error)==true},variant=variant,
        onPendingChange=interaction::changePending,busyLabel=stringResource(if(write)R.string.pending else R.string.loading),
        receiptResetKey=receiptResetKey,failureLabel=if(write)R.string.enrollment_write_failed else R.string.generic_error){if(interaction.concurrentOperation)throw CancellationException("Concurrent enrollment action");action()}
}

@Composable
private fun EnrollmentReceipt(label:Int?=null){
    val saved=stringResource(R.string.saved)
    Text(if(label==null)saved else "${stringResource(label)} · $saved",Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium)
}

@Composable
private fun EnrollmentReadRetry(id:String,busy:Boolean,retry:()->Unit){
    val interaction=LocalEnrollmentInteraction.current
    Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
    SchoolButton(stringResource(R.string.retry),retry,modifier=EnrollmentFocus(id),busy=busy,reserveBusy=true,
        busyLabel=stringResource(R.string.loading),enabled=!interaction.pending)
}

@Composable
internal fun EnrollmentScreen(model: IdentityViewModel, manageClasses: Boolean, manageEnrollment: Boolean, close: () -> Unit, student:String?=null,
    restoreBrowse:EnrollmentBrowsePosition?=null,registerExit:(EnrollmentExternalExit?)->Unit={},openPupil:((String)->Unit)?=null,openClassMonitor:((String,String)->Unit)?=null,openTimetable:((String,String,String?)->Unit)?=null,openAssignments:((String,String)->Unit)?=null,manageTeachers:Boolean=false,storeBrowse:(EnrollmentBrowsePosition?)->Unit={}) {
    val initialBrowse=remember{restoreBrowse?.takeIf{it.manageClasses==manageClasses&&it.manageEnrollment==manageEnrollment}}
    val interaction=remember{EnrollmentInteraction(initialBrowse)}
    DisposableEffect(interaction){registerExit(interaction::requestExternal);onDispose{registerExit(null);interaction.cancelExternal()}}
    LaunchedEffect(interaction.pending,interaction.discardAction,interaction.deferredExternal){interaction.resumeExternal()}
    val requests = remember { mutableMapOf<String, Pair<String, String>>() }
    var years by remember { mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading()) }
    var yearGeneration by remember { mutableStateOf(0) }
    var classGeneration by remember { mutableStateOf(0) }
    var yearRetrying by remember{mutableStateOf(false)}
    var classRetrying by remember{mutableStateOf(false)}
    var yearReadFailed by remember{mutableStateOf(false)}
    var classReadFailed by remember{mutableStateOf(false)}
    var yearConfirmedAt by remember{mutableStateOf<String?>(null)}
    var classConfirmedAt by remember{mutableStateOf<String?>(null)}
    var selectedYear by remember { mutableStateOf(initialBrowse?.year.orEmpty()) }
    var yearWasSelected by remember { mutableStateOf(initialBrowse!=null) }
    var classes by remember { mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading()) }
    var selectedClass by remember { mutableStateOf(initialBrowse?.classId.orEmpty()) }
    var classWasSelected by remember { mutableStateOf(initialBrowse!=null) }
    var sourceClassReadFailed by remember { mutableStateOf(false) }
    val sourceActor=model.session?.actor
    var introducing by remember { mutableStateOf(false) }
    var showOptions by remember { mutableStateOf(false) }
    var editingClass by remember(selectedClass) { mutableStateOf(false) }
    var rollover by remember { mutableStateOf(false) }
    var classReceipt by remember { mutableStateOf(false) }
    var rolloverReceipt by remember{mutableStateOf(false)}
    var confirmedClosedYear by remember{mutableStateOf<String?>(null)}
    var rosterAnchor by remember{mutableStateOf<EnrollmentRosterAnchor?>(null)}
    var restorePending by remember{mutableStateOf(initialBrowse!=null)}
    var rosterRestored by remember{mutableStateOf(initialBrowse?.day==null)}
    val scroll=rememberScrollState()
    val locale = if (LocalConfiguration.current.locales[0].language == "de") "de" else "ar"
    val guardedClose:()->Unit={interaction.request{if(student==null&&selectedClass.isNotBlank()){selectedClass="";classReceipt=false;editingClass=false;rosterAnchor=null;showOptions=false}else if(introducing){introducing=false}else close()}}
    BackHandler(onBack = guardedClose)
    val task=interaction.pending||(!interaction.denied&&(introducing||editingClass||rollover||interaction.transferOpen||interaction.drafts.isNotEmpty()||interaction.discardAction!=null))
    if(task)ActiveTask(preventBack=interaction.pending)
    val yearReady=years as? AsyncState.Ready<List<JSONObject>>
    val classReady=classes as? AsyncState.Ready<List<JSONObject>>
    val validYear=yearReady?.content?.any{it.getString("id")==selectedYear}==true
    val validClass=validYear&&classReady?.content?.any{it.getString("id")==selectedClass}==true
    LaunchedEffect(yearGeneration) {
        val retrying=yearRetrying
        if(retrying)interaction.changePending(true)
        try{
            val next=load({ yearGeneration++ }) { model.records("/school/years") }
            yearReadFailed=next is AsyncState.Error
            if(!(next is AsyncState.Error&&years is AsyncState.Ready))years=next
            if(next is AsyncState.Ready)yearConfirmedAt=Instant.now().toString()
            if(next is AsyncState.Ready&&!yearWasSelected&&selectedYear.isEmpty()&&!interaction.pending){
                next.content.filter{it.getString("state")=="active"}.singleOrNull()?.let { selectedYear=it.getString("id") }
            }
        }finally{yearRetrying=false;if(retrying)interaction.changePending(false)}
        if(years is AsyncState.Forbidden){interaction.denied=true;storeBrowse(null)}
        else if(retrying)interaction.restoreFocus=if(yearReadFailed)"year-retry" else "heading"
        val availableYears=(years as? AsyncState.Ready<List<JSONObject>>)?.content
        if(availableYears!=null&&selectedYear.isNotEmpty()&&availableYears.none{it.getString("id")==selectedYear}){
            selectedYear="";selectedClass="";rosterAnchor=null;rosterRestored=true
        }
    }
    LaunchedEffect(selectedYear, classGeneration) {
        if (selectedYear.isNotEmpty()) {
            val retrying=classRetrying
            if(retrying)interaction.changePending(true)
            try{
                val next=load({ classGeneration++ }) { model.enrollmentClasses(selectedYear) }
                classReadFailed=next is AsyncState.Error
                if(!(next is AsyncState.Error&&classes is AsyncState.Ready))classes=next
                if(next is AsyncState.Ready)classConfirmedAt=Instant.now().toString()
            }finally{classRetrying=false;if(retrying)interaction.changePending(false)}
            if(classes is AsyncState.Forbidden){interaction.denied=true;storeBrowse(null)}
            else if(retrying)interaction.restoreFocus=if(classReadFailed)"class-retry" else "class-heading"
            val availableClasses=(classes as? AsyncState.Ready<List<JSONObject>>)?.content
            if(availableClasses!=null&&selectedClass.isNotEmpty()&&availableClasses.none{it.getString("id")==selectedClass}){
                selectedClass="";rosterAnchor=null;rosterRestored=true
            }
        }
    }
    LaunchedEffect(sourceActor,student,selectedYear,classReady){
        // A student-profile entry owns the source class only while no manual
        // class/year choice or retained browse position has taken precedence.
        val requestedYear=selectedYear
        val confirmed=classReady?.content
        if(sourceActor==null||student==null||!manageEnrollment||yearWasSelected||classWasSelected||
            requestedYear.isEmpty()||confirmed==null||selectedClass.isNotEmpty()||interaction.pending)return@LaunchedEffect
        sourceClassReadFailed=false
        try{
            val pupil=decodeData(model.schoolRequest("/school/students/$student")){it as JSONObject}.data
            check(pupil.getString("id")==student)
            val current=pupil.optJSONObject("currentClass")
            if(model.session?.actor==sourceActor&&
                selectedYear==requestedYear&&!yearWasSelected&&!classWasSelected&&selectedClass.isEmpty()&&!interaction.pending){
                val id=current?.getString("id")
                if(id!=null&&confirmed.any{it.getString("id")==id&&it.getString("yearId")==requestedYear})selectedClass=id
            }
        }catch(error:CancellationException){throw error}
        catch(error:HttpFailure){if(model.session?.actor==sourceActor&&selectedYear==requestedYear&&!yearWasSelected&&!classWasSelected&&selectedClass.isEmpty()&&!interaction.deny(error))sourceClassReadFailed=true}
        catch(_:Exception){if(model.session?.actor==sourceActor&&selectedYear==requestedYear&&!yearWasSelected&&!classWasSelected&&selectedClass.isEmpty())sourceClassReadFailed=true}
    }
    LaunchedEffect(yearReady,classReady,selectedYear,selectedClass,rosterRestored,restorePending,interaction.denied){
        if(restorePending&&initialBrowse!=null&&!interaction.denied&&yearReady!=null&&
            (selectedYear.isEmpty()||classReady!=null)&&(selectedClass.isEmpty()||rosterRestored||!manageEnrollment)){
            withFrameNanos{}
            withTimeoutOrNull(1500){snapshotFlow{scroll.maxValue}.first{it!=Int.MAX_VALUE&&it>=initialBrowse.scroll}}
            scroll.scrollTo(initialBrowse.scroll.coerceIn(0,scroll.maxValue))
            interaction.restoreFocus=initialBrowse.focus?:"heading";restorePending=false
        }
    }
    LaunchedEffect(yearReady,classReady,selectedYear,selectedClass,rosterAnchor,interaction.focused,task,restorePending,interaction.denied){
        if(!task&&!restorePending&&!interaction.denied&&yearReady!=null&&(selectedYear.isEmpty()||classReady!=null)){
            snapshotFlow{scroll.value to interaction.listAnchors.toMap()}.collect{(offset,lists)->storeBrowse(EnrollmentBrowsePosition(
                selectedYear.takeIf{validYear}.orEmpty(),selectedClass.takeIf{validClass}.orEmpty(),rosterAnchor.takeIf{validClass},offset,interaction.focused,lists,manageClasses,manageEnrollment))}
        }else if(!restorePending||task||interaction.denied)storeBrowse(null)
    }
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    LaunchedEffect(interaction.restoreFocus,interaction.pending,windowFocused){
        val target=interaction.restoreFocus
        if(target!=null&&!interaction.pending&&windowFocused){
            withFrameNanos{};withFrameNanos{}
            val requester=withTimeoutOrNull(1000){snapshotFlow{interaction.focusTargets[target]}.first{it!=null}}?:interaction.focusTargets["heading"]
            if(!runCatching{requester?.requestFocus()==true}.getOrDefault(false))runCatching{interaction.focusTargets["heading"]?.requestFocus()};interaction.restoreFocus=null
        }
    }
    CompositionLocalProvider(LocalEnrollmentInteraction provides interaction){
    interaction.discardAction?.let{
        val safeFocus=remember{FocusRequester()}
        AlertDialog(onDismissRequest=interaction::cancelDiscard,title={Text(stringResource(R.string.publish_unsaved_changes))},
            confirmButton={SchoolButton(stringResource(R.string.publish_discard_changes),{interaction.confirmDiscard()},variant=SchoolButtonVariant.Destructive)},
            dismissButton={SchoolButton(stringResource(R.string.publish_keep_editing),interaction::cancelDiscard,modifier=Modifier.focusRequester(safeFocus))})
        LaunchedEffect(safeFocus){safeFocus.requestFocus()}
    }
    Column(
        Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(scroll).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        PolishDetailHeader(R.string.enrollments,guardedClose,backEnabled=!interaction.pending)
        if(interaction.denied){AsyncSurface<Unit>(AsyncState.Forbidden(close)){};return@Column}
        Text(fm("Schuljahr","السنة الدراسية"),EnrollmentFocus("heading").focusable().semantics{heading()},style=MaterialTheme.typography.titleMedium)
        if(rolloverReceipt)EnrollmentReceipt(R.string.rollover_confirm)
        if(yearReadFailed||years is AsyncState.Error){
            EnrollmentReadRetry("year-retry",yearRetrying){yearRetrying=true;yearGeneration++}
            yearConfirmedAt?.let{ConfirmedAt(it)}
        }
        if(years !is AsyncState.Error)AsyncSurface(years,SkeletonShape.List) { schoolYears ->
            val chosenYear=schoolYears.find{it.getString("id")==selectedYear}
            if(chosenYear!=null)Text(yearLabel(chosenYear,locale),style=MaterialTheme.typography.bodyMedium)else Text(fm("Kein aktives Schuljahr bestätigt","لم يتم تأكيد سنة دراسية نشطة"),style=MaterialTheme.typography.bodyMedium)
            SchoolButton(fm("Optionen","الخيارات"),modifier=EnrollmentFocus("year-options"),enabled=!interaction.pending,onClick={showOptions=!showOptions})
            if(showOptions||chosenYear==null)PolishGroup {
                EnrollmentRows(schoolYears,{it.getString("id")},focusPrefix="year:",listKey="years") { index, year ->
                    val id = year.getString("id")
                    if(index>0)HorizontalDivider(Modifier.padding(start=16.dp))
                    PolishRow(title=yearLabel(year,locale),selected=id==selectedYear,modifier=EnrollmentFocus("year:$id"),enabled=!interaction.pending) {
                        if(id!=selectedYear)interaction.request {
                            classes = AsyncState.InitialLoading();classReadFailed=false;classConfirmedAt=null;yearWasSelected=true;classWasSelected=true;sourceClassReadFailed=false;selectedYear = id;selectedClass = ""
                            introducing = false;editingClass=false;rollover = false;classReceipt=false;rolloverReceipt=false;rosterAnchor=null;restorePending=false;showOptions=false
                        }
                    }
                }
            }
            if(sourceClassReadFailed)Text(if(locale=="ar")"تعذّر تأكيد الفصل الحالي. اختر الفصل يدويًا." else "Die aktuelle Klasse konnte nicht bestätigt werden. Wählen Sie die Klasse manuell.",Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            val year = schoolYears.find { it.getString("id") == selectedYear }
            if(year!=null&&(classReadFailed||classes is AsyncState.Error)){
                EnrollmentReadRetry("class-retry",classRetrying){classRetrying=true;classGeneration++}
                classConfirmedAt?.let{ConfirmedAt(it)}
            }
            if (year != null&&classes !is AsyncState.Error) AsyncSurface(classes,SkeletonShape.List) { available ->
                val editable = year.getString("state") != "closed"&&!rolloverReceipt&&selectedYear!=confirmedClosedYear
                val current = available.find { it.getString("id") == selectedClass }
                if(current==null&&!introducing)Text(fm("Klassen","الفصول"),EnrollmentFocus("class-heading").focusable().semantics{heading()},style = MaterialTheme.typography.titleLarge)
                if(!editable)Text(stringResource(R.string.read_only),style=MaterialTheme.typography.bodyMedium)
                if(available.isEmpty()&&!introducing)Text(stringResource(R.string.empty))
                if(current==null&&!introducing||showOptions)PolishGroup {
                    EnrollmentRows(available,{it.getString("id")},focusPrefix="class:",listKey="classes:$selectedYear") { index, item ->
                        val id = item.getString("id")
                        if(index>0)HorizontalDivider(Modifier.padding(start=16.dp))
                        PolishRow(title=classLabel(item,locale),subtitle=if(manageEnrollment)classCountLabel(item,locale)else null,selected=if(showOptions)selectedClass==id else null,trailing={Icon(painterResource(R.drawable.ic_comms_back),null,Modifier.size(16.dp).rotate(180f))},modifier=EnrollmentFocus("class:$id"),enabled=!interaction.pending&&!classReadFailed) {
                            if(selectedClass!=id||introducing)interaction.request {
                                classWasSelected=true;sourceClassReadFailed=false;selectedClass = id;introducing = false;editingClass=false;rollover=false;classReceipt=false;rosterAnchor=null;restorePending=false;showOptions=false
                            }
                        }
                    }
                }
                if (manageClasses && editable && current==null&&!introducing) SchoolButton(fm("+ Klasse","+ فصل"),variant=SchoolButtonVariant.Primary,onClick = { if(!introducing)interaction.request {classWasSelected=true;sourceClassReadFailed=false;introducing = true;selectedClass = "";editingClass=false;rollover=false;classReceipt=false;rosterAnchor=null;restorePending=false} }, modifier = EnrollmentFocus("new-class").fillMaxWidth().heightIn(min = 48.dp),enabled=!interaction.pending)
                if(current!=null){
                    Text(isolate(current.getString(if(locale=="de")"nameDe" else "nameAr")),EnrollmentFocus("class-heading").focusable().semantics{heading()},style=MaterialTheme.typography.titleLarge)
                    if(manageEnrollment)Text(classCountLabel(current,locale),style=MaterialTheme.typography.bodyMedium)
                    if(openTimetable!=null)SchoolButton(fm("Wochenplan der Klasse öffnen","افتح جدول الفصل"),enabled=!interaction.pending,onClick={interaction.request{openTimetable(selectedYear,current.getString("id"),current.optString("rosterDate").takeIf{dateOk(it)})}})
                    if(openClassMonitor!=null)SchoolButton(fm("Unterricht & Leistungen","التدريس والنتائج"),enabled=!interaction.pending,onClick={interaction.request{openClassMonitor(selectedYear,current.getString("id"))}})
                }
                if(manageClasses&&editable&&current!=null){
                    val disclosureState=stringResource(if(editingClass)R.string.school_section_expanded else R.string.school_section_collapsed)
                    TextButton(onClick={interaction.request {interaction.closeTransfer?.invoke();editingClass=!editingClass;rollover=false;classReceipt=false;interaction.restoreFocus=if(editingClass)"field:${R.string.school_name_ar}" else "edit-class"}},
                        modifier=EnrollmentFocus("edit-class").fillMaxWidth().heightIn(min=56.dp).semantics{stateDescription=disclosureState},enabled=!interaction.pending){
                        Text(if(editingClass)stringResource(R.string.close) else stringResource(R.string.enrollment_edit_class))
                    }
                }
                if (manageClasses && editable && (introducing || editingClass)) key(selectedClass) {
                    LaunchedEffect(introducing){if(introducing)interaction.restoreFocus="field:${R.string.class_code}"}
                    ClassForm(current, selectedYear) { input ->
                        val saved = model.schoolCommand(requests,
                            current?.let { "/school/classes/${it.getString("id")}" } ?: "/school/classes",
                            if (current == null) "POST" else "PATCH", input)
                        val id = saved.getString("id")
                        classes = AsyncState.Ready(listOf(saved) + available.filter { it.getString("id") != id });classConfirmedAt=Instant.now().toString();classGeneration++
                        selectedClass = id
                        introducing = false
                        editingClass = false
                        classReceipt=true;interaction.restoreFocus="class:$id"
                    }
                    if(introducing)SchoolButton(stringResource(R.string.close),{interaction.request{introducing=false;interaction.restoreFocus="new-class"}},enabled=!interaction.pending)
                }
                if(classReceipt)EnrollmentReceipt()
                if(manageTeachers&&current!=null){
                    NativeClassTeacherSummary(model,current,locale)
                    if(openAssignments!=null)SchoolButton(fm("Klasseneinsätze","تكليفات الفصل"),enabled=!interaction.pending,onClick={interaction.request{openAssignments(selectedYear,current.getString("id"))}})
                }
                if (manageEnrollment && current != null) key(selectedClass) {
                    HorizontalDivider()
                    ClassRoster(model, requests, current, available, locale, editable,student,
                        restore=initialBrowse?.day.takeIf{restorePending&&initialBrowse?.classId==selectedClass},
                        returning=restorePending&&initialBrowse?.classId==selectedClass,
                        onRestoreSettled={rosterRestored=true},onBrowse={rosterAnchor=it},onTransferOpen={introducing=false;editingClass=false;rollover=false},openPupil=openPupil,onEnrollmentChanged={classGeneration++})
                }
                if (manageEnrollment && (editable||rollover) && (showOptions||rollover)) TextButton(onClick = { interaction.request {interaction.closeTransfer?.invoke();rollover = !rollover;introducing=false;editingClass=false;interaction.restoreFocus=if(rollover)"rollover-heading" else "rollover"} },modifier=EnrollmentFocus("rollover").fillMaxWidth().heightIn(min = 48.dp),enabled=!interaction.pending) {
                    Text(stringResource(if(rollover)R.string.close else R.string.year_rollover))
                }
                if (manageEnrollment && rollover) key(selectedYear) {
                    RolloverEditor(model, requests, year, schoolYears, available, locale, manageClasses,editable) { rolloverReceipt=true;confirmedClosedYear=selectedYear;yearRetrying=true;classRetrying=true;yearGeneration++;classGeneration++ }
                }
            }
        }
    }
    }
}

@Composable
private fun EnrollmentField(label:Int,value:String,editable:Boolean=true,error:Int?=null,focusId:String?=null,ltr:Boolean=false,keyboardType:KeyboardType=KeyboardType.Text,imeAction:ImeAction=ImeAction.Next,search:Boolean=false,edit:(String)->Unit) {
    val interaction=LocalEnrollmentInteraction.current
    val focus=EnrollmentFocus(focusId?:"field:$label")
    val clearLabel=stringResource(R.string.clear_filter)
    OutlinedTextField(value,edit,focus.fillMaxWidth().heightIn(min=56.dp),
        label={Text(stringResource(label))},shape=SchoolInputShape(),colors=SchoolInputColors(),
        textStyle=if(ltr)MaterialTheme.typography.bodyLarge.copy(textDirection=TextDirection.Ltr) else MaterialTheme.typography.bodyLarge,
        singleLine=true,readOnly=!editable,enabled=!interaction.pending,isError=error!=null,
        supportingText=error?.let{resource->{Text(stringResource(resource))}},keyboardOptions=KeyboardOptions(keyboardType=keyboardType,imeAction=imeAction),
        leadingIcon=if(search)({Icon(painterResource(R.drawable.ic_comms_search),contentDescription=null)}) else null,
        trailingIcon=if(search&&value.isNotEmpty())({SchoolIconButton(onClick={edit("");interaction.restoreFocus=focusId?:"field:$label"},enabled=!interaction.pending,
            modifier=Modifier.semantics{contentDescription=clearLabel}){Text("×",Modifier.clearAndSetSemantics{})}}) else null)
}

@Composable
private fun ClassForm(current: JSONObject?, year: String, save: suspend (JSONObject) -> Unit) {
    var code by remember { mutableStateOf(current?.optString("code").orEmpty()) }
    var ar by remember { mutableStateOf(current?.optString("nameAr").orEmpty()) }
    var de by remember { mutableStateOf(current?.optString("nameDe").orEmpty()) }
    var capacity by remember { mutableStateOf(if (current == null || current.isNull("capacity")) "" else current.getInt("capacity").toString()) }
    val initial=listOf(current?.optString("code").orEmpty(),current?.optString("nameAr").orEmpty(),current?.optString("nameDe").orEmpty(),if(current==null||current.isNull("capacity"))"" else current.getInt("capacity").toString())
    val interaction=LocalEnrollmentInteraction.current
    var serverField by remember{mutableStateOf<String?>(null)}
    val draft=listOf(code,ar,de,capacity)
    EnrollmentDraft(draft!=initial){code=initial[0];ar=initial[1];de=initial[2];capacity=initial[3];serverField=null}
    fun fieldFailure(error:HttpFailure):Boolean{
        val fields=if(current==null)listOf("code" to R.string.class_code,"nameAr" to R.string.school_name_ar,"nameDe" to R.string.school_name_de,"capacity" to R.string.class_cap)
            else listOf("nameAr" to R.string.school_name_ar,"nameDe" to R.string.school_name_de,"capacity" to R.string.class_cap)
        val invalid=fields.firstOrNull{it.first in error.fields}?:return false
        serverField=invalid.first;interaction.restoreFocus="field:${invalid.second}";return true
    }
    val codeOk=code.matches(Regex("[A-Z0-9][A-Z0-9_-]{0,23}"))
    val capOk=capacity.isBlank()||capacity.toIntOrNull() in 1..1000
    PolishGroup { Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(16.dp)) {
    EnrollmentField(R.string.class_code, code, editable = current == null,error=R.string.enrollment_invalid_code.takeIf{(code.isNotBlank()&&!codeOk)||serverField=="code"},ltr=true) { code = it.uppercase();if(serverField=="code")serverField=null }
    EnrollmentField(R.string.school_name_ar, ar,error=R.string.enrollment_invalid_name.takeIf{(ar.isNotEmpty()&&ar.isBlank())||ar.trim().length>120||serverField=="nameAr"}) { ar = it;if(serverField=="nameAr")serverField=null }
    EnrollmentField(R.string.school_name_de, de,error=R.string.enrollment_invalid_name.takeIf{(de.isNotEmpty()&&de.isBlank())||de.trim().length>120||serverField=="nameDe"}) { de = it;if(serverField=="nameDe")serverField=null }
    EnrollmentField(R.string.class_cap, capacity,error=R.string.enrollment_invalid_capacity.takeIf{!capOk||serverField=="capacity"},ltr=true,keyboardType=KeyboardType.Number,imeAction=ImeAction.Done) { capacity = it.filter(Char::isDigit).take(4);if(serverField=="capacity")serverField=null }
    EnrollmentSubmit(enabled = codeOk && ar.isNotBlank() && de.isNotBlank() && capOk,success=null,receiptResetKey=draft,modifier=EnrollmentFocus("class-save"),write=true,onFieldFailure=::fieldFailure) {
        val input = JSONObject().put("nameAr", ar.trim()).put("nameDe", de.trim())
            .put("capacity", capacity.toIntOrNull() ?: JSONObject.NULL)
        if (current == null) input.put("code", code).put("yearId", year)
        else input.put("revision", current.getInt("revision"))
        save(input)
    }
    } }
}

@Composable
private fun ClassRoster(model: IdentityViewModel, requests: SchoolCommandAttempts, current: JSONObject,
    classes: List<JSONObject>, locale: String, editable: Boolean, student:String?,
    restore:EnrollmentRosterAnchor?,returning:Boolean,onRestoreSettled:()->Unit,onBrowse:(EnrollmentRosterAnchor?)->Unit,onTransferOpen:()->Unit,openPupil:((String)->Unit)?,onEnrollmentChanged:()->Unit,
) {
    val interaction=LocalEnrollmentInteraction.current
    val id = current.getString("id")
    var date by remember { mutableStateOf(restore?.day?:current.optString("rosterDate").takeIf(::dateOk).orEmpty()) }
    var placementOpen by remember {mutableStateOf(student!=null||restore?.search!=null)}
    var opened by remember { mutableStateOf("") }
    var rows by remember { mutableStateOf<JSONObject?>(null) }
    var cursor by remember { mutableStateOf<String?>(null) }
    var query by remember { mutableStateOf(restore?.search.orEmpty()) }
    var students by remember { mutableStateOf(emptyList<JSONObject>()) }
    var selected by remember { mutableStateOf(emptySet<String>()) }
    var entry by remember { mutableStateOf<Pair<JSONObject, String>?>(null) }
    var history by remember { mutableStateOf(emptyList<JSONObject>()) }
    var from by remember { mutableStateOf("") }
    var pupil by remember(student) { mutableStateOf<AsyncState<JSONObject>?>(null) }
    var pupilRetry by remember(student){mutableStateOf(0)}
    var refreshDay by remember{mutableStateOf<String?>(null)}
    var pages by remember{mutableStateOf(0)}
    var historyStudent by remember{mutableStateOf<String?>(null)}
    var searchCommitted by remember{mutableStateOf<String?>(null)}
    var transferReceipt by remember{mutableStateOf<Int?>(null)}
    var placementReceipt by remember{mutableStateOf(false)}
    var placementBaseline by remember{mutableStateOf("")}
    var placementError by remember{mutableStateOf<String?>(null)}
    var restoreFailure by remember{mutableStateOf<EnrollmentRosterAnchor?>(null)}
    var pupilRetrying by remember{mutableStateOf(false)}
    val skipInitialPupil=remember{returning}
    SideEffect{interaction.transferOpen=entry!=null}
    DisposableEffect(interaction,id){interaction.closeTransfer={entry=null};onDispose{interaction.closeTransfer=null;interaction.transferOpen=false}}
    EnrollmentDraft(selected.isNotEmpty()||from!=placementBaseline) { selected=emptySet();from=placementBaseline;placementReceipt=false;placementError=null }
    LaunchedEffect(student,editable,pupilRetry) {
        if (student != null && editable && (!skipInitialPupil||restore?.search==null)) {
            val retrying=pupilRetrying
            if(pupil==null)pupil=AsyncState.InitialLoading()
            interaction.changePending(true)
            try{pupil = load({pupilRetry++}) { decodeData(model.schoolRequest("/school/students/$student")) { it as JSONObject }.data }}finally{interaction.changePending(false);pupilRetrying=false}
            if(pupil is AsyncState.Forbidden)interaction.denied=true
            else if(retrying)interaction.restoreFocus=if(pupil is AsyncState.Error)"pupil-retry" else "placement-heading"
            val data = (pupil as? AsyncState.Ready<JSONObject>)?.content
            if (data != null && data.getString("state") == "active") {
                students = listOf(data)
                // A profile entered for transfer already has a current class. Do not
                // silently create an unrelated unsaved placement selection before the
                // operator opens the transfer. Only a verified unplaced pupil is preselected.
                if(!skipInitialPupil&&data.has("currentClass")&&data.isNull("currentClass"))selected = setOf(student)
            }
        }
    }

    suspend fun read(day: String, after: String? = null) {
        val page = decodeData(model.schoolRequest("/school/classes/$id/roster?date=$day" +
            (after?.let { "&cursor=$it" } ?: ""))) { it as JSONObject }
        check(page.data.getJSONObject("schoolClass").getString("id")==id&&page.data.getJSONObject("schoolClass").getString("yearId")==current.getString("yearId")&&page.data.getString("date")==day)
        val prior = if (after == null) emptyList() else rows?.optJSONArray("rows")?.objects().orEmpty()
        val received = page.data.getJSONArray("rows").objects()
        check(received.all{it.getJSONObject("enrollment").getString("classId")==id&&it.getJSONObject("enrollment").getString("yearId")==current.getString("yearId")})
        rows = page.data.put("rows", JSONArray(prior + received))
        cursor = page.nextCursor
        if(after==null){pages=1;history=emptyList();historyStudent=null}else pages++
        opened = day
    }
    suspend fun refreshAfterWrite(day: String){
        try { read(day);refreshDay=null }
        catch (error: CancellationException) { throw error }
        catch(error:HttpFailure){if(!interaction.deny(error))refreshDay = day}
        catch(_:Exception){refreshDay = day}
    }
    suspend fun search(value:String){
        students=model.records("/school/students?query=${Uri.encode(value.trim())}&limit=100").filter{it.getString("state")=="active"}
        searchCommitted=value.trim()
    }
    suspend fun restoreContext(anchor:EnrollmentRosterAnchor){
        val restoredDay=anchor.day
        if(dateOk(restoredDay)){
            read(restoredDay)
            repeat((anchor.pages-1).coerceAtLeast(0)){cursor?.let{read(restoredDay,it)}}
            val previousHistory=anchor.historyStudent
            if(previousHistory!=null&&rows?.getJSONArray("rows")?.objects()?.any{it.getJSONObject("enrollment").getString("studentId")==previousHistory}==true){
                history=model.records("/school/students/$previousHistory/enrollments");historyStudent=previousHistory
            }
        }
        if(editable)anchor.search?.let{search(it)}
        restoreFailure=null
    }
    LaunchedEffect(Unit){
        if(restore!=null){
            interaction.changePending(true)
            try{restoreContext(restore)}catch(error:CancellationException){throw error}
            catch(error:HttpFailure){if(!interaction.deny(error))restoreFailure=restore}
            catch(_:Exception){restoreFailure=restore}
            finally{interaction.changePending(false)}
        }else if(dateOk(date)){
            interaction.changePending(true)
            try{read(date)}catch(e:CancellationException){throw e}catch(e:HttpFailure){if(!interaction.deny(e))refreshDay=date}catch(_:Exception){refreshDay=date}finally{interaction.changePending(false)}
        }
        onRestoreSettled()
    }
    LaunchedEffect(opened,pages,historyStudent,searchCommitted,restoreFailure){onBrowse(restoreFailure?:if(opened.isNotBlank()||searchCommitted!=null)EnrollmentRosterAnchor(opened,pages,historyStudent,searchCommitted) else null)}

    val displayLocale=Locale.forLanguageTag(locale)
    Text(stringResource(R.string.class_roster),EnrollmentFocus("roster-heading").focusable().semantics{heading()},style = MaterialTheme.typography.titleLarge)
    if(editable&&!placementOpen&&entry==null)SchoolButton(fm("+ Schüler","+ طالب"),variant=SchoolButtonVariant.Primary,enabled=!interaction.pending,onClick={placementOpen=true})
    EnrollmentField(R.string.school_day, date,error=R.string.enrollment_invalid_date.takeIf{date.isNotEmpty()&&!dateOk(date)},ltr=true) { date = it }
    EnrollmentSubmit(dateOk(date), R.string.open_roster,success=null,variant=SchoolButtonVariant.Secondary,modifier=EnrollmentFocus("roster-open"),receiptResetKey=date) { read(date);refreshDay=null }
    transferReceipt?.let{EnrollmentReceipt(it)}
    restoreFailure?.let{anchor->
        Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
        EnrollmentSubmit(true,R.string.retry,success=null,variant=SchoolButtonVariant.Secondary,modifier=EnrollmentFocus("restore-retry")){restoreContext(anchor);interaction.restoreFocus="roster-open"}
    }
    refreshDay?.let { day ->
        Text(stringResource(R.string.enrollment_roster_refresh_failed),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.error)
        EnrollmentSubmit(true,R.string.retry,success=null,variant=SchoolButtonVariant.Secondary,modifier=EnrollmentFocus("roster-retry")){read(day); refreshDay = null;interaction.restoreFocus="roster-open"}
    }

    rows?.let { roster ->
        val dateLabel=isolate(formatSchoolDate(opened,displayLocale))
        Text(if (roster.getBoolean("teachingDay")) dateLabel else "$dateLabel · ${stringResource(R.string.school_cancelled)}")
        val pupils = roster.getJSONArray("rows").objects()
        if (pupils.isEmpty()) Text(stringResource(R.string.empty))
        PolishGroup {
            EnrollmentRows(pupils,{it.getJSONObject("enrollment").getString("id")},focusPrefix="roster:",listKey="roster:$id:$opened") { index, row ->
                val enrollment = row.getJSONObject("enrollment")
                val enrollmentId=enrollment.getString("id")
                    if(index>0)HorizontalDivider(Modifier.padding(start=16.dp))
                    Column(Modifier.fillMaxWidth().heightIn(min=72.dp).padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)) {
                        Column(verticalArrangement=Arrangement.spacedBy(4.dp)) {
                            if(openPupil!=null)PolishRow(title=isolate(row.getString("displayName")),trailing={Icon(painterResource(R.drawable.ic_comms_back),null,Modifier.size(16.dp).rotate(180f))},enabled=!interaction.pending,onClick={interaction.request{openPupil(enrollment.getString("studentId"))}})else Text(isolate(row.getString("displayName")),style=MaterialTheme.typography.titleMedium)
                            Text("\u2066${row.studentReference()}\u2069",style=MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings="tnum"))
                        }
                        EnrollmentSubmit(true, R.string.enrollment_history,success=null,variant=SchoolButtonVariant.Secondary,modifier=EnrollmentFocus("history:$enrollmentId")) {
                            history = model.records("/school/students/${enrollment.getString("studentId")}/enrollments")
                            historyStudent=enrollment.getString("studentId")
                        }
                        if (editable) {
                            SchoolButton(stringResource(R.string.transfer_student),onClick={ interaction.request { entry = enrollment to "transfer";onTransferOpen();transferReceipt=null } },modifier=EnrollmentFocus("transfer:$enrollmentId"),enabled=!interaction.pending)
                            SchoolButton(stringResource(R.string.withdraw_student),variant=SchoolButtonVariant.Destructive,onClick={ interaction.request { entry = enrollment to "withdraw";onTransferOpen();transferReceipt=null } },modifier=EnrollmentFocus("withdraw:$enrollmentId"),enabled=!interaction.pending)
                        }
                    }
            }
        }
        cursor?.let { after -> EnrollmentSubmit(true, R.string.staff_more,success=null,variant=SchoolButtonVariant.Secondary,modifier=EnrollmentFocus("roster-more")) { read(opened, after);if(cursor==null)interaction.restoreFocus="roster-heading" } }
    }
    if(historyStudent!=null){
        val historyName=rows?.optJSONArray("rows")?.objects()?.firstOrNull{it.getJSONObject("enrollment").getString("studentId")==historyStudent}?.optString("displayName")
        Text(stringResource(R.string.enrollment_history),style=MaterialTheme.typography.titleLarge)
        historyName?.let{Text(isolate(it),style=MaterialTheme.typography.titleMedium)}
        if(history.isEmpty())Text(stringResource(R.string.empty))
        EnrollmentRows(history,{it.getString("id")},listKey="history:$historyStudent"){_,row->
            val start=isolate(formatSchoolDate(row.getString("effectiveFrom"),displayLocale))
            val end=row.optString("effectiveUntil").takeIf{dateOk(it)}?.let{isolate(formatSchoolDate(it,displayLocale))}?:"—"
            Text("$start – $end · ${isolate(row.optString("endingReason").takeUnless { it == "null" }.orEmpty())}",Modifier.padding(8.dp),style=MaterialTheme.typography.bodyMedium)
        }
    }
    entry?.let { (record, operation) -> key(record.getString("id"), operation) {
        val origin="$operation:${record.getString("id")}"
        TransferForm(model,record,classes.filter { it.getString("id") != id }, locale, operation == "transfer",
            studentName=rows?.optJSONArray("rows")?.objects()?.firstOrNull{it.getJSONObject("enrollment").optString("id")==record.optString("id")}?.optString("displayName").orEmpty(),
            sourceClass=classLabel(current,locale),
            close = { interaction.request { entry = null;interaction.restoreFocus=origin } }) { payload ->
            payload.put("revision", record.getInt("revision"))
            model.schoolCommand(requests, "/school/enrollments/${record.getString("id")}/$operation", "POST", payload)
            transferReceipt = if(operation=="transfer")R.string.transfer_student else R.string.withdraw_student
            if (opened.isNotEmpty()) refreshAfterWrite(opened)
            onEnrollmentChanged();entry = null;interaction.restoreFocus=origin
        }
    } }
    // Transfer/withdraw owns its effective-date editor. Restore placement only after it closes.
    if (editable && entry == null && placementOpen) {
        Text(stringResource(R.string.place_students),EnrollmentFocus("placement-heading").focusable().semantics{heading()},style = MaterialTheme.typography.titleLarge)
        SchoolButton(stringResource(R.string.close),enabled=!interaction.pending,onClick={interaction.request{placementOpen=false}})
        if(pupil is AsyncState.Error)EnrollmentReadRetry("pupil-retry",pupilRetrying){pupilRetrying=true;pupilRetry++}
        else pupil?.let{AsyncSurface(it,SkeletonShape.Detail){} }
        EnrollmentField(R.string.family_query, query,search=true,imeAction=ImeAction.Search) { query = it }
        EnrollmentSubmit(true, R.string.search_family,success=null,variant=SchoolButtonVariant.Secondary,modifier=EnrollmentFocus("placement-search"),receiptResetKey=query) {
            search(query)
        }
        if(students.isEmpty()&&searchCommitted!=null)Text(stringResource(if(searchCommitted.isNullOrEmpty())R.string.empty else R.string.filtered_empty))
        if(placementError=="studentIds")Text(stringResource(R.string.enrollment_invalid_students),EnrollmentFocus("placement-students").focusable().semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
        EnrollmentRows(students,{it.getString("id")},focusPrefix="pupil:",listKey="pupils:$id") { _,pupil ->
            val child = pupil.getString("id")
            FilterChip(child in selected, onClick = { selected = if (child in selected) selected - child else selected + child;placementReceipt=false;if(placementError=="studentIds")placementError=null },
                enabled=!interaction.pending,modifier=EnrollmentFocus("pupil:$child").fillMaxWidth().heightIn(min=48.dp),label = { Text(isolate(pupil.getString("displayName"))) })
        }
        EnrollmentField(R.string.enrollment_from, from,error=when{placementError=="from"->R.string.enrollment_invalid_date_scope;from.isNotEmpty()&&!dateOk(from)->R.string.enrollment_invalid_date;else->null},ltr=true,focusId="placement-date",imeAction=ImeAction.Done) { from = it;placementReceipt=false;if(placementError=="from")placementError=null }
        EnrollmentSubmit(selected.size in 1..100 && dateOk(from), R.string.place_students,success=null,write=true,modifier=EnrollmentFocus("placement-save"),receiptResetKey=listOf(selected,from),onFieldFailure={error->
            when{error.fields.keys.any{it=="studentIds"||it.startsWith("studentIds.")}->{placementError="studentIds";interaction.restoreFocus="placement-students";true}
                "from" in error.fields->{placementError="from";interaction.restoreFocus="placement-date";true};else->false}
        }) {
            model.schoolCommand(requests, "/school/classes/$id/enrollments", "POST",
                JSONObject().put("studentIds", JSONArray(selected.toList())).put("from", from)
                    .put("revision", current.getInt("revision")))
            selected = emptySet()
            placementBaseline=from;placementError=null
            placementReceipt = true
            if (opened.isNotEmpty()) refreshAfterWrite(opened)
            onEnrollmentChanged();placementOpen=false
        }
    }
    if(placementReceipt)EnrollmentReceipt(R.string.place_students)
}

@Composable
private fun TransferForm(model:IdentityViewModel,source:JSONObject,classes: List<JSONObject>, locale: String, transfer: Boolean, studentName:String, sourceClass:String,
    close: () -> Unit, submit: suspend (JSONObject) -> Unit,
) {
    var date by remember { mutableStateOf("") }
    var reason by remember { mutableStateOf("") }
    var to by remember { mutableStateOf("") }
    val interaction=LocalEnrollmentInteraction.current
    var serverField by remember{mutableStateOf<String?>(null)}
    EnrollmentDraft(date.isNotEmpty()||reason.isNotEmpty()||to.isNotEmpty()){date="";reason="";to="";serverField=null}
    LaunchedEffect(Unit){interaction.restoreFocus="transfer-date"}
    PolishGroup { Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(16.dp)) {
    Text(stringResource(if (transfer) R.string.transfer_student else R.string.withdraw_student),style=MaterialTheme.typography.titleLarge)
    Text(isolate(studentName)+" · "+isolate(sourceClass),style=MaterialTheme.typography.titleMedium)
    EnrollmentField(R.string.enrollment_from, date,error=when{serverField=="effectiveDate"->R.string.enrollment_invalid_date_scope;date.isNotEmpty()&&!dateOk(date)->R.string.enrollment_invalid_date;else->null},focusId="transfer-date",ltr=true) { date = it;if(serverField=="effectiveDate")serverField=null }
    EnrollmentField(R.string.link_reason, reason,error=R.string.enrollment_invalid_reason.takeIf{(reason.isNotEmpty()&&reason.trim().length !in 1..400)||serverField=="reason"},imeAction=ImeAction.Done) { reason = it;if(serverField=="reason")serverField=null }
    if(transfer&&serverField=="toClassId")Text(stringResource(R.string.enrollment_invalid_target),EnrollmentFocus("transfer-target").focusable().semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
    if (transfer) EnrollmentRows(classes,{it.getString("id")},focusPrefix="transfer-class:") { _,item ->
        val id = item.getString("id")
        PolishRow(title=classLabel(item,locale)+(if(!item.isNull("capacity"))" · "+(if(locale=="ar")"السعة" else "Kapazität")+": "+isolate(item.optInt("capacity").toString()) else ""),selected=to == id,modifier=EnrollmentFocus("transfer-class:$id"),enabled=!interaction.pending){if(!interaction.pending){to = id;if(serverField=="toClassId")serverField=null}}
    }
    if(transfer&&dateOk(date)&&date>=source.getString("effectiveFrom")&&date<source.getString("effectiveUntil"))
        classes.firstOrNull{it.optString("id")==to}?.let{TransferSeatStatus(model,it,date,locale)}
    if(transfer&&dateOk(date)&&reason.trim().isNotEmpty())classes.firstOrNull{it.optString("id")==to}?.let{destination->
        Text((if(locale=="ar")"راجع النقل قبل الحفظ: " else "Wechsel vor dem Speichern prüfen: ")+isolate(sourceClass)+" → "+isolate(classLabel(destination,locale))+" · "+isolate(date),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium)
    }
    EnrollmentSubmit(dateOk(date) && reason.trim().length in 1..400 && (!transfer || classes.any{it.optString("id")==to}),success=null,write=true,variant=if(transfer)SchoolButtonVariant.Primary else SchoolButtonVariant.Destructive,receiptResetKey=listOf(date,reason,to),modifier=EnrollmentFocus("transfer-save"),onFieldFailure={error->
        val field=listOf("effectiveDate" to "transfer-date","reason" to "field:${R.string.link_reason}","toClassId" to "transfer-target").firstOrNull{it.first in error.fields&&(it.first!="toClassId"||transfer)}
        if(field==null)false else{serverField=field.first;interaction.restoreFocus=field.second;true}
    }) {
        val payload = JSONObject().put("effectiveDate", date).put("reason", reason.trim())
        if (transfer) payload.put("toClassId", to)
        submit(payload)
    }
    SchoolButton(stringResource(R.string.close),close,modifier=EnrollmentFocus("transfer-close"),enabled=!interaction.pending)
    } }
}

@Composable
private fun TransferSeatStatus(model:IdentityViewModel,target:JSONObject,date:String,locale:String){
    val actor=model.session?.actor?:return
    if(actor.persona!=de.madrasty.app.ui.Persona.Admin)return
    val classId=target.getString("id")
    val yearId=target.getString("yearId")
    var retry by remember(actor,classId,yearId,date){mutableStateOf(0)}
    var seats by remember(actor,classId,yearId,date,retry){mutableStateOf<TransferDateSeats?>(null)}
    var failed by remember(actor,classId,yearId,date,retry){mutableStateOf(false)}
    LaunchedEffect(actor,classId,yearId,date,retry){
        try{
            val result=countTransferDateSeats(classId,yearId,date){cursor->
                check(model.session?.actor==actor)
                val route="/school/classes/$classId/roster?date=${Uri.encode(date)}&limit=$transferSeatPageLimit"+(cursor?.let{"&cursor=${Uri.encode(it)}"}?:"")
                decodeData(model.schoolRequest(route)){it as JSONObject}
            }
            if(model.session?.actor==actor)seats=result
        }catch(error:CancellationException){throw error}
        catch(_:Exception){if(model.session?.actor==actor)failed=true}
    }
    val ar=locale=="ar"
    val result=seats
    Text(when{
        failed->if(ar)"تعذّر تأكيد عدد المقاعد." else "Platzanzahl nicht bestätigt."
        result==null->if(ar)"جارٍ التحقق من المقاعد…" else "Plätze werden geprüft…"
        result.capacity==null->if(ar)"لا يوجد حد سعة محدد للفصل." else "Für diese Klasse ist keine Kapazität festgelegt."
        else->(if(ar)"المقاعد المتاحة في " else "Freie Plätze am ")+isolate(date)+": "+isolate(result.available.toString())+
            (if(ar)" من " else " von ")+isolate(result.capacity.toString())+"."
    },Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    if(failed)SchoolButton(stringResource(R.string.retry),onClick={retry++})
    if(result!=null)Text(if(ar)"هذه قراءة للتاريخ المحدد فقط. يُتحقق من السعة طوال فترة النقل عند الحفظ." else
        "Diese Angabe gilt nur für das gewählte Datum. Beim Speichern wird die Kapazität für den gesamten Zeitraum geprüft.",style=MaterialTheme.typography.bodySmall)
}

@Composable
private fun RolloverEditor(model: IdentityViewModel, requests: SchoolCommandAttempts, source: JSONObject, years: List<JSONObject>,
    classes: List<JSONObject>, locale: String, confirmable: Boolean, editable:Boolean, confirmed: () -> Unit,
) {
    var target by remember { mutableStateOf("") }
    var targets by remember { mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading()) }
    var retry by remember { mutableStateOf(0) }
    var targetRetrying by remember{mutableStateOf(false)}
    var rolloverError by remember{mutableStateOf<String?>(null)}
    var mapping by remember { mutableStateOf(emptyMap<String, String>()) }
    var overrides by remember { mutableStateOf(emptyMap<String, Pair<String, String?>>()) }
    var preview by remember { mutableStateOf<JSONObject?>(null) }
    var dirty by remember { mutableStateOf(true) }
    val sourceId = source.getString("id")
    val interaction=LocalEnrollmentInteraction.current
    EnrollmentDraft(editable&&target.isNotEmpty()&&preview?.optBoolean("confirmed")!=true){target="";targets=AsyncState.InitialLoading();mapping=emptyMap();overrides=emptyMap();preview=null;dirty=true;rolloverError=null}

    LaunchedEffect(target, retry) {
        if (target.isNotEmpty()) {
            val retrying=targetRetrying
            interaction.changePending(true)
            try{targets = load({ retry++ }) { model.records("/school/classes?yearId=$target&limit=100") }}finally{targetRetrying=false;interaction.changePending(false)}
            if(targets is AsyncState.Forbidden)interaction.denied=true
            else if(retrying)interaction.restoreFocus=if(targets is AsyncState.Error)"target-retry" else "rollover-heading"
        }
    }
    Text(stringResource(R.string.rollover_target),EnrollmentFocus("rollover-heading").focusable().semantics{heading()},style = MaterialTheme.typography.titleLarge)
    val eligibleYears=years.filter { it.getString("startsOn") >= source.getString("endsExclusive") && it.getString("state") != "closed" }
    if(eligibleYears.isEmpty())Text(stringResource(R.string.empty))
    PolishGroup { EnrollmentRows(eligibleYears,{it.getString("id")},focusPrefix="rollover-year:") { _,year ->
        val id = year.getString("id")
        PolishRow(title=yearLabel(year,locale),selected=target == id,modifier=EnrollmentFocus("rollover-year:$id"),enabled=editable&&!interaction.pending){
            if(target!=id)interaction.request {
                target = id; targets = AsyncState.InitialLoading(); mapping = emptyMap(); overrides = emptyMap(); preview = null; dirty = true;rolloverError=null
            }
        }
    } }
    if(target.isNotEmpty()&&targets is AsyncState.Error)EnrollmentReadRetry("target-retry",targetRetrying){targetRetrying=true;retry++}
    else if (target.isNotEmpty()) AsyncSurface(targets,SkeletonShape.List) { options ->
        if(options.isEmpty())Text(stringResource(R.string.empty))
        EnrollmentRows(classes,{it.getString("id")}) { _,item ->
            val origin = item.getString("id")
            PolishGroup { Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
            Text(classLabel(item, locale),style=MaterialTheme.typography.titleMedium)
            EnrollmentRows(options,{it.getString("id")}) { _,option ->
                val id = option.getString("id")
                PolishRow(title=classLabel(option,locale),selected=mapping[origin] == id,modifier=EnrollmentFocus("rollover-map:$origin:$id"),enabled=editable&&!interaction.pending){
                    if(editable&&!interaction.pending){if(preview?.optBoolean("confirmed")==true)preview=null;mapping = mapping + (origin to id); dirty = true;rolloverError=null}
                }
            }
            } }
        }
        if(rolloverError!=null)Text(stringResource(R.string.enrollment_invalid_rollover),EnrollmentFocus("rollover-error").focusable().semantics{liveRegion=LiveRegionMode.Polite},color=MaterialTheme.colorScheme.error)
        EnrollmentSubmit(editable&&overrides.values.none { (mode, id) -> mode in listOf("repeat", "target") && id == null }, R.string.rollover_preview,success=null,variant=SchoolButtonVariant.Secondary,modifier=EnrollmentFocus("rollover-preview"),receiptResetKey=listOf(target,mapping,overrides),onFieldFailure={error->
            val field=error.fields.keys.firstOrNull{it=="targetYearId"||it=="classMap"||it.startsWith("classMap.")||it=="exceptions"||it.startsWith("exceptions.")}
            if(field==null)false else{rolloverError=field;interaction.restoreFocus="rollover-error";true}
        }) {
            val assigned = JSONArray(mapping.map { (from, to) -> JSONObject().put("fromClassId", from).put("toClassId", to) })
            val exceptions = JSONArray(overrides.map { (student, change) ->
                JSONObject().put("studentId", student).put("action", change.first).apply {
                    change.second?.let { put("toClassId", it) }
                }
            })
            preview = model.schoolCommand(requests, "/school/years/$sourceId/rollovers/preview", "POST",
                JSONObject().put("targetYearId", target).put("classMap", assigned).put("exceptions", exceptions))
            dirty = false;rolloverError=null
        }
        preview?.let { view ->
            val counts = view.getJSONObject("counts")
            Text(stringResource(R.string.rollover_count, counts.getInt("changes"), counts.getInt("conflicts"), counts.getInt("noPlacement")))
            EnrollmentRows(view.getJSONArray("rows").objects(),{it.getString("studentId")}) { _,row ->
                val child = row.getString("studentId")
                PolishGroup { Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)) {
                Text(isolate(row.getString("displayName")),style=MaterialTheme.typography.titleMedium)
                val conflict = when (row.optString("conflict")) {
                    "already_enrolled" -> R.string.enrollment_conflict
                    "student_inactive" -> R.string.enrollment_inactive
                    "target_missing" -> R.string.enrollment_no_target
                    "class_full" -> R.string.enrollment_class_full
                    else -> null
                }
                conflict?.let { Text(stringResource(it)) }
                val value = overrides[child]
                val actions = mapOf("place" to R.string.rollover_place, "repeat" to R.string.rollover_repeat,
                    "withdraw" to R.string.withdraw_student, "skip" to R.string.rollover_skip, "target" to R.string.rollover_override)
                actions.forEach { (mode, label) ->
                    FilterChip((value?.first ?: "place") == mode, onClick = {
                        overrides = if (mode == "place") overrides - child else overrides + (child to (mode to null))
                        dirty = true
                    }, enabled = editable&&!interaction.pending&&!view.getBoolean("confirmed"),modifier=EnrollmentFocus("rollover-action:$child:$mode").fillMaxWidth().heightIn(min=48.dp), label = { Text(stringResource(label)) })
                }
                if (value?.first in listOf("repeat", "target")) EnrollmentRows(options,{it.getString("id")}) { _,option ->
                    val id = option.getString("id")
                    PolishRow(title=classLabel(option,locale),selected=value?.second == id,modifier=EnrollmentFocus("rollover-override:$child:$id"),enabled=editable&&!interaction.pending&&!view.getBoolean("confirmed")){
                        if(editable&&!interaction.pending&&!view.getBoolean("confirmed")){overrides = overrides + (child to (checkNotNull(value).first to id)); dirty = true}
                    }
                }
                } }
            }
            if (editable&&confirmable && !view.getBoolean("confirmed")) EnrollmentSubmit(!dirty && counts.getInt("conflicts") == 0, R.string.rollover_confirm,success=null,write=true,modifier=EnrollmentFocus("rollover-confirm"),receiptResetKey=view.optString("id")) {
                preview = model.schoolCommand(requests, "/school/rollovers/${view.getString("id")}/confirm", "POST",
                    JSONObject().put("revision", view.getInt("revision")))
                confirmed()
            }
        }
    }
}

internal suspend fun IdentityViewModel.enrollmentClasses(yearId:String):List<JSONObject>{
    val result=mutableListOf<JSONObject>();val seen=mutableSetOf<String>();var cursor:String?=null
    do{val page=decodeData(schoolRequest("/school/classes?yearId=${Uri.encode(yearId)}&limit=100"+(cursor?.let{"&cursor=${Uri.encode(it)}"}?:""))){(it as JSONArray).objects()}
        check(page.data.all{it.getString("yearId")==yearId&&seen.add(it.getString("id"))});result.addAll(page.data)
        val next=page.nextCursor;check(next==null||next!=cursor);cursor=next
    }while(cursor!=null)
    return result
}
private fun classCountLabel(row:JSONObject,locale:String):String=if(row.isNull("enrolledCount")||!row.has("enrolledCount")){
    if(locale=="de")"Anzahl nicht bestätigt" else "العدد غير مؤكد"
}else "${row.getInt("enrolledCount")} "+if(locale=="de")"Schüler" else "طالب"
@Composable
private fun NativeClassTeacherSummary(model:IdentityViewModel,room:JSONObject,locale:String){
    val actor=model.session?.actor;val id=room.getString("id");val day=room.optString("rosterDate").takeIf(::dateOk)
    var attempt by remember(actor,id){mutableStateOf(0)}
    var result by remember(actor,id,day){mutableStateOf<AsyncState<List<JSONObject>>>(AsyncState.InitialLoading())}
    LaunchedEffect(actor,id,day,attempt){
        if(actor?.persona!=Persona.Admin){result=AsyncState.Forbidden();return@LaunchedEffect}
        if(day==null)return@LaunchedEffect
        result=load({attempt++}){model.records("/school/classes/$id/assignments").also{rows->check(rows.all{it.getString("classId")==id})}.filter{!it.optBoolean("revoked")&&it.getString("from")<=day&&day<it.getString("untilExclusive")}.distinctBy{it.getString("staffId")}}
    }
    Text(fm("Lehrkräfte dieser Klasse","مدرسو الفصل"),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
    if(day==null)Text(fm("Stichtag nicht bestätigt","التاريخ غير مؤكد"))else AsyncSurface(result,SkeletonShape.List){rows->
        if(rows.isEmpty())Text(fm("Keine Lehrkraft zugeordnet","لم يُعيَّن مدرس"))
        else PolishGroup{rows.forEachIndexed{index,row->if(index>0)HorizontalDivider(Modifier.padding(start=16.dp));Text(isolate(row.getString("staffName")),Modifier.fillMaxWidth().padding(12.dp),style=MaterialTheme.typography.bodyLarge)}}
    }
}
internal suspend fun IdentityViewModel.records(path: String) =
    decodeData(schoolRequest(path)) { (it as JSONArray).objects() }.data
internal fun classLabel(row: JSONObject, locale: String) =
    "\u2066${row.getString("code")}\u2069 · ${isolate(row.getString(if (locale == "de") "nameDe" else "nameAr"))}"
private fun yearLabel(row: JSONObject,locale:String) = "${isolate(formatSchoolDate(row.getString("startsOn"),Locale.forLanguageTag(locale)))} – ${isolate(formatSchoolDate(row.getString("endsExclusive"),Locale.forLanguageTag(locale)))}"
private fun JSONArray.objects() = List(length(), ::getJSONObject)
private fun dateOk(input: String) = input.length == 10 && runCatching { LocalDate.parse(input) }.isSuccess

private suspend fun <T> load(retry: () -> Unit, read: suspend () -> T): AsyncState<T> =
    try { AsyncState.Ready(read()) }
    catch (error: kotlinx.coroutines.CancellationException) { throw error }
    catch (error: de.madrasty.app.identity.HttpFailure) {
        if (error.status in listOf(401,403,404)) AsyncState.Forbidden() else AsyncState.Error(retry = retry)
    } catch (_: Exception) { AsyncState.Error(retry = retry) }
