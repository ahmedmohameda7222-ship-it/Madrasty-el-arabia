package de.madrasty.app.comms

import androidx.compose.foundation.layout.padding
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusProperties
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.runtime.withFrameNanos
import de.madrasty.app.ui.SchoolButton
import androidx.compose.ui.semantics.semantics
import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.media.MediaDataSource
import android.media.MediaPlayer
import android.net.Uri
import android.os.SystemClock
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.height
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import de.madrasty.app.ui.InterfaceLanguageProvider
import de.madrasty.app.ui.PolishModalSheet
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.IconButton
import androidx.compose.material3.Icon
import androidx.compose.ui.Alignment
import androidx.compose.ui.res.painterResource
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.SecureFlagPolicy
import androidx.core.content.FileProvider
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import de.madrasty.app.BuildConfig
import de.madrasty.app.R
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.util.concurrent.atomic.AtomicBoolean

private class PreparedChatMedia {
    var camera:File?=null
    var recording:Job?=null
    var capture:Job?=null
    var sending:Job?=null
}

internal fun expireChatCameraFiles(context:Context){
    val directory=File(context.cacheDir,"chat-camera")
    val cutoff=System.currentTimeMillis()-24*60*60*1000
    directory.listFiles()?.filter{it.isFile&&it.name.startsWith("capture-")&&it.lastModified()<cutoff}
        ?.forEach{it.delete()}
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun MediaComposer(
    model:IdentityViewModel,thread:String,locked:Boolean,consumed:String?,onReady:(String?)->Unit,onBusy:(Boolean)->Unit,
    initialMenuOpen:Boolean=false,
    initialVoice:Boolean=false,
    onSendReady:((String)->Unit)?=null,
    rowContent:@Composable RowScope.((()->Unit)?)->Unit={},
){
    val context=LocalContext.current
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    val scope=rememberCoroutineScope()
    val resources=remember(thread){PreparedChatMedia()}
    val stopping=remember(thread){AtomicBoolean()}
    val pauseFlag=remember(thread){AtomicBoolean()}
    val sendAfterRecording=remember(thread){AtomicBoolean()}
    var finishingRecording by remember(thread){mutableStateOf(false)}
    var paused by remember(thread){mutableStateOf(false)}
    var pausedPreview by remember(thread){mutableStateOf<ByteArray?>(null)}
    val sendReady by rememberUpdatedState(onSendReady)
    var draft by remember(thread){mutableStateOf<ChatMediaDraft?>(null)}
    var ready by remember(thread){mutableStateOf<String?>(null)}
    var capturing by remember(thread){mutableStateOf(false)}
    var recording by remember(thread){mutableStateOf(false)}
    var permissionPending by remember(thread){mutableStateOf(false)}
    var uploading by remember(thread){mutableStateOf(false)}
    var uploadAttempt by remember(thread){mutableIntStateOf(0)}
    var error by remember(thread){mutableStateOf<Int?>(null)}
    var elapsed by remember(thread){mutableIntStateOf(0)}
    var progress by remember(thread){mutableStateOf<Int?>(null)}
    var checkingUpload by remember(thread){mutableStateOf(false)}
    var menuOpen by remember(thread){mutableStateOf(initialMenuOpen)}
    LaunchedEffect(locked,capturing,recording,draft){if(locked||capturing||recording||draft!=null)menuOpen=false}

    LaunchedEffect(capturing,recording,permissionPending,uploading,draft,ready){
        onBusy(capturing||recording||permissionPending||uploading||(draft!=null&&ready==null))
    }
    LaunchedEffect(consumed){
        if(consumed!=null&&ready==consumed){draft=null;ready=null;progress=null;error=null}
    }
    DisposableEffect(resources,lifecycle){
        val observer=LifecycleEventObserver{_,event->
            if(event==Lifecycle.Event.ON_STOP){
                resources.recording?.cancel()
                pausedPreview=null
            }
        }
        lifecycle.addObserver(observer)
        onDispose{
            lifecycle.removeObserver(observer)
            resources.recording?.cancel()
            resources.capture?.cancel()
            resources.sending?.cancel()
            resources.camera?.delete()
        }
    }

    fun submit(entry:ChatMediaDraft){
        if(draft!==entry||uploading||ready!=null||locked)return
        val attempt=++uploadAttempt
        uploading=true;error=null;progress=null;checkingUpload=entry.mayHaveUploaded
        resources.sending=scope.launch{
            try{
                val id=uploadChatMedia(model,thread,entry){percent->
                    scope.launch{if(draft===entry&&uploading&&uploadAttempt==attempt){progress=percent;checkingUpload=percent>=100}}
                }
                if(draft===entry&&uploadAttempt==attempt){ready=id;onReady(id);sendReady?.invoke(id)}
            }catch(cancelled:CancellationException){throw cancelled}
            catch(_:UnsupportedChatMedia){if(draft===entry&&uploadAttempt==attempt)error=R.string.chat_media_unsupported}
            catch(failure:HttpFailure){
                if(draft===entry&&uploadAttempt==attempt)error=if(failure.status in listOf(401,403,404))R.string.chat_media_expired else R.string.chat_media_upload_error
            }catch(_:Exception){if(draft===entry&&uploadAttempt==attempt)error=R.string.chat_media_upload_error}
            finally{if(draft===entry&&uploadAttempt==attempt)uploading=false}
        }
    }
    fun photo(uri:Uri,temporary:File?=null){
        capturing=true;error=null
        resources.capture=scope.launch{
            try{draft=ChatMediaDraft(ChatMediaKind.Photo,convertChatPhoto(context.contentResolver,uri))}
            catch(cancelled:CancellationException){throw cancelled}
            catch(_:Exception){error=R.string.chat_media_unsupported}
            finally{capturing=false;temporary?.delete()}
        }
    }
    fun startVoice(){
        if(recording||draft!=null||capturing||locked)return
        finishingRecording=false;stopping.set(false);pauseFlag.set(false);sendAfterRecording.set(false);paused=false;pausedPreview=null;elapsed=0;recording=true;error=null
        resources.recording=scope.launch{
            try{
                val bytes=captureChatVoice(stopping,pauseFlag,preview={snapshot->withContext(Dispatchers.Main){pausedPreview=if(paused)snapshot else null}}){value->withContext(Dispatchers.Main){elapsed=value}}
                val entry=ChatMediaDraft(ChatMediaKind.Voice,bytes)
                draft=entry;recording=false;paused=false
                if(sendAfterRecording.get())submit(entry)
            }catch(cancelled:CancellationException){throw cancelled}
            catch(_:SecurityException){error=R.string.chat_media_permission}
            catch(_:Exception){error=R.string.chat_media_unsupported}
            finally{recording=false;finishingRecording=false;paused=false;pausedPreview=null;pauseFlag.set(false)}
        }
    }
    val permission=rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()){granted->
        permissionPending=false
        if(granted)startVoice()else error=R.string.chat_media_permission
    }
    fun requestVoice(){
        if(locked||capturing||recording||permissionPending||draft!=null||uploading)return
        menuOpen=false
        if(context.checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED)startVoice()
        else{
            permissionPending=true
            try{permission.launch(Manifest.permission.RECORD_AUDIO)}
            catch(_:Exception){permissionPending=false;error=R.string.chat_media_permission}
        }
    }
    LaunchedEffect(thread,initialVoice){if(initialVoice)requestVoice()}
    val gallery=rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()){uri->if(uri!=null)photo(uri)}
    val camera=rememberLauncherForActivityResult(ActivityResultContracts.TakePicture()){saved->
        val file=resources.camera
        resources.camera=null
        if(file!=null&&saved)photo(cameraUri(context,file),file)
        else file?.delete()
    }

    fun openCamera(){
    try{
        val path=File(context.cacheDir,"chat-camera")
        check(path.isDirectory||path.mkdirs())
        val file=File.createTempFile("capture-",".jpg",path)
        resources.camera?.delete()
        resources.camera=file
        camera.launch(cameraUri(context,file))
    }catch(_:Exception){
        resources.camera?.delete();resources.camera=null;error=R.string.chat_media_unsupported
    }
    }
    if(!recording)Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp),verticalAlignment=Alignment.CenterVertically){
        if(draft==null&&!recording)Box{
            IconButton(enabled=!locked&&!capturing,onClick={menuOpen=true},modifier=Modifier.size(48.dp)){
                Icon(painterResource(R.drawable.ic_comms_add),contentDescription=stringResource(R.string.comms_first_media))
            }
            if(menuOpen)PolishModalSheet(onDismiss={menuOpen=false}){Column(Modifier.fillMaxWidth().padding(bottom=16.dp)){
                Text(stringResource(R.string.comms_first_media), Modifier.padding(horizontal=16.dp,vertical=8.dp).semantics{heading()},
                    style=MaterialTheme.typography.titleLarge)
                DropdownMenuItem(modifier=Modifier.heightIn(min=56.dp),text={Text(stringResource(R.string.chat_media_gallery))},enabled=!locked&&!capturing,onClick={
                    menuOpen=false
                    try{gallery.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))}
                    catch(_:Exception){error=R.string.chat_media_unsupported}
                })
                DropdownMenuItem(modifier=Modifier.heightIn(min=56.dp),text={Text(stringResource(R.string.chat_media_camera))},enabled=!locked&&!capturing,onClick={
                    menuOpen=false
                    openCamera()
                })
            }}
        }
        if(draft==null&&!recording)IconButton(onClick=::openCamera,enabled=!locked&&!capturing&&!permissionPending,modifier=Modifier.size(48.dp)){Icon(painterResource(R.drawable.ic_comms_camera),contentDescription=stringResource(R.string.chat_media_camera))}
        if(draft==null||ready!=null)rowContent(if(!locked&&!capturing&&!recording&&!permissionPending&&draft==null&&!uploading) ::requestVoice else null)
    }
    if(recording){
        val snapshot=pausedPreview
        if(paused&&snapshot!=null)VoicePreview(snapshot,iconOnly=true)
        else Text(stringResource(R.string.chat_media_recording)+" · "+isolate("%d:%02d".format(elapsed/60,elapsed%60)))
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp,Alignment.End),verticalAlignment=Alignment.CenterVertically){
            IconButton(enabled=!finishingRecording,onClick={resources.recording?.cancel()},modifier=Modifier.size(48.dp)){
                Icon(painterResource(R.drawable.ic_comms_delete),contentDescription=stringResource(R.string.chat_media_cancel_recording),tint=MaterialTheme.colorScheme.error)
            }
            IconButton(enabled=!finishingRecording,onClick={paused=!paused;pausedPreview=null;pauseFlag.set(paused)},modifier=Modifier.size(48.dp)){
                Icon(painterResource(if(paused)R.drawable.ic_comms_play else R.drawable.ic_comms_pause),
                    contentDescription=if(paused)if(context.resources.configuration.locales[0].language=="de")"Fortsetzen" else "استئناف" else if(context.resources.configuration.locales[0].language=="de")"Pause" else "إيقاف مؤقت")
            }
            IconButton(enabled=!finishingRecording,onClick={finishingRecording=true;sendAfterRecording.set(true);stopping.set(true);pausedPreview=null},modifier=Modifier.size(48.dp)){
                Icon(painterResource(R.drawable.ic_comms_send),contentDescription=stringResource(R.string.chat_send))
            }
        }
    }
    val entry=draft
    if(entry!=null){
        ChatMediaPreview(entry.kind,entry.bytes)
        FlowRow(horizontalArrangement=Arrangement.spacedBy(4.dp)){
            if(ready==null)TextButton(enabled=!locked&&!uploading,onClick={submit(entry)}){Text(stringResource(if(error==R.string.chat_media_upload_error){if(entry.mayHaveUploaded)R.string.chat_media_retry_check else R.string.retry} else R.string.chat_send))}
            if(ready==null)TextButton(enabled=!locked,onClick={
                if(ready!=null)return@TextButton
                uploadAttempt++
                resources.sending?.cancel()
                draft=null;ready=null;progress=null;uploading=false;error=null;onReady(null)
                val id=entry.uploadId
                if(id!=null)scope.launch{runCatching{cancelChatMedia(model,thread,id)}}
            }){Text(stringResource(R.string.chat_media_discard))}
        }
    }
    if(capturing)Text(stringResource(R.string.chat_media_preparing))
    if(uploading) {
        val measured=progress
        Text(stringResource(if(checkingUpload)R.string.chat_media_check_upload else if(measured!=null)R.string.chat_media_upload_bytes else R.string.chat_media_preparing),modifier=Modifier.semantics{liveRegion=LiveRegionMode.Polite})
        if(measured==null||checkingUpload)LinearProgressIndicator(modifier=Modifier.fillMaxWidth())
        else LinearProgressIndicator(progress={measured/100f},modifier=Modifier.fillMaxWidth())
    }
    error?.let{Text(stringResource(it),modifier=Modifier.semantics{liveRegion=LiveRegionMode.Polite});if(it==R.string.chat_media_permission)Text(stringResource(R.string.chat_media_text_fallback))}
}

private fun cameraUri(context:Context,file:File):Uri=
    FileProvider.getUriForFile(context,"${context.packageName}.chat-camera",file)

@Composable
internal fun PrivateChatMedia(model:IdentityViewModel,path:String,kind:ChatMediaKind,openerModifier:Modifier=Modifier){
    val actor=model.session?.actor?:return
    key(actor,path){
        val scope=rememberCoroutineScope()
        var opened by remember{mutableStateOf<ByteArray?>(null)}
        var busy by remember{mutableStateOf(false)}
        var failure by remember{mutableStateOf<Int?>(null)}
        var restoreFocus by remember{mutableStateOf(false)}
        val opener=remember{FocusRequester()}
        val windowFocused=LocalWindowInfo.current.isWindowFocused
        val openLabel=stringResource(if(kind==ChatMediaKind.Photo)R.string.chat_media_open_photo else R.string.chat_media_open_voice)
        SchoolButton(label=openLabel,enabled=!busy&&opened==null,busy=busy,reserveBusy=true,
            busyLabel=stringResource(R.string.chat_media_preparing),
            modifier=openerModifier.focusRequester(opener).focusProperties{canFocus=!busy&&opened==null},onClick={
            busy=true;failure=null
            scope.launch{
                try{
                    val bytes=model.schoolPrivateMedia(path,kind.mime,kind.limit)
                    if(model.session?.actor==actor)opened=bytes
                }catch(cancelled:CancellationException){throw cancelled}
                catch(problem:HttpFailure){
                    failure=if(problem.status in listOf(401,403,404))R.string.chat_media_expired else R.string.chat_media_read_error
                }catch(_:Exception){failure=R.string.chat_media_read_error}
                finally{busy=false}
            }
        })
        LaunchedEffect(restoreFocus,windowFocused,busy,opened==null){
            if(restoreFocus&&windowFocused&&!busy&&opened==null){withFrameNanos{};if(opener.requestFocus())restoreFocus=false}
        }
        opened?.let{file->
            val closeViewer={opened=null;failure=null;restoreFocus=true}
            val language=LocalConfiguration.current.locales[0].language
            Dialog(onDismissRequest=closeViewer,properties=DialogProperties(usePlatformDefaultWidth=false,securePolicy=SecureFlagPolicy.SecureOn)){
                // The media viewer uses a separate window. Keep its controls in
                // the selected interface language and layout direction.
                InterfaceLanguageProvider(language,{}){
                    Surface(Modifier.fillMaxSize()){
                        Column(Modifier.fillMaxSize().padding(16.dp),verticalArrangement=Arrangement.spacedBy(12.dp)){
                            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween,verticalAlignment=Alignment.CenterVertically){
                                Text(openLabel,Modifier.weight(1f).semantics{heading()},style=MaterialTheme.typography.titleLarge)
                                TextButton(onClick=closeViewer,modifier=Modifier.heightIn(min=48.dp)){Text(stringResource(R.string.chat_media_close))}
                            }
                            Column(Modifier.weight(1f).fillMaxWidth().verticalScroll(rememberScrollState())){
                                ChatMediaPreview(kind,file,fullScreen=true)
                            }
                        }
                    }
                }
            }
        }
        failure?.let{Text(stringResource(it),color=MaterialTheme.colorScheme.error,modifier=Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
    }
}

@Composable
private fun ChatMediaPreview(kind:ChatMediaKind,bytes:ByteArray,fullScreen:Boolean=false){
    if(kind==ChatMediaKind.Photo){
        var loaded by remember(bytes){mutableStateOf<Bitmap?>(null)}
        var failed by remember(bytes){mutableStateOf(false)}
        LaunchedEffect(bytes){
            loaded=withContext(Dispatchers.IO){BitmapFactory.decodeByteArray(bytes,0,bytes.size)}
            failed=loaded==null
        }
        if(failed)Text(stringResource(R.string.chat_media_read_error))
        loaded?.let{bitmap->
            Image(bitmap.asImageBitmap(),contentDescription=stringResource(R.string.chat_photo),
                modifier=Modifier.fillMaxWidth().heightIn(max=if(fullScreen)560.dp else 280.dp),contentScale=ContentScale.Fit)
        }
    }else VoicePreview(bytes)
}

private class VoicePlayer {
    var device:MediaPlayer?=null
    var prepared=false
    fun stop(){val old=device;device=null;prepared=false;old?.release()}
}

// Optional read-only instrumentation of actual player/device properties and
// commands emitted by the actual Canvas. Never bypass the viewer's secure
// window or expose user identity, paths, buffer contents, or audio samples.
internal interface NativeVoicePlaybackObservation {
    fun playing(atMs:Long,actualMs:Int,durationMs:Int)
    fun canvas(atMs:Long,positionMs:Int,durationMs:Int,played:Int,bars:Int,
               lowHeight:Float,highHeight:Float,playedAlpha:Float,mutedAlpha:Float)
    fun stopped(atMs:Long)
}

internal val LocalNativeVoicePlaybackObservation=staticCompositionLocalOf<NativeVoicePlaybackObservation?>{null}

@Composable
private fun VoicePreview(bytes:ByteArray,iconOnly:Boolean=false){
    val observation=if(BuildConfig.DEBUG)LocalNativeVoicePlaybackObservation.current else null
    val player=remember(bytes){VoicePlayer()}
    var waveform by remember(bytes){mutableStateOf<VoiceWaveform?>(null)}
    LaunchedEffect(bytes){waveform=withContext(Dispatchers.Default){voiceWaveform(bytes)}}
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    var playing by remember(bytes){mutableStateOf(false)}
    var positionMs by remember(bytes){mutableIntStateOf(0)}
    var seeking by remember(bytes){mutableStateOf(false)}
    val durationMs=(waveform?.duration?.times(1000)?.toInt()?:0).coerceAtLeast(0)
    LaunchedEffect(player,playing,seeking){
        while(playing&&!seeking){
            if(player.prepared)player.device?.let{device->
                runCatching{device.currentPosition}.getOrNull()?.let{
                    positionMs=it
                    if(observation!=null)runCatching{
                        if(device.isPlaying)observation.playing(SystemClock.elapsedRealtime(),it,device.duration)
                    }
                }
            }
            delay(100)
        }
    }
    var failed by remember(bytes){mutableStateOf(false)}
    DisposableEffect(player,lifecycle){
        val observer=LifecycleEventObserver{_,event->
            if(event==Lifecycle.Event.ON_STOP){player.stop();playing=false;seeking=false;positionMs=0}
        }
        lifecycle.addObserver(observer)
        onDispose{lifecycle.removeObserver(observer);player.stop()}
    }
    waveform?.let{wave->
        val color=MaterialTheme.colorScheme.primary
        Canvas(Modifier.fillMaxWidth().height(40.dp)){
            val step=size.width/wave.bars.size
            var lit=0
            var low=0f
            var high=0f
            var litAlpha=0f
            var unlitAlpha=0f
            wave.bars.forEachIndexed{index,level->
                val h=maxOf(2.dp.toPx(),level*size.height*.9f)
                val x=(index+.5f)*step
                val played=index.toFloat()/wave.bars.size<positionMs.toFloat()/durationMs.coerceAtLeast(1)
                val tint=if(played)color else color.copy(alpha=.45f)
                drawLine(tint,Offset(x,(size.height-h)/2),Offset(x,(size.height+h)/2),strokeWidth=minOf(3.dp.toPx(),step*.65f),cap=StrokeCap.Round)
                if(observation!=null){
                    if(played){lit++;litAlpha=tint.alpha}else unlitAlpha=tint.alpha
                    if(index in 4..15)low+=h
                    if(index in 24..35)high+=h
                }
            }
            observation?.canvas(SystemClock.elapsedRealtime(),positionMs,durationMs,lit,wave.bars.size,
                low/12f,high/12f,litAlpha,unlitAlpha)
        }
        if(durationMs>0){
            Slider(
                value=positionMs.toFloat().coerceIn(0f,durationMs.toFloat())/durationMs,
                onValueChange={fraction->
                    seeking=true
                    positionMs=(fraction*durationMs).toInt().coerceIn(0,durationMs)
                },
                onValueChangeFinished={
                    if(player.prepared)player.device?.let{device->
                        runCatching{device.seekTo(positionMs)}
                            .onFailure{player.stop();playing=false;failed=true}
                    }
                    seeking=false
                },
                modifier=Modifier.fillMaxWidth().testTag("voice-preview-seek"),
            )
        }
        Text(isolate(voiceTime(positionMs/1000.0)+" / "+voiceTime(wave.duration)),style=MaterialTheme.typography.labelSmall)
    }
    val togglePlayback:()->Unit={
        if(playing){
            player.stop();playing=false;seeking=false;positionMs=0
            observation?.stopped(SystemClock.elapsedRealtime())
        }else{
            failed=false
            try{
                val device=MediaPlayer()
                player.device=device
                device.setDataSource(object:MediaDataSource(){
                    override fun readAt(position:Long,buffer:ByteArray,offset:Int,size:Int):Int{
                        if(position<0||position>=bytes.size)return -1
                        val start=position.toInt()
                        val count=minOf(size,bytes.size-start)
                        bytes.copyInto(buffer,offset,start,start+count)
                        return count
                    }
                    override fun getSize()=bytes.size.toLong()
                    override fun close()=Unit
                })
                device.setOnPreparedListener{
                    if(player.device===it){
                        player.prepared=true
                        try{
                            if(positionMs>0)it.seekTo(positionMs.coerceAtMost(it.duration.coerceAtLeast(0)))
                            it.start()
                        }catch(_:Exception){player.stop();playing=false;failed=true}
                    }
                }
                device.setOnCompletionListener{if(player.device===it){player.stop();playing=false;seeking=false;positionMs=0}}
                device.setOnErrorListener{failedPlayer,_,_->
                    if(player.device===failedPlayer){player.stop();playing=false;failed=true}
                    true
                }
                device.prepareAsync()
                playing=true
            }catch(_:Exception){player.stop();playing=false;failed=true}
        }
    }
    val playbackLabel=stringResource(if(playing)R.string.chat_media_stop_playback else R.string.chat_media_play)
    if(iconOnly)IconButton(onClick=togglePlayback,modifier=Modifier.size(48.dp)){
        Icon(painterResource(if(playing)R.drawable.ic_comms_pause else R.drawable.ic_comms_play),contentDescription=playbackLabel)
    }else TextButton(onClick=togglePlayback){Text(playbackLabel)}
    if(failed)Text(stringResource(R.string.chat_media_read_error))
}
