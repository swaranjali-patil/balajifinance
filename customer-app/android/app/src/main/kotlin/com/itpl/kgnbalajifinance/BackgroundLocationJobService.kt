package com.itpl.kgnbalajifinance

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.Settings
import androidx.core.content.ContextCompat
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.ProtocolException
import java.net.URL
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

object BackgroundLocationTracker {
    const val PREFS_NAME = "kgn_balaji_bg_gps"
    const val KEY_ACTIVE = "active"
    const val KEY_UID = "uid"
    const val KEY_PROJECT_ID = "project_id"
    const val KEY_ORIGIN = "firestore_origin"
    const val KEY_TOKEN = "id_token"
    private const val KEY_BATTERY_PROMPTED = "battery_prompted"

    const val DEFAULT_PROJECT_ID = "balaji-finance-fbf9a"
    const val DEFAULT_ORIGIN = "https://firestore.googleapis.com"
    const val JOB_ID = 4109
    private const val PERIODIC_INTERVAL_MS = 15L * 60L * 1000L

    fun schedule(
        context: Context,
        uid: String,
        projectId: String?,
        firestoreOrigin: String?,
        idToken: String? = null,
    ): Boolean {
        val cleanUid = uid.trim()
        if (cleanUid.isEmpty()) return false

        val resolvedProject = projectId?.trim()?.takeIf { it.isNotEmpty() } ?: DEFAULT_PROJECT_ID
        val resolvedOrigin = (firestoreOrigin?.trim()?.takeIf { it.isNotEmpty() } ?: DEFAULT_ORIGIN)
            .trimEnd('/')
        val resolvedToken = idToken?.trim()?.takeIf { it.isNotEmpty() }

        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val sameConfig = prefs.getBoolean(KEY_ACTIVE, false) &&
            prefs.getString(KEY_UID, null) == cleanUid &&
            prefs.getString(KEY_PROJECT_ID, null) == resolvedProject &&
            prefs.getString(KEY_ORIGIN, null) == resolvedOrigin

        prefs.edit()
            .putBoolean(KEY_ACTIVE, true)
            .putString(KEY_UID, cleanUid)
            .putString(KEY_PROJECT_ID, resolvedProject)
            .putString(KEY_ORIGIN, resolvedOrigin)
            .apply {
                if (resolvedToken != null) {
                    putString(KEY_TOKEN, resolvedToken)
                } else {
                    remove(KEY_TOKEN)
                }
            }
            .apply()

        val scheduler = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as? JobScheduler
            ?: return false

        if (sameConfig && scheduler.getPendingJob(JOB_ID) != null) {
            return true
        }

        scheduler.cancel(JOB_ID)
        val builder = JobInfo.Builder(
            JOB_ID,
            ComponentName(context, BackgroundLocationJobService::class.java),
        )
            .setPeriodic(PERIODIC_INTERVAL_MS)
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
        try {
            builder.setPersisted(true)
        } catch (_: Exception) {
            // Persisted jobs require RECEIVE_BOOT_COMPLETED; ignore if OS disallows.
        }
        return scheduler.schedule(builder.build()) == JobScheduler.RESULT_SUCCESS
    }

    fun stop(context: Context) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putBoolean(KEY_ACTIVE, false)
            .remove(KEY_UID)
            .remove(KEY_TOKEN)
            .apply()
        val scheduler = context.getSystemService(Context.JOB_SCHEDULER_SERVICE) as? JobScheduler
        scheduler?.cancel(JOB_ID)
    }

    @Suppress("MissingPermission")
    fun readBestLastKnownLocation(lm: LocationManager): Location? {
        return try {
            var best: Location? = null
            for (provider in lm.getProviders(true)) {
                val candidate = lm.getLastKnownLocation(provider) ?: continue
                if (best == null) {
                    best = candidate
                    continue
                }
                val ageDiffMs = candidate.time - best.time
                if (ageDiffMs > 120_000L ||
                    (kotlin.math.abs(ageDiffMs) <= 120_000L && candidate.accuracy < best.accuracy)
                ) {
                    best = candidate
                }
            }
            best
        } catch (_: Exception) {
            null
        }
    }

    @SuppressLint("BatteryLife")
    fun requestIgnoreBatteryOptimization(activity: Activity, forcePrompt: Boolean = false) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return
        try {
            val pm = activity.getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
            if (pm.isIgnoringBatteryOptimizations(activity.packageName)) return
            val prefs = activity.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            if (!forcePrompt && prefs.getBoolean(KEY_BATTERY_PROMPTED, false)) return
            prefs.edit().putBoolean(KEY_BATTERY_PROMPTED, true).apply()
            val intent = Intent(
                Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                Uri.parse("package:${activity.packageName}"),
            )
            activity.startActivity(intent)
        } catch (_: Exception) {
            // OEM settings may block battery whitelist prompt; fail softly.
        }
    }
}

class BackgroundLocationJobService : JobService() {
    private val stoppedFlags = ConcurrentHashMap<Int, AtomicBoolean>()
    private val activeSignals = ConcurrentHashMap<Int, CancellationSignal>()
    private val locationExecutor = Executors.newSingleThreadExecutor()

    override fun onStartJob(params: JobParameters): Boolean {
        val prefs = getSharedPreferences(BackgroundLocationTracker.PREFS_NAME, Context.MODE_PRIVATE)
        val active = prefs.getBoolean(BackgroundLocationTracker.KEY_ACTIVE, false)
        val uid = prefs.getString(BackgroundLocationTracker.KEY_UID, null)?.trim()
        if (!active || uid.isNullOrEmpty()) {
            return false
        }

        val projectId = prefs.getString(
            BackgroundLocationTracker.KEY_PROJECT_ID,
            BackgroundLocationTracker.DEFAULT_PROJECT_ID,
        ) ?: BackgroundLocationTracker.DEFAULT_PROJECT_ID
        val origin = prefs.getString(
            BackgroundLocationTracker.KEY_ORIGIN,
            BackgroundLocationTracker.DEFAULT_ORIGIN,
        ) ?: BackgroundLocationTracker.DEFAULT_ORIGIN
        val idToken = prefs.getString(BackgroundLocationTracker.KEY_TOKEN, null)

        val stopFlag = AtomicBoolean(false)
        stoppedFlags[params.jobId] = stopFlag

        val fineGranted = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.ACCESS_FINE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED
        val coarseGranted = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.ACCESS_COARSE_LOCATION,
        ) == PackageManager.PERMISSION_GRANTED
        val locationGranted = fineGranted || coarseGranted
        val bgGranted = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.ACCESS_BACKGROUND_LOCATION,
            ) == PackageManager.PERMISSION_GRANTED
        } else {
            locationGranted
        }

        resolveCurrentOrLastLocation(params.jobId, locationGranted && bgGranted) { location ->
            if (stopFlag.get()) return@resolveCurrentOrLastLocation
            Thread {
                val ok = if (stopFlag.get()) {
                    true
                } else {
                    patchTelemetryRest(
                        origin = origin,
                        projectId = projectId,
                        uid = uid,
                        location = location,
                        locationGranted = locationGranted,
                        backgroundGranted = bgGranted,
                        idToken = idToken,
                    )
                }
                stoppedFlags.remove(params.jobId)
                if (!stopFlag.get()) {
                    jobFinished(params, !ok)
                }
            }.start()
        }

        return true
    }

    override fun onStopJob(params: JobParameters): Boolean {
        stoppedFlags[params.jobId]?.set(true)
        stoppedFlags.remove(params.jobId)
        activeSignals.remove(params.jobId)?.cancel()
        return true
    }

    override fun onDestroy() {
        activeSignals.values.forEach { it.cancel() }
        activeSignals.clear()
        locationExecutor.shutdownNow()
        super.onDestroy()
    }

    @Suppress("MissingPermission")
    private fun resolveCurrentOrLastLocation(
        jobId: Int,
        backgroundLocationAllowed: Boolean,
        callback: (Location?) -> Unit,
    ) {
        if (!backgroundLocationAllowed) {
            callback(null)
            return
        }
        val lm = getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        if (lm == null) {
            callback(null)
            return
        }

        val lastKnown = BackgroundLocationTracker.readBestLastKnownLocation(lm)
        val freshEnough = lastKnown != null &&
            (System.currentTimeMillis() - lastKnown.time) <= 120_000L

        if (freshEnough || Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            callback(lastKnown)
            return
        }

        val providers = buildList {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
                isProviderSafe(lm, LocationManager.FUSED_PROVIDER)
            ) {
                add(LocationManager.FUSED_PROVIDER)
            }
            if (isProviderSafe(lm, LocationManager.NETWORK_PROVIDER)) {
                add(LocationManager.NETWORK_PROVIDER)
            }
            if (isProviderSafe(lm, LocationManager.GPS_PROVIDER)) {
                add(LocationManager.GPS_PROVIDER)
            }
        }

        if (providers.isEmpty()) {
            callback(lastKnown)
            return
        }

        val completed = AtomicBoolean(false)
        val cancellationSignal = CancellationSignal()
        activeSignals[jobId] = cancellationSignal
        val handler = Handler(Looper.getMainLooper())
        val timeoutRunnable = Runnable {
            if (completed.compareAndSet(false, true)) {
                cancellationSignal.cancel()
                activeSignals.remove(jobId)
                callback(lastKnown)
            }
        }
        handler.postDelayed(timeoutRunnable, 8_000L)

        fun tryProvider(index: Int) {
            if (completed.get() || cancellationSignal.isCanceled) return
            if (index >= providers.size) {
                handler.removeCallbacks(timeoutRunnable)
                activeSignals.remove(jobId)
                if (completed.compareAndSet(false, true)) {
                    callback(lastKnown)
                }
                return
            }
            try {
                lm.getCurrentLocation(
                    providers[index],
                    cancellationSignal,
                    locationExecutor,
                ) { fresh ->
                    if (fresh != null) {
                        handler.removeCallbacks(timeoutRunnable)
                        activeSignals.remove(jobId)
                        if (completed.compareAndSet(false, true)) {
                            callback(fresh)
                        }
                    } else {
                        tryProvider(index + 1)
                    }
                }
            } catch (_: Exception) {
                tryProvider(index + 1)
            }
        }

        tryProvider(0)
    }

    private fun isProviderSafe(lm: LocationManager, provider: String): Boolean {
        return try {
            lm.isProviderEnabled(provider)
        } catch (_: Exception) {
            false
        }
    }

    private fun patchTelemetryRest(
        origin: String,
        projectId: String,
        uid: String,
        location: Location?,
        locationGranted: Boolean,
        backgroundGranted: Boolean,
        idToken: String?,
    ): Boolean {
        var conn: HttpURLConnection? = null
        return try {
            val encodedProject = encodeSegment(projectId)
            val encodedUid = encodeSegment(uid)
            val fieldsToUpdate = mutableListOf(
                "locationConsent",
                "backgroundLocationGranted",
                "backgroundPingAt",
                "lastActiveAt",
            )
            if (location != null) {
                fieldsToUpdate.add("latitude")
                fieldsToUpdate.add("longitude")
                fieldsToUpdate.add("locationUpdatedAt")
            }
            val updateMask = fieldsToUpdate.joinToString("&") {
                "updateMask.fieldPaths=${URLEncoder.encode(it, "UTF-8")}"
            }
            val endpoint =
                "${origin.trimEnd('/')}/v1/projects/$encodedProject/databases/(default)/documents/customers/$encodedUid/telemetry/app?$updateMask"

            val nowIso = formatIsoUtc(System.currentTimeMillis())
            val fieldsJson = JSONObject().apply {
                put("locationConsent", JSONObject().put("booleanValue", locationGranted))
                put("backgroundLocationGranted", JSONObject().put("booleanValue", backgroundGranted))
                put("backgroundPingAt", JSONObject().put("timestampValue", nowIso))
                put("lastActiveAt", JSONObject().put("timestampValue", nowIso))
                if (location != null) {
                    put("latitude", JSONObject().put("doubleValue", location.latitude))
                    put("longitude", JSONObject().put("doubleValue", location.longitude))
                    put("locationUpdatedAt", JSONObject().put("timestampValue", nowIso))
                }
            }
            val payload = JSONObject().put("fields", fieldsJson).toString()

            conn = (URL(endpoint).openConnection() as HttpURLConnection).apply {
                connectTimeout = 15_000
                readTimeout = 15_000
                doOutput = true
                useCaches = false
                try {
                    requestMethod = "PATCH"
                } catch (_: ProtocolException) {
                    requestMethod = "POST"
                    setRequestProperty("X-HTTP-Method-Override", "PATCH")
                }
                setRequestProperty("Content-Type", "application/json; charset=utf-8")
                if (!idToken.isNullOrEmpty()) {
                    setRequestProperty("Authorization", "Bearer $idToken")
                }
            }
            OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { writer ->
                writer.write(payload)
            }
            val code = conn.responseCode
            code in 200..299
        } catch (_: Exception) {
            false
        } finally {
            conn?.disconnect()
        }
    }

    private fun encodeSegment(value: String): String {
        return URLEncoder.encode(value, "UTF-8").replace("+", "%20")
    }

    private fun formatIsoUtc(epochMs: Long): String {
        val sdf = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        sdf.timeZone = TimeZone.getTimeZone("UTC")
        return sdf.format(Date(epochMs))
    }
}
