package com.example.autosos

import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.roundToInt
import kotlin.math.sqrt

data class MotionSample(
    val timestampMs: Long,
    val axG: Double,
    val ayG: Double,
    val azG: Double,
    val gyroMagDegPerSec: Double,
    val pitchDeg: Double? = null,
    val rollDeg: Double? = null
)

data class DetectionThresholds(
    val freeFallMaxG: Double,
    val freeFallMinDurationMs: Long,
    val freeFallMinSamples: Int,
    val impactMinG: Double,
    val directImpactMinG: Double,
    val elevatedSampleG: Double,
    val elevatedMinSamples: Int,
    val gyroMinDegPerSec: Double,
    val orientationDeltaMinDeg: Double,
    val stillnessMaxStdDevG: Double,
    val minConfidence: Int
)

/**
 * Multi-stage mobile motion sensor detector matching the Suraksh web FallImpactDetector.
 * Requires corroborating readings across free-fall/impact, rotational/orientation shift,
 * and post-impact stillness so ordinary bumps or single spikes do not trigger false alarms.
 *
 * Identifies events accurately as a possible phone drop or impact — never confirmed injury.
 */
class FallImpactDetectorEngine(
    initialSensitivity: AutoSosSensitivity = AutoSosSensitivity.MEDIUM,
    private val onDetected: (FallDetectionResult) -> Unit
) {
    private enum class Phase {
        IDLE,
        FREE_FALL,
        AWAITING_IMPACT,
        POST_IMPACT_CHECK
    }

    private data class Vec3(val x: Double, val y: Double, val z: Double)

    companion object {
        const val GRAVITY_MS2 = 9.80665
        private const val COOLDOWN_MS = 30_000L
        private const val BASELINE_WINDOW_MS = 1_600L
        private const val IMPACT_SEARCH_WINDOW_MS = 1_200L
        private const val POST_IMPACT_WINDOW_MS = 2_200L
        private const val POST_IMPACT_QUIET_TAIL_MS = 1_200L

        fun thresholdsFor(sensitivity: AutoSosSensitivity): DetectionThresholds =
            when (sensitivity) {
                AutoSosSensitivity.LOW -> DetectionThresholds(
                    freeFallMaxG = 0.38,
                    freeFallMinDurationMs = 140L,
                    freeFallMinSamples = 3,
                    impactMinG = 3.1,
                    directImpactMinG = 4.2,
                    elevatedSampleG = 2.0,
                    elevatedMinSamples = 2,
                    gyroMinDegPerSec = 180.0,
                    orientationDeltaMinDeg = 48.0,
                    stillnessMaxStdDevG = 0.24,
                    minConfidence = 78
                )
                AutoSosSensitivity.MEDIUM -> DetectionThresholds(
                    freeFallMaxG = 0.48,
                    freeFallMinDurationMs = 120L,
                    freeFallMinSamples = 3,
                    impactMinG = 2.5,
                    directImpactMinG = 3.4,
                    elevatedSampleG = 1.7,
                    elevatedMinSamples = 2,
                    gyroMinDegPerSec = 140.0,
                    orientationDeltaMinDeg = 38.0,
                    stillnessMaxStdDevG = 0.30,
                    minConfidence = 68
                )
                AutoSosSensitivity.HIGH -> DetectionThresholds(
                    freeFallMaxG = 0.56,
                    freeFallMinDurationMs = 100L,
                    freeFallMinSamples = 2,
                    impactMinG = 2.1,
                    directImpactMinG = 2.8,
                    elevatedSampleG = 1.5,
                    elevatedMinSamples = 2,
                    gyroMinDegPerSec = 110.0,
                    orientationDeltaMinDeg = 30.0,
                    stillnessMaxStdDevG = 0.36,
                    minConfidence = 60
                )
            }
    }

    @Volatile
    private var thresholds: DetectionThresholds = thresholdsFor(initialSensitivity)
    private var phase: Phase = Phase.IDLE
    private var lastTriggerMs: Long = 0L

    private val baselineSamples = ArrayDeque<MotionSample>()
    private var preEventGravity = Vec3(0.0, 0.0, 1.0)
    private var preEventPitch: Double? = null
    private var preEventRoll: Double? = null

    private var freeFallStartMs: Long = 0L
    private var freeFallEndMs: Long = 0L
    private var freeFallSampleCount: Int = 0
    private var freeFallDurationMs: Long = 0L

    private var impactStartMs: Long = 0L
    private var peakImpactG: Double = 0.0
    private var elevatedSampleCount: Int = 0
    private var peakGyroDegPerSec: Double = 0.0
    private var isDirectImpactCandidate: Boolean = false
    private val postImpactSamples = mutableListOf<MotionSample>()

    private var prevMagG: Double = 1.0
    private var prevSampleMs: Long = 0L

    fun setSensitivity(sensitivity: AutoSosSensitivity) {
        thresholds = thresholdsFor(sensitivity)
    }

    fun isEvaluatingCandidate(): Boolean = phase != Phase.IDLE

    fun reset() {
        phase = Phase.IDLE
        freeFallStartMs = 0L
        freeFallEndMs = 0L
        freeFallSampleCount = 0
        freeFallDurationMs = 0L
        impactStartMs = 0L
        peakImpactG = 0.0
        elevatedSampleCount = 0
        peakGyroDegPerSec = 0.0
        isDirectImpactCandidate = false
        postImpactSamples.clear()
    }

    fun ingestSample(sample: MotionSample, bypassCooldown: Boolean = false) {
        val t = thresholds
        val now = sample.timestampMs
        val magG = magnitude(sample.axG, sample.ayG, sample.azG)
        val dtSec = if (prevSampleMs > 0L) max(0.005, (now - prevSampleMs) / 1000.0) else 0.02
        val jerkGPerSec = abs(magG - prevMagG) / dtSec
        prevMagG = magG
        prevSampleMs = now

        if (!bypassCooldown && lastTriggerMs > 0L && now - lastTriggerMs < COOLDOWN_MS) {
            return
        }

        when (phase) {
            Phase.IDLE -> {
                if (abs(magG - 1.0) < 0.35) {
                    baselineSamples.addLast(sample)
                    val cutoff = now - BASELINE_WINDOW_MS
                    while (baselineSamples.isNotEmpty() && baselineSamples.first().timestampMs < cutoff) {
                        baselineSamples.removeFirst()
                    }
                }

                if (magG <= t.freeFallMaxG) {
                    snapshotPreEventBaseline(sample)
                    phase = Phase.FREE_FALL
                    freeFallStartMs = now
                    freeFallEndMs = now
                    freeFallSampleCount = 1
                    freeFallDurationMs = 0L
                    peakGyroDegPerSec = sample.gyroMagDegPerSec
                    isDirectImpactCandidate = false
                    return
                }

                if (
                    magG >= t.directImpactMinG &&
                    sample.gyroMagDegPerSec >= t.gyroMinDegPerSec &&
                    jerkGPerSec >= 35.0
                ) {
                    snapshotPreEventBaseline(sample)
                    phase = Phase.POST_IMPACT_CHECK
                    impactStartMs = now
                    peakImpactG = magG
                    elevatedSampleCount = 1
                    peakGyroDegPerSec = sample.gyroMagDegPerSec
                    freeFallDurationMs = 0L
                    isDirectImpactCandidate = true
                    postImpactSamples.clear()
                    postImpactSamples.add(sample)
                }
            }

            Phase.FREE_FALL -> {
                peakGyroDegPerSec = max(peakGyroDegPerSec, sample.gyroMagDegPerSec)
                if (magG <= t.freeFallMaxG) {
                    freeFallEndMs = now
                    freeFallSampleCount += 1
                    freeFallDurationMs = freeFallEndMs - freeFallStartMs
                    if (freeFallDurationMs > 4_000L) {
                        reset()
                    }
                    return
                }

                if (
                    freeFallDurationMs >= t.freeFallMinDurationMs &&
                    freeFallSampleCount >= t.freeFallMinSamples
                ) {
                    phase = Phase.AWAITING_IMPACT
                    impactStartMs = 0L
                    peakImpactG = magG
                    elevatedSampleCount = if (magG >= t.elevatedSampleG) 1 else 0
                    if (magG >= t.impactMinG) {
                        impactStartMs = now
                        phase = Phase.POST_IMPACT_CHECK
                        postImpactSamples.clear()
                        postImpactSamples.add(sample)
                    }
                } else {
                    reset()
                }
            }

            Phase.AWAITING_IMPACT -> {
                peakGyroDegPerSec = max(peakGyroDegPerSec, sample.gyroMagDegPerSec)
                if (magG >= t.elevatedSampleG) elevatedSampleCount += 1
                if (magG > peakImpactG) peakImpactG = magG

                if (peakImpactG >= t.impactMinG) {
                    impactStartMs = now
                    phase = Phase.POST_IMPACT_CHECK
                    postImpactSamples.clear()
                    postImpactSamples.add(sample)
                    return
                }

                if (now - freeFallEndMs > IMPACT_SEARCH_WINDOW_MS) {
                    reset()
                }
            }

            Phase.POST_IMPACT_CHECK -> {
                postImpactSamples.add(sample)
                val elapsed = now - impactStartMs

                if (elapsed <= 450L) {
                    if (magG >= t.elevatedSampleG) elevatedSampleCount += 1
                    if (magG > peakImpactG) peakImpactG = magG
                    peakGyroDegPerSec = max(peakGyroDegPerSec, sample.gyroMagDegPerSec)
                }

                if (elapsed < POST_IMPACT_WINDOW_MS) return

                if (elevatedSampleCount < t.elevatedMinSamples) {
                    reset()
                    return
                }

                val tailCutoff = now - POST_IMPACT_QUIET_TAIL_MS
                val tailSamples = postImpactSamples.filter { it.timestampMs >= tailCutoff }
                val tailMags = tailSamples.map { magnitude(it.axG, it.ayG, it.azG) }
                val postStdDevG = standardDeviation(tailMags)

                val settledGravity = averageGravity(if (tailSamples.isNotEmpty()) tailSamples else postImpactSamples)
                val vecDeltaDeg = angleBetweenDegrees(preEventGravity, settledGravity)

                var eulerDeltaDeg = 0.0
                val lastOrient = tailSamples.lastOrNull()
                if (
                    preEventPitch != null &&
                    preEventRoll != null &&
                    lastOrient?.pitchDeg != null &&
                    lastOrient.rollDeg != null
                ) {
                    eulerDeltaDeg = sqrt(
                        (lastOrient.pitchDeg - preEventPitch!!).pow(2.0) +
                            (lastOrient.rollDeg - preEventRoll!!).pow(2.0)
                    )
                }
                val orientationDeltaDeg = min(180.0, max(vecDeltaDeg, eulerDeltaDeg))

                var confidence = 0.0
                if (!isDirectImpactCandidate) {
                    confidence += min(30.0, 18.0 + (freeFallDurationMs / 350.0) * 12.0)
                    confidence += min(30.0, 16.0 + ((peakImpactG - t.impactMinG) / 2.2) * 14.0)
                } else {
                    confidence += min(32.0, 16.0 + ((peakImpactG - t.directImpactMinG) / 2.0) * 16.0)
                }

                if (orientationDeltaDeg >= t.orientationDeltaMinDeg) {
                    confidence += min(20.0, 10.0 + (orientationDeltaDeg / 90.0) * 10.0)
                }
                if (peakGyroDegPerSec >= t.gyroMinDegPerSec) {
                    confidence += min(10.0, 5.0 + (peakGyroDegPerSec / 400.0) * 5.0)
                }
                when {
                    postStdDevG <= t.stillnessMaxStdDevG -> confidence += 18.0
                    postStdDevG <= t.stillnessMaxStdDevG * 1.6 -> confidence += 6.0
                    else -> confidence -= 18.0
                }

                val finalConfidence = confidence.roundToInt().coerceIn(0, 100)
                if (finalConfidence >= t.minConfidence) {
                    if (!bypassCooldown) {
                        lastTriggerMs = now
                    }
                    val result = FallDetectionResult(
                        detectionType = if (isDirectImpactCandidate) {
                            AutoSosDetectionType.POSSIBLE_HARD_IMPACT
                        } else {
                            AutoSosDetectionType.POSSIBLE_FALL_IMPACT
                        },
                        confidenceScore = finalConfidence,
                        freeFallDurationMs = freeFallDurationMs,
                        peakImpactG = (peakImpactG * 100.0).roundToInt() / 100.0,
                        peakGyroDegPerSec = peakGyroDegPerSec.roundToInt(),
                        orientationDeltaDeg = orientationDeltaDeg.roundToInt(),
                        postImpactStdDevG = (postStdDevG * 1000.0).roundToInt() / 1000.0,
                        detectedAtMillis = now
                    )
                    reset()
                    onDetected(result)
                } else {
                    reset()
                }
            }
        }
    }

    private fun snapshotPreEventBaseline(fallback: MotionSample) {
        val source = if (baselineSamples.isNotEmpty()) baselineSamples.toList() else listOf(fallback)
        preEventGravity = averageGravity(source)
        val withOrient = source.filter { it.pitchDeg != null && it.rollDeg != null }
        if (withOrient.isNotEmpty()) {
            preEventPitch = withOrient.mapNotNull { it.pitchDeg }.average()
            preEventRoll = withOrient.mapNotNull { it.rollDeg }.average()
        } else {
            preEventPitch = fallback.pitchDeg
            preEventRoll = fallback.rollDeg
        }
    }

    private fun averageGravity(samples: List<MotionSample>): Vec3 {
        if (samples.isEmpty()) return Vec3(0.0, 0.0, 1.0)
        var x = 0.0
        var y = 0.0
        var z = 0.0
        for (s in samples) {
            x += s.axG
            y += s.ayG
            z += s.azG
        }
        val n = samples.size.toDouble()
        return Vec3(x / n, y / n, z / n)
    }

    private fun magnitude(x: Double, y: Double, z: Double): Double =
        sqrt(x * x + y * y + z * z)

    private fun angleBetweenDegrees(a: Vec3, b: Vec3): Double {
        val ma = magnitude(a.x, a.y, a.z)
        val mb = magnitude(b.x, b.y, b.z)
        if (ma < 0.05 || mb < 0.05) return 0.0
        val dot = ((a.x * b.x + a.y * b.y + a.z * b.z) / (ma * mb)).coerceIn(-1.0, 1.0)
        return Math.toDegrees(acos(dot))
    }

    private fun standardDeviation(values: List<Double>): Double {
        if (values.size < 2) return 0.0
        val mean = values.average()
        val variance = values.sumOf { (it - mean).pow(2.0) } / values.size.toDouble()
        return sqrt(variance)
    }
}
