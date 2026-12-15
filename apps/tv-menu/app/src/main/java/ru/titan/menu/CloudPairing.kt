package ru.titan.menu

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.os.Handler
import android.os.Looper
import android.util.Log
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledFuture
import java.util.concurrent.TimeUnit

/**
 * Привязка экрана кодом из 4 цифр или QR (HUB ID, доска Pairing). Приставка клуба ещё не
 * знает, поэтому просит код у mafhub.pro и опрашивает его; сотрудник с правом «Устройства»
 * подтверждает в MafHUB, и сюда приходят адрес клуба и одноразовый секрет — дальше обычный
 * claim. Код живёт 2 минуты; истёк — через 3 секунды новый, без нажатий.
 * Колбэки [Listener] приходят в UI-поток.
 */
class CloudPairing(
    private val deviceId: String,
    private val model: String,
    private val app: String,
    private val listener: Listener,
) {
    interface Listener {
        fun onCode(code: String, expiresAtMs: Long, qr: Bitmap?)
        fun onConfirming(by: String?)
        fun onExpired()
        fun onOffline()
        /** Сотрудник подтвердил: адрес клуба и секрет для /screens/device/claim. */
        fun onScreen(host: String, secret: String)
    }

    private val ui = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadScheduledExecutor()
    private var task: ScheduledFuture<*>? = null
    @Volatile private var running = false
    private var requestId = ""
    private var pollSecret = ""

    fun start() {
        if (running) return
        running = true
        schedule(0) { begin() }
    }

    fun stop() {
        running = false
        task?.cancel(true)
        task = null
    }

    fun shutdown() {
        stop()
        worker.shutdownNow()
    }

    private fun schedule(delayMs: Long, block: () -> Unit) {
        if (!running || worker.isShutdown) return
        task = worker.schedule({ if (running) block() }, delayMs, TimeUnit.MILLISECONDS)
    }

    private fun begin() {
        try {
            val body = JSONObject().put("deviceId", deviceId).put("model", model.take(100)).put("app", app)
            val (status, json) = post("$PLATFORM/api/pairing/start", body)
            val code = json?.optString("code").orEmpty()
            if (status != 200 || code.length != 4) throw IOException("start $status")
            requestId = json!!.optString("requestId")
            pollSecret = json.optString("pollSecret")
            val expires = parseIso(json.optString("expiresAt")) ?: (System.currentTimeMillis() + CODE_TTL_MS)
            val qr = runCatching { bitmap("$PLATFORM/api/pairing/qr?code=$code&size=$QR_SIZE") }.getOrNull()
            ui.post { if (running) listener.onCode(code, expires, qr) }
            schedule(POLL_MS) { poll() }
        } catch (e: IOException) {
            Log.w(TAG, "Код привязки не получен", e)
            ui.post { if (running) listener.onOffline() }
            schedule(RETRY_MS) { begin() }
        }
    }

    private fun poll() {
        try {
            val (status, json) = post("$PLATFORM/api/pairing/poll", JSONObject().put("requestId", requestId).put("pollSecret", pollSecret))
            if (status != 200 || json == null) throw IOException("poll $status")
            when (json.optString("status")) {
                "confirming" -> {
                    val by = json.optString("by").takeIf { it.isNotBlank() && it != "null" }
                    ui.post { if (running) listener.onConfirming(by) }
                }
                "confirmed" -> {
                    val result = json.optJSONObject("result")
                    if (result?.optString("kind") == "screen") {
                        val host = result.optString("host")
                        val secret = result.optString("secret")
                        running = false
                        ui.post { listener.onScreen(host, secret) }
                        return
                    }
                }
                "expired" -> {
                    ui.post { if (running) listener.onExpired() }
                    schedule(RENEW_MS) { begin() }
                    return
                }
            }
            schedule(POLL_MS) { poll() }
        } catch (e: IOException) {
            Log.w(TAG, "Опрос привязки не удался", e)
            schedule(POLL_MS * 2) { poll() }
        }
    }

    private fun post(url: String, body: JSONObject): Pair<Int, JSONObject?> {
        val conn = URL(url).openConnection() as HttpURLConnection
        try {
            conn.requestMethod = "POST"
            conn.connectTimeout = TIMEOUT_MS
            conn.readTimeout = TIMEOUT_MS
            conn.doOutput = true
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8")
            conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            val status = conn.responseCode
            val stream = if (status in 200..299) conn.inputStream else conn.errorStream
            val text = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
            return status to runCatching { JSONObject(text) }.getOrNull()
        } finally {
            conn.disconnect()
        }
    }

    private fun bitmap(url: String): Bitmap? {
        val conn = URL(url).openConnection() as HttpURLConnection
        try {
            conn.connectTimeout = TIMEOUT_MS
            conn.readTimeout = TIMEOUT_MS
            if (conn.responseCode != 200) return null
            return conn.inputStream.use { BitmapFactory.decodeStream(it) }
        } finally {
            conn.disconnect()
        }
    }

    private fun parseIso(value: String): Long? = runCatching {
        java.text.SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSX", java.util.Locale.US).parse(value)?.time
    }.getOrNull()

    companion object {
        private const val TAG = "CloudPairing"
        /** Площадка: код выдаёт она, клуб приставка узнаёт после подтверждения. */
        const val PLATFORM = "https://mafhub.pro"
        private const val TIMEOUT_MS = 10_000
        private const val POLL_MS = 2_000L
        private const val RETRY_MS = 10_000L
        private const val RENEW_MS = 3_000L
        private const val CODE_TTL_MS = 120_000L
        private const val QR_SIZE = 480

    }
}
