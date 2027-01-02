package de.madrasty.app.documents

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.foundation.layout.heightIn
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import de.madrasty.app.identity.IdentityViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.UUID

private val mimes=arrayOf("application/pdf","image/jpeg","image/png")
internal class SelectedScopedDocument(val mime:String,val bytes:ByteArray){
    var scope:String?=null
    var key=UUID.randomUUID().toString()
    var grant:JSONObject?=null
    var readyId:String?=null
}
internal suspend fun stageScopedDocument(model:IdentityViewModel,namespace:String,scopeId:String,schoolDate:String,selected:SelectedScopedDocument):String{
    val actor=model.session?.actor?:error("No active actor")
    val scope="${actor.accountId}:${actor.sessionId}:${actor.persona}:$namespace:$scopeId:$schoolDate"
    if(selected.scope!=scope){selected.scope=scope;selected.key=UUID.randomUUID().toString();selected.grant=null;selected.readyId=null}
    selected.readyId?.let{return it}
    val path="/documents/$namespace"
    val grant=selected.grant?:JSONObject(model.schoolRequest(path,JSONObject().put("mime",selected.mime).put("bytes",selected.bytes.size).put("scopeId",scopeId).put("schoolDate",schoolDate),"POST",selected.key)).getJSONObject("data")
    check(model.session?.actor==actor);selected.grant=grant
    try{putPrivateDocument(model,namespace,grant,selected.mime,selected.bytes)}catch(c:CancellationException){throw c}catch(_:Exception){}
    check(model.session?.actor==actor)
    val id=grant.getString("uploadId")
    val confirmed=JSONObject(model.schoolRequest("$path/$id",JSONObject().put("action","finalize"),"PATCH",UUID.randomUUID().toString())).getJSONObject("data")
    check(model.session?.actor==actor&&confirmed.getString("state")=="ready"&&confirmed.getJSONObject("document").getString("id")==id)
    selected.readyId=id;return id
}
@Composable
internal fun ScopedAttachmentPicker(model:IdentityViewModel,language:String,selected:SelectedScopedDocument?,existing:JSONObject?,enabled:Boolean,onSelected:(SelectedScopedDocument?)->Unit,onRemove:()->Unit={}){
    val context=LocalContext.current;val scope=rememberCoroutineScope();val actor=model.session?.actor
    var reading by remember(actor){mutableStateOf(false)};var failed by remember(actor){mutableStateOf(false)}
    val de=language=="de"
    val picker=rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()){uri->
        if(uri!=null&&enabled&&!reading&&actor!=null&&model.session?.actor==actor){reading=true;failed=false;scope.launch{
            try{val file=withContext(Dispatchers.IO){val mime=context.contentResolver.getType(uri)?:error("Invalid MIME");check(mime in mimes)
                val bytes=requireNotNull(context.contentResolver.openInputStream(uri)).use{stream->val sink=ByteArrayOutputStream();val buffer=ByteArray(8192);while(true){val n=stream.read(buffer);if(n<0)break;if(n==0)continue;check(sink.size()+n<=PRIVATE_DOCUMENT_LIMIT);sink.write(buffer,0,n)};sink.toByteArray()};check(bytes.isNotEmpty());SelectedScopedDocument(mime,bytes)}
                if(model.session?.actor==actor)onSelected(file)
            }catch(c:CancellationException){throw c}catch(_:Exception){if(model.session?.actor==actor)failed=true}finally{reading=false}
        }}
    }
    Text(if(de)"Anhang (optional) – PDF, JPEG oder PNG bis 10 MB" else "مرفق (اختياري) - PDF أو JPEG أو PNG حتى 10 ميغابايت")
    TextButton(enabled=enabled&&!reading,onClick={picker.launch(mimes)},modifier=Modifier.heightIn(min=48.dp)){Text(if(de)"Datei auswählen" else "اختر ملفًا")}
    if(selected!=null||existing!=null){Text((selected?.mime?:existing?.optString("mime").orEmpty())+" · "+(((selected?.bytes?.size?:existing?.optInt("bytes")?:0)+1023)/1024)+" KB")
        TextButton(enabled=enabled&&!reading,onClick={onSelected(null);onRemove()},modifier=Modifier.heightIn(min=48.dp)){Text(if(de)"Anhang entfernen" else "إزالة المرفق")}}
    Text(if(de)"Dateianhänge nur online. Die Datei wird nicht lokal im Entwurf gespeichert." else "المرفقات تتطلب اتصالًا بالإنترنت ولا تُحفظ محليًا في المسودة.")
    if(failed)Text(if(de)"Anhang konnte nicht gelesen werden." else "تعذرت قراءة المرفق.")
}
@Composable
internal fun ScopedAttachmentDownload(model:IdentityViewModel,language:String,namespace:String,entity:String,child:String?,metadata:JSONObject,enabled:Boolean=true){
    val actor=model.session?.actor;val scope=rememberCoroutineScope();val context=LocalContext.current;val de=language=="de"
    var busy by remember(actor,namespace,entity,child,metadata.optString("id")){mutableStateOf(false)};var failed by remember(actor,namespace,entity,child){mutableStateOf(false)}
    val mime=metadata.optString("mime").takeIf{it in mimes}?:return
    val save=rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument(mime)){uri->
        if(uri==null||actor==null||model.session?.actor!=actor){busy=false}else scope.launch{
            try{val id=metadata.getString("id");val bytes=readPrivateDocument(model,metadata){offset->"/documents/$namespace/$id/chunk?entity=$entity"+(child?.let{"&child=$it"}?:"")+"&offset=$offset"};check(model.session?.actor==actor)
                withContext(Dispatchers.IO){requireNotNull(context.contentResolver.openOutputStream(uri,"w")).use{it.write(bytes)}}
            }catch(c:CancellationException){throw c}catch(_:Exception){if(model.session?.actor==actor)failed=true}finally{busy=false}
        }
    }
    TextButton(enabled=enabled&&!busy,onClick={busy=true;failed=false;save.launch("attachment."+when(mime){"application/pdf"->"pdf";"image/png"->"png";else->"jpg"})},modifier=Modifier.heightIn(min=48.dp)){Text(if(de)"Anhang herunterladen" else "تنزيل المرفق")}
    if(failed)Text(if(de)"Anhang konnte nicht geladen werden." else "تعذر تنزيل المرفق.")
}
