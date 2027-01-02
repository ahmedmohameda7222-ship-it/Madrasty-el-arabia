package de.madrasty.app.comms

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.*
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.Modifier
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.layout.heightIn
import de.madrasty.app.documents.putPrivateDocument
import de.madrasty.app.documents.readPrivateDocument
import de.madrasty.app.identity.IdentityViewModel
import de.madrasty.app.ui.SchoolButton
import de.madrasty.app.ui.SchoolButtonVariant
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.UUID

private const val publicationLimit=10*1024*1024
private val publicationMimes=arrayOf("application/pdf","image/jpeg","image/png")
private data class PublicationFile(val mime:String,val bytes:ByteArray,val key:String=UUID.randomUUID().toString())

@Composable
internal fun PublicationDocumentControl(model:IdentityViewModel,endpoint:String,record:JSONObject,language:String,editable:Boolean=false,disabled:Boolean=false,compactReadOnly:Boolean=false,
    onBusy:(Boolean)->Unit={},onPending:(Boolean)->Unit={},onUpdated:(JSONObject)->Unit={}){
    val actor=model.session?.actor
    val id=record.getString("id")
    val revision=record.getInt("revision")
    val context=LocalContext.current
    val scope=rememberCoroutineScope()
    val base="$endpoint/$id/attachment"
    val meta=record.optJSONObject("document")
    var file by remember(actor,id){mutableStateOf<PublicationFile?>(null)}
    var grant by remember(actor,id){mutableStateOf<JSONObject?>(null)}
    var busy by remember(actor,id){mutableStateOf(false)}
    var notice by remember(actor,id){mutableStateOf("")}
    var error by remember(actor,id){mutableStateOf("")}
    var confirmRemove by remember(actor,id){mutableStateOf(false)}
    val de=language=="de"
    val failed=if(de)"Der Anhang konnte nicht bestätigt werden. Versuche es erneut oder brich den Upload ab." else "لم يتم تأكيد المرفق. أعد المحاولة أو ألغِ الرفع."
    val saved=if(de)"Anhang bestätigt." else "تم تأكيد المرفق."
    fun setWorking(value:Boolean){busy=value;onBusy(value)}
    fun current()=actor!=null&&model.session?.actor==actor
    fun run(action:suspend ()->Unit){
        if(busy||disabled||!current())return
        setWorking(true);notice="";error=""
        scope.launch{
            try{action()}catch(c:CancellationException){throw c}catch(_:Exception){if(current())error=failed}
            finally{setWorking(false)}
        }
    }
    suspend fun upload(selected:PublicationFile){
        if(!current())return
        val issued=grant?:JSONObject(model.schoolRequest(base,JSONObject().put("mime",selected.mime).put("bytes",selected.bytes.size).put("revision",revision),"POST",selected.key)).getJSONObject("data")
        if(!current())return
        grant=issued
        try{putPrivateDocument(model,"publication",issued,selected.mime,selected.bytes)}
        catch(c:CancellationException){throw c}catch(_:Exception){/* Finalize checks the actual object even if the PUT response was lost. */}
        if(!current())return
        val uploaded=issued.getString("uploadId")
        val response=JSONObject(model.schoolRequest("$base/$uploaded",JSONObject().put("action","finalize").put("revision",revision),"PATCH",UUID.randomUUID().toString())).getJSONObject("data")
        if(!current())return
        val updated=response.getJSONObject("publication")
        check(response.getJSONObject("transfer").getString("state")=="ready"&&updated.getString("id")==id&&updated.getInt("revision")>revision&&updated.getJSONObject("document").getString("id")==uploaded)
        file=null;grant=null;onPending(false);notice=saved;onUpdated(updated)
    }
    val picker=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){uri->
        if(uri!=null&&editable&&!busy&&!disabled&&current())run{
            val selected=withContext(Dispatchers.IO){
                val mime=context.contentResolver.getType(uri)?:throw IllegalArgumentException("Invalid document")
                check(mime in publicationMimes)
                val bytes=requireNotNull(context.contentResolver.openInputStream(uri)).use{stream->
                    val sink=ByteArrayOutputStream()
                    val buffer=ByteArray(8192)
                    while(true){val count=stream.read(buffer);if(count<0)break;if(count==0)continue;check(sink.size()+count<=publicationLimit);sink.write(buffer,0,count)}
                    sink.toByteArray()
                }
                check(bytes.isNotEmpty());PublicationFile(mime,bytes)
            }
            if(!current())return@run
            file=selected;onPending(true);upload(selected)
        }
    }
    val mime=meta?.optString("mime")?.takeIf{it in publicationMimes}?:"application/octet-stream"
    val save=rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument(mime)){uri->
        if(uri==null||meta==null||!current()){setWorking(false)}
        else scope.launch {
            try{
                val doc=meta.getString("id")
                val bytes=readPrivateDocument(model,meta){offset->"$base/$doc/chunk?offset=$offset"}
                if(!current())return@launch
                withContext(Dispatchers.IO){requireNotNull(context.contentResolver.openOutputStream(uri,"w")).use{it.write(bytes)}}
                if(current())notice=saved
            }catch(c:CancellationException){throw c}catch(_:Exception){if(current())error=failed}finally{setWorking(false)}
        }
    }
    if(meta==null&&!editable&&file==null)return
    if(!compactReadOnly)Text(if(de)"Anhang" else "المرفق",style=MaterialTheme.typography.titleMedium)
    if(meta!=null){
        if(!compactReadOnly)Text(mime+" · "+((meta.getInt("bytes")+1023)/1024)+" KB")
        SchoolButton(if(de)"Anhang herunterladen" else "تنزيل المرفق",{
            if(!busy&&!disabled&&current()&&mime in publicationMimes){
                error="";notice="";setWorking(true);save.launch("attachment."+when(mime){"application/pdf"->"pdf";"image/png"->"png";else->"jpg"})
            }
        },modifier=Modifier.fillMaxWidth(),enabled=!busy&&!disabled,variant=SchoolButtonVariant.Secondary)
        if(editable){
            if(!confirmRemove)TextButton(enabled=!busy&&!disabled,onClick={confirmRemove=true},modifier=Modifier.heightIn(min=48.dp)){Text(if(de)"Anhang entfernen" else "إزالة المرفق")}
            else {
                Text(if(de)"Diesen Anhang wirklich entfernen?" else "هل تريد إزالة هذا المرفق؟")
                TextButton(enabled=!busy&&!disabled,onClick={run{
                    val response=JSONObject(model.schoolRequest("$base/${meta.getString("id")}",JSONObject().put("action","remove").put("revision",revision),"PATCH",UUID.randomUUID().toString())).getJSONObject("data")
                    if(current()){
                        val updated=response.getJSONObject("publication")
                        check(response.getJSONObject("transfer").getString("state")=="cancelled"&&updated.getString("id")==id&&updated.getInt("revision")>revision&&updated.optJSONObject("document")==null)
                        confirmRemove=false;onUpdated(updated)
                    }
                }},modifier=Modifier.heightIn(min=48.dp)){Text(if(de)"Anhang entfernen" else "إزالة المرفق")}
                TextButton(enabled=!busy&&!disabled,onClick={confirmRemove=false}){Text(if(de)"Abbrechen" else "إلغاء")}
            }
        }
    }else if(editable){
        if(file==null)SchoolButton(if(de)"Datei auswählen (PDF, JPEG, PNG bis 10 MB)" else "اختر ملف PDF أو JPEG أو PNG حتى 10 ميغابايت",{picker.launch(publicationMimes)},modifier=Modifier.fillMaxWidth(),enabled=!busy&&!disabled,variant=SchoolButtonVariant.Secondary)
        else {
            TextButton(enabled=!busy&&!disabled,onClick={run{file?.let{upload(it)}}}){Text(if(de)"Upload erneut versuchen" else "إعادة محاولة الرفع")}
            TextButton(enabled=!busy&&!disabled,onClick={run{
                // Recover a grant whose response was lost before releasing the
                // sole active publication attachment slot.
                val selected=file?:return@run
                val issued=grant?:JSONObject(model.schoolRequest(base,JSONObject().put("mime",selected.mime).put("bytes",selected.bytes.size).put("revision",revision),"POST",selected.key)).getJSONObject("data")
                if(!current())return@run
                grant=issued
                val response=JSONObject(model.schoolRequest("$base/${issued.getString("uploadId")}",JSONObject().put("action","cancel").put("revision",revision),"PATCH",UUID.randomUUID().toString())).getJSONObject("data")
                check(response.getJSONObject("transfer").getString("state")=="cancelled"&&response.getJSONObject("publication").getString("id")==id)
                if(current()){file=null;grant=null;onPending(false)}
            }}){Text(if(de)"Upload abbrechen" else "إلغاء الرفع")}
        }
    }
    if(error.isNotBlank())Text(error,color=MaterialTheme.colorScheme.error,modifier=Modifier.semantics{liveRegion=LiveRegionMode.Polite})
    if(notice.isNotBlank())Text(notice,modifier=Modifier.semantics{liveRegion=LiveRegionMode.Polite})
}
