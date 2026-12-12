package de.madrasty.app.comms

import de.madrasty.app.ui.SkeletonShape
import android.icu.lang.UCharacter
import android.icu.lang.UProperty
import android.icu.text.BreakIterator
import android.os.SystemClock
import androidx.compose.ui.input.pointer.util.VelocityTracker
import de.madrasty.app.ui.releaseSchoolDrag
import android.net.Uri
import android.content.ClipData
import android.content.ClipboardManager
import android.os.PersistableBundle
import android.os.Build
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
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
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.IconButton
import androidx.compose.ui.Alignment
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.material3.Icon
import androidx.compose.ui.res.painterResource
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.fillMaxHeight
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
import androidx.compose.material3.Button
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
import de.madrasty.app.academics.AcademicLongField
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

internal data class Outgoing(val id:String,val body:String,val replyTo:String?,val media:String?,val pending:Boolean)

internal data class NativeChatDraft(val body:String,val quote:JSONObject?=null,val requestId:String?=null,val retry:Outgoing?=null,val openMedia:Boolean=false)
// In-memory only; the owning SchoolNavigation is keyed by account/session/persona.
internal class NativeChatDrafts {
    private val drafts=mutableMapOf<String,NativeChatDraft>()
    private val activeComposer = mutableSetOf<String>()
    fun canLeave(id: String) = id !in activeComposer
    fun composerActive(id: String, active: Boolean) {
        if (active) activeComposer.add(id) else activeComposer.remove(id)
    }
    fun read(id:String)=drafts[id]
    fun write(id:String,value:NativeChatDraft){
        if(value.body.isEmpty()&&value.quote==null&&value.requestId==null&&!value.openMedia)drafts.remove(id)
        else drafts[id]=value
    }
    fun remove(id:String){drafts.remove(id)}
    fun acknowledge(id:String,requestId:String){if(drafts[id]?.requestId==requestId)drafts.remove(id)}
}
@Composable
internal fun Conversation(model:IdentityViewModel,thread:JSONObject,modifier:Modifier=Modifier,drafts:NativeChatDrafts,optionsOpen:Boolean=false,closeOptions:()->Unit={},changed:()->Unit){
    val id=thread.getString("id")
    val path="/threads/$id"
    val restored=remember(id){drafts.read(id)}
    LaunchedEffect(id){drafts.read(id)?.takeIf{it.openMedia}?.let{drafts.write(id,it.copy(openMedia=false))}}
    var typed by remember(id){mutableStateOf(restored?.body.orEmpty())}
    var quote by remember(id){mutableStateOf(restored?.quote)}
    fun editDraft(value:String,reply:JSONObject?=quote){typed=value;quote=reply;drafts.write(id,NativeChatDraft(value,reply))}
    var term by remember(id){mutableStateOf("")}
    var search by remember(id){mutableStateOf("")}
    var outgoing by remember(id){mutableStateOf(restored?.retry?.copy(pending=false))}
    var acknowledged by remember(id){mutableStateOf<JSONObject?>(null)}
    var attachment by remember(id){mutableStateOf<String?>(null)}
    var consumed by remember(id){mutableStateOf<String?>(null)}
    var preparing by remember(id){mutableStateOf(false)}
    var forbidden by remember(id){mutableStateOf(false)}
    val protectComposer = !forbidden && (preparing || attachment != null || outgoing?.pending == true)
    DisposableEffect(drafts, id, protectComposer) {
        drafts.composerActive(id, protectComposer)
        onDispose { drafts.composerActive(id, false) }
    }
    var archived by remember(id,thread.optBoolean("archived")){mutableStateOf(thread.optBoolean("archived"))}
    var pinned by remember(id,thread.optBoolean("pinned")){mutableStateOf(thread.optBoolean("pinned"))}
    var muted by remember(id,thread.optBoolean("muted")){mutableStateOf(thread.optBoolean("muted"))}
    val scope=rememberCoroutineScope()
    fun deny(){drafts.remove(id);forbidden=true;typed="";quote=null;outgoing=null;acknowledged=null;attachment=null;changed()}
    fun clearSent(message:Outgoing){
        drafts.acknowledge(id,message.id)
        outgoing=null;typed="";quote=null
        if(message.media!=null){consumed=message.media;attachment=null}
    }
    fun recognize(rows:List<JSONObject>){
        val pending=outgoing?:return
        if(rows.any{it.string("clientMessageId")==pending.id})clearSent(pending)
    }
    fun send(media:String?){
        if(outgoing?.pending==true||forbidden||!thread.optBoolean("canReply"))return
        val sending=outgoing?.copy(pending=true)?:Outgoing(UUID.randomUUID().toString(),typed.trim(),quote?.getString("id"),media,true)
        outgoing=sending
        drafts.write(id,NativeChatDraft(typed,quote,sending.id,sending.takeIf{it.media==null}))
        scope.launch{
            try{
                val body=JSONObject().put("clientMessageId",sending.id)
                if(sending.body.isNotEmpty())body.put("body",sending.body)
                sending.media?.let{body.put("attachmentIds",JSONArray(listOf(it)))}
                sending.replyTo?.let{body.put("replyToId",it)}
                val result=model.chatCommand("$path/messages",body,"POST",sending.id)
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
        }
    }
    if(forbidden){
        AsyncSurface<Unit>(AsyncState.Forbidden()){}
        return
    }
    val failed=outgoing?.pending==false
    var mediaOpen by remember(id){mutableStateOf(false)}
    if (mediaOpen) {
        val mediaMode = remember(id) { ScreenMode(ScreenKind.Media) }
        key(model.session?.actor,id){
            CompositionLocalProvider(LocalScreenMode provides mediaMode) {
                SharedChatMediaDialog(model, id, { mediaOpen = false }, { mediaOpen = false; deny() })
            }
        }
    }
    Column(modifier.fillMaxWidth(),verticalArrangement=Arrangement.spacedBy(6.dp)){
    if(optionsOpen){
    Column(Modifier.heightIn(max=150.dp).verticalScroll(rememberScrollState())){
    Submit(true,if(archived)R.string.chat_restore else R.string.chat_archive,success=null){
        try{
            val output=model.chatCommand("$path/state",JSONObject().put("archived",!archived),"PATCH")
            archived=output.getBoolean("archived")
            changed()
        }catch(error:HttpFailure){
            if(error.denied)deny()
            throw error
        }
    }
    Submit(true,if(pinned)R.string.chat_unpin else R.string.chat_pin,success=null){
        try{
            val result=model.chatCommand("$path/state",JSONObject().put("pinned",!pinned),"PATCH")
            pinned=result.getBoolean("pinned");muted=result.getBoolean("muted");changed()
        }catch(error:HttpFailure){if(error.denied)deny();throw error}
    }
    Submit(true,if(muted)R.string.chat_unmute else R.string.chat_mute,success=null){
        try{
            val result=model.chatCommand("$path/state",JSONObject().put("muted",!muted),"PATCH")
            pinned=result.getBoolean("pinned");muted=result.getBoolean("muted");changed()
        }catch(error:HttpFailure){if(error.denied)deny();throw error}
    }
    TextButton(onClick={mediaOpen=true;closeOptions()}){Text(stringResource(R.string.chat_shared_media))}
    if(archived)Text(stringResource(R.string.chat_archived))
    Field(R.string.chat_search_thread,search){search=it.take(120)}
    TextButton(onClick={term=search.trim()}){Text(stringResource(R.string.staff_search))}
    if(term.isNotEmpty())TextButton(onClick={term="";search=""}){Text(stringResource(R.string.clear_filter))}
    }
    }
    val timelineScroll=rememberScrollState()
    var previousExtent by remember(id,term){mutableStateOf(0)}
    val followThreshold=with(androidx.compose.ui.platform.LocalDensity.current){80.dp.roundToPx()}
    LaunchedEffect(id,term,timelineScroll.maxValue){
        val extent=timelineScroll.maxValue
        if(extent!=Int.MAX_VALUE){
            val follow=previousExtent==0||previousExtent-timelineScroll.value<=followThreshold
            previousExtent=extent
            if(follow&&term.isEmpty()&&!timelineScroll.isScrollInProgress)timelineScroll.scrollTo(extent)
        }
    }
    val motif=remember{PathParser().parsePathString(SchoolChatMotif).toPath()}
    val motifColor=MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha=.12f)
    val wallpaper=MaterialTheme.colorScheme.surface
    BoxWithConstraints(Modifier.weight(1f).fillMaxWidth().testTag("chat-timeline-viewport").drawBehind{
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
        MessageTimeline(model,thread,term,acknowledged,::deny,::recognize,{archived=it}){message->
            if(outgoing?.pending!=true){editDraft(typed,message);outgoing=null}
        }
    }
    outgoing?.let{message->
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.End){
            Surface(shape=RoundedCornerShape(18.dp),color=MaterialTheme.colorScheme.primaryContainer){
                Column(Modifier.padding(12.dp)){
                    if(message.body.isNotEmpty())Text(isolate(message.body))
                    Text(stringResource(if(message.pending)R.string.chat_sending else R.string.chat_failed),style=MaterialTheme.typography.labelSmall)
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
        TextButton(enabled=outgoing?.pending!=true,onClick={editDraft(typed,null);outgoing=null}){Text(stringResource(R.string.chat_cancel_reply))}
    }
    MediaComposer(model,id,locked=outgoing?.pending==true,consumed=consumed,initialMenuOpen=restored?.openMedia==true,onReady={
        if(attachment!=it&&outgoing?.pending!=true)outgoing=null
        attachment=it
    },onBusy={preparing=it},onSendReady={send(it)}){recordVoice->
    val persona = model.session?.actor?.persona
    ChatInputField(typed, outgoing?.pending != true, persona == Persona.Guardian || persona == Persona.Teacher) {
        editDraft(it)
        outgoing = null
    }
    ChatSendAction(enabled=(typed.isNotBlank()||attachment!=null)&&!preparing&&outgoing?.pending!=true,failed=failed,
        onRecord=recordVoice.takeIf{typed.isBlank()&&attachment==null&&outgoing==null&&!preparing},onClick={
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
internal fun ChatSendAction(enabled:Boolean,failed:Boolean,onRecord:(()->Unit)?=null,onClick:()->Unit){
    val voice=onRecord!=null&&!failed
    FilledIconButton(enabled=enabled||voice,onClick=if(voice)requireNotNull(onRecord) else onClick,
        modifier=Modifier.size(48.dp).testTag(if(voice)"chat-voice-action" else "chat-send-action")){
        Icon(painterResource(if(voice)R.drawable.ic_comms_mic else if(failed)R.drawable.ic_comms_retry else R.drawable.ic_comms_send),
            contentDescription=stringResource(if(voice)R.string.chat_voice_action else if(failed)R.string.chat_retry else R.string.chat_send))
    }
}

@Composable
private fun MessageTimeline(
    model:IdentityViewModel,thread:JSONObject,term:String,ack:JSONObject?,deny:()->Unit,recognize:(List<JSONObject>)->Unit,
    updateArchive:(Boolean)->Unit,reply:(JSONObject)->Unit,
){
    val id=thread.getString("id")
    val path="/threads/$id/messages?limit=30&timeline=true"+if(term.isEmpty())"" else "&q=${Uri.encode(term)}"
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    val coroutine=rememberCoroutineScope()
    val denied by rememberUpdatedState(deny)
    val recognizeLatest by rememberUpdatedState(recognize)
    val archiveChanged by rememberUpdatedState(updateArchive)
    var records by remember{mutableStateOf<List<JSONObject>?>(null)}
    var before by remember{mutableStateOf<String?>(null)}
    var read by remember{mutableStateOf(thread.getString("readThroughSeq").toLong())}
    var expanded by remember{mutableStateOf(false)}
    var needsRetry by remember{mutableStateOf(false)}
    var retry by remember{mutableStateOf(0)}
    var focus by remember{mutableStateOf<String?>(null)}
    var highest by remember{mutableStateOf<Long?>(null)}

    val actor=model.session?.actor
    val deliveredIds=remember(actor,id){mutableSetOf<String>()}
    // Only merged messages obtained from the authenticated, parsed response.
    LaunchedEffect(records,actor,id){
        val ids=records.orEmpty().filter{it.getString("source")=="human"&&!it.optBoolean("own")}
            .map{it.getString("id")}.distinct().filter{it !in deliveredIds}
        for(batch in ids.chunked(100)){
            if(model.session?.actor!=actor)break
            try{
                model.chatCommand("/threads/$id/delivery-acks",JSONObject().put("messageIds",JSONArray(batch)),"POST")
                if(model.session?.actor==actor)deliveredIds.addAll(batch)
            }catch(cancelled:kotlinx.coroutines.CancellationException){throw cancelled}
            catch(_:Exception){break}
        }
    }
    LaunchedEffect(ack){
        if(ack!=null&&term.isEmpty())records=mergeChat(records.orEmpty(),listOf(ack))
    }
    val push by schoolPushRevision.collectAsState()
    LaunchedEffect(path,retry,model.attendanceNetworkRevision,push){
        do{
            if(lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)){
                try{
                    val page=model.chatPage(path)
                    val newest=page.data.maxOfOrNull { it.getString("sequence").toLong() }
                    var readVisible=page.data.filterNot { it.optBoolean("broadcastHistorical") }.maxOfOrNull { it.getString("sequence").toLong() }
                    val previous=highest
                    if(term.isEmpty()&&previous!=null&&newest!=null&&newest>previous){
                        var after:Long=previous
                        while(after<newest){
                            val gap=model.chatPage("/threads/$id/messages?limit=100&timeline=true&after=$after")
                            val last=gap.data.lastOrNull()?.getString("sequence")?.toLong()?:break
                            if(last<=after)break
                            records=mergeChat(records.orEmpty(),gap.data)
                            recognizeLatest(gap.data)
                            readVisible=maxOf(readVisible?:0L,last)
                            after=last
                        }
                    }
                    if(newest!=null&&(previous==null||newest>previous))highest=newest
                    records=mergeChat(records.orEmpty(),page.data)
                    recognizeLatest(page.data)
                    if(!expanded)before=page.nextCursor
                    needsRetry=false
                    val through=readVisible
                    if(term.isEmpty()&&through!=null&&through>read){
                        val result=model.chatCommand("/threads/$id/state",JSONObject().put("readThroughSeq",through.toString()),"PATCH")
                        read=result.getString("readThroughSeq").toLong()
                        archiveChanged(result.getBoolean("archived"))
                    }
                }catch(error:CancellationException){throw error}
                catch(error:HttpFailure){
                    if(error.denied){records=null;denied();return@LaunchedEffect}
                    needsRetry=true
                }catch(_:Exception){needsRetry=true}
            }
            delay(5000)
        }while(true)
    }
    if(needsRetry){
        Text(stringResource(R.string.generic_error))
        TextButton(onClick={retry++}){Text(stringResource(R.string.retry))}
    }
    val rows=records
    if(rows==null){
        if(!needsRetry)AsyncSurface<Unit>(AsyncState.InitialLoading(SkeletonShape.Timeline)){}
        return
    }
    val cursor=before
    if(cursor!=null)Submit(true,R.string.chat_older,success=null){
        try{
            val page=model.chatPage("$path&before=$cursor")
            records=mergeChat(records.orEmpty(),page.data);before=page.nextCursor;expanded=true;needsRetry=false
        }catch(error:HttpFailure){
            if(error.denied)deny()
            throw error
        }
    }
    if(rows.isEmpty())Text(stringResource(R.string.empty))
    val dateLocale=LocalConfiguration.current.locales[0]
    val zone=ZoneId.systemDefault()
    val ordered=rows.sortedBy { it.getString("createdAt") }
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
            ChatMessageItem(model,thread,message,messageId==focus,reply,{target->
                coroutine.launch{
                    try{
                        val quoted=target.getString("id")
                        if(records.orEmpty().none{it.getString("id")==quoted}){
                            val seq=target.getString("sequence").toLong()
                            val page=model.chatPage("/threads/$id/messages?limit=20&timeline=true&at=$seq")
                            records=mergeChat(records.orEmpty(),page.data)
                        }
                        focus=quoted
                    }catch(error:CancellationException){throw error}
                    catch(error:HttpFailure){if(error.denied)deny() else needsRetry=true}
                    catch(_:Exception){needsRetry=true}
                }
            },deny,replaceReactions={latest->
                records=records?.map{if(it.getString("id")==messageId)JSONObject(it.toString()).put("reactions",latest) else it}
            },samePrevious=samePrevious,sameNext=sameNext)
        }
    }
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

@Composable
internal fun ChatMessageItem(
    model:IdentityViewModel,thread:JSONObject,message:JSONObject,focused:Boolean,reply:(JSONObject)->Unit,jump:(JSONObject)->Unit,
    deny:()->Unit,replaceReactions:(JSONArray)->Unit,samePrevious:Boolean=false,sameNext:Boolean=false,
){
    val location=remember{BringIntoViewRequester()}
    LaunchedEffect(focused){if(focused)location.bringIntoView()}
    val own=message.optBoolean("own")
    var actions by remember(message.getString("id")){mutableStateOf(false)}
    var showReactions by remember(message.getString("id")){mutableStateOf(false)}
    var showReport by remember(message.getString("id")){mutableStateOf(false)}
    val context=LocalContext.current
    var copyFailed by remember(message.getString("id")){mutableStateOf(false)}
    val media=message.getJSONArray("attachments")
    BoxWithConstraints(Modifier.fillMaxWidth()){
    val bubbleLimit=minOf(maxWidth*0.84f,if(media.length()>0)360.dp else 480.dp)
    Row(Modifier.fillMaxWidth().bringIntoViewRequester(location).testTag("chat-bubble-"+message.getString("id")),
        horizontalArrangement=if(own)Arrangement.End else Arrangement.Start){
    CommunicationBubble(own,bubbleLimit,samePrevious,sameNext){
    if(!own&&(thread.optString("kind")!="direct"||message.optString("source")=="system"))Text(chatAuthor(message),style=MaterialTheme.typography.labelMedium)
    message.optJSONObject("reply")?.let{quote->
        TextButton(onClick={jump(quote)},modifier=Modifier.heightIn(min=48.dp),contentPadding=PaddingValues(0.dp)){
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
        Text(isolate(body),style=if(shortEmoji)style.copy(fontSize=28.sp,lineHeight=34.sp) else style,modifier=Modifier.then(if(message.optBoolean("replyable")&&thread.optBoolean("canReply"))Modifier.pointerInput(message.getString("id")){
            var dx=0f
            var lastMotion=0L
            val velocity=VelocityTracker()
            detectHorizontalDragGestures(
                onDragStart={dx=0f;lastMotion=0L;velocity.resetTracking()},
                onDragCancel={dx=0f},
                onDragEnd={
                    val speed=if(SystemClock.uptimeMillis()-lastMotion in 0L..80L)velocity.calculateVelocity().x else 0f
                    if(releaseSchoolDrag(dx,64.dp.toPx(),32.dp.toPx(),speed,800.dp.toPx()))reply(message)
                },
                onHorizontalDrag={change,amount->
                    change.consume();dx+=amount;lastMotion=change.uptimeMillis
                    velocity.addPosition(change.uptimeMillis,change.position)
                },
            )
        }else Modifier).combinedClickable(onClick={},onLongClick={actions=true}))
    }
    if(message.string("broadcastId")!=null)Text(stringResource(R.string.chat_broadcast_marker),style=MaterialTheme.typography.labelSmall)
    val threadId=thread.getString("id")
    for(index in 0 until media.length()){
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
    TextButton(onClick={actions=!actions},modifier=Modifier.heightIn(min=48.dp).testTag("chat-message-timestamp-actions").semantics{contentDescription=actionLabel},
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
    if(message.optBoolean("replyable")&&thread.optBoolean("canReply")){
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
            if(!copyFailed)actions=false
        })
        if(copyFailed)Text(copyError)
    }
    if(hasContent||message.getString("source")=="system")DropdownMenuItem(
        text={Text(actionLabel)},
        onClick={actions=false;showReactions=!showReactions},
    )
    if(hasContent)DropdownMenuItem(
        text={Text(reportLabel)},
        onClick={actions=false;showReport=true},
    )
    }
    }
    if(hasContent&&showReport)ReportChatMessage(model,threadId,message.getString("id"),initiallyOpen=true)
    if(hasContent||message.getString("source")=="system")ChatReactions(model,threadId,message,deny,replaceReactions,showPicker=showReactions)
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
private fun ChatReactions(model:IdentityViewModel,thread:String,message:JSONObject,deny:()->Unit,received:(JSONArray)->Unit,showPicker:Boolean){
    val expanded=showPicker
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
            FilterChip(selected=mine,enabled=!busy,onClick={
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
