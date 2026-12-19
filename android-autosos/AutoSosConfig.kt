package com.example.autosos

import android.content.Context

enum class AutoSosSensitivity {
    LOW,
    MEDIUM,
    HIGH
}

enum class AutoSosDetectionType(val wireValue: String, val label: String) {
    POSSIBLE_FALL_IMPACT("POSSIBLE_FALL_IMPACT", "Possible phone fall and impact"),
    POSSIBLE_HARD_IMPACT("POSSIBLE_HARD_IMPACT", "Possible sudden impact"),
    TEST_AUTOSOS("TEST_AUTOSOS", "Test AutoSOS phone drop/impact")
}

data class AutoSosConfig(
    val backendBaseUrl: String,
    val enabled: Boolean = false,
    val aiCallingEnabled: Boolean = false,
    val immediateCallingMode: Boolean = false,
    val cancellationSeconds: Int = 10,
    val sensitivity: AutoSosSensitivity = AutoSosSensitivity.MEDIUM,
    val testMode: Boolean = false,
    val sendSmsLink: Boolean = true,
    val silentMode: Boolean = false
) {
    fun normalizedBaseUrl(): String = backendBaseUrl.trim().trimEnd('/')

    fun hasValidHttpsBackend(): Boolean {
        val url = normalizedBaseUrl()
        return url.startsWith("https://") && url.length > "https://".length
    }
}

data class AutoSosUserSnapshot(
    val name: String,
    val phone: String = "",
    val bloodGroup: String = "",
    val medicalNote: String = ""
)

data class AutoSosContactSnapshot(
    val id: String,
    val name: String,
    val relation: String,
    val phone: String
)

data class FallDetectionResult(
    val detectionType: AutoSosDetectionType,
    val confidenceScore: Int,
    val freeFallDurationMs: Long,
    val peakImpactG: Double,
    val peakGyroDegPerSec: Int,
    val orientationDeltaDeg: Int,
    val postImpactStdDevG: Double,
    val detectedAtMillis: Long
)

/**
 * Host application bridge so AutoSosMonitoringService reuses the existing Suraksh
 * Room/DataStore contacts, user profile, settings, and Firebase ID token without
 * duplicating storage or passing secrets inside Intent extras.
 *
 * Register this once from Application.onCreate() before starting the service.
 */
interface AutoSosHostBridge {
    suspend fun getFirebaseIdToken(): String?
    suspend fun loadConfig(context: Context): AutoSosConfig
    suspend fun loadUserSnapshot(context: Context): AutoSosUserSnapshot
    suspend fun loadPrioritizedContacts(context: Context): List<AutoSosContactSnapshot>
    fun onEmergencyTriggered(eventDocId: String, alertCode: String, shareToken: String, summary: String) {}
    fun onEmergencyResolved(eventDocId: String) {}
    fun onEmergencyError(message: String) {}
}

object AutoSosDependencies {
    @Volatile
    var hostBridge: AutoSosHostBridge? = null
}
