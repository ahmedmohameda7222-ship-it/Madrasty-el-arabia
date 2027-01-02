package de.madrasty.app.academics

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import de.madrasty.app.R
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.school.records
import de.madrasty.app.school.scheduleRead
import de.madrasty.app.school.timetableObject
import android.net.Uri
import de.madrasty.app.ui.AsyncState
import de.madrasty.app.ui.AsyncSurface
import de.madrasty.app.ui.GuardianChildPicker
import de.madrasty.app.ui.LocalGuardianSelection
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.PolishGroup
import de.madrasty.app.ui.PolishScopeSelector
import de.madrasty.app.ui.ScopeOption
import de.madrasty.app.ui.SkeletonShape
import de.madrasty.app.ui.isolate
import org.json.JSONObject

internal data class AssessmentContext(val child:String?,val offering:JSONObject?,val initial:String?,val scopeCurrent:Boolean,val initialEvaluation:JSONObject?=null)

private fun nativeAssessmentChild(choices:List<ScopeOption>,requested:String?,remembered:String?):ScopeOption? =
    if(requested!=null)choices.find{it.id==requested}else choices.find{it.id==remembered}?:choices.firstOrNull()

private fun nativeAssessmentOffering(choices:List<JSONObject>,requested:String?,allow:(JSONObject)->Boolean):JSONObject? {
    val eligible=choices.filter(allow)
    return if(requested!=null)eligible.find{it.getString("id")==requested}else eligible.firstOrNull()
}

@Composable
internal fun AssessmentScope(
    model:IdentityViewModel,persona:Persona,language:String,initialChild:String?,initial:String?,version:Int,
    scroll:ScrollState,gate:NativeTeachingGate?,allow:(JSONObject)->Boolean,compactGuardian:Boolean=false,content:@Composable (AssessmentContext)->Unit,
){
    val actor=model.session?.actor
    if(actor?.persona!=persona)return
    if(persona==Persona.Guardian){
        val remembered=LocalGuardianSelection.current
        var requested by remember(actor,initialChild){mutableStateOf(initialChild)}
        var originalChild by remember(actor,initialChild,initial){mutableStateOf(initialChild)}
        var switched by remember(actor,initialChild){mutableStateOf(false)}
        val linked=scheduleRead("/me/children?limit=100",version,{readAcademicChildCatalog(model,version)},retainConfirmed=true,retainedScope=actor)
        val current=(linked as? AsyncState.Ready)?.content?.revision==version
        AsyncSurface(linked,SkeletonShape.Roster){result->
            val choices=result.rows.map{ScopeOption(it.getString("id"),it.getString("displayName"))}
            val id=nativeAssessmentChild(choices,requested,remembered.id)?.id
            LaunchedEffect(current,id,remembered.id){
                if(current&&id!=null){
                    if(!switched&&originalChild==null&&initial!=null)originalChild=id
                    if(remembered.id!=id)remembered.remember(id)
                }
            }
            LaunchedEffect(id){if(switched&&id!=null)scroll.scrollTo(0)}
            if(compactGuardian&&choices.size==1&&id!=null)Text(isolate(choices.single().label),style=MaterialTheme.typography.bodyLarge)
            else if(choices.isNotEmpty())GuardianChildPicker(choices,id,stringResource(R.string.academic_context),enabled=current){next->
                if(current&&next!=id&&choices.any{it.id==next}){requested=next;switched=true}
            }
            if(compactGuardian&&id!=null)result.rows.find{it.getString("id")==id}?.optJSONObject("currentClass")
                ?.optString(if(language=="ar")"nameAr" else "nameDe")?.takeIf{it.isNotBlank()}?.let{
                    Text(isolate(it),style=MaterialTheme.typography.bodyMedium,color=MaterialTheme.colorScheme.onSurfaceVariant)
                }
            if(id!=null)key(id){
                content(AssessmentContext(id,null,initial.takeIf{!switched&&(originalChild==null||id==originalChild)},current))
            }else if(current&&requested!=null)AsyncSurface<Nothing>(AsyncState.Forbidden()){}
            else if(current)AsyncSurface<Nothing>(AsyncState.Empty()){}
        }
    }else if(persona==Persona.Teacher){
        var offeringId by remember(actor){mutableStateOf<String?>(null)}
        var retained by remember(actor){mutableStateOf<JSONObject?>(null)}
        val courses=scheduleRead("/academics/offerings",version,{VersionedAcademicScope(model.records(it),version)},retainConfirmed=true,retainedScope=actor)
        val catalog=academicRead("/academics/subjects?limit=100",version){model.records(it)}
        val available=(courses as? AsyncState.WithContent)?.content?.rows.orEmpty().filter(allow)
        val current=(courses as? AsyncState.Ready)?.content?.revision==version
        val direct=scheduleRead(initial?.takeIf{offeringId==null}?.let{"/academics/evaluations/${Uri.encode(it)}"},version,{model.timetableObject(it)},retainConfirmed=true,retainedScope=actor)
        val directRecord=(direct as? AsyncState.WithContent)?.content?.takeIf{it.optString("id")==initial}
        val requested=offeringId?:directRecord?.string("offeringId")?:retained?.getString("id")
        val active=nativeAssessmentOffering(available,requested,allow)
        val id=active?.string("id")
        LaunchedEffect(current,id){if(current&&active!=null)retained=active}
        LaunchedEffect(offeringId){if(offeringId!=null)scroll.scrollTo(0)}
        AsyncSurface(courses,SkeletonShape.Roster){
            val names=(catalog as? AsyncState.Ready)?.content.orEmpty()
            val options=available.map{offering->
                val subject=names.find{it.getString("id")==offering.getString("subjectId")}
                val projected=if(language=="ar")"subjectNameAr" else "subjectNameDe"
                val text=offering.string(projected)?:subject?.string(if(language=="ar")"nameAr" else "nameDe")
                ScopeOption(offering.getString("id"),listOfNotNull(text?.let(::isolate),offeringLabel(offering,language)).joinToString(" · "))
            }
            if(options.isNotEmpty())PolishGroup{
                Column(Modifier.padding(16.dp),verticalArrangement=Arrangement.spacedBy(8.dp)){
                    Text(stringResource(R.string.academic_context),Modifier.semantics{heading()},style=MaterialTheme.typography.titleMedium)
                    options.find{it.id==id}?.let{Text(it.label)}
                    if(current&&gate?.pending!=true)PolishScopeSelector(options,id){next->
                        if(next!=id&&options.any{it.id==next}){
                            val select={offeringId=next}
                            if(gate!=null)gate.requestExit(select)else select()
                        }
                    }
                }
            }
            if(current&&requested!=null&&active==null)AsyncSurface<Nothing>(AsyncState.Forbidden()){}
            else if(current&&available.isEmpty()&&initial==null)AsyncSurface<Nothing>(AsyncState.Empty()){}
        }
        val offering=active?:retained?.takeIf{gate?.dirty==true||gate?.pending==true}
        if(initial!=null&&offeringId==null)AsyncSurface(direct,SkeletonShape.Detail){}
        if(offering!=null&&(initial==null||offeringId!=null||directRecord!=null))key(offering.getString("id")){
            content(AssessmentContext(null,offering,if(offeringId==null)initial else null,current&&offering.getString("id")==id&&
                (initial==null||offeringId!=null||directRecord?.string("offeringId")==id),if(offeringId==null)directRecord else null))
        }
    }else AsyncSurface<Nothing>(AsyncState.Forbidden()){}
}
