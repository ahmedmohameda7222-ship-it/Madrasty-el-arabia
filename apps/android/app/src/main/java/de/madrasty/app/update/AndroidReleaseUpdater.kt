package de.madrasty.app.update

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.os.Build
import android.os.SystemClock
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.URI
import java.security.MessageDigest
import java.util.concurrent.atomic.AtomicBoolean
import javax.net.ssl.HttpsURLConnection

internal enum class UpdateStage { AVAILABLE, CHECKING, DOWNLOADING, READY, PERMISSION, CONFIRMING, INSTALLED, FAILED, CANCELLED }
internal data class UpdateStatus(val stage: UpdateStage, val bytes: Long = 0, val total: Long = 0)

/** Package-local, explicit user-confirmed upgrades only. No account data or authentication headers. */
internal class AndroidReleaseUpdater(
    context: Context,
    private val policy: SignedUpdatePolicy,
    private val expected: ExpectedRelease,
    private val emit: (UpdateStatus) -> Unit,
) {
    private val app = context.applicationContext
    private val cancelled = AtomicBoolean(false)
    private val running = AtomicBoolean(false)
    @Volatile private var network: HttpsURLConnection? = null
    @Volatile private var ready: Pair<SignedUpdate, File>? = null
    @Volatile private var sessionId: Int? = null
    private val installer get() = app.packageManager.packageInstaller
    private fun report(stage: UpdateStage, bytes: Long = 0, total: Long = 0) = emit(UpdateStatus(stage, bytes, total))
    fun cancel() {
        cancelled.set(true)
        network?.disconnect()
        ready?.second?.delete()
        ready = null
        sessionId?.let { runCatching { installer.abandonSession(it) } }
        sessionId = null
    }
    private fun open(url: URI): HttpsURLConnection {
        check(!cancelled.get())
        val connection = url.toURL().openConnection() as HttpsURLConnection
        connection.instanceFollowRedirects = false
        connection.connectTimeout = 5000
        connection.readTimeout = 8000
        connection.useCaches = false
        connection.setRequestProperty("Accept-Encoding", "identity")
        network = connection
        return connection
    }
    private fun downloadConnection(): HttpsURLConnection {
        val first = open(policy.apkUrl)
        try {
            val code = first.responseCode
            if (code == 200) return first
            require(code in setOf(301, 302, 303, 307, 308))
            val target = policy.redirectArtifact(requireNotNull(first.getHeaderField("Location")))
            first.disconnect()
            val next = open(target)
            try {
                require(next.responseCode == 200)
                return next
            } catch (failure: Exception) { next.disconnect(); throw failure }
        } catch (failure: Exception) { first.disconnect(); throw failure }
    }
    private fun flags(): Int = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES
        else @Suppress("DEPRECATION") PackageManager.GET_SIGNATURES
    private fun ownInfo() = app.packageManager.getPackageInfo(app.packageName, flags())
    private fun version(info: PackageInfo): Long = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode
        else @Suppress("DEPRECATION") info.versionCode.toLong()
    private fun signers(info: PackageInfo): Set<String> {
        val signatures = if (Build.VERSION.SDK_INT >= 28) info.signingInfo?.apkContentsSigners
            else @Suppress("DEPRECATION") info.signatures
        return signatures.orEmpty().map { MessageDigest.getInstance("SHA-256").digest(it.toByteArray()).shaHex() }.toSet()
    }
    private fun checkArchive(update: SignedUpdate, file: File) {
        val own = ownInfo()
        require(update.versionCode > version(own))
        val archive = requireNotNull(app.packageManager.getPackageArchiveInfo(file.absolutePath, flags()))
        policy.validateArchive(update, archive.packageName, version(archive), signers(archive), signers(own))
    }
    fun checkAndDownload() {
        if (!running.compareAndSet(false, true)) return
        cancelled.set(false)
        var temporary: File? = null
        try {
            ready?.second?.delete()
            ready = null
            // Recover only interrupted update sessions for this application.
            installer.mySessions.filter { it.appPackageName == app.packageName }.forEach {
                runCatching { installer.abandonSession(it.sessionId) }
            }
            report(UpdateStage.CHECKING)
            val deadline = SystemClock.elapsedRealtime() + 120000
            fun stopped() = cancelled.get() || SystemClock.elapsedRealtime() >= deadline
            val manifestConnection = open(policy.manifestUrl)
            val envelope = try {
                require(manifestConnection.responseCode == 200)
                manifestConnection.inputStream.use { input ->
                    val result = ByteArrayOutputStream()
                    val buffer = ByteArray(4096)
                    while (true) {
                        check(!stopped())
                        val n = input.read(buffer)
                        if (n < 0) break
                        require(result.size() + n <= 8192)
                        result.write(buffer, 0, n)
                    }
                    result.toByteArray()
                }
            } finally { manifestConnection.disconnect() }
            val preferences = app.getSharedPreferences("verified_android_update", Context.MODE_PRIVATE)
            val manifest = policy.verify(envelope, expected, version(ownInfo()),
                preferences.getLong("highest_version", 0), System.currentTimeMillis() / 1000)
            check(preferences.edit().putLong("highest_version", manifest.versionCode).commit())
            val directory = File(app.cacheDir, "verified-android-update").apply { mkdirs() }
            directory.listFiles()?.filter { it.name.startsWith("candidate-") && it.name.endsWith(".apk") }?.forEach { it.delete() }
            val file = File.createTempFile("candidate-", ".apk", directory)
            temporary = file
            report(UpdateStage.DOWNLOADING, 0, manifest.bytes)
            val apk = downloadConnection()
            var lastPercent = -1L
            try { policy.writeVerified(manifest, apk.inputStream, file, ::stopped) { n, total ->
                val percent = n * 100 / total
                if (percent > lastPercent) {
                    lastPercent = percent
                    report(UpdateStage.DOWNLOADING, n, total)
                }
            } } finally { apk.disconnect() }
            checkArchive(manifest, file)
            check(!stopped())
            ready = manifest to file
            temporary = null
            report(UpdateStage.READY)
        } catch (_: Exception) {
            report(if (cancelled.get()) UpdateStage.CANCELLED else UpdateStage.FAILED)
        } finally {
            temporary?.delete(); network?.disconnect(); network = null; running.set(false)
        }
    }
    /** Recheck bytes, identity and signer at the moment of committing the user-consented install. */
    fun install(foreground: () -> Boolean) {
        if (!running.compareAndSet(false, true)) return
        cancelled.set(false)
        var created: Int? = null
        try {
            val (update, file) = requireNotNull(ready)
            check(foreground())
            if (!app.packageManager.canRequestPackageInstalls()) {
                report(UpdateStage.PERMISSION)
                return
            }
            require(update.expiresAt > System.currentTimeMillis() / 1000)
            checkArchive(update, file)
            val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
            params.setAppPackageName(app.packageName)
            params.setSize(update.bytes)
            if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED)
            val id = installer.createSession(params)
            created = id
            sessionId = id
            installer.openSession(id).use { session ->
                val digest = MessageDigest.getInstance("SHA-256")
                var bytes = 0L
                session.openWrite("base.apk", 0, update.bytes).use { output ->
                    file.inputStream().use { input ->
                        val buffer = ByteArray(32768)
                        while (true) {
                            check(!cancelled.get())
                            val n = input.read(buffer)
                            if (n < 0) break
                            bytes += n; require(bytes <= update.bytes)
                            digest.update(buffer, 0, n); output.write(buffer, 0, n)
                        }
                    }
                    require(bytes == update.bytes && digest.digest().shaHex() == update.sha256)
                    session.fsync(output)
                }
                check(!cancelled.get() && foreground())
                val target = Intent(app, UpdateInstallReceiver::class.java).setAction(UpdateInstallReceiver.ACTION)
                val result = PendingIntent.getBroadcast(app, id, target,
                    PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0)
                report(UpdateStage.CONFIRMING)
                session.commit(result.intentSender)
            }
            file.delete()
            ready = null
        } catch (_: Exception) {
            created?.let { runCatching { installer.abandonSession(it) } }
            sessionId = null
            report(if (cancelled.get()) UpdateStage.CANCELLED else UpdateStage.FAILED)
        } finally { running.set(false) }
    }
    fun receive(id: Int, stage: UpdateStage, confirmation: Intent?, foreground: Boolean, launch: (Intent) -> Unit) {
        if (id != sessionId) return
        if (stage == UpdateStage.CONFIRMING && confirmation != null && foreground && !cancelled.get()) {
            try { launch(confirmation) } catch (_: Exception) { cancel(); report(UpdateStage.FAILED) }
        } else if (stage == UpdateStage.INSTALLED && version(ownInfo()) == expected.versionCode) {
            sessionId = null
            report(UpdateStage.INSTALLED)
        } else {
            cancel()
            report(UpdateStage.FAILED)
        }
    }
}

/** Non-exported, explicit OS callback. Confirmation is only routed to a foreground UI
 * that owns the matching pending session; a background result is abandoned safely. */
class UpdateInstallReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION) return
        val id = intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1)
        if (id < 0) return
        val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
        val confirm = if (Build.VERSION.SDK_INT >= 33) intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
            else @Suppress("DEPRECATION") intent.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)
        val target = listener
        if (target != null) {
            target(id, when (status) {
                PackageInstaller.STATUS_PENDING_USER_ACTION -> UpdateStage.CONFIRMING
                PackageInstaller.STATUS_SUCCESS -> UpdateStage.INSTALLED
                else -> UpdateStage.FAILED
            }, confirm)
        } else if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            runCatching { context.packageManager.packageInstaller.abandonSession(id) }
        }
    }
    companion object {
        const val ACTION = "de.madrasty.app.UPDATE_INSTALL_RESULT"
        @Volatile internal var listener: ((Int, UpdateStage, Intent?) -> Unit)? = null
    }
}
