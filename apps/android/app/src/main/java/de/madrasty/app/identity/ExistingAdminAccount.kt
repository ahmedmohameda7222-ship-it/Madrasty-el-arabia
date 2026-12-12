package de.madrasty.app.identity

import de.madrasty.app.ui.SchoolInputShape
import de.madrasty.app.ui.PolishGroup
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.layout.heightIn
import de.madrasty.app.ui.ActiveTask
import android.net.Uri
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import de.madrasty.app.R
import de.madrasty.app.api.decodeData
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.ui.isolate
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

@Composable
internal fun ExistingAdminAccount(model:IdentityViewModel,cancel:()->Unit,saved:()->Unit){
    val coroutine=rememberCoroutineScope()
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    var query by remember{mutableStateOf("")}
    var search by remember{mutableStateOf("")}
    var targets by remember{mutableStateOf(emptyList<AdminCandidate>())}
    var cursor by remember{mutableStateOf<String?>(null)}
    var selected by remember{mutableStateOf<AdminCandidate?>(null)}
    var pending by remember{mutableStateOf(false)}
    var status by remember{mutableStateOf<Int?>(null)}

    suspend fun action(run:suspend ()->Unit){
        pending=true;status=null
        try{run()}catch(error:CancellationException){throw error}
        catch(error:Exception){status=when{
            error is HttpFailure&&error.status==403->R.string.access_reauth
            error is HttpFailure&&error.status==409->R.string.conflict
            else->R.string.generic_error
        }}finally{pending=false}
    }
    suspend fun list(after:String?){
        val path="/staff/admin-candidates?q="+Uri.encode(search)+(after?.let{"&cursor="+Uri.encode(it)}?:"")
        val page=decodeData(model.schoolRequest(path)){payload->
            val rows=payload as JSONArray
            List(rows.length()){AdminCandidate.from(rows.getJSONObject(it))}
        }
        targets=if(after==null)page.data else targets+page.data
        if(after==null)selected=targets.firstOrNull{it.id==selected?.id}
        cursor=page.nextCursor
    }
    LaunchedEffect(Unit){action{list(null)}}
    ActiveTask()
    Column {
        Text(stringResource(R.string.staff_existing_account), style=MaterialTheme.typography.titleLarge)
        OutlinedTextField(query,{query=it.take(120)},enabled=!pending,singleLine=true,label={Text(stringResource(R.string.admin_membership_search))},modifier=Modifier.fillMaxWidth().heightIn(min=56.dp),shape=SchoolInputShape())
        TextButton(enabled=!pending,onClick={
            search=query.trim();selected=null;targets=emptyList()
            coroutine.launch{action{list(null)}}
        }){Text(stringResource(R.string.admin_membership_find))}
        if(targets.isEmpty()&&!pending)Text(stringResource(R.string.admin_membership_empty))
        if(targets.isNotEmpty())PolishGroup {
        targets.forEach{person->
            TextButton(enabled=!pending,onClick={selected=person;status=null},modifier=Modifier.fillMaxWidth().heightIn(min=48.dp)){
                Column{Text(isolate(person.name));Text(isolate(person.email),style=MaterialTheme.typography.bodySmall)}
            }
        }
        }
        cursor?.let{after->TextButton(enabled=!pending,onClick={coroutine.launch{action{list(after)}}}){Text(stringResource(R.string.staff_more))}}
        selected?.let{person->
            HorizontalDivider()
            Text(isolate(person.name),style=MaterialTheme.typography.titleLarge)
            person.roles.forEach{role->Text(stringResource(when(role){"admin"->R.string.persona_admin;"teacher"->R.string.persona_teacher;else->R.string.persona_guardian}))}
            Button(enabled=!pending && "admin" !in person.roles,onClick={coroutine.launch{action{
                try {
                    model.schoolCommand(attempts,"/staff/${person.id}/admin-membership","PATCH",
                        JSONObject().put("enabled",true).put("revision",person.revision))
                    saved()
                } catch (error: HttpFailure) {
                    if (error.status == 409) list(null)
                    throw error
                }
            }}}){Text(stringResource(R.string.staff_grant_admin))}
        }
        TextButton(onClick=cancel,enabled=!pending){Text(stringResource(R.string.cancel))}
        if(pending)Text(stringResource(R.string.loading),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
        status?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
    }
}
