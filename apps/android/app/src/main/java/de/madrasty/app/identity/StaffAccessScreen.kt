package de.madrasty.app.identity

import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.api.decodeData
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.ui.isolate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject

private data class AdminCandidate(val id:String,val name:String,val email:String,val roles:Set<String>,val verified:Boolean,val revision:Int){
    companion object{
        fun from(row:JSONObject):AdminCandidate{
            val roles=row.getJSONArray("personas")
            return AdminCandidate(row.getString("accountId"),row.getString("displayName"),row.getString("email"),
                List(roles.length(),roles::getString).toSet(),row.getBoolean("verifiedMfa"),row.getInt("revision"))
        }
    }
}

@Composable
fun StaffAccessScreen(model:IdentityViewModel,session:SchoolSession,close:()->Unit){
    BackHandler(onBack=close)
    val coroutine=rememberCoroutineScope()
    val attempts=remember{mutableMapOf<String,Pair<String,String>>()}
    var query by remember{mutableStateOf("")}
    var search by remember{mutableStateOf("")}
    var targets by remember{mutableStateOf(emptyList<AdminCandidate>())}
    var cursor by remember{mutableStateOf<String?>(null)}
    var selected by remember{mutableStateOf<AdminCandidate?>(null)}
    var enabled by remember{mutableStateOf(false)}
    var pending by remember{mutableStateOf(false)}
    var status by remember{mutableStateOf<Int?>(null)}
    var deactivate by remember{mutableStateOf<String?>(null)}
    var reason by remember{mutableStateOf("")}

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
        cursor=page.nextCursor
    }
    LaunchedEffect(session.actor){action{list(null)}}
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding().verticalScroll(rememberScrollState()).padding(20.dp),
        verticalArrangement=Arrangement.spacedBy(12.dp)){
        TextButton(onClick=close){Text(stringResource(R.string.back))}
        Text(stringResource(R.string.staff_access),Modifier.semantics{heading()},style=MaterialTheme.typography.headlineMedium)
        Text(stringResource(R.string.admin_membership_intro))
        OutlinedTextField(query,{query=it.take(120)},enabled=!pending,singleLine=true,label={Text(stringResource(R.string.admin_membership_search))},modifier=Modifier.fillMaxWidth())
        TextButton(enabled=!pending,onClick={
            search=query.trim();selected=null;targets=emptyList()
            coroutine.launch{action{list(null)}}
        }){Text(stringResource(R.string.admin_membership_find))}
        if(targets.isEmpty()&&!pending)Text(stringResource(R.string.admin_membership_empty))
        targets.forEach{person->
            TextButton(enabled=!pending,onClick={selected=person;enabled="admin" in person.roles;status=null;deactivate=null}){
                Column{Text(isolate(person.name));Text(isolate(person.email),style=MaterialTheme.typography.bodySmall)}
            }
        }
        cursor?.let{after->TextButton(enabled=!pending,onClick={coroutine.launch{action{list(after)}}}){Text(stringResource(R.string.staff_more))}}
        selected?.let{person->
            val editable=!pending&&person.id!=session.actor.accountId
            HorizontalDivider()
            Text(isolate(person.name),style=MaterialTheme.typography.titleLarge)
            Text(stringResource(if(person.verified)R.string.mfa_enabled else R.string.mfa_disabled))
            person.roles.forEach{role->Text(stringResource(when(role){"admin"->R.string.persona_admin;"teacher"->R.string.persona_teacher;else->R.string.persona_guardian}))}
            Row(Modifier.fillMaxWidth().heightIn(min=48.dp).toggleable(enabled,enabled=editable,role=Role.Checkbox,onValueChange={enabled=it}),
                verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.spacedBy(8.dp)){
                Checkbox(enabled,onCheckedChange=null,enabled=editable)
                Text(stringResource(R.string.persona_admin))
            }
            Text(stringResource(R.string.admin_membership_fixed))
            Text(stringResource(R.string.access_reauth),style=MaterialTheme.typography.bodySmall)
            Button(enabled=editable&&enabled!=("admin" in person.roles),onClick={coroutine.launch{action{
                val result=model.schoolCommand(attempts,"/staff/${person.id}/admin-membership","PATCH",JSONObject().put("enabled",enabled).put("revision",person.revision))
                val roles=result.getJSONArray("personas")
                val next=person.copy(roles=List(roles.length(),roles::getString).toSet(),revision=result.getInt("revision"))
                selected=next;enabled="admin" in next.roles;list(null);status=R.string.accesschanged
            }}}){Text(stringResource(R.string.admin_membership_save))}
            TextButton(enabled=editable,onClick={reason="";deactivate="staff"}){Text(stringResource(R.string.staff_suspend))}
            TextButton(enabled=editable,onClick={reason="";deactivate="account"}){Text(stringResource(R.string.account_suspend))}
        }
        if(pending)Text(stringResource(R.string.loading),Modifier.semantics{liveRegion=LiveRegionMode.Polite})
        status?.let{Text(stringResource(it),Modifier.semantics{liveRegion=LiveRegionMode.Polite})}
        val scope=deactivate
        val person=selected
        if(scope!=null&&person!=null)AlertDialog(
            title={Text(stringResource(if(scope=="staff")R.string.staff_suspend else R.string.account_suspend))},
            text={Column{
                if(scope=="staff")Text(stringResource(R.string.suspendfamily))
                OutlinedTextField(reason,{reason=it},label={Text(stringResource(R.string.suspend_reason))})
            }},
            onDismissRequest={deactivate=null},
            confirmButton={TextButton(enabled=reason.trim().length in 4..400&&!pending,onClick={
                deactivate=null;coroutine.launch{action{
                    model.schoolRequest("/staff/${person.id}/deactivate",JSONObject().put("scope",scope).put("reason",reason).put("revision",person.revision),"POST")
                    selected=null;list(null);status=R.string.accesschanged
                }}
            }){Text(stringResource(R.string.suspendconfirm))}},
            dismissButton={TextButton(onClick={deactivate=null}){Text(stringResource(R.string.cancel))}}
        )
    }
}
