package de.madrasty.app.attendance

import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.foundation.layout.FlowRow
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
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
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

@Composable
fun OfflineAttendanceScreen(model:IdentityViewModel,session:SchoolSession,close:(()->Unit)?=null) {
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    val language=LocalConfiguration.current.locales[0].language
    var records by remember(session.actor){mutableStateOf<List<Pair<String,JSONObject>>?>(null)}
    var selected by remember(session.actor){mutableStateOf(model.attendanceResume)}
    var confirm by remember(session.actor){mutableStateOf(false)}
    var checked by remember(session.actor){mutableStateOf<String?>(null)}
    val headingFocus=remember(session.actor){FocusRequester()}
    val backFocus=remember(session.actor){FocusRequester()}
    val signOutFocus=remember(session.actor){FocusRequester()}
    var recordFocus by remember(session.actor){mutableStateOf<String?>(null)}
    var focusDetail by remember(session.actor){mutableStateOf(false)}
    var signOutFocused by remember(session.actor){mutableStateOf(false)}
    var restoreSignOutFocus by remember(session.actor){mutableStateOf(false)}
    val deadline=Instant.parse(session.expiresAt).toEpochMilli()
    val offlineOnly=session.offlineOnly
    fun select(slot:String?){selected=slot;checked=null;if(slot==null)focusDetail=false;if(offlineOnly)model.pickAttendanceResume(slot)}

    LaunchedEffect(session.actor){
        val loaded=model.listAttendanceDrafts()
        val now=System.currentTimeMillis()
        records=if(now>=deadline)emptyList() else loaded.filter{(_,record)->record.optLong("validUntil",deadline)>now}
    }
    val recordDeadline=records?.minOfOrNull{(_,record)->record.optLong("validUntil",deadline)}?:deadline
    val currentExpiry=minOf(deadline,recordDeadline)
    LaunchedEffect(session.actor,currentExpiry,offlineOnly){
        delay((currentExpiry-System.currentTimeMillis()).coerceAtLeast(0))
        val expiredThrough=maxOf(currentExpiry,System.currentTimeMillis())
        if(expiredThrough<deadline){
            // Remove known-expired presentation before any asynchronous store read.
            val expiredSelection=records?.any{(slot,record)->slot==selected&&record.optLong("validUntil",deadline)<=expiredThrough}==true
            records=records?.filter{(_,record)->record.optLong("validUntil",deadline)>expiredThrough}
            if(expiredSelection){
                select(null)
                records=model.listAttendanceDrafts().filter{(_,record)->
                    val now=maxOf(expiredThrough,System.currentTimeMillis())
                    now<deadline&&record.optLong("validUntil",deadline)>now
                }
            }
        }else{
            restoreSignOutFocus=false;confirm=false
            records=emptyList()
            if(offlineOnly)model.endExpiredAttendance()
        }
    }
    LaunchedEffect(session.actor,selected,model.attendanceNetworkRevision,offlineOnly){
        val slot=selected?:return@LaunchedEffect
        checked=null
        if(offlineOnly||!model.hasValidatedNetwork()){
            checked=slot
            return@LaunchedEffect
        }
        val (kind,id,date)=slot.split('/')
        val path=if(kind=="excuse")"/children/$id/attendance/excuses?date=$date"
            else "/attendance/classes/$id/days/$date"
        try{
            val value=model.timetableObject(path)
            if(kind=="sheet"&&(!value.getBoolean("canMark")||!value.getBoolean("teachingDay")||value.getString("state")!="open")){
                records=records?.map{(key,record)->key to if(key==slot)JSONObject(record.toString()).put("readonly",true) else record}
            }
            checked=slot
        }catch(error:CancellationException){throw error}
        catch(error:HttpFailure){
            if(error.status in listOf(401,403,404)){
                model.purgeAttendanceDrafts("$kind/$id/")
                records=model.listAttendanceDrafts()
                select(null)
            }else checked=slot
        }catch(_:Exception){checked=slot}
    }
    DisposableEffect(lifecycle,offlineOnly){
        val focus=LifecycleEventObserver { _,event->if(event==Lifecycle.Event.ON_RESUME&&offlineOnly)model.reconnectAttendance() }
        lifecycle.addObserver(focus)
        onDispose{lifecycle.removeObserver(focus)}
    }
    BackHandler(enabled=selected!=null||close!=null) {
        if(selected!=null)select(null) else close?.invoke()
    }
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(16.dp),
        verticalArrangement=Arrangement.spacedBy(12.dp)){
        val items=records
        val target=items?.find{it.first==selected}
        if(close!=null||target!=null)SchoolButton(stringResource(R.string.back),onClick={if(target!=null)select(null) else close?.invoke()},modifier=Modifier.focusRequester(backFocus))
        Text(stringResource(R.string.drafts_on_device),Modifier.focusRequester(headingFocus).focusable().semantics { heading() },style=MaterialTheme.typography.headlineMedium)
        LaunchedEffect(focusDetail,target?.first){
            if(focusDetail&&target!=null){backFocus.requestFocus();focusDetail=false}
        }
        LaunchedEffect(recordFocus,target?.first,items){
            if(recordFocus!=null&&target==null&&items!=null&&items.none{it.first==recordFocus}){headingFocus.requestFocus();recordFocus=null}
        }
        if(offlineOnly)SchoolButton(stringResource(R.string.retry),onClick=model::reconnectAttendance,variant=SchoolButtonVariant.Primary)
        if(items==null)AsyncSurface<Unit>(AsyncState.InitialLoading(SkeletonShape.OfflineRecords)){}
        if(items!=null&&items.isEmpty())Text(stringResource(R.string.offline_no_roster))
        if(target!=null&&checked!=target.first)AsyncSurface<Unit>(AsyncState.InitialLoading(
            if(target.second.getString("kind")=="sheet")SkeletonShape.OfflineRoster else SkeletonShape.OfflineExcuse)){}
        if(target!=null&&checked==target.first)key(target.first){
            CachedAttendanceEditor(model,target.first,target.second,language){updated->
                records=records?.map{if(it.first==target.first)it.first to updated else it}
            }
        } else if(target==null){
            if(!items.isNullOrEmpty()){
                Text(stringResource(R.string.offline_copy),style=MaterialTheme.typography.bodyMedium)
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
                                    if(rowFocused){recordFocus=slot;focusDetail=true}
                                    select(slot)
                                }).padding(horizontal=16.dp,vertical=12.dp),horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){
                                Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)){
                                    Text(isolate(title),style=MaterialTheme.typography.titleMedium)
                                    Text("\u2066${entry.getString("schoolDate")}\u2069",style=MaterialTheme.typography.bodySmall.copy(fontFeatureSettings="tnum"),color=MaterialTheme.colorScheme.onSurfaceVariant)
                                    ConfirmedAt(entry.getString("confirmedAt"))
                                }
                                Icon(painterResource(R.drawable.ic_chevron_end),null,Modifier.size(16.dp),tint=MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                    }
                }
            }
        }
        if(offlineOnly){
            SchoolButton(stringResource(R.string.sign_out),onClick={restoreSignOutFocus=signOutFocused;confirm=true},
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

private val localMarks=mapOf(
    "" to R.string.attendance_unmarked,"present" to R.string.attendance_present,"late" to R.string.attendance_late,
    "absent_unexcused" to R.string.attendance_absent_unexcused,"absent_excused" to R.string.attendance_absent_excused,
)

@Composable
internal fun CachedAttendanceEditor(model:IdentityViewModel,slot:String,initial:JSONObject,language:String,
    changed:(JSONObject)->Unit={}){
    var entry by remember(slot){mutableStateOf(initial)}
    var saveFeedback by remember(slot){mutableStateOf<Int?>(null)}
    var saveVersion by remember(slot){mutableStateOf(0)}
    val coroutine=rememberCoroutineScope()
    val writes=remember(slot){Mutex()}
    fun change(value:JSONObject){
        entry=value
        changed(value)
        val version=++saveVersion
        saveFeedback=R.string.pending
        coroutine.launch{writes.withLock{
            val saved=model.saveAttendanceDraft(slot,value)
            if(version==saveVersion)saveFeedback=if(saved){
                if(value.getString("kind")=="sheet")R.string.offline_queued else R.string.saved
            }else R.string.offline_storage_failed
        }}
    }
    val writeFeedback: @Composable () -> Unit = {
        val feedback=saveFeedback
        Text(feedback?.let{stringResource(it)}.orEmpty(),
            Modifier.heightIn(min=21.dp).semantics { liveRegion = LiveRegionMode.Polite },
            style=MaterialTheme.typography.bodyMedium,
            color=if(feedback==R.string.offline_storage_failed)MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant)
    }
    PolishGroup {
        Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(4.dp)) {
            Text(stringResource(R.string.offline_copy),style=MaterialTheme.typography.titleSmall)
            ConfirmedAt(entry.getString("confirmedAt"))
        }
    }
    if(entry.getString("kind")=="excuse"){
        Text(isolate(entry.getJSONObject("child").getString("displayName")),Modifier.semantics { heading() },style=MaterialTheme.typography.titleLarge)
        Text("\u2066${entry.getString("schoolDate")}\u2069",style=MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings="tnum"))
        if(entry.getBoolean("teachingDay")){
            Text(stringResource(R.string.excuse_draft))
            OutlinedTextField(entry.getString("reason"),{reason->
                change(JSONObject(entry.toString()).put("reason",reason.take(500)))
            },Modifier.fillMaxWidth().heightIn(min=112.dp),label={Text(stringResource(R.string.excuse_reason))},minLines=3,maxLines=5,shape=SchoolInputShape())
        }else Text(stringResource(R.string.excuse_closed))
        writeFeedback()
        return
    }
    Text(isolate(classLabel(entry.getJSONObject("classroom"),language)),Modifier.semantics { heading() },style=MaterialTheme.typography.titleLarge)
    Text("\u2066${entry.getString("schoolDate")}\u2069",style=MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings="tnum"))
    val readOnly=entry.getBoolean("readonly")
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
                    if(readOnly||row.getBoolean("locked")||row.getBoolean("arrival")){
                        Text(stringResource(localMarks.getValue(status.orEmpty())))
                        if(row.getBoolean("locked"))Text(stringResource(R.string.attendance_locked))
                        if(row.getBoolean("arrival"))Text(stringResource(R.string.attendance_arrival))
                    }else{
                        val selected=if(id in drafts)drafts[id]?.status else status
                        FlowRow(horizontalArrangement=Arrangement.spacedBy(8.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                            for((option,label) in localMarks){
                                val value=option.takeIf(String::isNotEmpty)
                                FilterChip(selected==value,onClick={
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
