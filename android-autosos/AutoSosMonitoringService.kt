package com.example.autosos

import android.Manifest
import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.location.Location
import android.os.Build
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import java.util.Locale
import java.util.UUID
import kotlin.coroutines.resume
import kotlin.math.sqrt

/**
 * Android Foreground Service for continuous background / screen-off AutoSOS
 * accelerometer, gyroscope, and orientation monitoring.
 *
 * Uses Android 14+ foreground service typing (specialUse + location when permitted),
 * a timeout-bounded PARTIAL_WAKE_LOCK during active countdown/dispatch, and
 * FusedLocationProviderClient for periodic live-location updates during active SOS.
 */
class AutoSosMonitoringService : Service(), SensorEventListener {

    companion object {
        const val ACTION_START = "com.example.autosos.ACTION_START"
        const val ACTION_STOP = "com.example.autosos.ACTION_STOP"
        const val ACTION_CANCEL_PENDING = "com.example.autosos.ACTION_CANCEL_PENDING"
        const val ACTION_ACTIVATE_NOW = "com.example.autosos.ACTION_ACTIVATE_NOW"
        const val ACTION_RESOLVE_ACTIVE = "com.example.autosos.ACTION_RESOLVE_ACTIVE"
        const val ACTION_REFRESH_CONFIG = "com.example.autosos.ACTION_REFRESH_CONFIG"

        private const val CHANNEL_MONITORING = "suraksh_autosos_monitoring"
        private const val CHANNEL_ALERTS = "suraksh_autosos_alerts"
        private const val NOTIFICATION_ID_MONITORING = 4101
        private const val NOTIFICATION_ID_ALERT = 4102

        private const val LOCATION_INTERVAL_MS = 15_000L
        private const val DISPATCH_WAKE_LOCK_TIMEOUT_MS = 60_000L
        private const val MONITOR_WAKE_LOCK_TIMEOUT_MS = 30 * 60_000L

        fun start(context: Context) {
            val intent = Intent(context, AutoSosMonitoringService::class.java).apply {
                action = ACTION_START
            }
            ContextCompat.startForegroundService(context, intent)
        }

        fun stop(context: Context) {
            val intent = Intent(context, AutoSosMonitoringService::class.java).apply {
                action = ACTION_STOP
            }
            context.startService(intent)
        }

        fun resolveActive(context: Context) {
            val intent = Intent(context, AutoSosMonitoringService::class.java).apply {
                action = ACTION_RESOLVE_ACTIVE
            }
            context.startService(intent)
        }
    }

    private val serviceScope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private val backendClient = AutoSosBackendClient()

    private lateinit var sensorManager: SensorManager
    private lateinit var notificationManager: NotificationManager
    private lateinit var fusedLocationClient: FusedLocationProviderClient

    private var dispatchWakeLock: PowerManager.WakeLock? = null
    private var monitorWakeLock: PowerManager.WakeLock? = null
    private var detector: FallImpactDetectorEngine? = null

    private var currentConfig: AutoSosConfig? = null
    private var latestGyroDegPerSec: Double = 0.0
    private var latestPitchDeg: Double? = null
    private var latestRollDeg: Double? = null
    private val rotationMatrix = FloatArray(9)
    private val orientationAngles = FloatArray(3)

    private var sensorsRegistered = false
    private var countdownJob: Job? = null
    private var pendingDetection: FallDetectionResult? = null
    private var activeEventDocId: String? = null
    private var isDispatching = false
    private var lastLocationPushMs = 0L

    private val locationCallback = object : LocationCallback() {
        override fun onLocationResult(result: LocationResult) {
            val location = result.lastLocation ?: return
            val eventId = activeEventDocId ?: return
            val now = System.currentTimeMillis()
            if (now - lastLocationPushMs < LOCATION_INTERVAL_MS) return
            lastLocationPushMs = now
            pushLocationUpdate(eventId, location)
        }
    }

    override fun onCreate() {
        super.onCreate()
        sensorManager = getSystemService(Context.SENSOR_SERVICE) as SensorManager
        notificationManager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        fusedLocationClient = LocationServices.getFusedLocationProviderClient(this)
        val powerManager = getSystemService(Context.POWER_SERVICE) as PowerManager
        dispatchWakeLock = powerManager.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK,
            "Suraksh::AutoSosDispatch"
        ).apply { setReferenceCounted(false) }
        monitorWakeLock = powerManager.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK,
            "Suraksh::AutoSosMonitor"
        ).apply { setReferenceCounted(false) }

        createNotificationChannels()
        detector = FallImpactDetectorEngine(AutoSosSensitivity.MEDIUM) { result ->
            serviceScope.launch { handleDetection(result) }
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_STOP -> {
                stopMonitoringAndSelf()
                return START_NOT_STICKY
            }
            ACTION_CANCEL_PENDING -> {
                cancelPendingCountdown()
                return START_STICKY
            }
            ACTION_ACTIVATE_NOW -> {
                val pending = pendingDetection
                cancelPendingCountdown()
                if (pending != null) {
                    serviceScope.launch { activateEmergency(pending) }
                }
                return START_STICKY
            }
            ACTION_RESOLVE_ACTIVE -> {
                serviceScope.launch { resolveActiveEmergency() }
                return START_STICKY
            }
            ACTION_REFRESH_CONFIG -> {
                serviceScope.launch { reloadConfig() }
                return START_STICKY
            }
            ACTION_START, null -> {
                promoteToForeground(
                    buildMonitoringNotification(
                        title = "Suraksh AutoSOS active",
                        text = "Monitoring motion sensors for possible phone drops or impacts."
                    )
                )
                serviceScope.launch {
                    reloadConfig()
                    registerSensors()
                }
                return START_STICKY
            }
        }
        return START_STICKY
    }

    override fun onDestroy() {
        countdownJob?.cancel()
        unregisterSensors()
        stopLocationUpdates()
        releaseWakeLock(dispatchWakeLock)
        releaseWakeLock(monitorWakeLock)
        serviceScope.cancel()
        super.onDestroy()
    }

    private suspend fun reloadConfig() {
        val bridge = AutoSosDependencies.hostBridge ?: return
        val loaded = bridge.loadConfig(applicationContext)
        currentConfig = loaded
        detector?.setSensitivity(loaded.sensitivity)
        if (!loaded.enabled && activeEventDocId == null && pendingDetection == null) {
            stopMonitoringAndSelf()
        }
    }

    private fun hasLocationPermission(): Boolean {
        val fine = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        val coarse = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.ACCESS_COARSE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        return fine || coarse
    }

    private fun promoteToForeground(notification: Notification) {
        val serviceType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            if (hasLocationPermission()) {
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE or
                    ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
            } else {
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            }
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            if (hasLocationPermission()) ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION else 0
        } else {
            0
        }
        ServiceCompat.startForeground(this, NOTIFICATION_ID_MONITORING, notification, serviceType)
    }

    private fun registerSensors() {
        if (sensorsRegistered) return
        val accel = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
        if (accel == null) {
            AutoSosDependencies.hostBridge?.onEmergencyError(
                "No accelerometer sensor available on this device."
            )
            stopMonitoringAndSelf()
            return
        }
        val gyro = sensorManager.getDefaultSensor(Sensor.TYPE_GYROSCOPE)
        val rotVec = sensorManager.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR)

        sensorManager.registerListener(this, accel, SensorManager.SENSOR_DELAY_GAME)
        gyro?.let { sensorManager.registerListener(this, it, SensorManager.SENSOR_DELAY_GAME) }
        rotVec?.let { sensorManager.registerListener(this, it, SensorManager.SENSOR_DELAY_GAME) }
        sensorsRegistered = true

        // Bounded wake lock so accelerometer remains active when screen turns off.
        // See README.md for battery optimization exemption and OEM considerations.
        monitorWakeLock?.acquire(MONITOR_WAKE_LOCK_TIMEOUT_MS)
    }

    private fun unregisterSensors() {
        if (!sensorsRegistered) return
        sensorManager.unregisterListener(this)
        sensorsRegistered = false
        releaseWakeLock(monitorWakeLock)
    }

    override fun onSensorChanged(event: SensorEvent) {
        when (event.sensor.type) {
            Sensor.TYPE_GYROSCOPE -> {
                val wx = Math.toDegrees(event.values[0].toDouble())
                val wy = Math.toDegrees(event.values[1].toDouble())
                val wz = Math.toDegrees(event.values[2].toDouble())
                latestGyroDegPerSec = sqrt(wx * wx + wy * wy + wz * wz)
            }
            Sensor.TYPE_ROTATION_VECTOR -> {
                SensorManager.getRotationMatrixFromVector(rotationMatrix, event.values)
                SensorManager.getOrientation(rotationMatrix, orientationAngles)
                latestPitchDeg = Math.toDegrees(orientationAngles[1].toDouble())
                latestRollDeg = Math.toDegrees(orientationAngles[2].toDouble())
            }
            Sensor.TYPE_ACCELEROMETER -> {
                val engine = detector ?: return
                val sample = MotionSample(
                    timestampMs = System.currentTimeMillis(),
                    axG = event.values[0] / FallImpactDetectorEngine.GRAVITY_MS2,
                    ayG = event.values[1] / FallImpactDetectorEngine.GRAVITY_MS2,
                    azG = event.values[2] / FallImpactDetectorEngine.GRAVITY_MS2,
                    gyroMagDegPerSec = latestGyroDegPerSec,
                    pitchDeg = latestPitchDeg,
                    rollDeg = latestRollDeg
                )
                engine.ingestSample(sample)
            }
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

    private suspend fun handleDetection(result: FallDetectionResult) {
        if (activeEventDocId != null || pendingDetection != null || isDispatching) return
        val config = AutoSosDependencies.hostBridge?.loadConfig(applicationContext) ?: currentConfig ?: return
        currentConfig = config
        if (!config.enabled) return

        dispatchWakeLock?.acquire(DISPATCH_WAKE_LOCK_TIMEOUT_MS)

        if (config.immediateCallingMode) {
            activateEmergency(result)
            return
        }

        pendingDetection = result
        val totalSeconds = config.cancellationSeconds.coerceIn(5, 60)
        countdownJob?.cancel()
        countdownJob = serviceScope.launch {
            for (remaining in totalSeconds downTo 1) {
                notificationManager.notify(
                    NOTIFICATION_ID_ALERT,
                    buildCountdownNotification(remaining, config.testMode)
                )
                delay(1_000L)
            }
            val current = pendingDetection
            pendingDetection = null
            if (current != null) {
                activateEmergency(current)
            }
        }
    }

    private fun cancelPendingCountdown() {
        countdownJob?.cancel()
        countdownJob = null
        pendingDetection = null
        notificationManager.cancel(NOTIFICATION_ID_ALERT)
        releaseWakeLock(dispatchWakeLock)
    }

    private suspend fun activateEmergency(detection: FallDetectionResult) {
        if (isDispatching) return
        isDispatching = true
        val bridge = AutoSosDependencies.hostBridge
        if (bridge == null) {
            isDispatching = false
            releaseWakeLock(dispatchWakeLock)
            return
        }

        try {
            val config = bridge.loadConfig(applicationContext)
            currentConfig = config
            val token = bridge.getFirebaseIdToken()
            if (token.isNullOrBlank()) {
                bridge.onEmergencyError("Sign in with Google before using AutoSOS backend calling.")
                notificationManager.notify(
                    NOTIFICATION_ID_ALERT,
                    buildSimpleAlertNotification(
                        "AutoSOS could not reach backend",
                        "Sign-in session missing. Please open Suraksh and sign in."
                    )
                )
                return
            }

            val location = getLastKnownLocation()
            val lat = location?.latitude
            val lng = location?.longitude
            val accuracy = location?.let { if (it.hasAccuracy()) it.accuracy.toInt() else null }
            val addressLabel = if (lat != null && lng != null) {
                String.format(Locale.US, "GPS %.5f, %.5f", lat, lng)
            } else {
                "GPS unavailable"
            }

            val isTest = config.testMode
            val eventDocId = "android-${UUID.randomUUID().toString().take(18)}"
            val codeNum = (1000..9999).random()
            val alertCode = if (isTest) "TEST-$codeNum" else "SOS-$codeNum"
            val user = bridge.loadUserSnapshot(applicationContext)
            val contacts = bridge.loadPrioritizedContacts(applicationContext)

            val response = backendClient.triggerAutoSos(
                config = config,
                firebaseIdToken = token,
                eventDocId = eventDocId,
                alertCode = alertCode,
                detection = detection,
                user = user,
                contacts = contacts,
                latitude = lat,
                longitude = lng,
                accuracyMeters = accuracy,
                addressLabel = addressLabel
            )

            response.onSuccess { data ->
                activeEventDocId = data.eventDocId
                lastLocationPushMs = System.currentTimeMillis()
                startLocationUpdates()
                notificationManager.notify(
                    NOTIFICATION_ID_ALERT,
                    buildActiveSosNotification(data.alertCode, data.providerSummary, isTest)
                )
                bridge.onEmergencyTriggered(
                    data.eventDocId,
                    data.alertCode,
                    data.liveShareToken,
                    data.providerSummary
                )
            }.onFailure { err ->
                val msg = err.message ?: "Failed to contact Suraksh backend."
                bridge.onEmergencyError(msg)
                notificationManager.notify(
                    NOTIFICATION_ID_ALERT,
                    buildSimpleAlertNotification("AutoSOS dispatch failed", msg)
                )
            }
        } finally {
            isDispatching = false
            releaseWakeLock(dispatchWakeLock)
        }
    }

    private fun pushLocationUpdate(eventDocId: String, location: Location) {
        val bridge = AutoSosDependencies.hostBridge ?: return
        serviceScope.launch {
            val config = currentConfig ?: bridge.loadConfig(applicationContext)
            val token = bridge.getFirebaseIdToken() ?: return@launch
            val label = String.format(
                Locale.US,
                "GPS %.5f, %.5f",
                location.latitude,
                location.longitude
            )
            backendClient.pushLocation(
                config = config,
                firebaseIdToken = token,
                eventDocId = eventDocId,
                latitude = location.latitude,
                longitude = location.longitude,
                accuracyMeters = if (location.hasAccuracy()) location.accuracy.toInt() else null,
                addressLabel = label
            )
        }
    }

    private suspend fun resolveActiveEmergency() {
        val eventId = activeEventDocId
        activeEventDocId = null
        stopLocationUpdates()
        cancelPendingCountdown()
        notificationManager.cancel(NOTIFICATION_ID_ALERT)

        if (eventId != null) {
            val bridge = AutoSosDependencies.hostBridge
            val config = currentConfig ?: bridge?.loadConfig(applicationContext)
            val token = bridge?.getFirebaseIdToken()
            if (config != null && !token.isNullOrBlank()) {
                backendClient.resolveEmergency(config, token, eventId)
            }
            bridge?.onEmergencyResolved(eventId)
        }
    }

    @SuppressLint("MissingPermission")
    private suspend fun getLastKnownLocation(): Location? {
        if (!hasLocationPermission()) return null
        return suspendCancellableCoroutine { cont ->
            fusedLocationClient.lastLocation
                .addOnSuccessListener { loc -> if (cont.isActive) cont.resume(loc) }
                .addOnFailureListener { if (cont.isActive) cont.resume(null) }
        }
    }

    @SuppressLint("MissingPermission")
    private fun startLocationUpdates() {
        if (!hasLocationPermission()) return
        val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, LOCATION_INTERVAL_MS)
            .setMinUpdateIntervalMillis(10_000L)
            .build()
        fusedLocationClient.requestLocationUpdates(request, locationCallback, Looper.getMainLooper())
    }

    private fun stopLocationUpdates() {
        fusedLocationClient.removeLocationUpdates(locationCallback)
    }

    private fun stopMonitoringAndSelf() {
        countdownJob?.cancel()
        unregisterSensors()
        stopLocationUpdates()
        notificationManager.cancel(NOTIFICATION_ID_ALERT)
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun releaseWakeLock(lock: PowerManager.WakeLock?) {
        if (lock != null && lock.isHeld) {
            runCatching { lock.release() }
        }
    }

    private fun createNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val monitoring = NotificationChannel(
            CHANNEL_MONITORING,
            "AutoSOS Sensor Monitoring",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Keeps Suraksh fall and impact detection running in the background."
            setShowBadge(false)
        }
        val alerts = NotificationChannel(
            CHANNEL_ALERTS,
            "AutoSOS Emergency Alerts",
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = "Countdown and active alert notifications for AutoSOS."
            enableVibration(true)
        }
        notificationManager.createNotificationChannel(monitoring)
        notificationManager.createNotificationChannel(alerts)
    }

    private fun serviceActionPendingIntent(action: String, requestCode: Int): PendingIntent {
        val intent = Intent(this, AutoSosMonitoringService::class.java).apply {
            this.action = action
        }
        val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        return PendingIntent.getService(this, requestCode, intent, flags)
    }

    private fun buildMonitoringNotification(title: String, text: String): Notification =
        NotificationCompat.Builder(this, CHANNEL_MONITORING)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title)
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .addAction(
                0,
                "Stop",
                serviceActionPendingIntent(ACTION_STOP, 1)
            )
            .build()

    private fun buildCountdownNotification(remainingSeconds: Int, isTest: Boolean): Notification {
        val title = if (isTest) {
            "Test AutoSOS in ${remainingSeconds}s"
        } else {
            "Possible fall or impact · ${remainingSeconds}s"
        }
        val text = if (isTest) {
            "Test mode active — no phone call or SMS will be placed."
        } else {
            "Tap Cancel if you are safe. Otherwise Suraksh will alert your contacts."
        }
        return NotificationCompat.Builder(this, CHANNEL_ALERTS)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle(title)
            .setContentText(text)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setOngoing(true)
            .addAction(
                0,
                "I'm Safe — Cancel",
                serviceActionPendingIntent(ACTION_CANCEL_PENDING, 2)
            )
            .addAction(
                0,
                "Activate Now",
                serviceActionPendingIntent(ACTION_ACTIVATE_NOW, 3)
            )
            .build()
    }

    private fun buildActiveSosNotification(
        alertCode: String,
        summary: String,
        isTest: Boolean
    ): Notification =
        NotificationCompat.Builder(this, CHANNEL_ALERTS)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle(if (isTest) "Test AutoSOS Active ($alertCode)" else "Suraksh SOS Active ($alertCode)")
            .setContentText(summary.ifBlank { "Live location sharing is active." })
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setOngoing(true)
            .addAction(
                0,
                "I'm Safe — End SOS",
                serviceActionPendingIntent(ACTION_RESOLVE_ACTIVE, 4)
            )
            .build()

    private fun buildSimpleAlertNotification(title: String, text: String): Notification =
        NotificationCompat.Builder(this, CHANNEL_ALERTS)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle(title)
            .setContentText(text)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()
}
