package de.madrasty.app.identity

import java.io.IOException
import okio.BufferedSource

/** Verify the application-authorized byte count, even when transport uses chunked framing. */
internal fun readPrivateMediaBytes(
    source:BufferedSource,contentType:String?,expectedType:String,
    mediaLength:String?,transportLength:Long,limit:Int,
):ByteArray {
    val length=mediaLength?.takeIf{it.matches(Regex("[1-9][0-9]{0,9}"))}?.toLongOrNull()
        ?:throw IOException("Invalid private media length")
    if(contentType!=expectedType||length !in 1..limit.toLong()||
        (transportLength != -1L && transportLength != length))throw IOException("Invalid private media metadata")
    // Bound the read, reject both truncation and extra bytes, never accept a partial response.
    if(!source.request(length)||source.request(length+1))throw IOException("Invalid private media size")
    return source.readByteArray(length)
}
