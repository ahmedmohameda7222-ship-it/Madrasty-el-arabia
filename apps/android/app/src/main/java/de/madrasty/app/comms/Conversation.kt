package de.madrasty.app.comms

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.positionChanged
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.layout.positionInWindow
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.semantics.onLongClick
import androidx.compose.ui.semantics.text
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import de.madrasty.app.ui.ConfirmedAt
import de.madrasty.app.ui.SkeletonShape
import android.icu.lang.UCharacter
import android.icu.lang.UProperty
import android.icu.text.BreakIterator
import de.madrasty.app.ui.releaseSchoolDrag
import android.net.Uri
import android.content.ClipData
import android.content.ClipboardManager
import android.os.PersistableBundle
import android.os.Build
import androidx.compose.foundation.combinedClickable
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.sizeIn
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.ui.Alignment
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.material3.Icon
import androidx.compose.ui.res.painterResource
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.OutlinedTextFieldDefaults
import de.madrasty.app.ui.Persona
import androidx.compose.material3.Surface
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import de.madrasty.app.ui.PolishModalSheet
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import de.madrasty.app.R
import de.madrasty.app.academics.string
import de.madrasty.app.api.WirePage
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.Field
import de.madrasty.app.school.Submit
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.LocalScreenMode
import de.madrasty.app.ui.ScreenKind
import de.madrasty.app.ui.ScreenMode
import de.madrasty.app.ui.isolate
import java.util.UUID
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.FormatStyle
import androidx.compose.ui.platform.LocalConfiguration
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

private fun nativeMessageReceipt(value:JSONObject,thread:String,request:String)=
    value.optString("threadId")==thread&&value.optString("clientMessageId")==request&&
        value.optBoolean("own")&&value.optString("source")=="human"

private fun nativeThreadRows(values:List<JSONObject>,thread:String):List<JSONObject>{
    if(values.any{it.optString("threadId")!=thread}||values.map{it.getString("id")}.toSet().size!=values.size)
        throw HttpFailure(404,"not_found")
    return values
}

internal data class Outgoing(val id:String,val body:String,val replyTo:String?,val media:String?,val pending:Boolean)

internal data class NativeChatDraft(val body:String,val quote:JSONObject?=null,val requestId:String?=null,val retry:Outgoing?=null,val openMedia:Boolean=false,val openVoice:Boolean=false)
// In-memory only; the owning SchoolNavigation is keyed by account/session/persona.
internal class NativeChatDrafts {
    private val drafts=mutableMapOf<String,NativeChatDraft>()
    private val activeComposer = mutableStateMapOf<String,Unit>()
    fun canLeave(id: String) = id !in activeComposer
    fun composerActive(id: String, active: Boolean) {
        if (active) activeComposer[id]=Unit else activeComposer.remove(id)
    }
    fun read(id:String)=drafts[id]
    fun write(id:String,value:NativeChatDraft){
        if(value.body.isEmpty()&&value.quote==null&&value.requestId==null&&!value.openMedia&&!value.openVoice)drafts.remove(id)
        else drafts[id]=value
    }
    fun remove(id:String){drafts.remove(id)}
    fun acknowledge(id:String,requestId:String){if(drafts[id]?.requestId==requestId)drafts.remove(id)}
}
@Composable
internal fun Conversation(model:IdentityViewModel,thread:JSONObject,modifier:Modifier=Modifier,drafts:NativeChatDrafts,
    optionsOpen:Boolean=false,closeOptions:()->Unit={},readable:Boolean=true,onDenied:()->Unit={},changed:()->Unit){
    val id=thread.getString("id")
    val path="/threads/$id"
    val restored=remember(id){drafts.read(id)}
    LaunchedEffect(id){drafts.read(id)?.takeIf{it.openMedia||it.openVoice}?.let{drafts.write(id,it.copy(openMedia=false,openVoice=false))}}
    var typed by remember(id){mutableStateOf(restored?.body.orEmpty())}
    var quote by remember(id){mutableStateOf(restored?.quote)}
    fun editDraft(value:String,reply:JSONObject?=quote){typed=value;quote=reply;drafts.write(id,NativeChatDraft(value,reply))}
    var term by remember(id){mutableStateOf("")}
    var search by remember(id){mutableStateOf("")}
    var outgoing by remember(id){mutableStateOf(restored?.retry?.copy(pending=false))}
    var acknowledged by remember(id){mutableStateOf<JSONObject?>(null)}
    var attachment by remember(id){mutableStateOf(restored?.retry?.media)}
    var consumed by remember(id){mutableStateOf<String?>(null)}
    var preparing by remember(id){mutableStateOf(false)}
    var forbidden by remember(id){mutableStateOf(false)}
    var sendingInFlight by remember(id){mutableStateOf(false)}
    val canSend=readable&&thread.optBoolean("canReply")&&!forbidden
    val latestCanSend by rememberUpdatedState(canSend)
    val uncertainAttachment=outgoing?.pending==false&&outgoing?.media!=null
    val composerFrozen=preparing||attachment!=null||sendingInFlight
    val protectComposer = !forbidden && (preparing || attachment != null && !uncertainAttachment || sendingInFlight || outgoing?.pending == true)
    DisposableEffect(drafts, id, protectComposer) {
        drafts.composerActive(id, protectComposer)
        onDispose { drafts.composerActive(id, false) }
    }
    var archived by remember(id,thread.optBoolean("archived")){mutableStateOf(thread.optBoolean("archived"))}
    var pinned by remember(id,thread.optBoolean("pinned")){mutableStateOf(thread.optBoolean("pinned"))}
    var muted by remember(id,thread.optBoolean("muted")){mutableStateOf(thread.optBoolean("muted"))}
    val scope=rememberCoroutineScope()
    fun deny(){drafts.remove(id);forbidden=true;typed="";quote=null;outgoing=null;acknowledged=null;attachment=null;onDenied()}
    fun clearSent(message:Outgoing){
        drafts.acknowledge(id,message.id)
        if(outgoing?.id!=message.id)return
        outgoing=null;typed="";quote=null
        if(message.media!=null){consumed=message.media;attachment=null}
    }
    fun recognize(rows:List<JSONObject>){
        val pending=outgoing?:return
        if(rows.any{nativeMessageReceipt(it,id,pending.id)})clearSent(pending)
    }
    fun send(media:String?){
        if(sendingInFlight||outgoing?.pending==true||!latestCanSend)return
        val sending=outgoing?.copy(pending=true)?:Outgoing(UUID.randomUUID().toString(),typed.trim(),quote?.getString("id"),media,true)
        sendingInFlight=true;outgoing=sending
        drafts.write(id,NativeChatDraft(typed,quote,sending.id,sending))
        scope.launch{
            try{
                val body=JSONObject().put("clientMessageId",sending.id)
                if(sending.body.isNotEmpty())body.put("body",sending.body)
                sending.media?.let{body.put("attachmentIds",JSONArray(listOf(it)))}
                sending.replyTo?.let{body.put("replyToId",it)}
                val result=model.chatCommand("$path/messages",body,"POST",sending.id)
                check(nativeMessageReceipt(result,id,sending.id))
                drafts.acknowledge(id,sending.id)
                if(!forbidden){
                    acknowledged=result
                    if(outgoing?.id==sending.id)clearSent(sending)
                }
            }catch(error:CancellationException){throw error}
            catch(error:HttpFailure){
                if(error.denied)deny()
                else if(outgoing?.id==sending.id){outgoing=sending.copy(pending=false);if(error.status==409)changed()}
            }
            catch(_:Exception){if(outgoing?.id==sending.id)outgoing=sending.copy(pending=false)}
            finally{sendingInFlight=false}
        }
    }
    if(forbidden){
        AsyncSurface<Unit>(AsyncState.Forbidden()){}
        return
    }
    val failed=outgoing?.pending==false
    var mediaOpen by remember(id){mutableStateOf(false)}
    LaunchedEffect(readable){if(!readable)mediaOpen=false}
    if (mediaOpen&&readable) {
        val mediaMode = remember(id) { ScreenMode(ScreenKind.Media) }
        key(model.session?.actor,id){
            CompositionLocalProvider(LocalScreenMode provides mediaMode) {
                SharedChatMediaDialog(model, id, { mediaOpen = false }, { mediaOpen = false; deny() })
            }
        }
    }
    Column(modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(6.dp)){
    var preferencePending by remember(id){mutableStateOf(false)}
    var preferenceFailure by remember(id){mutableStateOf(false)}
    suspend fun writePreference(key:String,next:Boolean){
        if(!readable||preferencePending||model.session?.actor?.persona==Persona.Guardian&&key=="archived")return
        preferencePending=true;preferenceFailure=false
        try{
            val result=model.chatCommand("$path/state",JSONObject().put(key,next),"PATCH")
            check(result.getBoolean(key)==next)
            archived=result.getBoolean("archived");pinned=result.getBoolean("pinned");muted=result.getBoolean("muted")
            changed()
        }catch(error:CancellationException){throw error}
        catch(error:HttpFailure){if(error.denied)deny()else preferenceFailure=true}
        catch(_:Exception){preferenceFailure=true}
        finally{preferencePending=false}
    }
    var retryTimeline by remember(id){mutableStateOf(0)}
    if(optionsOpen&&readable)PolishModalSheet(onDismiss=closeOptions) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
            Row(Modifier.fillMaxWidth(),verticalAlignment=Alignment.CenterVertically){
                Text(stringResource(R.string.chat_actions),Modifier.weight(1f).semantics{heading()},style=MaterialTheme.typography.titleLarge)
                TextButton(onClick=closeOptions,modifier=Modifier.heightIn(min=48.dp)){Text(stringResource(R.string.close))}
            }
            if(preferenceFailure)Text(stringResource(R.string.generic_error),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
            if(model.session?.actor?.persona!=Persona.Guardian)Submit(!preferencePending,if(archived)R.string.chat_restore else R.string.chat_archive,success=null){writePreference("archived",!archived)}
            Submit(!preferencePending,if(pinned)R.string.chat_unpin else R.string.chat_pin,success=null){writePreference("pinned",!pinned)}
            Submit(!preferencePending,if(muted)R.string.chat_unmute else R.string.chat_mute,success=null){writePreference("muted",!muted)}
            TextButton(onClick={retryTimeline++;changed()}){Text(stringResource(R.string.retry))}
            TextButton(onClick={mediaOpen=true;closeOptions()}){Text(stringResource(R.string.chat_shared_media))}
            if(model.session?.actor?.persona!=Persona.Guardian&&archived)Text(stringResource(R.string.chat_archived))
            Field(R.string.chat_search_thread,search){search=it.take(120)}
            TextButton(onClick={term=search.trim();closeOptions()}){Text(stringResource(R.string.staff_search))}
            if(term.isNotEmpty())TextButton(onClick={term="";search="";closeOptions()}){Text(stringResource(R.string.clear_filter))}
        }
    }
    val cleanScroll=rememberScrollState()
    val filteredScroll=key(term){rememberScrollState()}
    val timelineScroll=if(term.isEmpty())cleanScroll else filteredScroll
    val timelineAnchors=remember(id,term){NativeChatAnchors()}
    var prepend by remember(id,term){mutableStateOf<NativeChatAnchor?>(null)}
    LaunchedEffect(prepend,timelineScroll.maxValue){
        val anchor=prepend?:return@LaunchedEffect
        withFrameNanos{}
        timelineAnchors.restoreAnchor(anchor,timelineScroll)
        prepend=null
    }
    var previousExtent by remember(id,term){mutableStateOf(0)}
    val followThreshold=with(androidx.compose.ui.platform.LocalDensity.current){80.dp.roundToPx()}
    LaunchedEffect(id,term,timelineScroll.maxValue,prepend){
        val extent=timelineScroll.maxValue
        if(extent!=Int.MAX_VALUE){
            val changedExtent=extent!=previousExtent
            val follow=previousExtent==0||previousExtent-timelineScroll.value<=followThreshold
            previousExtent=extent
            if(changedExtent&&prepend==null&&follow&&term.isEmpty()&&!timelineScroll.isScrollInProgress)timelineScroll.scrollTo(extent)
        }
    }
    val motif=remember{PathParser().parsePathString(SchoolChatMotif).toPath()}
    val motifColor=MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha=.12f)
    val wallpaper=MaterialTheme.colorScheme.surface
    BoxWithConstraints(Modifier.weight(1f).fillMaxWidth().testTag("chat-timeline-viewport")
        .onGloballyPositioned{
            timelineAnchors.top=it.positionInRoot().y;timelineAnchors.bottom=timelineAnchors.top+it.size.height
        }.drawBehind{
        drawRect(wallpaper)
        val unit=1.dp.toPx()
        val tile=170.dp.toPx()
        var y=0f
        while(y<size.height){
            var x=0f
            while(x<size.width){
                withTransform({translate(left=x,top=y);scale(scaleX=unit,scaleY=unit,pivot=Offset.Zero)}){
                    drawPath(motif,color=motifColor,style=Stroke(width=1.4f,join=StrokeJoin.Round))
                }
                x+=tile
            }
            y+=tile
        }
    }){
    // The scroll child measures unbounded content but fills at least the
    // viewport. Bottom arrangement only consumes spare space for short chats.
    Column(Modifier.fillMaxWidth().verticalScroll(timelineScroll).testTag("chat-timeline-scroll").heightIn(min=maxHeight),verticalArrangement=Arrangement.spacedBy(8.dp,Alignment.Bottom)){
    key(id,term){
        MessageTimeline(model,thread,term,acknowledged,::deny,::recognize,readable=readable,retryTimeline=retryTimeline,
            anchors=timelineAnchors,onPrepend={prepend=timelineAnchors.captureAnchor()}){message->
            if(latestCanSend&&!composerFrozen&&!uncertainAttachment){editDraft(typed,message);outgoing=null}
        }
    }
    outgoing?.let{message->
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.End){
            Surface(shape=RoundedCornerShape(18.dp),color=MaterialTheme.colorScheme.primaryContainer){
                Column(Modifier.padding(12.dp)){
                    if(message.body.isNotEmpty())Text(isolate(message.body))
                    Text(stringResource(if(message.pending)R.string.chat_sending else R.string.chat_failed),
                        Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.labelSmall)
                }
            }
        }
    }
    }
    }
    if(term.isEmpty()&&timelineScroll.maxValue!=Int.MAX_VALUE&&timelineScroll.maxValue-timelineScroll.value>followThreshold){
        TextButton(onClick={scope.launch{timelineScroll.scrollTo(timelineScroll.maxValue)}},modifier=Modifier.align(Alignment.End).heightIn(min=48.dp)){Text(stringResource(R.string.chat_latest)+" ↓")}
    }
    if(!thread.optBoolean("canReply")){
        Text(stringResource(R.string.chat_read_only))
        return@Column
    }
    Column(Modifier.fillMaxWidth().heightIn(max=200.dp).verticalScroll(rememberScrollState()),verticalArrangement=Arrangement.spacedBy(4.dp)){
    val quoted=quote
    if(quoted!=null){
        Column(chatQuoteAccent()){
            Text(stringResource(R.string.chat_reply)+" · "+chatAuthor(quoted))
            quoted.string("body")?.let{Text(isolate(it.take(140)),maxLines=2,overflow=TextOverflow.Ellipsis)}
        }
        TextButton(enabled=canSend&&!composerFrozen&&!uncertainAttachment,onClick={editDraft(typed,null);outgoing=null}){Text(stringResource(R.string.chat_cancel_reply))}
    }
    MediaComposer(model,id,locked=!canSend||sendingInFlight||uncertainAttachment,consumed=consumed,initialMenuOpen=restored?.openMedia==true,initialVoice=restored?.openVoice==true,onReady={
        if(attachment!=it&&outgoing?.pending!=true)outgoing=null
        attachment=it
    },onBusy={preparing=it},onSendReady={send(it)}){recordVoice->
    val persona = model.session?.actor?.persona
    ChatInputField(typed, canSend&&!composerFrozen&&!uncertainAttachment, persona == Persona.Guardian || persona == Persona.Teacher) {
        editDraft(it)
        outgoing = null
    }
    ChatSendAction(enabled=canSend&&(typed.isNotBlank()||attachment!=null)&&!preparing&&!sendingInFlight,failed=failed,
        onRecord=recordVoice.takeIf{canSend&&typed.isBlank()&&attachment==null&&outgoing==null&&!preparing},
        busy=sendingInFlight,busyLabel=stringResource(R.string.chat_sending),onClick={
        send(attachment)
    })
    }
    }
    }
}

@Composable
internal fun RowScope.ChatInputField(value:String,enabled:Boolean,tonal:Boolean = false,change:(String)->Unit){
    val fieldColors = if (tonal) OutlinedTextFieldDefaults.colors(
        focusedContainerColor = MaterialTheme.colorScheme.surface,
        unfocusedContainerColor = MaterialTheme.colorScheme.surfaceVariant,
    ) else OutlinedTextFieldDefaults.colors()
    OutlinedTextField(value=value,onValueChange={change(it.take(4000))},enabled=enabled,
        modifier=Modifier.weight(1f).heightIn(min=48.dp,max=140.dp).testTag("chat-input"),shape=RoundedCornerShape(28.dp),minLines=1,maxLines=4,
        colors=fieldColors,
        placeholder={Text(stringResource(R.string.comms_first_message),maxLines=1)})
}

@Composable
internal fun ChatSendAction(enabled:Boolean,failed:Boolean,onRecord:(()->Unit)?=null,voiceMode:Boolean?=null,busy:Boolean=false,busyLabel:String?=null,modifier:Modifier=Modifier,onClick:()->Unit){
    val voice=(voiceMode?: (onRecord!=null))&&!failed
    val label=stringResource(if(voice)R.string.chat_voice_action else if(failed)R.string.chat_retry else R.string.chat_send)
    val pending=busyLabel?:stringResource(R.string.pending)
    FilledIconButton(enabled=(enabled||(voice&&onRecord!=null))&&!busy,onClick=if(voice)onRecord?:{} else onClick,
        modifier=modifier.size(48.dp).testTag(if(voice)"chat-voice-action" else "chat-send-action").semantics {
            contentDescription=label
            if(busy)stateDescription=pending
        }){
        if(busy)CircularProgressIndicator(Modifier.size(20.dp).clearAndSetSemantics {},strokeWidth=2.dp)
        else Icon(painterResource(if(voice)R.drawable.ic_comms_mic else if(failed)R.drawable.ic_comms_retry else R.drawable.ic_comms_send),contentDescription=null)
    }
}

private data class NativeChatAnchor(val id:String,val offset:Float)
private class NativeChatAnchors {
    private val rows=linkedMapOf<String,Pair<Float,Int>>()
    var top=0f
    var bottom=Float.POSITIVE_INFINITY
    fun measure(id:String,top:Float,size:Int){rows[id]=top to size}
    fun remove(id:String){rows.remove(id)}
    fun captureAnchor():NativeChatAnchor? {
        val row=rows.entries.filter{(_,geometry)->geometry.first+geometry.second>top&&geometry.first<bottom}.minByOrNull{it.value.first}?:return null
        return NativeChatAnchor(row.key,row.value.first-top)
    }
    suspend fun restoreAnchor(anchor:NativeChatAnchor,scroll:ScrollState){
        val row=rows[anchor.id]?:return
        val delta=kotlin.math.round(row.first-top-anchor.offset).toInt()
        if(delta!=0)scroll.scrollTo((scroll.value+delta).coerceIn(0,scroll.maxValue))
    }
}

@Composable
private fun MessageTimeline(
    model:IdentityViewModel,thread:JSONObject,term:String,ack:JSONObject?,deny:()->Unit,recognize:(List<JSONObject>)->Unit,
    readable:Boolean,retryTimeline:Int,anchors:NativeChatAnchors,onPrepend:()->Unit,reply:(JSONObject)->Unit,
){
    val id=thread.getString("id")
    val path="/threads/$id/messages?limit=30&timeline=true"+if(term.isEmpty())"" else "&q=${Uri.encode(term)}"
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    val coroutine=rememberCoroutineScope()
    val denied by rememberUpdatedState(deny)
    val recognizeLatest by rememberUpdatedState(recognize)
    val latestReadable by rememberUpdatedState(readable)
    var records by remember{mutableStateOf<List<JSONObject>?>(null)}
    var before by remember{mutableStateOf<String?>(null)}
    var read by remember{mutableStateOf(thread.getString("readThroughSeq").toLong())}
    var expanded by remember{mutableStateOf(false)}
    var needsRetry by remember{mutableStateOf(false)}
    var retainedOffline by remember{mutableStateOf(false)}
    var readCurrent by remember{mutableStateOf(false)}
    var olderCurrent by remember{mutableStateOf(false)}
    var quoteCurrent by remember{mutableStateOf(false)}
    var quoteMissing by remember{mutableStateOf(false)}
    var confirmedAt by remember{mutableStateOf<String?>(null)}
    var retry by remember{mutableStateOf(0)}
    var focus by remember{mutableStateOf<String?>(null)}
    var highest by remember{mutableStateOf<Long?>(null)}

    val actor=model.session?.actor
    val deliveredIds=remember(actor,id){mutableSetOf<String>()}
    // Only merged messages obtained from the authenticated, parsed response.
    LaunchedEffect(records,actor,id,readable){
        if(!readable)return@LaunchedEffect
        val ids=records.orEmpty().filter{it.getString("source")=="human"&&!it.optBoolean("own")}
            .map{it.getString("id")}.distinct().filter{it !in deliveredIds}
        for(batch in ids.chunked(100)){
            if(model.session?.actor!=actor||!latestReadable)break
            try{
                model.chatCommand("/threads/$id/delivery-acks",JSONObject().put("messageIds",JSONArray(batch)),"POST")
                if(model.session?.actor==actor)deliveredIds.addAll(batch)
            }catch(cancelled:kotlinx.coroutines.CancellationException){throw cancelled}
            catch(_:Exception){break}
        }
    }
    LaunchedEffect(ack){
        if(ack!=null&&ack.optString("threadId")==id&&term.isEmpty())records=mergeChat(records.orEmpty(),listOf(ack))
    }
    val push by schoolPushRevision.collectAsState()
    LaunchedEffect(path,retry,retryTimeline,model.attendanceNetworkRevision,push,actor,readable){
        if(!readable)return@LaunchedEffect
        do{
            if(lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)){
                readCurrent=true
                try{
                    val page=model.chatPage(path)
                    if(model.session?.actor!=actor||!latestReadable)return@LaunchedEffect
                    val received=nativeThreadRows(page.data,id)
                    val newest=received.maxOfOrNull { it.getString("sequence").toLong() }
                    var readVisible=received.filterNot { it.optBoolean("broadcastHistorical") }.maxOfOrNull { it.getString("sequence").toLong() }
                    val previous=highest
                    if(term.isEmpty()&&previous!=null&&newest!=null&&newest>previous){
                        var after:Long=previous
                        while(after<newest){
                            val gap=model.chatPage("/threads/$id/messages?limit=100&timeline=true&after=$after")
                            if(model.session?.actor!=actor||!latestReadable)return@LaunchedEffect
                            val covered=nativeThreadRows(gap.data,id)
                            val last=covered.maxOfOrNull{it.getString("sequence").toLong()}?:error("Missing conversation gap")
                            check(last>after)
                            records=mergeChat(records.orEmpty(),covered)
                            recognizeLatest(covered)
                            val shown=covered.filterNot{it.optBoolean("broadcastHistorical")}.maxOfOrNull{it.getString("sequence").toLong()}
                            if(shown!=null)readVisible=maxOf(readVisible?:0L,shown)
                            after=last;highest=last
                        }
                    }
                    if(newest!=null&&(highest?.let{newest>it}!=false))highest=newest
                    records=mergeChat(records.orEmpty(),received)
                    recognizeLatest(received)
                    if(!expanded)before=page.nextCursor
                    needsRetry=false;retainedOffline=false;confirmedAt=Instant.now().toString()
                    val through=readVisible
                    if(term.isEmpty()&&through!=null&&through>read&&latestReadable){
                        val result=model.chatCommand("/threads/$id/state",JSONObject().put("readThroughSeq",through.toString()),"PATCH")
                        if(model.session?.actor==actor)read=result.getString("readThroughSeq").toLong()
                    }
                }catch(error:CancellationException){throw error}
                catch(error:HttpFailure){
                    if(error.denied){records=null;denied();return@LaunchedEffect}
                    needsRetry=true;retainedOffline=false
                }catch(_:Exception){needsRetry=true;retainedOffline=!model.hasValidatedNetwork()}
                finally{readCurrent=false}
            }
            delay(5000)
        }while(true)
    }
    val rows=records
    if(rows==null){
        when{
            retainedOffline->AsyncSurface<Nothing>(AsyncState.Offline{if(!readCurrent)retry++}){}
            needsRetry->AsyncSurface<Nothing>(AsyncState.Error({if(!readCurrent)retry++})){}
            else->AsyncSurface<Nothing>(AsyncState.InitialLoading(SkeletonShape.Timeline)){}
        }
        return
    }
    val cursor=before
    if(cursor!=null)Submit(readable&&!olderCurrent,R.string.chat_older,success=null){
        if(olderCurrent||!latestReadable)return@Submit
        olderCurrent=true
        try{
            val page=model.chatPage("$path&before=${Uri.encode(cursor)}")
            if(model.session?.actor!=actor||!latestReadable)return@Submit
            val earlier=nativeThreadRows(page.data,id)
            check(page.nextCursor!=cursor)
            onPrepend()
            records=mergeChat(records.orEmpty(),earlier);before=page.nextCursor;expanded=true
            needsRetry=false;retainedOffline=false;confirmedAt=Instant.now().toString()
        }catch(error:HttpFailure){
            if(error.denied)denied()
            throw error
        }finally{olderCurrent=false}
    }
    if(rows.isEmpty())AsyncSurface<Nothing>(AsyncState.Empty(filtered=term.isNotEmpty())){}
    val dateLocale=LocalConfiguration.current.locales[0]
    val zone=ZoneId.systemDefault()
    val ordered=rows.sortedWith(compareBy<JSONObject>{it.getString("createdAt")}.thenBy{it.getString("sequence").toLong()})
    val days=ordered.map{Instant.parse(it.getString("createdAt")).atZone(zone).toLocalDate()}
    val direct=thread.optString("kind")=="direct"
    Column(Modifier.fillMaxWidth()){
    for((index,message) in ordered.withIndex()){
        val day=days[index]
        val newDay=day!=days.getOrNull(index-1)
        val samePrevious=!newDay&&sameChatSender(ordered.getOrNull(index-1),message,direct)
        val sameNext=day==days.getOrNull(index+1)&&sameChatSender(message,ordered.getOrNull(index+1),direct)
        val messageId=message.getString("id")
        key(messageId){
        if(newDay){
            if(index>0)Spacer(Modifier.height(24.dp))
            Text(day.format(DateTimeFormatter.ofLocalizedDate(FormatStyle.MEDIUM).withLocale(dateLocale)),modifier=Modifier.fillMaxWidth(),textAlign=androidx.compose.ui.text.style.TextAlign.Center,style=MaterialTheme.typography.labelMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(24.dp))
        }else Spacer(Modifier.height(if(samePrevious)4.dp else 12.dp))
            DisposableEffect(messageId){onDispose{anchors.remove(messageId)}}
            ChatMessageItem(model,thread,message,messageId==focus,reply,{target->
                if(!latestReadable||quoteCurrent)return@ChatMessageItem
                quoteCurrent=true;quoteMissing=false
                coroutine.launch{
                    try{
                        val quoted=target.getString("id")
                        if(records.orEmpty().none{it.getString("id")==quoted}){
                            val seq=target.getString("sequence").toLong()
                            val page=model.chatPage("/threads/$id/messages?limit=20&timeline=true&at=$seq")
                            if(model.session?.actor!=actor||!latestReadable)return@launch
                            val nearby=nativeThreadRows(page.data,id)
                            if(nearby.none{it.getString("id")==quoted}){quoteMissing=true;return@launch}
                            records=mergeChat(records.orEmpty(),nearby)
                        }
                        focus=null
                        withFrameNanos{}
                        focus=quoted
                    }catch(error:CancellationException){throw error}
                    catch(error:HttpFailure){if(error.denied)denied() else needsRetry=true}
                    catch(_:Exception){needsRetry=true}
                    finally{quoteCurrent=false}
                }
            },deny,replaceReactions={latest->
                records=records?.map{if(it.getString("id")==messageId)JSONObject(it.toString()).put("reactions",latest) else it}
            },samePrevious=samePrevious,sameNext=sameNext,readable=readable,
                measure=Modifier.onGloballyPositioned{anchors.measure(messageId,it.positionInRoot().y,it.size.height)})

        }
    }
    }
    if(needsRetry||quoteMissing)Column(Modifier.fillMaxWidth().semantics{liveRegion=LiveRegionMode.Polite}){
        val label=if(quoteMissing)R.string.chat_quote_unavailable else if(retainedOffline)R.string.offline else R.string.generic_error
        Text(stringResource(label))
        confirmedAt?.let{ConfirmedAt(it)}
        if(needsRetry)TextButton(enabled=readable&&!readCurrent,onClick={retry++}){Text(stringResource(R.string.retry))}
    }
}

private fun sameChatSender(first:JSONObject?,second:JSONObject?,direct:Boolean):Boolean {
    if(first==null||second==null||first.optString("source")!="human"||second.optString("source")!="human")return false
    val own=first.optBoolean("own")
    // Shared inbox messages have no stable counterpart identifier.
    return own==second.optBoolean("own")&&(own||direct)
}

private val chatEmojiKeycap=Regex("[#*0-9]\\uFE0F?\\u20E3")
private fun isShortChatEmoji(body:String):Boolean {
    val sample=body.trim()
    val iterator=BreakIterator.getCharacterInstance().apply{setText(sample)}
    var count=0
    var start=iterator.first()
    var end=iterator.next()
    while(end!=BreakIterator.DONE){
        val cluster=sample.substring(start,end)
        if(cluster.isNotBlank()){
            val first=cluster.codePointAt(0)
            val pictographic=UCharacter.hasBinaryProperty(first,UProperty.EMOJI_PRESENTATION)||
                (UCharacter.hasBinaryProperty(first,UProperty.EMOJI)&&cluster.contains('\uFE0F'))||
                chatEmojiKeycap.matches(cluster)
            if(!pictographic||++count>3)return false
        }
        start=end
        end=iterator.next()
    }
    return count>0
}

@Composable
private fun chatQuoteAccent():Modifier {
    val color=MaterialTheme.colorScheme.primary
    return Modifier.drawBehind{
        val width=3.dp.toPx()
        val x=if(layoutDirection==LayoutDirection.Ltr)0f else size.width-width
        drawRect(color,topLeft=Offset(x,0f),size=androidx.compose.ui.geometry.Size(width,size.height))
    }.padding(start=8.dp)
}

private fun nativeReplyDirection(delta:Float)=when{
    delta>0f->1
    delta<0f->-1
    else->0
}

private fun Modifier.nativeReplyDrag(messageId:String,enabled:Boolean,replyEligible:Boolean,
    screenOriginX:()->Float,screenWidth:()->Int,onMove:(Float)->Unit,allowHold:(Boolean)->Unit,onReply:()->Unit):Modifier=
    if(!enabled)this else pointerInput(messageId,enabled,replyEligible){
        awaitEachGesture {
            val first=awaitFirstDown(requireUnconsumed=false,pass=PointerEventPass.Main)
            val samples=mutableListOf(first.uptimeMillis to first.position.x)
            var horizontal=false
            var surrendered=false
            val protectedEdge=20.dp.toPx()
            val windowDown=screenOriginX()+first.position.x
            try{
                while(true){
                    val event=awaitPointerEvent(PointerEventPass.Main)
                    val change=event.changes.firstOrNull{it.id==first.id}?:break
                    if(event.changes.count{it.pressed}>1){surrendered=true;allowHold(false)}
                    if(surrendered){
                        onMove(0f)
                        if(!change.pressed)break
                        continue
                    }
                    val dx=change.position.x-first.position.x
                    val dy=change.position.y-first.position.y
                    if(kotlin.math.hypot(dx,dy)>10.dp.toPx())allowHold(false)
                    if(!change.pressed){
                        if(horizontal&&!change.isConsumed){
                            val v=inboxRecentVelocity(samples,change.uptimeMillis,change.position.x)
                            if(releaseSchoolDrag(dx,64.dp.toPx(),32.dp.toPx(),v,800.dp.toPx()))onReply()
                            change.consume()
                        }
                        break
                    }
                    if(!horizontal){
                        if(change.isConsumed&&change.positionChanged()){surrendered=true;allowHold(false);continue}
                        when(classifyInboxMotion(dx,dy,10.dp.toPx())){
                            -1->{surrendered=true;allowHold(false);continue}
                            1->horizontal=replyEligible&&windowDown>=protectedEdge&&windowDown<=screenWidth()-protectedEdge
                        }
                    }
                    if(change.positionChanged()){
                        while(samples.isNotEmpty()&&change.uptimeMillis-samples.first().first>80L)samples.removeAt(0)
                        if(samples.lastOrNull()?.first?.let{change.uptimeMillis>it}!=false)samples+=change.uptimeMillis to change.position.x
                    }
                    if(horizontal){
                        change.consume();onMove(nativeReplyDirection(dx)*kotlin.math.abs(dx).coerceAtMost(24.dp.toPx()))
                    }else if(awaitPointerEvent(PointerEventPass.Final).changes.any{it.id==first.id&&it.isConsumed&&it.positionChanged()}){
                        surrendered=true;allowHold(false)
                    }
                }
            }finally{onMove(0f);allowHold(true)}
        }
    }

@Composable
internal fun ChatMessageItem(
    model:IdentityViewModel,thread:JSONObject,message:JSONObject,focused:Boolean,reply:(JSONObject)->Unit,jump:(JSONObject)->Unit,
    deny:()->Unit,replaceReactions:(JSONArray)->Unit,samePrevious:Boolean=false,sameNext:Boolean=false,
    readable:Boolean=true,measure:Modifier=Modifier,
){
    val location=remember{BringIntoViewRequester()}
    val rowFocus=remember{FocusRequester()}
    LaunchedEffect(focused){
        if(focused){location.bringIntoView();withFrameNanos{};runCatching{rowFocus.requestFocus()}}
    }
    val own=message.optBoolean("own")
    var actions by remember(message.getString("id")){mutableStateOf(false)}
    var showReactions by remember(message.getString("id")){mutableStateOf(false)}
    var showReport by remember(message.getString("id")){mutableStateOf(false)}
    val context=LocalContext.current
    var copyFailed by remember(message.getString("id")){mutableStateOf(false)}
    var replyShift by remember(message.getString("id")){mutableFloatStateOf(0f)}
    var windowX by remember(message.getString("id")){mutableFloatStateOf(0f)}
    var copyVersion by remember(message.getString("id")){mutableStateOf(0)}
    var copied by remember(message.getString("id")){mutableStateOf(false)}
    val wholeWindow=LocalView.current.rootView
    var holdAllowed by remember(message.getString("id")){mutableStateOf(true)}
    val menuFocus=remember(message.getString("id")){FocusRequester()}
    var menuFocused by remember(message.getString("id")){mutableStateOf(false)}
    var returnMenuFocus by remember(message.getString("id")){mutableStateOf(false)}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    LaunchedEffect(readable){if(!readable){actions=false;showReactions=false;showReport=false}}
    LaunchedEffect(copyVersion){if(copied){delay(3000);copied=false}}
    LaunchedEffect(actions,showReport,windowFocused,returnMenuFocus){
        if(!actions&&!showReport&&windowFocused&&returnMenuFocus){
            withFrameNanos{};returnMenuFocus=false;runCatching{menuFocus.requestFocus()}
        }
    }
    val media=message.getJSONArray("attachments")
    BoxWithConstraints(Modifier.fillMaxWidth()){
    val bubbleLimit=minOf(maxWidth*0.84f,if(media.length()>0)360.dp else 480.dp)
    Row(Modifier.fillMaxWidth().then(measure).bringIntoViewRequester(location)
        .then(if(focused)Modifier.focusRequester(rowFocus).focusable() else Modifier)
        .testTag("chat-bubble-"+message.getString("id")),
        horizontalArrangement=if(own)Arrangement.End else Arrangement.Start){
    CommunicationBubble(own,bubbleLimit,samePrevious,sameNext){
    if(!own&&(thread.optString("kind")!="direct"||message.optString("source")=="system"))Text(chatAuthor(message),style=MaterialTheme.typography.labelMedium)
    message.optJSONObject("reply")?.let{quote->
        TextButton(enabled=readable,onClick={jump(quote)},modifier=Modifier.heightIn(min=48.dp),contentPadding=PaddingValues(0.dp)){
            Column(chatQuoteAccent()){
                Text(chatAuthor(quote),style=MaterialTheme.typography.labelMedium)
                quote.string("preview")?.let{Text(isolate(it),maxLines=2,overflow=TextOverflow.Ellipsis,style=MaterialTheme.typography.bodySmall)}
            }
        }
    }
    message.string("broadcastTitle")?.let{Text(isolate(it),style=MaterialTheme.typography.titleSmall)}
    message.string("body")?.let{body->
        val shortEmoji=media.length()==0&&remember(body){isShortChatEmoji(body)}
        val style=MaterialTheme.typography.bodyMedium
        val rtl=LocalLayoutDirection.current==LayoutDirection.Rtl
        val replyable=readable&&message.optBoolean("replyable")&&thread.optBoolean("canReply")
        val holdLabel=stringResource(R.string.chat_actions)
        Box(Modifier.clipToBounds().onGloballyPositioned{windowX=it.positionInWindow().x}
            .nativeReplyDrag(message.getString("id"),true,replyable,{windowX},{wholeWindow.width},{replyShift=it},{holdAllowed=it}){reply(message)}){
            if(replyShift!=0f)Icon(painterResource(R.drawable.ic_comms_back),contentDescription=null,
                modifier=Modifier.align(if((replyShift>0f)!=rtl)Alignment.CenterStart else Alignment.CenterEnd).size(18.dp)
                    .graphicsLayer{scaleX=if(replyShift>0f)1f else -1f},
                tint=MaterialTheme.colorScheme.primary)
            Text(isolate(body),style=if(shortEmoji)style.copy(fontSize=28.sp,lineHeight=34.sp) else style,
                modifier=Modifier.clearAndSetSemantics{
                    text=AnnotatedString(isolate(body))
                    onLongClick(label=holdLabel){actions=true;true}
                }.combinedClickable(onClick={},onLongClick={if(holdAllowed)actions=true})
                    .graphicsLayer{translationX=replyShift})
        }
    }
    if(message.string("broadcastId")!=null)Text(stringResource(R.string.chat_broadcast_marker),style=MaterialTheme.typography.labelSmall)
    val threadId=thread.getString("id")
    if(readable)for(index in 0 until media.length()){
        val attachment=media.getJSONObject(index)
        val attachmentId=attachment.getString("id")
        key(attachmentId){PrivateChatMedia(model,"/threads/$threadId/media/$attachmentId",ChatMediaKind.read(attachment.getString("kind")))}
    }
    val hasContent=message.string("body")!=null||media.length()>0
    if(!hasContent&&message.getString("source")=="human")Text(stringResource(R.string.chat_message_redacted))
    val actionLabel=stringResource(R.string.chat_reactions)
    // Resolve these in the actual Conversation locale, outside the separate
    // Material dropdown window, as for the timestamp action description.
    val replyLabel=stringResource(R.string.chat_reply)
    val copyLabel=stringResource(R.string.chat_copy_text)
    val copyError=stringResource(R.string.generic_error)
    val reportLabel=stringResource(R.string.chat_report_message)
    val stamp=isolate(Instant.parse(message.getString("createdAt")).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofLocalizedTime(FormatStyle.SHORT).withLocale(LocalConfiguration.current.locales[0])))
    Box{
    TextButton(onClick={returnMenuFocus=menuFocused;actions=!actions},
        modifier=Modifier.sizeIn(minWidth=48.dp,minHeight=48.dp).focusRequester(menuFocus).onFocusChanged{menuFocused=it.isFocused}
            .testTag("chat-message-timestamp-actions").semantics{contentDescription=actionLabel},
        contentPadding=PaddingValues(horizontal=4.dp,vertical=0.dp),colors=ButtonDefaults.textButtonColors(contentColor=LocalContentColor.current)){
        Text(stamp,style=MaterialTheme.typography.labelSmall)
        if(own){
            val delivered=message.optBoolean("counterpartDelivered")||message.optBoolean("counterpartRead")
            val label=stringResource(if(delivered)R.string.chat_delivered else R.string.chat_sent)
            val color=LocalContentColor.current
            androidx.compose.foundation.Canvas(Modifier.padding(start=4.dp).size(18.dp,14.dp).semantics{contentDescription=label}){
                fun line(x1:Float,y1:Float,x2:Float,y2:Float)=drawLine(color,androidx.compose.ui.geometry.Offset(size.width*x1/18f,size.height*y1/14f),androidx.compose.ui.geometry.Offset(size.width*x2/18f,size.height*y2/14f),strokeWidth=1.5.dp.toPx(),cap=androidx.compose.ui.graphics.StrokeCap.Round)
                line(1f,7f,5f,11f);line(5f,11f,13f,3f)
                if(delivered){line(7f,9f,9f,11f);line(9f,11f,17f,3f)}
            }
        }
    }
    DropdownMenu(expanded=actions,onDismissRequest={actions=false}){
    if(readable&&message.optBoolean("replyable")&&thread.optBoolean("canReply")){
        DropdownMenuItem(modifier=Modifier.testTag("chat-action-reply"),text={Text(replyLabel)},onClick={actions=false;reply(message)})
    }
    message.string("body")?.let{body->
        DropdownMenuItem(text={Text(copyLabel)},onClick={
            copyFailed=runCatching{
                val clip=ClipData.newPlainText("",body)
                if(Build.VERSION.SDK_INT>=33)clip.description.extras=PersistableBundle().apply{putBoolean("android.content.extra.IS_SENSITIVE",true)}
                val clipboard=requireNotNull(context.getSystemService(ClipboardManager::class.java))
                clipboard.setPrimaryClip(clip)
            }.isFailure
            if(!copyFailed){actions=false;copied=true;copyVersion++}
        })
        if(copyFailed)Text(copyError)
    }
    if(readable&&(hasContent||message.getString("source")=="system"))DropdownMenuItem(
        text={Text(actionLabel)},
        onClick={actions=false;showReactions=!showReactions},
    )
    if(readable&&hasContent)DropdownMenuItem(
        text={Text(reportLabel)},
        onClick={actions=false;showReport=true},
    )
    }
    }
    if(copied)Text(stringResource(R.string.copied),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.labelSmall)
    if(readable&&hasContent&&showReport)ReportChatMessage(model,threadId,message.getString("id"),initiallyOpen=true)
    if(hasContent||message.getString("source")=="system")ChatReactions(model,threadId,message,deny,replaceReactions,showPicker=showReactions,readable=readable)
    }
    }
    }
}

@Composable
internal fun CommunicationBubble(
    own:Boolean,maxWidth:androidx.compose.ui.unit.Dp=480.dp,
    samePrevious:Boolean=false,sameNext:Boolean=false,content:@Composable ()->Unit,
){
    val outer=16.dp
    val inner=6.dp
    val shape=RoundedCornerShape(
        topStart=if(!own&&samePrevious)inner else outer,topEnd=if(own&&samePrevious)inner else outer,
        bottomEnd=if(own&&sameNext)inner else outer,bottomStart=if(!own&&sameNext)inner else outer,
    )
    Surface(modifier=Modifier.widthIn(max=maxWidth),shape=shape,
        color=if(own)MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceVariant){
        Column(Modifier.padding(horizontal=12.dp,vertical=8.dp),verticalArrangement=Arrangement.spacedBy(2.dp)){content()}
    }
}

// The original school doodle path from the approved native reference HTML.
// Compose renders it as a noninteractive tiled background in the timeline.
private const val SchoolChatMotif="M13 18q10-6 22 0v23q-12-5-22 0zm22 0q11-6 21 0v23q-12-5-21 0zM35 18v23M103 10l5 8 9 2-6 6 1 9-9-4-8 4 2-9-7-6 10-2zM70 64l15-22 7 5-15 22-10 5zm11-16 7 5M120 67h24v27h-24zM124 74h15m-15 6h12m-12 6h15M23 104l10-17 10 17-10 7zM33 87v-8M81 122a12 12 0 1 1-24 0 12 12 0 1 1 24 0zm-12-7v8l5 3M132 137q-5-13-15-2-2 9 15 18 17-10 14-18-9-10-14 2zM7 64h12m-6-6v12M149 22l9 9m-9 0 9-9M9 151l6-3 5 5-5 5zM96 96l8 3-3 8-8-3z"
private val availableEmojis=listOf("👍","❤️","😂","😮","😢","🙏")

@Composable
private fun ChatReactions(model:IdentityViewModel,thread:String,message:JSONObject,deny:()->Unit,received:(JSONArray)->Unit,showPicker:Boolean,readable:Boolean){
    val expanded=showPicker&&readable
    var busy by remember{mutableStateOf(false)}
    var error by remember{mutableStateOf(false)}
    val reactions=message.getJSONArray("reactions")
    var optimisticChoice by remember{mutableStateOf<String?>(null)}
    val counts=List(reactions.length(),reactions::getJSONObject).associateBy{it.getString("emoji")}
    val projected=if(!busy)counts else buildMap<String,JSONObject>{
        for((emoji,entry) in counts){
            val amount=entry.getInt("count")-(if(entry.optBoolean("mine"))1 else 0)
            if(amount>0)put(emoji,JSONObject().put("emoji",emoji).put("count",amount).put("mine",false))
        }
        optimisticChoice?.let{choice->
            put(choice,JSONObject().put("emoji",choice).put("count",(get(choice)?.getInt("count")?:0)+1).put("mine",true))
        }
    }
    val scope=rememberCoroutineScope()
    if(error)Text(stringResource(R.string.generic_error))
    if(expanded||projected.isNotEmpty())FlowRow(horizontalArrangement=Arrangement.spacedBy(4.dp)){
        val options=if(expanded)availableEmojis else availableEmojis.filter{projected.containsKey(it)}
        for(emoji in options){
            val reaction=projected[emoji]
            val mine=reaction?.optBoolean("mine")==true
            val amount=reaction?.getInt("count")
            FilterChip(selected=mine,enabled=!busy&&readable,onClick={
                if(busy||!readable)return@FilterChip
                val choice=if(mine)null else emoji
                optimisticChoice=choice;busy=true;error=false
                scope.launch{
                    try{
                        val endpoint="/threads/$thread/messages/${message.getString("id")}/reaction"
                        val changed=model.schoolRequest(endpoint,JSONObject().put("emoji",choice?:JSONObject.NULL),"PUT")
                        val rows=decodeData(changed){it as JSONArray}.data
                        received(rows)
                    }catch(failure:CancellationException){throw failure}
                    catch(failure:HttpFailure){if(failure.denied)deny()else error=true}
                    catch(_:Exception){error=true}
                    finally{busy=false;optimisticChoice=null}
                }
            },label={Text(if(amount==null)emoji else "$emoji $amount")})
        }
    }
}
@Composable
private fun chatAuthor(message:JSONObject)=message.string("authorName")?.let(::isolate)?:stringResource(R.string.chat_school)
private val HttpFailure.denied get()=status in listOf(401,403,404)
private suspend fun IdentityViewModel.chatCommand(path:String,body:JSONObject,method:String,requestId:String?=null)=
    decodeData(schoolRequest(path,body,method,requestId)){it as JSONObject}.data
private suspend fun IdentityViewModel.chatPage(path:String):WirePage<List<JSONObject>> =
    decodeData(schoolRequest(path)){payload->(payload as JSONArray).let{records->List(records.length(),records::getJSONObject)}}
private fun mergeChat(existing:List<JSONObject>,fresh:List<JSONObject>)=
    (existing+fresh).associateBy{it.getString("id")}.values.sortedBy{it.getString("sequence").toLong()}

@Composable
private fun SharedChatMediaDialog(model:IdentityViewModel,thread:String,close:()->Unit,denied:()->Unit){
    val actor=model.session?.actor?:return
    var rows by remember(thread){mutableStateOf<List<JSONObject>?>(null)}
    var cursor by remember(thread){mutableStateOf<String?>(null)}
    var failed by remember(thread){mutableStateOf(false)}
    var retry by remember(thread){mutableStateOf(0)}
    LaunchedEffect(thread,retry){
        failed=false
        try{
            val page=model.chatPage("/threads/$thread/messages?mediaOnly=true&limit=20")
            if(model.session?.actor==actor){rows=page.data;cursor=page.nextCursor}
        }catch(error:CancellationException){throw error}
        catch(error:HttpFailure){rows=null;if(error.denied)denied()else failed=true}
        catch(_:Exception){rows=null;failed=true}
    }
    PolishModalSheet(onDismiss=close) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
            Row(Modifier.fillMaxWidth(),Arrangement.SpaceBetween,Alignment.CenterVertically){
                Text(stringResource(R.string.chat_shared_media),Modifier.weight(1f),style=MaterialTheme.typography.titleLarge)
                TextButton(onClick=close,modifier=Modifier.heightIn(min=48.dp)){Text(stringResource(R.string.close))}
            }
                val current=rows
                if(failed){
                    Text(stringResource(R.string.generic_error))
                    TextButton(onClick={retry++}){Text(stringResource(R.string.broadcast_refresh))}
                }else if(current==null){AsyncSurface<Unit>(AsyncState.InitialLoading(SkeletonShape.Media)){}}
                else if(current.isEmpty()){Text(stringResource(R.string.chat_shared_media_empty))}
                else{
                    for(message in current){
                        key(message.getString("id")){
                            Text(chatAuthor(message),style=MaterialTheme.typography.labelMedium)
                            val media=message.getJSONArray("attachments")
                            for(index in 0 until media.length()){
                                val attachment=media.getJSONObject(index)
                                val mediaId=attachment.getString("id")
                                key(mediaId){PrivateChatMedia(model,"/threads/$thread/media/$mediaId",ChatMediaKind.read(attachment.getString("kind")))}
                            }
                            HorizontalDivider()
                        }
                    }
                    val before=cursor
                    if(before!=null)Submit(true,R.string.chat_older,success=null){
                        try{
                            val page=model.chatPage("/threads/$thread/messages?mediaOnly=true&limit=20&before=$before")
                            if(model.session?.actor==actor){rows=(rows.orEmpty()+page.data).distinctBy{it.getString("id")};cursor=page.nextCursor}
                        }catch(error:HttpFailure){if(error.denied)denied();throw error}
                    }
                }
        }
    }
}
