package de.madrasty.app.attendance

import de.madrasty.app.documents.ScopedAttachmentDownload
import androidx.compose.ui.platform.LocalConfiguration

import androidx.compose.foundation.focusable
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import de.madrasty.app.identity.loadAccountSurface
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.SchoolSubmit
import de.madrasty.app.ui.SkeletonShape
import androidx.compose.foundation.layout.Column
import de.madrasty.app.ui.PolishRow
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.res.stringResource
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import de.madrasty.app.R
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.school.tableRows
import de.madrasty.app.school.timetableObject
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import org.json.JSONObject

private fun arrivalMatches(value:JSONObject,id:String,sheetId:String,status:String?=null):Boolean {
    val row=value.optJSONObject("row")?:return false
    return value.optString("sheetId")==sheetId&&row.optString("id")==id&&
        (status==null||row.optString("status")==status&&!row.isNull("confirmedArrivalAt"))
}

@Composable
internal fun AttendanceRowDetails(model:IdentityViewModel,id:String,sheetId:String,markable:Boolean,revision:Int,
    scopeReady:Boolean,canOpen:Boolean,inheritedBusy:Boolean,
    onDispatch:suspend (suspend ()->Unit)->Unit,onOpenChange:(Boolean)->Unit={},changed:(JSONObject)->Unit){
    val attempts=remember(id,sheetId){mutableMapOf<String,Pair<String,String>>()}
    var open by remember(id,sheetId){mutableStateOf(false)}
    var picked by remember(id){mutableStateOf<String?>(null)}
    var review by remember(id,revision){mutableStateOf<Int?>(null)}
    var retry by remember(id){mutableStateOf(0)}
    var stale by remember(id){mutableStateOf(false)}
    var recorded by remember(id){mutableStateOf(false)}
    var busy by remember(id){mutableStateOf(false)}
    var returnFocus by remember(id){mutableStateOf(false)}
    var openerFocused by remember(id){mutableStateOf(false)}
    var keyboardOpened by remember(id){mutableStateOf(false)}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val opener=remember(id){FocusRequester()}
    val heading=remember(id){FocusRequester()}
    val path="/attendance/rows/$id"
    val lease=revision to retry
    var detailLease by remember(id,sheetId){mutableStateOf<Pair<Int,Int>?>(null)}
    var detail by remember(id,sheetId){mutableStateOf<AsyncState<JSONObject>>(AsyncState.InitialLoading(SkeletonShape.Detail))}
    LaunchedEffect(scopeReady,open,lease,sheetId){
        if(!(scopeReady&&open))return@LaunchedEffect
        detail=AsyncState.InitialLoading(SkeletonShape.Detail)
        detail=when(val read=loadAccountSurface({retry++}){model.timetableObject("$path?detail=private")}){
            is AsyncState.Ready->if(arrivalMatches(read.content,id,sheetId)){
                detailLease=lease;read
            }else AsyncState.Forbidden()
            else->read
        }
    }
    val current=scopeReady&&detailLease==lease&&detail is AsyncState.Ready
    val latestScope by rememberUpdatedState(Triple(current,markable,revision))
    val latestBusy by rememberUpdatedState(inheritedBusy)
    LaunchedEffect(open,returnFocus,windowFocused,scopeReady){
        if(!windowFocused)return@LaunchedEffect
        withFrameNanos{}
        if(open&&keyboardOpened)runCatching{heading.requestFocus()}
        else if(returnFocus&&scopeReady){
            returnFocus=false
            if(canOpen&&!inheritedBusy)runCatching{opener.requestFocus()}
        }
    }
    if(!open){
        if(canOpen)TextButton(enabled=scopeReady&&!inheritedBusy,modifier=Modifier.focusRequester(opener).onFocusChanged{openerFocused=it.isFocused},onClick={keyboardOpened=openerFocused;open=true;onOpenChange(true)}){
            Text(stringResource(R.string.attendance_row_details))
        }
    }else Column{
        Text(stringResource(R.string.attendance_row_details),Modifier.focusRequester(heading).focusable().semantics { heading() },
            style=MaterialTheme.typography.titleSmall)
        TextButton(enabled=!busy,onClick={open=false;onOpenChange(false);picked=null;review=null;stale=false;recorded=false;returnFocus=keyboardOpened}){
            Text(stringResource(R.string.close))
        }
        if(stale||recorded)Text(stringResource(if(stale)R.string.attendance_arrival_retry else R.string.attendance_arrival),
            Modifier.semantics { liveRegion=LiveRegionMode.Polite })
        val visible=if(scopeReady&&(current||detail !is AsyncState.Ready))detail else AsyncState.InitialLoading(SkeletonShape.Detail)
        AsyncSurface(visible,SkeletonShape.Detail){ data->
            val confirmedRow=data.getJSONObject("row")
            val confirmedRevision=confirmedRow.getInt("revision")
            if(current&&!data.isNull("excuseReason")){
                Text(stringResource(R.string.excuse_reason),style=MaterialTheme.typography.titleSmall)
                Text(isolate(data.getString("excuseReason")))
                if(!data.isNull("excuseNote")){Text(stringResource(R.string.excuse_note),style=MaterialTheme.typography.titleSmall);Text(isolate(data.getString("excuseNote")))}
                data.optJSONObject("excuseDocument")?.let{ScopedAttachmentDownload(model,LocalConfiguration.current.locales[0].language,"attendance",id,null,it,!busy)}
            }
            if(markable&&confirmedRow.isNull("confirmedArrivalAt")){
                val mayEdit=current&&confirmedRevision==revision&&!inheritedBusy&&!busy
                Text(stringResource(R.string.attendance_actual),style=MaterialTheme.typography.titleSmall)
                listOf("present" to R.string.attendance_actual_present,"late" to R.string.attendance_actual_late).forEach{(option,label)->
                    PolishRow(title=stringResource(label),selected=option==picked,enabled=mayEdit,onClick={picked=option;review=null})
                }
                val option=picked
                if(option!=null){
                    ActiveTask(preventBack=busy)
                    if(review!=confirmedRevision)TextButton(enabled=mayEdit,onClick={review=confirmedRevision;stale=false}){
                        Text(stringResource(R.string.attendance_actual))
                    }else SchoolSubmit(mayEdit,R.string.attendance_actual_save,success=null){
                        val expected=confirmedRevision
                        if(busy||latestBusy||latestScope!=Triple(true,true,expected))return@SchoolSubmit
                        onDispatch dispatch@{
                            if(busy||latestScope!=Triple(true,true,expected))return@dispatch
                            busy=true
                            try{
                                val result=model.schoolCommand(attempts,"$path/confirm-arrival","POST",
                                    JSONObject().put("status",option).put("revision",expected).put("confirm",true)){ receipt->
                                    check(arrivalMatches(receipt,id,sheetId,option))
                                }
                                changed(result.getJSONObject("row"))
                                recorded=true;stale=false;retry++
                            }catch(error:HttpFailure){
                                if(error.code!="stale_revision")throw error
                                stale=true;retry++
                            }finally{review=null;busy=false}
                        }
                    }
                }
            }
            if(!recorded&&!confirmedRow.isNull("confirmedArrivalAt"))Text(stringResource(R.string.attendance_arrival))
        }
    }
}

@Composable
internal fun WatchAttendance(model:IdentityViewModel,path:String,sheetId:String?,patch:(List<JSONObject>)->Unit,refresh:()->Unit){
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    val update by rememberUpdatedState(patch)
    val reload by rememberUpdatedState(refresh)
    LaunchedEffect(model,path,sheetId,lifecycle){
        if(sheetId==null)return@LaunchedEffect
        lifecycle.repeatOnLifecycle(Lifecycle.State.STARTED){
            var cursor:String?=null
            suspend fun process(packet:JSONObject){
                val baseline=cursor==null
                val position=packet.getString("cursor")
                cursor=maxOf(cursor?.toLongOrNull()?:0L,position.toLong()).toString()
                val ids=packet.getJSONArray("rows").tableRows().filter{it.getString("sheetId")==sheetId}
                    .map{it.getString("rowId")}.distinct()
                if(baseline||ids.isEmpty()||ids.size>8)reload()
                else {
                    try {
                        val replies=ids.map{model.timetableObject("/attendance/rows/$it")}
                        if(replies.any{it.getString("sheetId")!=sheetId})reload()
                        else update(replies.map{it.getJSONObject("row")})
                    }catch(error:CancellationException){throw error}
                    catch(_:Exception){reload()}
                }
            }
            try{
                while(isActive){
                    model.attendanceNoticeStream(path,cursor).collect{process(it)}
                    delay(300)
                }
            }catch(error:CancellationException){throw error}
            catch(error:HttpFailure){
                if(error.status in listOf(403,404)){reload();return@repeatOnLifecycle}
            }catch(_:Exception){ /* Authenticated conditional polling handles temporary stream failures. */ }
            var ticks=0
            while(isActive){
                try{
                    val packet=model.timetableObject("$path/changes"+(cursor?.let{"?after=$it"} ?: ""))
                    val baseline=cursor==null
                    cursor=packet.getString("cursor")
                    val ids=packet.getJSONArray("rows").tableRows().filter{it.getString("sheetId")==sheetId}
                        .map{it.getString("rowId")}.distinct()
                    if(baseline||ids.size>8||ticks%5==0)reload()
                    else if(ids.isNotEmpty()){
                        val replies=ids.map{model.timetableObject("/attendance/rows/$it")}
                        if(replies.any{it.getString("sheetId")!=sheetId})reload()
                        else update(replies.map{it.getJSONObject("row")})
                    }
                }catch(error:CancellationException){throw error}
                catch(error:HttpFailure){
                    if(error.status in listOf(401,403,404)){reload();break}
                    reload()
                }catch(_:Exception){ /* The next poll retries while this sheet remains active. */ }
                ticks++
                delay(3_500)
            }
        }
    }
}
