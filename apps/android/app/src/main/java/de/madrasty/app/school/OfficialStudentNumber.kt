package de.madrasty.app.school

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextDirection
import androidx.compose.material3.LocalTextStyle
import de.madrasty.app.R
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.HttpFailure
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.Persona
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolInputShape
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import org.json.JSONArray
import org.json.JSONObject

internal fun isOfficialNumberConflict(error:HttpFailure):Boolean = error.status==409&&error.code=="conflict"&&
    error.fields["officialNumber"]=="error.student_number_taken"
internal enum class OfficialNumberStatus { Blank, Checking, Available, Taken, Unavailable }
internal data class NativeOfficialNumberCheck private constructor(
    val query:List<String>,val localDuplicates:Set<String>,val result:Map<String,Boolean>?,val unavailable:Boolean,val retry:()->Unit,
){
    val canSubmit:Boolean get()=localDuplicates.isEmpty()&&(query.isEmpty()||!unavailable&&result!=null&&query.all{result[it]==true})
    fun status(value:String):OfficialNumberStatus{
        val number=value.trim()
        return when{
            number.isEmpty()->OfficialNumberStatus.Blank
            number in localDuplicates||result?.get(number)==false->OfficialNumberStatus.Taken
            unavailable->OfficialNumberStatus.Unavailable
            result?.get(number)==true->OfficialNumberStatus.Available
            else->OfficialNumberStatus.Checking
        }
    }
    companion object {
        fun forQuery(query:List<String>,duplicates:Set<String>,result:Map<String,Boolean>?,unavailable:Boolean,retry:()->Unit)=
            NativeOfficialNumberCheck(query,duplicates,result,unavailable,retry)
    }
}

@Composable
internal fun rememberOfficialNumberCheck(model:IdentityViewModel,values:List<String>):NativeOfficialNumberCheck{
    val actor=model.session?.actor
    val requested=values.map(String::trim).filter(String::isNotEmpty).distinct()
    val duplicates=localDuplicateOfficialNumbers(values)
    var generation by remember(actor){mutableIntStateOf(0)}
    var result by remember(actor,requested,generation){mutableStateOf<Map<String,Boolean>?>(null)}
    var unavailable by remember(actor,requested,generation){mutableStateOf(false)}
    val latestRequest by rememberUpdatedState(requested)
    val latestGeneration by rememberUpdatedState(generation)
    LaunchedEffect(actor,requested,generation){
        if(requested.isEmpty())return@LaunchedEffect
        if(actor?.persona!=Persona.Admin){unavailable=true;return@LaunchedEffect}
        val attempt=generation
        delay(350)
        try{
            // Advisory exact read only. The atomic new-child command rechecks uniqueness at commit.
            val response=decodeData(model.schoolRequest("/school/students/official-number-availability",
                JSONObject().put("officialNumbers",JSONArray(requested)),"POST")){it as JSONObject}.data
            val rows=response.getJSONArray("available")
            check(rows.length()==requested.size)
            val checked=requested.mapIndexed{index,number->number to (rows.get(index) as? Boolean?:error("Invalid number availability"))}.toMap()
            if(model.session?.actor==actor&&latestRequest==requested&&latestGeneration==attempt)result=checked
        }catch(error:CancellationException){throw error}
        catch(_:Exception){if(model.session?.actor==actor&&latestRequest==requested&&latestGeneration==attempt)unavailable=true}
    }
    return NativeOfficialNumberCheck.forQuery(requested,duplicates,result,unavailable){generation++}
}

@Composable
internal fun OfficialNumberField(value:String,enabled:Boolean,check:NativeOfficialNumberCheck,tag:String,change:(String)->Unit){
    val status=check.status(value)
    val taken=status==OfficialNumberStatus.Taken
    val unavailable=status==OfficialNumberStatus.Unavailable
    OutlinedTextField(value,{change(it.take(80))},Modifier.fillMaxWidth().testTag(tag),
        label={Text(stringResource(R.string.admission_student_number_optional))},shape=SchoolInputShape(),singleLine=true,enabled=enabled,
        textStyle=LocalTextStyle.current.copy(textDirection=TextDirection.Ltr),isError=taken||unavailable,
        supportingText={Text(stringResource(when(status){
            OfficialNumberStatus.Blank->R.string.admission_student_number_auto
            OfficialNumberStatus.Checking->R.string.admission_student_number_checking
            OfficialNumberStatus.Available->R.string.admission_student_number_available
            OfficialNumberStatus.Taken->R.string.admission_student_number_taken
            OfficialNumberStatus.Unavailable->R.string.admission_student_number_unavailable
        }),Modifier.semantics{liveRegion=LiveRegionMode.Polite},style=MaterialTheme.typography.bodySmall)})
    if(unavailable)SchoolButton(stringResource(R.string.retry),onClick=check.retry,enabled=enabled)
}
