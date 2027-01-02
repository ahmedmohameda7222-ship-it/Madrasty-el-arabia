package de.madrasty.app.attendance

import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.widthIn
import androidx.compose.runtime.withFrameNanos
import de.madrasty.app.academics.examUuid
import de.madrasty.app.academics.reportDate
import de.madrasty.app.school.timetableDate
import de.madrasty.app.ui.Persona
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.ui.Alignment
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import androidx.compose.foundation.layout.heightIn
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.ConfirmedAt
import de.madrasty.app.ui.PolishGroup
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import de.madrasty.app.R
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.SchoolSession
import de.madrasty.app.school.classLabel
import de.madrasty.app.school.tableRows
import de.madrasty.app.school.timetableObject
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject
import java.time.Instant

private data class OfflineSlot(val kind:String,val id:String,val day:String)
private data class OfflineBrowseOrigin(val slot:String,val offset:Int)
private fun offlineAttendanceSlot(slot:String):OfflineSlot?{
    val pieces=slot.split('/')
    if(pieces.size!=3||pieces[0] !in listOf("sheet","excuse")||!examUuid.matches(pieces[1])||!timetableDate(pieces[2]))return null
    return OfflineSlot(pieces[0],pieces[1],pieces[2])
}
private fun matchingOfflineAttendance(target:OfflineSlot,value:JSONObject):Boolean =
    value.optString("schoolDate")==target.day&&value.optJSONObject(if(target.kind=="sheet")"classroom" else "child")?.optString("id")==target.id
private fun visibleOfflineAttendance(input:List<Pair<String,JSONObject>>,persona:Persona,deadline:Long,now:Long):List<Pair<String,JSONObject>>{
    if(now>=deadline)return emptyList()
    return input.filter{(slot,record)->
        val target=offlineAttendanceSlot(slot)?:return@filter false
        val role=if(target.kind=="sheet")Persona.Teacher else Persona.Guardian
        persona==role&&record.optString("kind")==target.kind&&matchingOfflineAttendance(target,record)&&
            record.optLong("validUntil",deadline)>now&&runCatching{Instant.parse(record.getString("confirmedAt"))}.isSuccess
    }.distinctBy{it.first}
}

@Composable
fun OfflineAttendanceScreen(model:IdentityViewModel,session:SchoolSession,close:(()->Unit)?=null) {
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    val language=LocalConfiguration.current.locales[0].language
    var records by remember(session.actor){mutableStateOf<List<Pair<String,JSONObject>>?>(null)}
    var selected by remember(session.actor){mutableStateOf(model.attendanceResume)}
    var confirm by remember(session.actor){mutableStateOf(false)}
    var cachedStoragePending by remember(session.actor){mutableStateOf(false)}
    var cachedStorageFailed by remember(session.actor){mutableStateOf(false)}
    var offlineFailedExit by remember(session.actor){mutableStateOf(false)}
    var checked by remember(session.actor){mutableStateOf<String?>(null)}
    val headingFocus=remember(session.actor){FocusRequester()}
    val backFocus=remember(session.actor){FocusRequester()}
    val signOutFocus=remember(session.actor){FocusRequester()}
    var recordFocus by remember(session.actor){mutableStateOf<String?>(null)}
    var focusDetail by remember(session.actor){mutableStateOf(false)}
    var signOutFocused by remember(session.actor){mutableStateOf(false)}
    var restoreSignOutFocus by remember(session.actor){mutableStateOf(false)}
    val deadline=runCatching{Instant.parse(session.expiresAt).toEpochMilli()}.getOrDefault(0)
    val scroll=key(session.actor){rememberScrollState()}
    var offlineBrowseOrigin by remember(session.actor){mutableStateOf<OfflineBrowseOrigin?>(null)}
    var offlineBrowseReturn by remember(session.actor){mutableStateOf<OfflineBrowseOrigin?>(null)}
    val offlineOnly=session.offlineOnly
    val family=session.actor.persona==Persona.Guardian
    fun select(slot:String?){
        selected=slot;checked=null
        if(slot==null){
            focusDetail=false;offlineBrowseReturn=offlineBrowseOrigin;offlineBrowseOrigin=null
            cachedStoragePending=false;cachedStorageFailed=false;offlineFailedExit=false
        }
        if(offlineOnly)model.pickAttendanceResume(slot)
    }

    LaunchedEffect(session.actor){
        val loaded=model.listAttendanceDrafts()
        val now=System.currentTimeMillis()
        if(model.session?.actor!=session.actor)return@LaunchedEffect
        records=visibleOfflineAttendance(loaded,session.actor.persona,deadline,now)
        if(selected!=null&&records?.none{it.first==selected}==true)select(null)
    }
    val recordDeadline=records?.minOfOrNull{(_,record)->record.optLong("validUntil",deadline)}?:deadline
    val currentExpiry=minOf(deadline,recordDeadline)
    LaunchedEffect(session.actor,currentExpiry,offlineOnly){
        delay((currentExpiry-System.currentTimeMillis()).coerceAtLeast(0))
        val expiredThrough=maxOf(currentExpiry,System.currentTimeMillis())
        if(expiredThrough<deadline){
            // Remove known-expired presentation before any asynchronous store read.
            val expiredSelection=records?.any{(slot,record)->slot==selected&&record.optLong("validUntil",deadline)<=expiredThrough}==true
            records=records?.let{visibleOfflineAttendance(it,session.actor.persona,deadline,expiredThrough)}
            if(expiredSelection){
                select(null)
                records=visibleOfflineAttendance(model.listAttendanceDrafts(),session.actor.persona,deadline,
                    maxOf(expiredThrough,System.currentTimeMillis()))
            }
        }else{
            restoreSignOutFocus=false;confirm=false;offlineFailedExit=false
            records=emptyList()
            if(offlineOnly)model.endExpiredAttendance()
        }
    }
    val authorizedSlot=records?.firstOrNull{it.first==selected}?.first
    LaunchedEffect(session.actor,authorizedSlot,model.attendanceNetworkRevision,offlineOnly){
        val slot=authorizedSlot?:return@LaunchedEffect
        val target=offlineAttendanceSlot(slot)?:return@LaunchedEffect
        if(System.currentTimeMillis()>=deadline)return@LaunchedEffect
        checked=null
        if(offlineOnly||!model.hasValidatedNetwork()){
            checked=slot
            return@LaunchedEffect
        }
        val (kind,id,date)=target
        val path=if(kind=="excuse")"/children/$id/attendance/excuses?date=$date"
            else "/attendance/classes/$id/days/$date"
        try{
            val value=model.timetableObject(path)
            if(model.session?.actor!=session.actor||selected!=slot)return@LaunchedEffect
            if(!matchingOfflineAttendance(target,value)){records=records?.filterNot{it.first==slot};select(null);return@LaunchedEffect}
            if(kind=="excuse"){
                records=records?.map{(key,record)->key to if(key==slot)JSONObject(record.toString()).put("teachingDay",value.getBoolean("teachingDay")) else record}
            }
            if(kind=="sheet"&&(!value.getBoolean("canMark")||!value.getBoolean("teachingDay")||value.getString("state")!="open")){
                records=records?.map{(key,record)->key to if(key==slot)JSONObject(record.toString()).put("readonly",true) else record}
            }
            checked=slot
        }catch(error:CancellationException){throw error}
        catch(error:HttpFailure){
            if(model.session?.actor!=session.actor||selected!=slot)return@LaunchedEffect
            if(error.status in listOf(401,403,404)){
                model.purgeAttendanceDrafts("$kind/$id/")
                records=visibleOfflineAttendance(model.listAttendanceDrafts(),session.actor.persona,deadline,System.currentTimeMillis())
                select(null)
            }else checked=slot
        }catch(_:Exception){checked=slot}
    }
    DisposableEffect(lifecycle,offlineOnly){
        val focus=LifecycleEventObserver { _,event->if(event==Lifecycle.Event.ON_RESUME&&offlineOnly)model.reconnectAttendance() }
        lifecycle.addObserver(focus)
        onDispose{lifecycle.removeObserver(focus)}
    }
    fun exitSelection(){
        if(cachedStoragePending)return
        if(cachedStorageFailed){offlineFailedExit=true;return}
        select(null)
    }
    BackHandler(enabled=selected!=null||close!=null) {
        if(selected!=null)exitSelection() else close?.invoke()
    }
    if(offlineFailedExit){
        val keep=remember{FocusRequester()}
        LaunchedEffect(keep){withFrameNanos{};runCatching{keep.requestFocus()}}
        AlertDialog(onDismissRequest={offlineFailedExit=false},title={Text(stringResource(R.string.publish_unsaved_changes))},
            confirmButton={SchoolButton(stringResource(R.string.publish_discard_changes),onClick={offlineFailedExit=false;select(null)},variant=SchoolButtonVariant.Destructive)},
            dismissButton={SchoolButton(stringResource(R.string.cancel),onClick={offlineFailedExit=false},modifier=Modifier.focusRequester(keep))})
    }
    LaunchedEffect(selected,offlineBrowseReturn,records){
        if(selected!=null){scroll.scrollTo(0);return@LaunchedEffect}
        val origin=offlineBrowseReturn?:return@LaunchedEffect
        withFrameNanos{};scroll.scrollTo(origin.offset.coerceIn(0,scroll.maxValue))
        offlineBrowseReturn=null
    }
    BoxWithConstraints(Modifier.fillMaxSize(),contentAlignment=Alignment.TopCenter){
    val gutter=when{maxWidth>=840.dp->32.dp;maxWidth>=600.dp->24.dp;else->16.dp}
    Column(Modifier.widthIn(max=760.dp).fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(scroll).padding(gutter),
        verticalArrangement=Arrangement.spacedBy(12.dp)){
        val items=records
        val target=items?.find{it.first==selected}
        if(close!=null||target!=null)SchoolButton(stringResource(R.string.back),enabled=!cachedStoragePending,onClick={if(target!=null)exitSelection() else close?.invoke()},modifier=Modifier.focusRequester(backFocus))
        Text(if(family)stringResource(R.string.excuse_offline_drafts)else if(language=="de")"Offline-Anwesenheit" else "الحضور دون اتصال",Modifier.focusRequester(headingFocus).focusable().semantics { heading() },style=MaterialTheme.typography.headlineMedium)
        LaunchedEffect(focusDetail,target?.first){
            if(focusDetail&&target!=null){backFocus.requestFocus();focusDetail=false}
        }
        LaunchedEffect(recordFocus,target?.first,items){
            if(recordFocus!=null&&target==null&&items!=null&&items.none{it.first==recordFocus}){headingFocus.requestFocus();recordFocus=null}
        }
        if(offlineOnly)SchoolButton(stringResource(if(family)R.string.excuse_reconnect else R.string.retry),enabled=!cachedStoragePending&&!cachedStorageFailed,onClick=model::reconnectAttendance,variant=SchoolButtonVariant.Primary)
        if(items==null)AsyncSurface<Unit>(AsyncState.InitialLoading(SkeletonShape.OfflineRecords)){}
        if(items!=null&&items.isEmpty())Text(stringResource(if(family)R.string.excuse_offline_empty else R.string.offline_no_roster))
        if(target!=null&&checked!=target.first)AsyncSurface<Unit>(AsyncState.InitialLoading(
            if(target.second.getString("kind")=="sheet")SkeletonShape.OfflineRoster else SkeletonShape.OfflineExcuse)){}
        if(target!=null&&checked==target.first)key(target.first){
            CachedAttendanceEditor(model,target.first,target.second,language,onStorageStatus={pending,failed->
                cachedStoragePending=pending;cachedStorageFailed=failed
            }){updated->
                records=records?.map{if(it.first==target.first)it.first to updated else it}
            }
        } else if(target==null){
            if(!items.isNullOrEmpty()){
                Text(stringResource(if(family)R.string.excuse_offline_saved else R.string.offline_copy),style=MaterialTheme.typography.bodyMedium)
                PolishGroup {
                    items?.forEachIndexed {index,(slot,entry)->
                        key(slot){
                            if(index>0)HorizontalDivider(Modifier.padding(start=16.dp))
                            val title=if(entry.getString("kind")=="excuse")entry.getJSONObject("child").getString("displayName")
                                else classLabel(entry.getJSONObject("classroom"),language)
                            val rowFocus=remember{FocusRequester()}
                            var rowFocused by remember{mutableStateOf(false)}
                            LaunchedEffect(recordFocus,selected){
                                if(recordFocus==slot&&selected==null){rowFocus.requestFocus();recordFocus=null}
                            }
                            Row(Modifier.fillMaxWidth().heightIn(min=88.dp).focusRequester(rowFocus).onFocusChanged{rowFocused=it.isFocused}
                                .clickable(role=Role.Button,onClick={
                                    recordFocus=null;focusDetail=false
                                    offlineBrowseOrigin=OfflineBrowseOrigin(slot,scroll.value)
                                    if(rowFocused){recordFocus=slot;focusDetail=true}
                                    select(slot)
                                }).padding(horizontal=16.dp,vertical=12.dp),horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){
                                Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)){
                                    Text(isolate(title),style=MaterialTheme.typography.titleMedium)
                                    Text(isolate(reportDate(entry.getString("schoolDate"),language)),style=MaterialTheme.typography.bodySmall.copy(fontFeatureSettings="tnum"),color=MaterialTheme.colorScheme.onSurfaceVariant)
                                    ConfirmedAt(entry.getString("confirmedAt"))
                                    if(entry.optBoolean("readonly"))Text(stringResource(R.string.read_only),style=MaterialTheme.typography.bodySmall)
                                }
                                Icon(painterResource(R.drawable.ic_chevron_end),null,Modifier.size(16.dp),tint=MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                }
            }
        }
        if(offlineOnly){
            SchoolButton(stringResource(R.string.sign_out),enabled=!cachedStoragePending,onClick={restoreSignOutFocus=signOutFocused;confirm=true},
                modifier=Modifier.focusRequester(signOutFocus).onFocusChanged{signOutFocused=it.isFocused},variant=SchoolButtonVariant.Destructive)
            LaunchedEffect(confirm,restoreSignOutFocus,offlineOnly){
                if(!confirm&&restoreSignOutFocus&&offlineOnly){restoreSignOutFocus=false;signOutFocus.requestFocus()}
            }
            if(confirm){
                val cancelFocus=remember{FocusRequester()}
                AlertDialog(onDismissRequest={confirm=false},title={Text(stringResource(R.string.offline_purge_confirm))},
                    confirmButton={SchoolButton(stringResource(R.string.sign_out),onClick={restoreSignOutFocus=false;confirm=false;model.signOut(false)},variant=SchoolButtonVariant.Destructive)},
                    dismissButton={
                        SchoolButton(stringResource(R.string.cancel),onClick={confirm=false},modifier=Modifier.focusRequester(cancelFocus))
                        LaunchedEffect(cancelFocus){cancelFocus.requestFocus()}
                    },shape=MaterialTheme.shapes.extraLarge)
            }
        }
    }
}

}

private val localMarks=mapOf(
    "" to R.string.attendance_unmarked,"present" to R.string.attendance_present,"late" to R.string.attendance_late,
    "absent_unexcused" to R.string.attendance_absent_unexcused,"absent_excused" to R.string.attendance_absent_excused,
)

private fun cachedWriteCurrent(slot:String,value:JSONObject,role:Persona?,deadline:Long,now:Long):Boolean{
    val target=offlineAttendanceSlot(slot)?:return false
    return visibleOfflineAttendance(listOf(slot to value),role?:return false,deadline,now).isNotEmpty()&&matchingOfflineAttendance(target,value)
}
private fun allowCachedRosterEdit(cache:JSONObject,prior:JSONObject?,row:JSONObject,current:Boolean):Boolean =
    current&&!cache.optBoolean("readonly",true)&&prior!=null&&prior.optString("id")==row.optString("id")&&
        prior.optInt("revision",-1)==row.optInt("revision",-2)&&!prior.optBoolean("locked",true)&&!prior.optBoolean("arrival",true)&&
        !row.optBoolean("locked",true)&&!row.optBoolean("arrival",true)

private fun allowCachedExcuseEdit(initial:JSONObject,entry:JSONObject,current:Boolean):Boolean {
    val id=initial.optJSONObject("child")?.optString("id")?:return false
    val day=initial.optString("schoolDate")
    return current&&examUuid.matches(id)&&timetableDate(day)&&initial.optString("kind")=="excuse"&&entry.optString("kind")=="excuse"&&
        entry.optString("schoolDate")==day&&entry.optJSONObject("child")?.optString("id")==id&&
        initial.optBoolean("teachingDay")&&entry.optBoolean("teachingDay")
}
private fun boundedCachedExcuseReason(raw:String):String{
    val bounded=raw.take(500)
    return if(bounded.lastOrNull()?.isHighSurrogate()==true)bounded.dropLast(1)else bounded
}

@Composable
internal fun CachedAttendanceEditor(model:IdentityViewModel,slot:String,initial:JSONObject,language:String,
    onStorageStatus:((pending:Boolean,failed:Boolean)->Unit)?=null,changed:(JSONObject)->Unit={}){
    val session=model.session
    val actor=session?.actor
    val expires=session?.expiresAt?.let{runCatching{Instant.parse(it).toEpochMilli()}.getOrDefault(0)}?:0
    var entry by remember(actor,slot){mutableStateOf(initial)}
    var durableCachedEntry by remember(actor,slot){mutableStateOf(initial)}
    var saveFeedback by remember(actor,slot){mutableStateOf<Int?>(null)}
    var saveVersion by remember(actor,slot){mutableStateOf(0)}
    var writing by remember(actor,slot){mutableStateOf(false)}
    var failed by remember(actor,slot){mutableStateOf(false)}
    val coroutine=rememberCoroutineScope()
    val writes=remember(actor,slot){Mutex()}
    val currentInitial by rememberUpdatedState(initial)
    fun allowed(value:JSONObject):Boolean =
        model.session?.actor==actor&&cachedWriteCurrent(slot,value,actor?.persona,expires,System.currentTimeMillis())
    fun change(value:JSONObject){
        if(!allowed(value))return
        if(value.optString("kind")=="excuse"&&!allowCachedExcuseEdit(currentInitial,value,true))return
        if(value.optString("kind")=="sheet"&&(writing||initial.optBoolean("readonly",true)))return
        entry=value
        val version=++saveVersion
        writing=true;failed=false;saveFeedback=R.string.pending
        onStorageStatus?.invoke(true,false)
        coroutine.launch{writes.withLock{
            if(!allowed(value)||value.optString("kind")=="excuse"&&!allowCachedExcuseEdit(currentInitial,value,true)){
                if(version==saveVersion){writing=false;failed=true;saveFeedback=R.string.offline_storage_failed;onStorageStatus?.invoke(false,true)}
                return@withLock
            }
            val saved=model.saveAttendanceDraft(slot,value)&&allowed(value)&&
                (value.optString("kind")!="excuse"||allowCachedExcuseEdit(currentInitial,value,true))
            if(saved)durableCachedEntry=value
            if(version==saveVersion&&model.session?.actor==actor){
                writing=false;failed=!saved;saveFeedback=if(saved){
                    if(value.getString("kind")=="sheet")R.string.offline_queued else R.string.excuse_offline_saved
                }else R.string.offline_storage_failed
                if(saved)changed(value)
                onStorageStatus?.invoke(false,!saved)
            }
        }}
    }
    fun retryCachedWrite(){if(failed&&!writing&&allowed(entry))change(entry)}
    LaunchedEffect(initial){
        if(!writing&&!failed&&entry.toString()==durableCachedEntry.toString()){entry=initial;durableCachedEntry=initial}
    }
    val writeFeedback: @Composable () -> Unit = {
        val feedback=saveFeedback
        Text(feedback?.let{stringResource(it)}.orEmpty(),
            Modifier.heightIn(min=21.dp).semantics { liveRegion = LiveRegionMode.Polite },
            style=MaterialTheme.typography.bodyMedium,
            color=if(feedback==R.string.offline_storage_failed)MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant)
        if(failed&&!writing)SchoolButton(stringResource(if(entry.optString("kind")=="excuse")R.string.excuse_retry_save else R.string.retry),enabled=allowed(entry)&&
            (entry.optString("kind")!="sheet"||!initial.optBoolean("readonly",true)),onClick=::retryCachedWrite)
    }
    PolishGroup {
        Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(4.dp)) {
            Text(stringResource(if(entry.optString("kind")=="excuse")R.string.excuse_offline_detail else R.string.offline_copy),style=MaterialTheme.typography.titleSmall)
            ConfirmedAt(entry.getString("confirmedAt"))
        }
    }
    if(entry.getString("kind")=="excuse"){
        Text(isolate(entry.getJSONObject("child").getString("displayName")),Modifier.semantics { heading() },style=MaterialTheme.typography.titleLarge)
        Text(isolate(reportDate(entry.getString("schoolDate"),language)),style=MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings="tnum"))
        val canEdit=allowCachedExcuseEdit(initial,entry,allowed(entry))
        if(canEdit){
            Text(stringResource(R.string.excuse_draft))
            val reason=entry.getString("reason")
            val count=java.text.NumberFormat.getIntegerInstance(java.util.Locale.forLanguageTag(language))
            val cachedExcuseCount=isolate(count.format(reason.length)+" / "+count.format(500))
            OutlinedTextField(reason,{text->
                if(allowCachedExcuseEdit(initial,entry,allowed(entry)))change(JSONObject(entry.toString()).put("reason",boundedCachedExcuseReason(text)))
            },Modifier.fillMaxWidth().heightIn(min=112.dp),label={Text(stringResource(R.string.excuse_reason))},
                minLines=3,maxLines=5,shape=SchoolInputShape(),textStyle=MaterialTheme.typography.bodyLarge.copy(textDirection=TextDirection.Content),
                supportingText={Text(cachedExcuseCount)})
            OutlinedTextField(entry.optString("note",""),{text->
                if(allowCachedExcuseEdit(initial,entry,allowed(entry)))change(JSONObject(entry.toString()).put("note",boundedCachedExcuseReason(text)))
            },Modifier.fillMaxWidth().heightIn(min=112.dp),label={Text(stringResource(R.string.excuse_note_optional))},
                minLines=3,maxLines=5,shape=SchoolInputShape(),textStyle=MaterialTheme.typography.bodyLarge.copy(textDirection=TextDirection.Content))
        }else if(!initial.optBoolean("teachingDay"))Text(stringResource(R.string.excuse_closed))
        else Text(stringResource(R.string.read_only))
        writeFeedback()
        return
    }
    Text(isolate(classLabel(entry.getJSONObject("classroom"),language)),Modifier.semantics { heading() },style=MaterialTheme.typography.titleLarge)
    Text(isolate(reportDate(entry.getString("schoolDate"),language)),style=MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings="tnum"))
    val readOnly=entry.getBoolean("readonly")||initial.optBoolean("readonly",true)||!allowed(entry)
    val initialRows=initial.optJSONArray("rows")?.tableRows().orEmpty().associateBy{it.getString("id")}
    val drafts=entry.draftEdits()
    Text(stringResource(R.string.offline_unsent,drafts.size),
        Modifier.semantics { liveRegion = LiveRegionMode.Polite },
        style=MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings="tnum"))
    writeFeedback()
    if(readOnly)Text(stringResource(R.string.read_only))
    PolishGroup {
        entry.getJSONArray("rows").tableRows().forEachIndexed {index,row->
            val id=row.getString("id")
            key(id){
                val status=row.optString("status").takeUnless{row.isNull("status")}
                if(index>0)HorizontalDivider(Modifier.padding(start=16.dp))
                Column(Modifier.fillMaxWidth().heightIn(min=88.dp).padding(horizontal=16.dp,vertical=12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                    Text(isolate(row.getString("displayName")),style=MaterialTheme.typography.titleMedium)
                    Text("\u2066${row.getString("studentNumber")}\u2069",style=MaterialTheme.typography.bodySmall.copy(fontFeatureSettings="tnum"),color=MaterialTheme.colorScheme.onSurfaceVariant)
                    val canEdit=allowCachedRosterEdit(initial,initialRows[id],row,!readOnly)
                    if(!canEdit){
                        Text(stringResource(localMarks[status.orEmpty()]?:R.string.attendance_unmarked))
                        if(row.getBoolean("locked"))Text(stringResource(R.string.attendance_locked))
                        if(row.getBoolean("arrival"))Text(stringResource(R.string.attendance_arrival))
                    }else{
                        val selected=if(id in drafts)drafts[id]?.status else status
                        FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                            for((option,label) in localMarks){
                                val value=option.takeIf(String::isNotEmpty)
                                FilterChip(selected==value,enabled=!writing&&!failed&&canEdit,onClick={
                                    if(writing||failed||!allowCachedRosterEdit(initial,initialRows[id],row,allowed(entry)))return@FilterChip
                                    val next=if(value==status)drafts-id else drafts+(id to DraftChange(value,row.getInt("revision")))
                                    change(JSONObject(entry.toString()).put("drafts",encodeDrafts(next)).put("sync",true))
                                },modifier=Modifier.heightIn(min=48.dp),label={Text(stringResource(label))})
                            }
                        }
                    }
                }
            }
        }
    }
}
