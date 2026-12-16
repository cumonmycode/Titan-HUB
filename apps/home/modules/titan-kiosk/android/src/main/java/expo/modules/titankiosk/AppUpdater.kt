package expo.modules.titankiosk

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.os.Build
import android.os.SystemClock
import android.util.Log
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

/**
 * Обновление по воздуху. Планшет смотрит manifestUrl (его выкладывает
 * scripts/publish-device-app.sh home); если там версия новее — скачивает APK, сверяет SHA-256,
 * имя пакета и номер версии и ставит через PackageInstaller.
 *
 * Titan Home — владелец устройства (KioskAdminReceiver), поэтому Android ставит обновление молча.
 * Без этого система покажет окно «Установить». После установки киоск — «Домой», и система
 * открывает его снова. Звать не из UI-потока; возвращает, что произошло.
 */
object AppUpdater {
    private const val TAG = "TitanHome"
    private const val TIMEOUT_MS = 15_000
    /** Неудачную версию не качаем заново каждые полчаса. */
    private const val RETRY_FAILED_MS = 6 * 3_600_000L
    private val SAFE_FILE = Regex("^[A-Za-z0-9._-]+\\.apk$")

    private data class Release(val versionCode: Long, val versionName: String, val file: String, val sha256: String)

    @Volatile private var failedCode = 0L
    @Volatile private var failedAt = 0L

    fun check(context: Context, manifestUrl: String): String {
        val release = fetchRelease(manifestUrl) ?: return "offline"
        if (release.versionCode <= currentCode(context)) return "current"
        if (release.versionCode == failedCode && SystemClock.elapsedRealtime() - failedAt < RETRY_FAILED_MS) return "failed-recently"
        Log.i(TAG, "Найдено обновление ${release.versionName} (${release.versionCode})")
        try {
            val apk = download(context, release, manifestUrl)
            install(context, apk)
            return "installing"
        } catch (e: Exception) {
            failedCode = release.versionCode
            failedAt = SystemClock.elapsedRealtime()
            Log.w(TAG, "Обновление ${release.versionName} не поставлено", e)
            return "failed"
        }
    }

    private fun currentCode(context: Context): Long {
        val info = context.packageManager.getPackageInfo(context.packageName, 0)
        return if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else @Suppress("DEPRECATION") info.versionCode.toLong()
    }

    private fun fetchRelease(manifestUrl: String): Release? = try {
        val conn = URL("$manifestUrl?t=${System.currentTimeMillis() / 60_000}").openConnection() as HttpURLConnection
        try {
            conn.connectTimeout = TIMEOUT_MS
            conn.readTimeout = TIMEOUT_MS
            if (conn.responseCode != 200) null else {
                val json = JSONObject(conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() })
                val file = json.optString("apk")
                val sha = json.optString("sha256").lowercase()
                if (!SAFE_FILE.matches(file) || sha.length != 64) null
                else Release(json.optLong("versionCode"), json.optString("versionName"), file, sha)
            }
        } finally {
            conn.disconnect()
        }
    } catch (e: Exception) {
        null // нет сети — проверим в следующий раз
    }

    private fun download(context: Context, release: Release, manifestUrl: String): File {
        val dir = File(context.cacheDir, "update").apply { mkdirs() }
        dir.listFiles()?.forEach { it.delete() }
        val part = File(dir, "update.apk.part")
        val digest = MessageDigest.getInstance("SHA-256")
        val conn = URL(manifestUrl.substringBeforeLast('/') + "/" + release.file).openConnection() as HttpURLConnection
        try {
            conn.connectTimeout = TIMEOUT_MS
            conn.readTimeout = TIMEOUT_MS
            if (conn.responseCode != 200) throw IOException("APK: сервер ответил ${conn.responseCode}")
            conn.inputStream.use { input ->
                part.outputStream().use { out ->
                    val buf = ByteArray(64 * 1024)
                    while (true) {
                        val n = input.read(buf)
                        if (n < 0) break
                        digest.update(buf, 0, n)
                        out.write(buf, 0, n)
                    }
                }
            }
        } finally {
            conn.disconnect()
        }
        val sha = digest.digest().joinToString("") { "%02x".format(it) }
        if (sha != release.sha256) throw IOException("APK повреждён: SHA-256 не совпал")
        val apk = File(dir, "update.apk")
        if (!part.renameTo(apk)) throw IOException("Не удалось сохранить APK")
        val info = context.packageManager.getPackageArchiveInfo(apk.path, 0) ?: throw IOException("Файл не APK")
        val code = if (Build.VERSION.SDK_INT >= 28) info.longVersionCode else @Suppress("DEPRECATION") info.versionCode.toLong()
        if (info.packageName != context.packageName || code != release.versionCode) {
            throw IOException("Чужой APK: ${info.packageName} ($code)")
        }
        return apk
    }

    private fun install(context: Context, apk: File) {
        val installer = context.packageManager.packageInstaller
        val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
            .apply { setAppPackageName(context.packageName) }
        val id = installer.createSession(params)
        installer.openSession(id).use { session ->
            session.openWrite("base.apk", 0, apk.length()).use { out ->
                apk.inputStream().use { it.copyTo(out) }
                session.fsync(out)
            }
            val mutable = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
            val done = PendingIntent.getBroadcast(
                context, id,
                Intent(context, KioskUpdateReceiver::class.java).setAction(KioskUpdateReceiver.ACTION),
                PendingIntent.FLAG_UPDATE_CURRENT or mutable,
            )
            Log.i(TAG, "Ставлю обновление")
            session.commit(done.intentSender)
        }
    }
}
