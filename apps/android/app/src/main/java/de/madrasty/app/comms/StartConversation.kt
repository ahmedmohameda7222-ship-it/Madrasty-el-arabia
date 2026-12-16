package de.madrasty.app.comms

import androidx.compose.material3.Text
import de.madrasty.app.ui.PolishGroup
import androidx.compose.runtime.key
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.res.stringResource
import de.madrasty.app.R
import android.net.Uri
import androidx.compose.runtime.rememberUpdatedState
import de.madrasty.app.school.scheduleRead
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.Submit
import de.madrasty.app.school.records
import de.madrasty.app.school.schoolCommand
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.isolate
import org.json.JSONObject

private suspend fun launchSchoolThread(model:IdentityViewModel,attempts:MutableMap<String,Pair<String,String>>,
    targetKind:String,targetId:String,contextKind:String?,contextId:String?):String{
    val target=JSONObject().put("kind",targetKind).put("id",targetId)
    val input=JSONObject().put("target",target)
    if(contextKind!=null&&contextId!=null)input.put("context",JSONObject().put("kind",contextKind).put("id",contextId))
    fun receipt(value:JSONObject):Boolean {
        val raw=value.optString("threadId")
        return runCatching{java.util.UUID.fromString(raw).toString().equals(raw,ignoreCase=true)}.getOrDefault(false)
    }
    return model.schoolCommand(attempts,"/threads","POST",input){check(receipt(it))}.getString("threadId")
}

@Composable
fun StartConversation(
    model:IdentityViewModel,targetKind:String,targetId:String,contextKind:String?=null,contextId:String?=null,
    label:Int=R.string.conversation_open,open:(String)->Unit,
)=StartConversation(model,targetKind,targetId,contextKind,contextId,label,{},open)

@Composable
internal fun StartConversation(
    model:IdentityViewModel,targetKind:String,targetId:String,contextKind:String?,contextId:String?,label:Int,
    onPending:(Boolean)->Unit,open:(String)->Unit,
){
    val actor=model.session?.actor
    val attempts=remember(actor,targetKind,targetId,contextKind,contextId){mutableMapOf<String,Pair<String,String>>()}
    Submit(true,label,success=null,onPendingChange=onPending){
        if(actor==null||model.session?.actor!=actor)return@Submit
        val id=launchSchoolThread(model,attempts,targetKind,targetId,contextKind,contextId)
        if(model.session?.actor==actor)open(id)
    }
}

private class HomeworkContactClaim {
    var pending by mutableStateOf<String?>(null)
        private set
    fun acquire(id:String,current:Boolean,available:List<String>):Boolean{
        if(!current||pending!=null||id !in available)return false
        pending=id;return true
    }
    fun release(id:String){if(pending==id)pending=null}
}

@Composable
fun HomeworkConversation(model:IdentityViewModel,id:String,current:Boolean=true,onPending:(Boolean)->Unit={},open:(String)->Unit){
    val actor=model.session?.actor
    var asking by remember(actor,id){mutableStateOf(false)}
    val homeworkContactClaim=remember(actor,id){HomeworkContactClaim()}
    TextButton(enabled=current&&homeworkContactClaim.pending==null,onClick={
        if(current&&homeworkContactClaim.pending==null)asking=!asking
    }){Text(stringResource(R.string.conversation_homework))}
    if(!asking||!current)return
    val available=scheduleRead("/academics/homework/${Uri.encode(id)}/thread-targets",0,{model.records(it)},retainConfirmed=true,retainedScope=actor)
    val confirmedContacts=(available as? AsyncState.Ready)?.content.orEmpty().map{it.getString("id")}
    val currentLive by rememberUpdatedState(current)
    val latestContacts by rememberUpdatedState(confirmedContacts)
    AsyncSurface(available,SkeletonShape.Roster){people->
        if(people.isEmpty()&&available is AsyncState.Ready)Text(stringResource(R.string.conversation_no_teacher))
        if(people.isNotEmpty())PolishGroup {
            for(person in people.distinctBy{it.getString("id")}){
                val target=person.getString("id")
                key(target){
                    val attempts=remember(actor,id,target){mutableMapOf<String,Pair<String,String>>()}
                    Text(isolate(person.getString("displayName")))
                    Submit(current&&target in confirmedContacts&&homeworkContactClaim.pending==null,R.string.conversation_open,success=null){
                        if(actor==null||model.session?.actor!=actor||!homeworkContactClaim.acquire(target,currentLive,latestContacts))return@Submit
                        try{
                            onPending(true)
                            val thread=launchSchoolThread(model,attempts,"person",target,"homework",id)
                            if(model.session?.actor==actor&&currentLive)open(thread)
                        }finally{homeworkContactClaim.release(target);onPending(false)}
                    }
                }
            }
        }
    }
}
