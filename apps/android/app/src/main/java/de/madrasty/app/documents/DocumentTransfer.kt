package de.madrasty.app.documents

import android.util.Base64
import de.madrasty.app.api.decodeData
import de.madrasty.app.identity.IdentityViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.IOException
import java.net.URI
import java.time.Instant
import java.util.UUID
import java.util.concurrent.TimeUnit

internal const val PRIVATE_DOCUMENT_LIMIT=10*1024*1024
internal const val PRIVATE_DOCUMENT_CHUNK=512*1024
private val extensions=mapOf("application/pdf" to "pdf","image/jpeg" to "jpeg","image/png" to "png")
private val namespaces=setOf("attendance","homework","publication","lesson-attendance")
private val client=OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
    .retryOnConnectionFailure(false).connectTimeout(10,TimeUnit.SECONDS).callTimeout(85,TimeUnit.SECONDS).build()

/** The domain owner issues and finalizes an immutable write-only grant. Never
 * pass a signed read URL or bypass an authenticated entity-ownership route. */
internal suspend fun putPrivateDocument(model:IdentityViewModel,namespace:String,grant:JSONObject,mime:String,bytes:ByteArray):Boolean{
    val actor=model.session?.actor?:throw IOException("Document access expired")
    val extension=extensions[mime]?:throw IOException("Unsupported document")
    if(namespace !in namespaces||bytes.size !in 1..PRIVATE_DOCUMENT_LIMIT||grant.getInt("maxBytes")!=PRIVATE_DOCUMENT_LIMIT||
        Instant.parse(grant.getString("expiresAt"))<=Instant.now())throw IOException("Invalid document grant")
    val id=UUID.fromString(grant.getString("uploadId")).toString()
    val uri=URI(grant.getString("url"));val origin=URI(model.schoolStorageOrigin())
    if(model.session?.actor!=actor||uri.scheme!="https"||origin.scheme!="https"||uri.rawAuthority!=origin.rawAuthority||
        uri.rawUserInfo!=null||uri.rawFragment!=null||uri.rawPath!="/storage/v1/object/upload/sign/madrasty-$namespace-document-staging/$id.$extension"||
        uri.rawQuery?.matches(Regex("token=[^&]+"))!=true)throw IOException("Invalid document grant")
    val accepted=withContext(Dispatchers.IO){
        client.newCall(Request.Builder().url(uri.toString()).put(bytes.toRequestBody(mime.toMediaType())).build()).execute().use{it.isSuccessful}
    }
    if(model.session?.actor!=actor)throw IOException("Document access expired")
    return accepted
}

/** Bounded JSON chunks preserve the existing authenticated transport without
 * expanding frozen chat/finance download authorities. Recheck actor and exact
 * metadata before every chunk; return bytes only after the complete file. */
internal suspend fun readPrivateDocument(model:IdentityViewModel,metadata:JSONObject,chunkPath:(Int)->String):ByteArray{
    val actor=model.session?.actor?:throw IOException("Document access expired")
    val id=UUID.fromString(metadata.getString("id")).toString()
    val mime=metadata.getString("mime")
    val size=metadata.getInt("bytes")
    if(mime !in extensions||size !in 1..PRIVATE_DOCUMENT_LIMIT)throw IOException("Invalid document metadata")
    val result=ByteArray(size)
    for(offset in 0 until size step PRIVATE_DOCUMENT_CHUNK){
        if(model.session?.actor!=actor)throw IOException("Document access expired")
        val item=decodeData(model.schoolRequest(chunkPath(offset))){it as JSONObject}.data
        if(model.session?.actor!=actor||item.getString("id")!=id||item.getString("mime")!=mime||item.getInt("bytes")!=size||item.getInt("offset")!=offset)
            throw IOException("Document scope changed")
        val encoded=item.getString("data");val expected=minOf(PRIVATE_DOCUMENT_CHUNK,size-offset)
        if(encoded.length!=((expected+2)/3)*4)throw IOException("Invalid document chunk size")
        val decoded=Base64.decode(encoded,Base64.NO_WRAP)
        if(decoded.size!=expected||Base64.encodeToString(decoded,Base64.NO_WRAP)!=encoded)throw IOException("Invalid document chunk")
        decoded.copyInto(result,offset)
    }
    if(model.session?.actor!=actor)throw IOException("Document access expired")
    return result
}
