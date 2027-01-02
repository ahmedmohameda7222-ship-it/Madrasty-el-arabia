package de.madrasty.app.comms

import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.SchoolIconButton
import de.madrasty.app.ui.schoolDisabledContainer
import de.madrasty.app.ui.schoolOnDisabled
import androidx.compose.foundation.layout.Box
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.ui.ConfirmedAt
import de.madrasty.app.ui.Notice
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.LocalContentColor
import androidx.compose.foundation.clickable
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Surface
import androidx.compose.material3.Icon
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.runtime.withFrameNanos
import kotlinx.coroutines.delay
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import de.madrasty.app.ui.PolishGroup
import androidx.compose.ui.platform.LocalConfiguration
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.academics.AcademicLongField
import de.madrasty.app.academics.string
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import kotlinx.coroutines.flow.collect
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

@Composable
internal fun ReportChatMessage(model:IdentityViewModel,thread:String,message:String,initiallyOpen:Boolean=false){
    val coroutine=rememberCoroutineScope()
    var open by remember{mutableStateOf(initiallyOpen)}
    var reason by remember{mutableStateOf("")}
    var requestId by remember{mutableStateOf<String?>(null)}
    var busy by remember{mutableStateOf(false)}
    var sent by remember{mutableStateOf(false)}
    var error by remember{mutableStateOf<Int?>(null)}
    if(sent)Text(stringResource(R.string.chat_report_sent))
    else if(!open)TextButton(onClick={open=true}){Text(stringResource(R.string.chat_report_message))}
    if(open)AlertDialog(
        onDismissRequest={if(!busy)open=false},
        title={Text(stringResource(R.string.chat_report_message))},
        text={Column(verticalArrangement=Arrangement.spacedBy(8.dp)){
            if(!busy)AcademicLongField(R.string.chat_report_reason,reason,500){reason=it;requestId=null}
            else Text(isolate(reason))
            error?.let{Text(stringResource(it))}
        }},
        confirmButton={
            TextButton(enabled=!busy&&reason.isNotBlank(),onClick={
                val id=requestId?:UUID.randomUUID().toString()
                requestId=id;busy=true;error=null
                coroutine.launch{
                    try{
                        val data=JSONObject().put("threadId",thread).put("messageId",message).put("reason",reason.trim())
                        model.schoolRequest("/message-reports",data,"POST",id)
                        open=false;sent=true;reason=""
                    }catch(cancelled:CancellationException){throw cancelled}
                    catch(problem:HttpFailure){
                        error=if(problem.status in listOf(401,403,404))R.string.chat_media_expired else R.string.generic_error
                    }catch(_:Exception){error=R.string.generic_error}
                    finally{busy=false}
                }
            }){Text(stringResource(R.string.chat_report_submit))}
        },
        dismissButton={TextButton(enabled=!busy,onClick={open=false;error=null}){Text(stringResource(R.string.back))}},
    )
}

internal suspend fun IdentityViewModel.mayReviewChatReports()=
    decodeData(schoolRequest("/message-reports/access")){data->(data as JSONObject).getBoolean("allowed")}.data

// Transient navigation metadata only; records, cursors and media are always re-read.
internal data class ReportBrowsePosition(
    val selected:String?,val loadedCount:Int,val listKey:String?,val listOffset:Int,
    val detailOffset:Int,val returnId:String?,val focusId:String?,
)

@Composable
internal fun ReportQueue(model:IdentityViewModel,close:()->Unit,initialBrowse:ReportBrowsePosition?,rememberBrowse:(ReportBrowsePosition?)->Unit,exactReport:String?=null){
    // The workspace is keyed by the actual SchoolPartition; this is transient view state only.
    val scope=rememberCoroutineScope()
    val resume=remember{initialBrowse?.takeIf{exactReport==null||it.selected==exactReport}}
    var loadedDepth by remember{mutableIntStateOf(resume?.loadedCount?:0)}
    var restoreList by remember{mutableStateOf(resume!=null)}
    var restoreDetail by remember{mutableStateOf(resume?.selected!=null)}
    var items by remember{mutableStateOf<List<JSONObject>?>(null)}
    var cursor by remember{mutableStateOf<String?>(null)}
    var selected by remember{mutableStateOf(exactReport?:resume?.selected)}
    var report by remember{mutableStateOf<JSONObject?>(null)}
    var readFailure by remember{mutableStateOf<Int?>(null)}
    var pageFailure by remember{mutableStateOf<Int?>(null)}
    var denied by remember{mutableStateOf(false)}
    var busy by remember{mutableStateOf(false)}
    var reading by remember{mutableStateOf(true)}
    var reload by remember{mutableIntStateOf(0)}
    var listConfirmed by remember{mutableStateOf<String?>(null)}
    var detailConfirmed by remember{mutableStateOf<String?>(null)}
    var returnId by remember{mutableStateOf(if(resume?.selected==null)resume?.focusId else resume.returnId)}
    var viewFocus by remember{mutableStateOf(resume?.focusId)}
    var parkedListKey by remember{mutableStateOf(resume?.listKey)}
    var parkedListOffset by remember{mutableIntStateOf(resume?.listOffset?:0)}
    val listState=rememberLazyListState()
    val detailScroll=rememberScrollState()
    val stamp=DateTimeFormatter.ofLocalizedDateTime(FormatStyle.SHORT)
        .withLocale(LocalConfiguration.current.locales[0]).withZone(ZoneId.systemDefault())
    fun denyView(){
        items=null;report=null;cursor=null;listConfirmed=null;detailConfirmed=null;returnId=null;denied=true
        loadedDepth=0;selected=null;viewFocus=null;parkedListKey=null;parkedListOffset=0
        restoreList=false;restoreDetail=false;rememberBrowse(null)
    }
    fun retryRead(){if(!reading){reading=true;readFailure=null;reload++}}
    fun back(){
        if(denied||selected==null||exactReport!=null)close()
        else{selected=null;report=null;detailConfirmed=null;readFailure=null;pageFailure=null;reading=true}
    }
    BackHandler{if(!busy)back()}
    LaunchedEffect(selected,reload){
        if(denied){reading=false;return@LaunchedEffect}
        val ref=selected
        reading=true;readFailure=null
        try{
            if(ref==null){
                val target=items?.size?:loadedDepth
                val first=model.reportPage()
                var data=first.data
                var nextCursor=first.nextCursor
                val cursors=mutableSetOf<String>()
                while(data.size<target&&nextCursor!=null){
                    val next=nextCursor
                    check(next !in cursors){"Pagination cursor did not advance"}
                    cursors.add(next)
                    val more=model.reportPage(next)
                    check(more.nextCursor!=next){"Pagination cursor did not advance"}
                    data=(data+more.data).associateBy{it.getString("id")}.values.toList()
                    nextCursor=more.nextCursor
                }
                items=data;loadedDepth=data.size;cursor=nextCursor;listConfirmed=Instant.now().toString()
            }else{
                report=model.reportRecord(ref).also{check(it.getString("id")==ref)};detailConfirmed=Instant.now().toString()
            }
        }catch(cancelled:CancellationException){throw cancelled}
        catch(error:HttpFailure){
            if(error.status in listOf(401,403))denyView()
            else{
                if(ref!=null&&error.status==404){report=null;detailConfirmed=null}
                readFailure=R.string.generic_error
            }
        }catch(_:Exception){readFailure=R.string.generic_error}
        finally{reading=false}
    }
    val page=items
    LaunchedEffect(selected,reading,page,denied){
        if(selected==null&&!reading&&!denied&&page!=null){
            if(restoreList&&resume!=null){
                val key=resume.listKey
                val row=page.indexOfFirst{it.getString("id")==key}
                val index=when(key){"heading"->0;"read-status"->1;"more"->if(cursor!=null)page.size+2 else -1;else->if(row>=0)row+2 else -1}
                if(index>=0)listState.scrollToItem(index,resume.listOffset)
                else{listState.scrollToItem(0);returnId="heading"}
                restoreList=false
            }
            val target=returnId?:return@LaunchedEffect
            val index=page.indexOfFirst{it.getString("id")==target}
            if(index<0){returnId="heading";listState.scrollToItem(0)}
            else if(listState.layoutInfo.visibleItemsInfo.none{it.key==target})listState.scrollToItem(index+2)
        }
    }
    LaunchedEffect(report,reading,denied){
        if(restoreDetail&&report!=null&&!reading&&!denied){
            withFrameNanos{}
            detailScroll.scrollTo(resume?.detailOffset?.coerceIn(0,detailScroll.maxValue)?:0)
            restoreDetail=false
        }else if(restoreDetail&&!reading&&readFailure!=null)restoreDetail=false
    }
    LaunchedEffect(Unit){
        snapshotFlow{
            val ready=denied||(!reading&&!busy&&!restoreDetail&&!(restoreList&&selected==null))
            val listKey=if(selected==null)listState.layoutInfo.visibleItemsInfo.firstOrNull()?.key as? String else parkedListKey
            val listOffset=if(selected==null)listState.firstVisibleItemScrollOffset else parkedListOffset
            val validSelection=selected?.takeUnless{readFailure!=null&&report==null}
            ready to (if(denied)null else ReportBrowsePosition(validSelection,loadedDepth,listKey,listOffset,
                if(validSelection!=null)detailScroll.value else 0,returnId,if(validSelection==null)viewFocus?.takeIf{it=="heading"||items.orEmpty().any{entry->entry.getString("id")==it}} else viewFocus))
        }.collect{(ready,position)->if(ready)rememberBrowse(position)}
    }
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding(),horizontalAlignment=Alignment.CenterHorizontally){
      Column(Modifier.widthIn(max=760.dp).fillMaxWidth().weight(1f).padding(horizontal=16.dp)){
        if(denied){
            ReportCompactHeader(::back,true)
            AsyncSurface<Unit>(AsyncState.Forbidden()){}
        }else if(selected!=null){
            ReportCompactHeader(::back,!busy)
            Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(detailScroll).padding(bottom=12.dp),
                verticalArrangement=Arrangement.spacedBy(24.dp)){
                val entry=report
                ReportReadFeedback(reading,readFailure,entry!=null,detailConfirmed,SkeletonShape.Detail,::retryRead)
                if(entry!=null)key(entry.getString("id")){
                    MessageReportDetail(model,entry,stamp,readBlocked=reading||readFailure!=null,
                        initialFocus=if(entry.getString("id")==resume?.selected&&restoreDetail)resume?.focusId?:"status" else null,
                        onFocus={viewFocus=it},updated={value->report=value;items=items?.map{if(it.getString("id")==value.getString("id"))value else it};detailConfirmed=Instant.now().toString()},
                        scopeLost=::denyView,updating={busy=it},refresh=::retryRead)
                }
            }
        }else{
            LazyColumn(state=listState,modifier=Modifier.fillMaxSize(),contentPadding=PaddingValues(bottom=12.dp)){
                item(key="heading"){
                    Column(Modifier.fillMaxWidth().padding(bottom=24.dp)){
                        Row(Modifier.fillMaxWidth().heightIn(min=64.dp),verticalAlignment=Alignment.CenterVertically){ReportBackAction(::back,!busy)}
                        ReportRestoreFocus(returnId=="heading",!reading,{returnId=null}){focusModifier->
                            Text(stringResource(R.string.chat_reports),modifier=focusModifier.heightIn(min=48.dp).onFocusChanged{if(it.isFocused)viewFocus="heading"}.focusable().semantics{heading()},style=MaterialTheme.typography.headlineLarge)
                        }
                    }
                }
                item(key="read-status"){
                    Column(Modifier.fillMaxWidth()){
                        ReportReadFeedback(reading,readFailure,page!=null,listConfirmed,SkeletonShape.Queue,::retryRead)
                        if(page!=null&&page.isEmpty())Notice(stringResource(R.string.chat_report_empty))
                    }
                }
                itemsIndexed(page.orEmpty(),key={_,item->item.getString("id")}){index,item->
                    val id=item.getString("id")
                    val label=stringResource(reportStatus(item.getString("state")))
                    val date=runCatching{stamp.format(Instant.parse(item.getString("createdAt")))}.getOrDefault(item.getString("createdAt"))
                    val enabled=!busy&&!reading
                    val openLabel=stringResource(R.string.chat_report_open)
                    ReportLazyRow(index==0,index==page.orEmpty().lastIndex,enabled){
                        val supporting=if(enabled)MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.schoolOnDisabled
                        ReportRestoreFocus(returnId==id,enabled,{returnId=null}){focusModifier->
                            Row(focusModifier.onFocusChanged{if(it.isFocused)viewFocus=id}.fillMaxWidth().heightIn(min=72.dp).clickable(enabled=enabled,role=Role.Button,onClickLabel=openLabel){
                                parkedListKey=listState.layoutInfo.visibleItemsInfo.firstOrNull()?.key as? String
                                parkedListOffset=listState.firstVisibleItemScrollOffset
                                scope.launch{detailScroll.scrollTo(0)}
                                viewFocus="status";returnId=id;selected=id;report=null;detailConfirmed=null;readFailure=null;pageFailure=null;reading=true
                            }.padding(horizontal=16.dp,vertical=12.dp),verticalAlignment=Alignment.CenterVertically){
                                Column(Modifier.weight(1f),verticalArrangement=Arrangement.spacedBy(4.dp)){
                                    Text(label,style=MaterialTheme.typography.titleSmall)
                                    Text(isolate(date),style=MaterialTheme.typography.bodyMedium,color=supporting)
                                }
                                Spacer(Modifier.width(8.dp))
                                Icon(painterResource(R.drawable.ic_chevron_end),null,Modifier.size(16.dp),tint=supporting)
                            }
                        }
                    }
                }
                cursor?.let{next->item(key="more"){
                    Column(Modifier.fillMaxWidth().padding(top=24.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                        SchoolButton(label=stringResource(R.string.chat_report_more),enabled=!busy&&!reading&&readFailure==null,
                            busy=busy,reserveBusy=true,busyLabel=stringResource(R.string.loading),onClick={
                                if(!busy&&!reading&&readFailure==null){
                                    busy=true;pageFailure=null
                                    scope.launch{
                                        try{
                                            val result=model.reportPage(next)
                                            check(result.nextCursor!=next){"Pagination cursor did not advance"}
                                            items=(items.orEmpty()+result.data).associateBy{it.getString("id")}.values.toList()
                                            loadedDepth=items.orEmpty().size;cursor=result.nextCursor;listConfirmed=Instant.now().toString()
                                        }catch(cancelled:CancellationException){throw cancelled}
                                        catch(error:HttpFailure){
                                            if(error.status in listOf(401,403))denyView() else pageFailure=R.string.generic_error
                                        }catch(_:Exception){pageFailure=R.string.generic_error}
                                        finally{busy=false}
                                    }
                                }
                            })
                        pageFailure?.let{Text(stringResource(it),color=MaterialTheme.colorScheme.error,modifier=Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
                    }
                }}
            }
        }
    }
    }
}

@Composable
private fun ReportBackAction(back:()->Unit,enabled:Boolean){
    SchoolIconButton(onClick=back,enabled=enabled,modifier=if(!enabled)Modifier.background(MaterialTheme.colorScheme.schoolDisabledContainer,CircleShape) else Modifier){
        Icon(painterResource(R.drawable.ic_comms_back),stringResource(R.string.back),Modifier.size(24.dp),
            tint=if(enabled)LocalContentColor.current else MaterialTheme.colorScheme.schoolOnDisabled)
    }
}

@Composable
private fun ReportCompactHeader(back:()->Unit,enabled:Boolean){
    Row(Modifier.fillMaxWidth().heightIn(min=64.dp),horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){
        ReportBackAction(back,enabled)
        Text(stringResource(R.string.chat_reports),Modifier.weight(1f).semantics{heading()},style=MaterialTheme.typography.titleLarge)
    }
}

@Composable
private fun ReportReadFeedback(reading:Boolean,failure:Int?,retained:Boolean,confirmedAt:String?,shape:SkeletonShape,retry:()->Unit){
    if(retained)Box(Modifier.fillMaxWidth()){
        // Measure the actual localized alternatives in both states; invisible
        // measurement text never enters the accessibility tree.
        for(label in listOf(R.string.refreshing,R.string.still_loading)){
            Text(stringResource(label),Modifier.fillMaxWidth().alpha(0f).clearAndSetSemantics{},style=MaterialTheme.typography.bodyMedium)
        }
        if(reading){
            var delayed by remember{mutableStateOf(false)}
            var slow by remember{mutableStateOf(false)}
            LaunchedEffect(Unit){delay(180);delayed=true;delay(2320);slow=true}
            if(delayed)Text(stringResource(if(slow)R.string.still_loading else R.string.refreshing),
                modifier=Modifier.fillMaxWidth().semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodyMedium)
        }
    }
    if(reading&&!retained)AsyncSurface<Unit>(AsyncState.InitialLoading(shape)){}
    else if(failure!=null)Column(Modifier.fillMaxWidth().padding(bottom=12.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
        AsyncSurface<Unit>(AsyncState.Error(retry,stringResource(failure))){}
        if(retained&&confirmedAt!=null)ConfirmedAt(confirmedAt)
    }
}

@Composable
private fun ReportLazyRow(first:Boolean,last:Boolean,enabled:Boolean,content:@Composable ()->Unit){
    Surface(Modifier.fillMaxWidth(),shape=RoundedCornerShape(
        topStart=if(first)16.dp else 0.dp,topEnd=if(first)16.dp else 0.dp,
        bottomStart=if(last)16.dp else 0.dp,bottomEnd=if(last)16.dp else 0.dp),
        color=if(enabled)MaterialTheme.colorScheme.surface else MaterialTheme.colorScheme.schoolDisabledContainer,
        contentColor=if(enabled)MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.schoolOnDisabled){
        Column{if(!first)HorizontalDivider(Modifier.padding(start=16.dp,end=16.dp));content()}
    }
}

@Composable
private fun ReportRestoreFocus(requested:Boolean,enabled:Boolean,restored:()->Unit,content:@Composable (Modifier)->Unit){
    val focus=remember{FocusRequester()}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    content(Modifier.focusRequester(focus).focusProperties{canFocus=enabled})
    LaunchedEffect(requested,windowFocused,enabled){
        if(requested&&windowFocused&&enabled){withFrameNanos{};if(focus.requestFocus())restored()}
    }
}

@Composable
private fun MessageReportDetail(
    model:IdentityViewModel,report:JSONObject,stamp:DateTimeFormatter,readBlocked:Boolean,initialFocus:String?,onFocus:(String)->Unit,
    updated:(JSONObject)->Unit,scopeLost:()->Unit,updating:(Boolean)->Unit,refresh:()->Unit,
){
    val scope=rememberCoroutineScope()
    val id=report.getString("id")
    val revision=report.getInt("revision")
    val state=report.getString("state")
    var pendingAction by remember(id){mutableStateOf<String?>(null)}
    val busy=pendingAction!=null
    var confirmation by remember(id){mutableStateOf(false)}
    val attachments=report.getJSONArray("attachments")
    val validFocus=when(initialFocus){
        "in_review"->if(state=="pending")initialFocus else "status"
        "resolved","dismissed","redact"->if(state in listOf("pending","in_review"))initialFocus else "status"
        null->null
        else->initialFocus.takeIf{candidate->candidate.startsWith("media:")&&(0 until attachments.length()).any{i->"media:"+attachments.getJSONObject(i).getString("id")==candidate}}?:"status"
    }
    var focusTarget by remember(id){mutableStateOf(validFocus)}
    LaunchedEffect(state,readBlocked,focusTarget){
        if(!readBlocked&&(focusTarget=="in_review"&&state!="pending"||
            focusTarget in listOf("resolved","dismissed","redact")&&state !in listOf("pending","in_review")))focusTarget="status"
    }
    fun cancelConfirmation(){confirmation=false;focusTarget="redact"}
    var command by remember(id){mutableStateOf<Pair<String,String>?>(null)}
    var failure by remember(id){mutableStateOf<Int?>(null)}
    fun change(next:String,redact:Boolean=false){
        if(busy||readBlocked)return
        val intent="$revision/$next/$redact"
        val requestId=command?.takeIf{it.first==intent}?.second?:UUID.randomUUID().toString()
        command=intent to requestId
        pendingAction=if(redact)"redact" else next;updating(true);failure=null
        scope.launch{
            try{
                val body=JSONObject().put("state",next).put("revision",revision)
                if(redact)body.put("action","redact")
                val result=model.schoolRequest("/message-reports/$id",body,"PATCH",requestId)
                val confirmed=decodeData(result){it as JSONObject}.data
                check(confirmed.getString("id")==id&&confirmed.getInt("revision")==revision+1&&confirmed.getString("state")==next&&
                    (if(next=="in_review")confirmed.isNull("action")else confirmed.optString("action")== (if(redact)"redact" else "none")))
                updated(confirmed);command=null;focusTarget="status"
            }catch(cancelled:CancellationException){throw cancelled}
            catch(error:HttpFailure){
                if(error.status in listOf(401,403,404))scopeLost()
                else{
                    failure=R.string.generic_error
                    if(error.code=="stale_revision")refresh()
                    if(redact)focusTarget="redact"
                }
            }catch(_:Exception){failure=R.string.generic_error;if(redact)focusTarget="redact"}
            finally{pendingAction=null;updating(false)}
        }
    }
    if(confirmation||busy)ActiveTask()
    PolishGroup{
        Column(Modifier.fillMaxWidth().padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
            ReportRestoreFocus(focusTarget=="status",!busy&&!confirmation&&!readBlocked,{focusTarget=null}){focusModifier->
                Text(stringResource(reportStatus(state)),modifier=focusModifier.onFocusChanged{if(it.isFocused)onFocus("status")}.focusable().semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.titleSmall)
            }
            Text(stringResource(R.string.chat_report_reason),modifier=Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
            Text(isolate(report.getString("reason")))
            val date=runCatching{stamp.format(Instant.parse(report.getString("messageCreatedAt")))}.getOrDefault(report.getString("messageCreatedAt"))
            Text((report.string("authorName")?.let(::isolate)?:stringResource(R.string.chat_school))+" · "+isolate(date),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
            report.string("messageBody")?.let{Text(isolate(it))}
            for(index in 0 until attachments.length()){
                val item=attachments.getJSONObject(index)
                val mediaId=item.getString("id")
                key(mediaId){ReportRestoreFocus(focusTarget=="media:$mediaId",!busy&&!readBlocked,{focusTarget=null}){focusModifier->
                    PrivateChatMedia(model,"/message-reports/$id/media/$mediaId",ChatMediaKind.read(item.getString("kind")),
                        openerModifier=focusModifier.onFocusChanged{if(it.isFocused)onFocus("media:$mediaId")})
                }}
            }
        }
    }
    if(state in listOf("pending","in_review"))FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
        if(state=="pending")ReportRestoreFocus(focusTarget=="in_review",!busy&&!readBlocked,{focusTarget=null}){focusModifier->
            SchoolButton(label=stringResource(R.string.chat_report_review),modifier=focusModifier.onFocusChanged{if(it.isFocused)onFocus("in_review")},enabled=!busy&&!readBlocked,busy=pendingAction=="in_review",reserveBusy=true,variant=SchoolButtonVariant.Primary,onClick={change("in_review")})
        }
        ReportRestoreFocus(focusTarget=="resolved",!busy&&!readBlocked,{focusTarget=null}){focusModifier->
            SchoolButton(label=stringResource(R.string.chat_report_close),modifier=focusModifier.onFocusChanged{if(it.isFocused)onFocus("resolved")},enabled=!busy&&!readBlocked,busy=pendingAction=="resolved",reserveBusy=true,variant=if(state=="pending")SchoolButtonVariant.Secondary else SchoolButtonVariant.Primary,onClick={change("resolved")})
        }
        ReportRestoreFocus(focusTarget=="dismissed",!busy&&!readBlocked,{focusTarget=null}){focusModifier->
            SchoolButton(label=stringResource(R.string.chat_report_dismiss),modifier=focusModifier.onFocusChanged{if(it.isFocused)onFocus("dismissed")},enabled=!busy&&!readBlocked,busy=pendingAction=="dismissed",reserveBusy=true,onClick={change("dismissed")})
        }
        ReportRestoreFocus(focusTarget=="redact",!busy&&!confirmation&&!readBlocked,{focusTarget=null}){focusModifier->
            SchoolButton(label=stringResource(R.string.chat_report_redact),modifier=focusModifier.onFocusChanged{if(it.isFocused)onFocus("redact")},enabled=!busy&&!readBlocked,busy=pendingAction=="redact",reserveBusy=true,variant=SchoolButtonVariant.Destructive,onClick={focusTarget=null;confirmation=true})
        }
    }
    if(confirmation)Dialog(
        onDismissRequest={if(!busy)cancelConfirmation()},
        properties=DialogProperties(usePlatformDefaultWidth=false),
    ){
        Box(Modifier.fillMaxWidth().padding(horizontal=16.dp),contentAlignment=Alignment.Center){
            Surface(Modifier.widthIn(max=480.dp).fillMaxWidth(),shape=RoundedCornerShape(28.dp),color=MaterialTheme.colorScheme.surface){
                Column(Modifier.verticalScroll(rememberScrollState()).padding(24.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                    Text(stringResource(R.string.chat_report_confirm_redact),Modifier.semantics{heading()},style=MaterialTheme.typography.titleLarge)
                    var defaultAssigned by remember{mutableStateOf(false)}
                    FlowRow(horizontalArrangement=Arrangement.spacedBy(12.dp,Alignment.End),verticalArrangement=Arrangement.spacedBy(12.dp)){
                        ReportRestoreFocus(!defaultAssigned,!busy,{defaultAssigned=true}){focusModifier->
                            SchoolButton(label=stringResource(R.string.cancel),modifier=focusModifier,enabled=!busy,onClick=::cancelConfirmation)
                        }
                        SchoolButton(label=stringResource(R.string.chat_report_redact),enabled=!busy&&!readBlocked,variant=SchoolButtonVariant.Destructive,onClick={confirmation=false;change("resolved",true)})
                    }
                }
            }
        }
    }
    failure?.let{Text(stringResource(it),color=MaterialTheme.colorScheme.error,modifier=Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
}

private fun reportStatus(state:String)=when(state){
    "pending"->R.string.chat_report_pending
    "in_review"->R.string.chat_report_in_review
    "resolved"->R.string.chat_report_resolved
    else->R.string.chat_report_dismissed
}
private suspend fun IdentityViewModel.reportRecord(id:String)=decodeData(schoolRequest("/message-reports/$id")){it as JSONObject}.data
private suspend fun IdentityViewModel.reportPage(cursor:String?=null)=decodeData(
    schoolRequest("/message-reports?limit=24"+(cursor?.let{"&cursor=${Uri.encode(it)}"}?:"")),
){(it as JSONArray).let{records->List(records.length(),records::getJSONObject)}}
