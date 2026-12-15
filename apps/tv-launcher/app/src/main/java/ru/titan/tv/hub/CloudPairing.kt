package ru.titan.tv.hub

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.util.Log
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.io.IOException
import java.time.Instant

/** What the pairing card shows: the 4-digit code, its QR and where confirmation stands. */
data class CloudCode(
    val code: String,
    val expiresAtMs: Long,
    val qr: Bitmap?,
    val state: State,
    /** Who confirms in MafHUB, for «Подтверждает Kai…». */
    val by: String? = null,
) {
    enum class State { WAITING, CONFIRMING, EXPIRED, OFFLINE, DONE }
}

/**
 * Pairing by a 4-digit code or QR through mafhub.pro (HUB ID, board «Pairing»). The TV does not
 * know its club yet, so it asks the platform for a code and polls it; a staff member with the
 * «Устройства» right confirms in MafHUB, and the club's address and a one-time secret come back
 * here for the usual claim. A code lives 2 minutes; when it expires a new one follows in 3 s.
 * Runs only while the pairing card is on screen.
 */
class CloudPairing(
    private val http: OkHttpClient,
    private val scope: CoroutineScope,
    private val deviceId: String,
    private val model: String,
    /** The club confirmed: claim the screen with this host and secret. */
    private val onScreen: suspend (host: String, secret: String) -> Unit,
) {
    private val _code = MutableStateFlow<CloudCode?>(null)
    val code: StateFlow<CloudCode?> = _code.asStateFlow()

    private var job: Job? = null

    fun start() {
        if (job?.isActive == true) return
        job = scope.launch(Dispatchers.IO) { loop() }
    }

    fun stop() {
        job?.cancel()
        job = null
        _code.value = null
    }

    private suspend fun CoroutineScope.loop() {
        while (isActive) {
            val ticket = try {
                begin()
            } catch (e: IOException) {
                Log.w(TAG, "No pairing code", e)
                _code.value = (_code.value ?: CloudCode("", 0, null, CloudCode.State.OFFLINE)).copy(state = CloudCode.State.OFFLINE)
                delay(RETRY_MS)
                continue
            }
            if (poll(ticket)) return
            delay(RENEW_MS)
        }
    }

    private data class Ticket(val requestId: String, val pollSecret: String)

    private fun begin(): Ticket {
        val body = JSONObject().put("deviceId", deviceId).put("model", model.take(MAX_MODEL)).put("app", "launcher")
        val (status, json) = post("$PLATFORM/api/pairing/start", body)
        val code = json?.optString("code").orEmpty()
        if (status != HTTP_OK || json == null || code.length != CODE_LENGTH) throw IOException("start $status")
        val expires = runCatching { Instant.parse(json.optString("expiresAt")).toEpochMilli() }.getOrNull()
            ?: (System.currentTimeMillis() + CODE_TTL_MS)
        _code.value = CloudCode(code, expires, qr(code), CloudCode.State.WAITING)
        return Ticket(json.optString("requestId"), json.optString("pollSecret"))
    }

    /** Polls until the code is used or expires; true once the screen was handed over. */
    private suspend fun CoroutineScope.poll(ticket: Ticket): Boolean {
        while (isActive) {
            delay(POLL_MS)
            val json = try {
                post("$PLATFORM/api/pairing/poll", JSONObject().put("requestId", ticket.requestId).put("pollSecret", ticket.pollSecret)).second
            } catch (e: IOException) {
                null
            } ?: continue
            when (json.optString("status")) {
                "confirming" -> _code.value = _code.value?.copy(state = CloudCode.State.CONFIRMING, by = json.optString("by").takeIf { it.isNotBlank() && it != "null" })
                "expired" -> {
                    _code.value = _code.value?.copy(state = CloudCode.State.EXPIRED)
                    return false
                }
                "confirmed" -> {
                    val result = json.optJSONObject("result") ?: continue
                    if (result.optString("kind") != "screen") continue
                    _code.value = _code.value?.copy(state = CloudCode.State.DONE, by = result.optString("label"))
                    onScreen(result.optString("host"), result.optString("secret"))
                    return true
                }
            }
        }
        return true
    }

    private fun qr(code: String): Bitmap? = try {
        val request = Request.Builder().url("$PLATFORM/api/pairing/qr?code=$code&size=$QR_SIZE").build()
        http.newCall(request).execute().use { response ->
            if (!response.isSuccessful) null else response.body?.byteStream()?.use(BitmapFactory::decodeStream)
        }
    } catch (e: IOException) {
        null
    }

    private fun post(url: String, body: JSONObject): Pair<Int, JSONObject?> {
        val request = Request.Builder().url(url).post(body.toString().toRequestBody(JSON)).build()
        http.newCall(request).execute().use { response ->
            return response.code to runCatching { JSONObject(response.body?.string().orEmpty()) }.getOrNull()
        }
    }

    private companion object {
        const val TAG = "CloudPairing"
        /** The platform hands out codes; the TV learns its club after confirmation. */
        const val PLATFORM = "https://mafhub.pro"
        const val HTTP_OK = 200
        const val CODE_LENGTH = 4
        const val MAX_MODEL = 100
        const val POLL_MS = 2_000L
        const val RETRY_MS = 10_000L
        const val RENEW_MS = 3_000L
        const val CODE_TTL_MS = 120_000L
        const val QR_SIZE = 420
        val JSON = "application/json; charset=utf-8".toMediaType()
    }
}
