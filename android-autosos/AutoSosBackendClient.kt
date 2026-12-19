package com.example.autosos

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.nio.charset.StandardCharsets

data class TriggerDispatchResponse(
    val eventDocId: String,
    val alertCode: String,
    val liveShareToken: String,
    val callStatus: String,
    val providerSummary: String
)

/**
 * Lightweight HTTPS client using only java.net.HttpURLConnection and org.json
 * (no extra Gradle dependencies required).
 *
 * Talks directly to the existing Suraksh web backend using the user's Firebase ID token.
 * Voice provider secrets remain strictly on the backend server.
 */
class AutoSosBackendClient {

    companion object {
        private const val CONNECT_TIMEOUT_MS = 10_000
        private const val READ_TIMEOUT_MS = 15_000
    }

    suspend fun triggerAutoSos(
        config: AutoSosConfig,
        firebaseIdToken: String,
        eventDocId: String,
        alertCode: String,
        detection: FallDetectionResult,
        user: AutoSosUserSnapshot,
        contacts: List<AutoSosContactSnapshot>,
        latitude: Double?,
        longitude: Double?,
        accuracyMeters: Int?,
        addressLabel: String
    ): Result<TriggerDispatchResponse> = withContext(Dispatchers.IO) {
        if (!config.hasValidHttpsBackend()) {
            return@withContext Result.failure(
                IllegalArgumentException("Backend base URL must use HTTPS.")
            )
        }

        val isTest = config.testMode || detection.detectionType == AutoSosDetectionType.TEST_AUTOSOS
        val locationObj = JSONObject().apply {
            put("latitude", latitude ?: JSONObject.NULL)
            put("longitude", longitude ?: JSONObject.NULL)
            put("accuracyMeters", accuracyMeters ?: JSONObject.NULL)
            put("addressLabel", addressLabel.ifBlank { "GPS unavailable" })
        }
        val profileObj = JSONObject().apply {
            put("name", user.name)
            put("phone", user.phone)
            put("bloodGroup", user.bloodGroup)
            put("medicalNote", user.medicalNote)
        }
        val contactsArr = JSONArray()
        for (c in contacts.take(10)) {
            contactsArr.put(
                JSONObject().apply {
                    put("id", c.id)
                    put("name", c.name)
                    put("relation", c.relation)
                    put("phone", c.phone)
                }
            )
        }

        val body = JSONObject().apply {
            put("eventDocId", eventDocId)
            put("alertCode", alertCode)
            put("detectionType", if (isTest) "TEST_AUTOSOS" else detection.detectionType.wireValue)
            put("isTest", isTest)
            put("confidenceScore", detection.confidenceScore)
            put("aiCallingEnabled", !isTest && config.aiCallingEnabled)
            put("sendSmsLink", !isTest && config.sendSmsLink)
            put("userProfile", profileObj)
            put("location", locationObj)
            put("contacts", contactsArr)
        }

        postJson(
            urlString = "${config.normalizedBaseUrl()}/api/autosos/trigger",
            firebaseIdToken = firebaseIdToken,
            payload = body
        ).mapCatching { json ->
            TriggerDispatchResponse(
                eventDocId = json.optString("eventDocId", eventDocId),
                alertCode = json.optString("alertCode", alertCode),
                liveShareToken = json.optString("liveShareToken", ""),
                callStatus = json.optString("callStatus", "UNKNOWN"),
                providerSummary = json.optString("providerSummary", "")
            )
        }
    }

    suspend fun pushLocation(
        config: AutoSosConfig,
        firebaseIdToken: String,
        eventDocId: String,
        latitude: Double,
        longitude: Double,
        accuracyMeters: Int?,
        addressLabel: String
    ): Result<Unit> = withContext(Dispatchers.IO) {
        if (!config.hasValidHttpsBackend()) {
            return@withContext Result.failure(IllegalArgumentException("HTTPS backend required."))
        }
        val encodedId = URLEncoder.encode(eventDocId, "UTF-8")
        val body = JSONObject().apply {
            put("latitude", latitude)
            put("longitude", longitude)
            put("accuracyMeters", accuracyMeters ?: JSONObject.NULL)
            put("addressLabel", addressLabel)
        }
        postJson(
            urlString = "${config.normalizedBaseUrl()}/api/autosos/events/$encodedId/location",
            firebaseIdToken = firebaseIdToken,
            payload = body
        ).map { Unit }
    }

    suspend fun resolveEmergency(
        config: AutoSosConfig,
        firebaseIdToken: String,
        eventDocId: String
    ): Result<Unit> = withContext(Dispatchers.IO) {
        if (!config.hasValidHttpsBackend()) {
            return@withContext Result.failure(IllegalArgumentException("HTTPS backend required."))
        }
        val encodedId = URLEncoder.encode(eventDocId, "UTF-8")
        postJson(
            urlString = "${config.normalizedBaseUrl()}/api/autosos/events/$encodedId/resolve",
            firebaseIdToken = firebaseIdToken,
            payload = JSONObject()
        ).map { Unit }
    }

    private fun postJson(
        urlString: String,
        firebaseIdToken: String,
        payload: JSONObject
    ): Result<JSONObject> {
        var connection: HttpURLConnection? = null
        return try {
            val url = URL(urlString)
            if (url.protocol != "https") {
                return Result.failure(IllegalArgumentException("Only HTTPS URLs are permitted."))
            }
            connection = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = CONNECT_TIMEOUT_MS
                readTimeout = READ_TIMEOUT_MS
                doOutput = true
                instanceFollowRedirects = false
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
                setRequestProperty("Accept", "application/json")
                setRequestProperty("Authorization", "Bearer $firebaseIdToken")
            }

            val bytes = payload.toString().toByteArray(StandardCharsets.UTF_8)
            connection.setFixedLengthStreamingMode(bytes.size)
            connection.outputStream.use { it.write(bytes) }

            val code = connection.responseCode
            val stream = if (code in 200..299) connection.inputStream else connection.errorStream
            val responseText = stream?.use { input ->
                BufferedReader(InputStreamReader(input, StandardCharsets.UTF_8)).readText()
            }.orEmpty()

            val parsed = runCatching { JSONObject(responseText) }.getOrNull() ?: JSONObject()
            if (code in 200..299) {
                Result.success(parsed)
            } else {
                val err = parsed.optString("error").ifBlank { "Backend request failed (HTTP $code)." }
                Result.failure(IllegalStateException(err))
            }
        } catch (t: Throwable) {
            Result.failure(t)
        } finally {
            connection?.disconnect()
        }
    }
}
