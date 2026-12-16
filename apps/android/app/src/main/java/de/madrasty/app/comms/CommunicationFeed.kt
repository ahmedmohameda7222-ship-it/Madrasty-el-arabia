package de.madrasty.app.comms

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import de.madrasty.app.ui.PolishGroup
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.res.painterResource
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import java.text.BreakIterator
import java.util.Locale
import de.madrasty.app.academics.teachingPager
import de.madrasty.app.academics.examUuid
import de.madrasty.app.academics.formatExamStamp
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.school.Submit
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.SkeletonShape
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.withFrameNanos
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.api.decodeData
import org.json.JSONObject
import de.madrasty.app.academics.academicRead
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.isolate

private val nativeFeedFilters=listOf("all","announcement","news")
private fun nativeFeedFilter(raw:String?):String=raw?.takeIf{it in nativeFeedFilters}?:"all"
private fun nativeFeedRows(items:List<JSONObject>,filter:String):List<JSONObject>{
    val verified=linkedMapOf<String,JSONObject>()
    for(item in items){
        val id=item.optString("id");val kind=item.optString("kind")
        val key="$kind/$id";val prior=verified[key]
        if(!examUuid.matches(id)||kind !in listOf("announcement","news")||filter!="all"&&kind!=filter||
            runCatching{java.time.Instant.parse(item.getString("publishedAt"))}.isFailure||
            prior!=null&&listOf("publishedAt","title","body","canManage").any{prior.opt(it)!=item.opt(it)})
            throw HttpFailure(404,"not_found")
        if(prior==null)verified[key]=item
    }
    return verified.values.toList()
}
private fun nativeFeedPreview(body:String,language:String,limit:Int=280):String?{
    val breaks=BreakIterator.getCharacterInstance(Locale.forLanguageTag(language))
    breaks.setText(body)
    var end=breaks.first()
    repeat(limit){end=breaks.next();if(end==BreakIterator.DONE)return null}
    return if(breaks.next()==BreakIterator.DONE)null else body.substring(0,end)
}
@Composable
internal fun CommunicationFeed(model:IdentityViewModel,persona:Persona,broadcasts:()->Unit,news:()->Unit,newNews:(String)->Unit,returnFromNewsCreate:String?,onNewsCreateFocusRestored:()->Unit){
    val actor=model.session?.actor
    val language=if(LocalContext.current.resources.configuration.locales[0].language=="de")"de" else "ar"
    var filter by remember(actor){mutableStateOf(nativeFeedFilter(returnFromNewsCreate))}
    var refresh by remember(actor){mutableStateOf(0)}
    var manage by remember(actor){mutableStateOf(false)}
    val version=refresh+model.attendanceNetworkRevision
    val lifecycle=LocalLifecycleOwner.current.lifecycle
    DisposableEffect(lifecycle,actor){
        val observer=LifecycleEventObserver{_,event->if(event==Lifecycle.Event.ON_RESUME)refresh++}
        lifecycle.addObserver(observer)
        onDispose{lifecycle.removeObserver(observer)}
    }
    LaunchedEffect(returnFromNewsCreate){if(returnFromNewsCreate!=null)filter=nativeFeedFilter(returnFromNewsCreate)}
    if(actor?.persona!=persona){AsyncSurface<Nothing>(AsyncState.Forbidden()){};return}
    if(persona!=Persona.Guardian){
        val options=key(actor){academicRead("/school/publishing-options",version){version to decodeData(model.schoolRequest(it)){it as JSONObject}.data}}
        val data=(options as? AsyncState.Ready)?.content?.takeIf{it.first==version}?.second
        val classes=data?.optJSONArray("classes")
        val nativePublishingCurrent=data?.optBoolean("schoolWide")==true||(classes!=null&&(0 until classes.length()).any{classes.getJSONObject(it).optBoolean("canWrite")})
        val manageButtonFocus=remember(actor){FocusRequester()}
        val retryButtonFocus=remember(actor){FocusRequester()}
        val windowFocused=LocalWindowInfo.current.isWindowFocused
        LaunchedEffect(returnFromNewsCreate,data,options,nativePublishingCurrent,windowFocused){
            if(returnFromNewsCreate!=null&&windowFocused&&(data!=null||options is AsyncState.Error||options is AsyncState.Forbidden||options is AsyncState.Offline)){
                withFrameNanos{}
                if(if(nativePublishingCurrent)manageButtonFocus.requestFocus() else retryButtonFocus.requestFocus())onNewsCreateFocusRestored()
            }
        }
        LaunchedEffect(nativePublishingCurrent){
            if(!nativePublishingCurrent&&manage){manage=false;withFrameNanos{};runCatching{retryButtonFocus.requestFocus()}}
        }
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.End,verticalAlignment=Alignment.CenterVertically){
            if(nativePublishingCurrent)Box{
                val newNewsLabel=stringResource(R.string.publish_new_news)
                val broadcastsLabel=stringResource(R.string.broadcast_title)
                val managedLabel=stringResource(R.string.publish_managed)
                val disclosure=stringResource(if(manage)R.string.school_section_expanded else R.string.school_section_collapsed)
                IconButton(onClick={manage=true},modifier=Modifier.focusRequester(manageButtonFocus).size(48.dp).semantics{stateDescription=disclosure}){
                    Icon(painterResource(R.drawable.ic_comms_add),contentDescription=stringResource(R.string.comms_manage))
                }
                DropdownMenu(expanded=manage,onDismissRequest={manage=false}){
                    DropdownMenuItem(text={Text(newNewsLabel)},onClick={if(nativePublishingCurrent){manage=false;newNews(filter)}})
                    DropdownMenuItem(text={Text(broadcastsLabel)},onClick={if(nativePublishingCurrent){manage=false;broadcasts()}})
                    DropdownMenuItem(text={Text(managedLabel)},onClick={if(nativePublishingCurrent){manage=false;news()}})
                }
            }
            IconButton(onClick={refresh++},modifier=Modifier.focusRequester(retryButtonFocus).size(48.dp)){
                Icon(painterResource(R.drawable.ic_comms_retry),contentDescription=stringResource(R.string.broadcast_refresh))
            }
        }
    }
    FlowRow(horizontalArrangement=Arrangement.spacedBy(4.dp)){
        for((id,label) in listOf("all" to R.string.directory_all,"announcement" to R.string.broadcast_title,"news" to R.string.school_news)){
            FilterChip(filter==id,onClick={filter=id},label={Text(stringResource(label))})
        }
    }
    if(persona==Persona.Guardian)TextButton(onClick={refresh++}){Text(stringResource(R.string.broadcast_refresh))}
    // Keep each previously visited filter's real page depth; do not fetch inactive filters.
    val buckets=nativeFeedFilters.associateWith{selected->
        key(selected){teachingPager(model,"/comms/feed?limit=25&locale=$language&filter=$selected",selected,version,filter==selected,
            identity={it.getString("kind")+"/"+it.getString("id")},mergePages={first,more->nativeFeedRows(first+more,selected)},
            validate={nativeFeedRows(it,selected)})}
    }
    val history=buckets.getValue(filter)
    val nativeFeedCurrent=history.current&&!history.morePending&&!history.moreError
    val previous=(history.state as? AsyncState.WithContent)?.content?.data.orEmpty()
    if(!nativeFeedCurrent&&previous.isNotEmpty())Text(stringResource(R.string.read_only),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    AsyncSurface(history.state,SkeletonShape.List){page->
        if(page.data.isEmpty()&&nativeFeedCurrent)AsyncSurface<Nothing>(AsyncState.Empty(filtered=filter!="all",clear={filter="all"})){}
        for(item in page.data)key(item.getString("kind")+"/"+item.getString("id")){
            var expanded by remember(actor){mutableStateOf(false)}
            val body=item.getString("body")
            val preview=remember(body,language){nativeFeedPreview(body,language)}
            val date=formatExamStamp(item.getString("publishedAt"),language)
            PolishGroup{
                Column(Modifier.fillMaxWidth().padding(12.dp),verticalArrangement=Arrangement.spacedBy(4.dp)){
                    Text(stringResource(if(item.getString("kind")=="news")R.string.school_news else R.string.broadcast_title)+" · "+isolate(date),
                        style=MaterialTheme.typography.labelMedium,color=MaterialTheme.colorScheme.primary)
                    Text(isolate(item.getString("title")),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
                    Text(isolate(if(expanded||preview==null)body else "$preview…"),maxLines=if(expanded||preview==null)Int.MAX_VALUE else 4,
                        overflow=TextOverflow.Ellipsis,style=MaterialTheme.typography.bodyMedium)
                    if(preview!=null){
                        val disclosure=stringResource(if(expanded)R.string.school_section_expanded else R.string.school_section_collapsed)
                        TextButton(modifier=Modifier.semantics{stateDescription=disclosure},onClick={expanded=!expanded}){
                            Text(stringResource(if(expanded)R.string.comms_read_less else R.string.comms_read_more))
                        }
                    }
                }
            }
        }
        if(page.nextCursor!=null)Submit(history.current&&!history.morePending,R.string.staff_more,success=null){history.more()}
        if(history.moreError)Text(stringResource(R.string.generic_error),color=MaterialTheme.colorScheme.error)
    }
}
