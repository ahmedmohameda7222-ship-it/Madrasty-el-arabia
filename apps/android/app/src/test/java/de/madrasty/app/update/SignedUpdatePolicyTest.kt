package de.madrasty.app.update

import org.junit.Assert.*
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.File
import java.net.URI
import java.security.KeyPairGenerator
import java.security.MessageDigest
import java.security.Signature
import java.util.Base64

class SignedUpdatePolicyTest {
    private val key = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()
    private val bytes = "synthetic APK bytes".toByteArray()
    private val hash = MessageDigest.getInstance("SHA-256").digest(bytes).shaHex()
    private val now = 1_800_000_000L
    private val expected = ExpectedRelease(3, "0.1.3", hash, "https://school.example/download/android")
    private val policy = SignedUpdatePolicy("de.madrasty.app", URI("https://school.example"), URI("https://artifacts.example"), key.public)
    private fun envelope(version: Long = 3, name: String = "0.1.3", packageId: String = "de.madrasty.app",
                         url: String = expected.downloadUrl, length: Long = bytes.size.toLong(),
                         sha: String = hash, expires: Long = now + 60, corruptSignature: Boolean = false): ByteArray {
        val payload = listOf("MADRASTY-ANDROID-UPDATE-1", packageId, version, name, url, length, sha, expires, "").joinToString("\n").toByteArray()
        val signature = Signature.getInstance("SHA256withRSA").apply { initSign(key.private); update(payload) }.sign()
        if(corruptSignature) signature[0] = (signature[0].toInt() xor 1).toByte()
        return (Base64.getEncoder().encodeToString(payload)+"\n"+Base64.getEncoder().encodeToString(signature)+"\n").toByteArray()
    }
    private fun verify(raw: ByteArray = envelope(), installed: Long = 2, highest: Long = 2, release: ExpectedRelease = expected) =
        policy.verify(raw, release, installed, highest, now)
    private fun rejected(block: () -> Unit) { try { block(); fail("Expected rejection") } catch (_: IllegalArgumentException) {} }
    @Test fun exactSignedReleaseAccepted() {
        val found = verify()
        assertEquals(3L, found.versionCode); assertEquals(hash, found.sha256); assertEquals(bytes.size.toLong(), found.bytes)
    }
    @Test fun signaturePackageVersionRollbackExpiryAndApiBindingAreRequired() {
        rejected { verify(envelope(corruptSignature = true)) }
        rejected { verify(envelope(packageId = "attacker.app")) }
        rejected { verify(installed = 3) }
        rejected { verify(highest = 4) }
        rejected { verify(envelope(expires = now)) }
        rejected { verify(envelope(expires = now + 32L * 86400)) }
        rejected { verify(envelope(version = 4)) }
        rejected { verify(envelope(name = "0.1.4")) }
        rejected { verify(envelope(sha = "f".repeat(64))) }
        rejected { verify(envelope(length = 150L * 1024 * 1024 + 1)) }
        rejected { verify(envelope(url = "https://evil.example/download/android")) }
    }
    @Test fun onlyPinnedImmutableApkRedirectAccepted() {
        assertEquals("https://artifacts.example/releases/abc.apk", policy.redirectArtifact("https://artifacts.example/releases/abc.apk").toString())
        for (invalid in listOf("http://artifacts.example/a.apk", "https://attacker.example/a.apk", "https://artifacts.example:7/a.apk",
            "https://artifacts.example/a.apk?q=1", "https://artifacts.example/a.apk#x",
            "https://artifacts.example/../a.apk", "https://artifacts.example/%2e%2e/a.apk",
            "https://artifacts.example//a.apk", "https://artifacts.example/a%2Fb.apk", "/a.apk", "https://user@artifacts.example/a.apk"))
            rejected { policy.redirectArtifact(invalid) }
    }
    @Test fun exactBytesHashAndArchiveSignerRequired() {
        val update = verify()
        val file = File.createTempFile("update-policy-", ".apk")
        try {
            policy.writeVerified(update, ByteArrayInputStream(bytes), file, { false }) { _, _ -> }
            assertArrayEquals(bytes, file.readBytes())
            policy.validateArchive(update, "de.madrasty.app", 3, setOf("cert"), setOf("cert"))
            rejected { policy.validateArchive(update, "other.app", 3, setOf("cert"), setOf("cert")) }
            rejected { policy.validateArchive(update, "de.madrasty.app", 4, setOf("cert"), setOf("cert")) }
            rejected { policy.validateArchive(update, "de.madrasty.app", 3, setOf("foreign"), setOf("cert")) }
            rejected { policy.writeVerified(update, ByteArrayInputStream(ByteArray(bytes.size)), file, { false }) { _, _ -> } }
            assertFalse(file.exists())
            rejected { policy.writeVerified(update, ByteArrayInputStream(bytes + 0), file, { false }) { _, _ -> } }
            assertFalse(file.exists())
        } finally { file.delete() }
    }
}
