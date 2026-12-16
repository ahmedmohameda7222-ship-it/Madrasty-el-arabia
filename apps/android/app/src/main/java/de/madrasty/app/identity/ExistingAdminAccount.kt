package de.madrasty.app.identity

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.focusable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.api.decodeData
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.ui.ActiveTask
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.PolishDetailHeader
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishRow
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import de.madrasty.app.ui.SchoolInputColors
import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.ui.isolate
import java.io.IOException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

private data class AdminCandidate(val id:String,val name:String,val email:String,val roles:Set<String>,val revision:Int){
    companion object{
        fun from(row:JSONObject):AdminCandidate{
            val roles=row.getJSONArray("personas")
            return AdminCandidate(row.getString("accountId"),row.getString("displayName"),row.getString("email"),
                List(roles.length(),roles::getString).toSet(),row.getInt("revision"))
        }
    }
}

private data class AdminCandidatePage(val people:List<AdminCandidate>,val cursor:String?)

@Composable
internal fun ExistingAdminAccount(model:IdentityViewModel,cancel:()->Unit,saved:()->Unit){
    key(model.session?.actor){ExistingAdminAccountTask(model,cancel,saved)}
}

@Composable
private fun ExistingAdminAccountTask(model:IdentityViewModel,cancel:()->Unit,saved:()->Unit){
    val coroutine=rememberCoroutineScope()
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    var query by remember{mutableStateOf("")}
    var search by remember{mutableStateOf("")}
    var readGeneration by remember{mutableStateOf(0)}
    var confirmedSearch by remember{mutableStateOf("")}
    var confirmedGeneration by remember{mutableStateOf(-1)}
    var read by remember{mutableStateOf<AsyncState<AdminCandidatePage>>(AsyncState.InitialLoading(SkeletonShape.Directory))}
    var selectedId by remember{mutableStateOf<String?>(null)}
    var writePending by remember{mutableStateOf(false)}
    var morePending by remember{mutableStateOf(false)}
    var pageError by remember{mutableStateOf(false)}
    var status by remember{mutableStateOf<Int?>(null)}
    var statusChange by remember{mutableStateOf(0)}
    val windowFocused=LocalWindowInfo.current.isWindowFocused
    val statusFocus=remember{FocusRequester()}
    val busy=writePending||morePending
    val current=if(confirmedSearch==search&&confirmedGeneration==readGeneration)read
        else AsyncState.InitialLoading(SkeletonShape.Directory)
    val selected=(current as? AsyncState.Ready)?.content?.people?.firstOrNull{it.id==selectedId}
    val requestExit:()->Unit={if(!writePending)cancel()}
    val requestSearch:()->Unit={
        if(!writePending&&!morePending){
            selectedId=null;status=null;pageError=false;search=query.trim();readGeneration++
        }
    }
    BackHandler(onBack=requestExit)
    LaunchedEffect(status,statusChange,windowFocused,writePending){
        if(status!=null&&windowFocused&&!writePending){withFrameNanos{};statusFocus.requestFocus()}
    }

    suspend fun fetch(needle:String,after:String?):AdminCandidatePage{
        val path="/staff/admin-candidates?q="+Uri.encode(needle)+(after?.let{"&cursor="+Uri.encode(it)}?:"")
        val page=decodeData(model.schoolRequest(path)){payload->
            val rows=payload as JSONArray
            List(rows.length()){AdminCandidate.from(rows.getJSONObject(it))}
        }
        return AdminCandidatePage(page.data,page.nextCursor)
    }
    LaunchedEffect(search,readGeneration){
        val visibleSearch=search
        val visibleGeneration=readGeneration
        confirmedSearch=visibleSearch;confirmedGeneration=visibleGeneration
        read=AsyncState.InitialLoading(SkeletonShape.Directory)
        val again:()->Unit={if(!writePending)readGeneration++}
        val outcome=try{
            val page=fetch(visibleSearch,null)
            if(page.people.isEmpty())AsyncState.Empty(filtered=search.isNotBlank())
            else AsyncState.Ready(page)
        }catch(error:CancellationException){throw error}
        catch(error:Exception){when{
            error is HttpFailure&&error.status in listOf(401,403,404)->AsyncState.Forbidden()
            error is IOException&&error !is HttpFailure->AsyncState.Offline(again)
            else->AsyncState.Error(again)
        }}
        if(visibleSearch==search&&visibleGeneration==readGeneration)read=outcome
    }

    fun loadMore(){
        if(writePending||morePending||read !is AsyncState.Ready)return
        val base=(current as? AsyncState.Ready)?.content?:return
        val after=base.cursor?:return
        val visibleSearch=search
        val visibleGeneration=readGeneration
        morePending=true;pageError=false
        coroutine.launch{
            try{
                val next=fetch(visibleSearch,after)
                if(visibleSearch==search&&visibleGeneration==readGeneration){
                    read=AsyncState.Ready(AdminCandidatePage((base.people+next.people).distinctBy(AdminCandidate::id),next.cursor))
                }
            }catch(error:CancellationException){throw error}
            catch(error:Exception){
                if(visibleSearch==search&&visibleGeneration==readGeneration){
                    if(error is HttpFailure&&error.status in listOf(401,403,404)){
                        selectedId=null;read=AsyncState.Forbidden()
                    }else pageError=true
                }
            }finally{morePending=false}
        }
    }

    fun grant(){
        val liveRead=if(confirmedSearch==search&&confirmedGeneration==readGeneration)read else null
        val candidate=(liveRead as? AsyncState.Ready)?.content?.people?.firstOrNull{it.id==selectedId}
        if(writePending||morePending||candidate==null||"admin" in candidate.roles)return
        writePending=true;status=null
        coroutine.launch{
            try{
                val receipt=model.schoolCommand(attempts,"/staff/${candidate.id}/admin-membership","PATCH",
                    JSONObject().put("enabled",true).put("revision",candidate.revision))
                val roles=receipt.getJSONArray("personas")
                check(receipt.getString("accountId")==candidate.id)
                check((0 until roles.length()).any{roles.getString(it)=="admin"})
                saved()
            }catch(error:CancellationException){throw error}
            catch(error:Exception){
                status=when{
                    error is HttpFailure&&error.status in listOf(401,403)->{
                        selectedId=null;read=AsyncState.Forbidden();null
                    }
                    error is HttpFailure&&(error.code=="stale_revision"||error.status==409||error.status==404)->{
                        selectedId=null;readGeneration++;R.string.conflict
                    }
                    error is IOException&&error !is HttpFailure->R.string.offline
                    else->R.string.generic_error
                }
                statusChange++
            }finally{writePending=false}
        }
    }

    ActiveTask()
    Column(verticalArrangement=Arrangement.spacedBy(16.dp)) {
        PolishDetailHeader(R.string.staff_existing_account,onBack=requestExit,backEnabled=!writePending)
        if(current !is AsyncState.Forbidden){
            OutlinedTextField(query,{query=it.take(120)},enabled=!busy,singleLine=true,
                label={Text(stringResource(R.string.admin_membership_search))},modifier=Modifier.fillMaxWidth().heightIn(min=56.dp),
                shape=SchoolInputShape(),colors=SchoolInputColors(),keyboardOptions=KeyboardOptions(imeAction=ImeAction.Search),
                keyboardActions=KeyboardActions(onSearch={requestSearch()}))
            SchoolButton(stringResource(R.string.admin_membership_find),onClick=requestSearch,enabled=!busy,busy=current is AsyncState.InitialLoading,
                reserveBusy=true,busyLabel=stringResource(R.string.loading))
        }
        AsyncSurface(current){page->
            PolishGroup {
                page.people.forEach{candidate->key(candidate.id){
                    PolishRow(title=isolate(candidate.name),subtitle=isolate(candidate.email),selected=selectedId==candidate.id,enabled=!busy){
                        selectedId=candidate.id;status=null
                    }
                }}
            }
            if(pageError)Text(stringResource(R.string.generic_error),Modifier.semantics { liveRegion=LiveRegionMode.Polite },color=MaterialTheme.colorScheme.error)
            if(page.cursor!=null)SchoolButton(stringResource(if(pageError)R.string.retry else R.string.staff_more),onClick=::loadMore,
                enabled=!writePending,busy=morePending,reserveBusy=true,busyLabel=stringResource(R.string.loading))
        }
        selected?.let{person->
            HorizontalDivider()
            Text(isolate(person.name),Modifier.semantics { heading() },style=MaterialTheme.typography.titleLarge)
            person.roles.forEach{role->Text(stringResource(when(role){"admin"->R.string.persona_admin;"teacher"->R.string.persona_teacher;else->R.string.persona_guardian}))}
            SchoolButton(stringResource(R.string.staff_grant_admin),onClick=::grant,enabled=!morePending&&"admin" !in person.roles,
                variant=SchoolButtonVariant.Primary,busy=writePending,reserveBusy=true,modifier=Modifier.fillMaxWidth())
        }
        status?.let{
            Text(stringResource(it),Modifier.focusRequester(statusFocus).focusable().semantics{liveRegion=LiveRegionMode.Polite},
                color=MaterialTheme.colorScheme.error)
        }
        SchoolButton(stringResource(R.string.cancel),onClick=requestExit,enabled=!writePending,modifier=Modifier.fillMaxWidth())
    }
}
