package de.madrasty.app.update

import java.io.File
import java.io.InputStream
import java.net.URI
import java.security.MessageDigest
import java.security.PublicKey
import java.security.Signature
import java.security.interfaces.RSAPublicKey
import java.util.Base64

internal fun ByteArray.shaHex() = joinToString("") { "%02x".format(it.toInt() and 255) }

internal data class ExpectedRelease(val versionCode: Long, val versionName: String, val sha256: String, val downloadUrl: String)
internal data class SignedUpdate(
    val packageId: String, val versionCode: Long, val versionName: String,
    val apkUrl: URI, val bytes: Long, val sha256: String, val expiresAt: Long,
)

internal class SignedUpdatePolicy(
    private val packageId: String,
    private val schoolOrigin: URI,
    private val artifactOrigin: URI,
    private val publicKey: PublicKey,
    private val maxBytes: Long = 150L * 1024 * 1024,
) {
    init {
        require(publicKey is RSAPublicKey && publicKey.modulus.bitLength() >= 2048)
        require(validOrigin(schoolOrigin) && validOrigin(artifactOrigin))
    }
    private fun validOrigin(uri: URI) = uri.scheme == "https" && uri.host != null &&
        uri.userInfo == null && uri.query == null && uri.fragment == null &&
        uri.path.orEmpty() in listOf("", "/")
    private fun sameOrigin(a: URI, b: URI) = a.scheme == "https" &&
        a.host == b.host && (if (a.port == -1) 443 else a.port) == (if (b.port == -1) 443 else b.port)
    val manifestUrl: URI get() = schoolOrigin.resolve("/download/android-manifest")
    val apkUrl: URI get() = schoolOrigin.resolve("/download/android")
    fun redirectArtifact(location: String): URI {
        val candidate = URI(location)
        require(candidate.isAbsolute && sameOrigin(candidate, artifactOrigin) &&
            candidate.userInfo == null && candidate.rawQuery == null && candidate.rawFragment == null &&
            candidate.rawPath.matches(Regex("/[A-Za-z0-9._/-]+\\.apk")) &&
            candidate.rawPath.split('/').drop(1).all { it.isNotEmpty() && it != "." && it != ".." } &&
            candidate.normalize() == candidate)
        return candidate
    }
    fun verify(envelope: ByteArray, expected: ExpectedRelease, installed: Long, highestSeen: Long, now: Long): SignedUpdate {
        require(envelope.size in 1..8192 && envelope.all { it.toInt() in 10..126 })
        val lines = envelope.toString(Charsets.US_ASCII).split('\n')
        require(lines.size == 3 && lines.last().isEmpty())
        fun base64(text: String): ByteArray {
            val value = Base64.getDecoder().decode(text)
            require(Base64.getEncoder().encodeToString(value) == text)
            return value
        }
        val payload = base64(lines[0])
        val signature = base64(lines[1])
        require(Signature.getInstance("SHA256withRSA").apply {
            initVerify(publicKey); update(payload)
        }.verify(signature))
        require(payload.all { it.toInt() in 10..126 })
        val fields = payload.toString(Charsets.US_ASCII).split('\n')
        require(fields.size == 9 && fields.last().isEmpty() && fields[0] == "MADRASTY-ANDROID-UPDATE-1")
        fun positive(text: String): Long { require(text.matches(Regex("[1-9][0-9]{0,18}"))); return text.toLong() }
        val version = positive(fields[2]); val bytes = positive(fields[5]); val expires = positive(fields[7])
        require(fields[1] == packageId && version in 1..2_100_000_000L && version > installed && version >= highestSeen)
        require(fields[3].matches(Regex("[A-Za-z0-9.+_-]{1,40}")) && fields[4] == apkUrl.toString())
        require(bytes <= maxBytes && fields[6].matches(Regex("[a-f0-9]{64}")) && expires > now && expires - now <= 31L * 86400)
        require(version == expected.versionCode && fields[3] == expected.versionName &&
            fields[4] == expected.downloadUrl && fields[6] == expected.sha256)
        return SignedUpdate(packageId, version, fields[3], apkUrl, bytes, fields[6], expires)
    }
    fun writeVerified(update: SignedUpdate, input: InputStream, file: File,
                      cancelled: () -> Boolean, progress: (Long, Long) -> Unit) {
        try {
            val digest = MessageDigest.getInstance("SHA-256")
            var count = 0L
            input.use { stream -> file.outputStream().use { output ->
                val buffer = ByteArray(32768)
                while (true) {
                    check(!cancelled())
                    val n = stream.read(buffer)
                    if (n < 0) break
                    count += n
                    require(count <= update.bytes && count <= maxBytes)
                    digest.update(buffer, 0, n)
                    output.write(buffer, 0, n)
                    progress(count, update.bytes)
                }
                check(!cancelled())
            } }
            require(count == update.bytes && digest.digest().shaHex() == update.sha256)
        } catch (failure: Throwable) {
            file.delete()
            throw failure
        }
    }
    fun validateArchive(update: SignedUpdate, candidatePackage: String, candidateVersion: Long,
                        archiveSigners: Set<String>, currentSigners: Set<String>) {
        require(update.packageId == packageId && candidatePackage == packageId &&
            candidateVersion == update.versionCode && currentSigners.isNotEmpty() &&
            currentSigners == archiveSigners)
    }
}
