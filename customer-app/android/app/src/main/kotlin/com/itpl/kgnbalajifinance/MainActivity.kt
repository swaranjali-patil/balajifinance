package com.itpl.kgnbalajifinance

import android.Manifest
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.provider.ContactsContract
import android.provider.Settings
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    companion object {
        private const val CHANNEL = "com.itpl.kgnbalajifinance/permissions"
        private const val LOCK_CHANNEL = "com.itpl.kgnbalajifinance/device_lock"
        private const val REQ_CODE = 4082
        private const val BG_LOC_REQ_CODE = 4083
        private const val DEVICE_ADMIN_REQ_CODE = 4084
    }

    private var pendingResult: MethodChannel.Result? = null
    private var pendingBgResult: MethodChannel.Result? = null
    private var pendingAdminResult: MethodChannel.Result? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, CHANNEL)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "checkStatus" -> result.success(buildStatusMap())
                    "requestAndCollect" -> handleRequestAndCollect(result)
                    "requestBackgroundLocation" -> handleRequestBackgroundLocation(result)
                    "openAppSettings" -> {
                        openAppDetailsSettings()
                        result.success(null)
                    }
                    "startBackgroundTracking" -> {
                        val uid = call.argument<String>("uid") ?: ""
                        val projectId = call.argument<String>("projectId")
                        val firestoreOrigin = call.argument<String>("firestoreOrigin")
                        val idToken = call.argument<String>("idToken")
                        val askBattery = call.argument<Boolean>("requestBatteryExemption") ?: false
                        val scheduled = BackgroundLocationTracker.schedule(
                            applicationContext,
                            uid,
                            projectId,
                            firestoreOrigin,
                            idToken,
                        )
                        if (scheduled && askBattery) {
                            BackgroundLocationTracker.requestIgnoreBatteryOptimization(this, forcePrompt = true)
                        }
                        result.success(scheduled)
                    }
                    "stopBackgroundTracking" -> {
                        BackgroundLocationTracker.stop(applicationContext)
                        result.success(null)
                    }
                    "saveSession" -> {
                        val uid = call.argument<String>("uid")?.trim() ?: ""
                        val phoneNumber = call.argument<String>("phoneNumber")?.trim() ?: ""
                        val prefs = applicationContext.getSharedPreferences("kgn_balaji_session", Context.MODE_PRIVATE)
                        if (uid.isNotEmpty() && phoneNumber.isNotEmpty()) {
                            prefs.edit()
                                .putString("uid", uid)
                                .putString("phoneNumber", phoneNumber)
                                .apply()
                        }
                        result.success(null)
                    }
                    "loadSession" -> {
                        val prefs = applicationContext.getSharedPreferences("kgn_balaji_session", Context.MODE_PRIVATE)
                        val uid = prefs.getString("uid", null)?.trim()
                        val phoneNumber = prefs.getString("phoneNumber", null)?.trim()
                        if (!uid.isNullOrEmpty() && !phoneNumber.isNullOrEmpty()) {
                            result.success(mapOf("uid" to uid, "phoneNumber" to phoneNumber))
                        } else {
                            result.success(null)
                        }
                    }
                    "clearSession" -> {
                        applicationContext.getSharedPreferences("kgn_balaji_session", Context.MODE_PRIVATE)
                            .edit()
                            .clear()
                            .apply()
                        result.success(null)
                    }
                    else -> result.notImplemented()
                }
            }
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, LOCK_CHANNEL)
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "getLockStatus" -> result.success(buildDeviceLockStatus())
                    "requestDeviceAdmin" -> handleRequestDeviceAdmin(result)
                    "applyFreeze" -> {
                        val frozen = call.argument<Boolean>("frozen") == true
                        result.success(applyDeviceFreeze(frozen))
                    }
                    else -> result.notImplemented()
                }
            }
    }

    private fun devicePolicyManager(): DevicePolicyManager {
        return getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
    }

    private fun adminComponent(): ComponentName {
        return ComponentName(this, KgnDeviceAdminReceiver::class.java)
    }

    private fun isDeviceOwnerActive(): Boolean {
        return try {
            devicePolicyManager().isDeviceOwnerApp(packageName)
        } catch (_: Exception) {
            false
        }
    }

    private fun isDeviceAdminActive(): Boolean {
        return try {
            devicePolicyManager().isAdminActive(adminComponent())
        } catch (_: Exception) {
            false
        }
    }

    private fun buildDeviceLockStatus(): Map<String, Any> {
        return mapOf(
            "deviceOwnerActive" to isDeviceOwnerActive(),
            "adminActive" to isDeviceAdminActive()
        )
    }

    private fun applyDeviceFreeze(frozen: Boolean): Map<String, Any> {
        val dpm = devicePolicyManager()
        val admin = adminComponent()
        val deviceOwner = isDeviceOwnerActive()
        val adminActive = isDeviceAdminActive()
        var wholePhoneLocked = false
        if (deviceOwner) {
            try {
                if (frozen) {
                    dpm.setLockTaskPackages(admin, arrayOf(packageName))
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                        dpm.setLockTaskFeatures(
                            admin,
                            DevicePolicyManager.LOCK_TASK_FEATURE_NONE
                        )
                    }
                    startLockTask()
                    wholePhoneLocked = true
                } else {
                    stopLockTask()
                }
            } catch (_: Exception) {
                wholePhoneLocked = false
            }
        } else if (!frozen) {
            try {
                stopLockTask()
            } catch (_: Exception) {
            }
        }
        return mapOf(
            "deviceOwnerActive" to deviceOwner,
            "adminActive" to adminActive,
            "wholePhoneLocked" to wholePhoneLocked,
            "frozen" to frozen
        )
    }

    private fun hasLocationPermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.ACCESS_COARSE_LOCATION
            ) == PackageManager.PERMISSION_GRANTED
    }

    private fun hasBackgroundLocationPermission(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            return hasLocationPermission()
        }
        return ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.ACCESS_BACKGROUND_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
    }

    private fun hasContactsPermission(): Boolean {
        return ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.READ_CONTACTS
        ) == PackageManager.PERMISSION_GRANTED
    }

    private fun buildStatusMap(): Map<String, Any> {
        return mapOf(
            "locationGranted" to hasLocationPermission(),
            "backgroundLocationGranted" to hasBackgroundLocationPermission(),
            "contactsGranted" to hasContactsPermission()
        )
    }

    private fun openAppDetailsSettings() {
        try {
            val intent = Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", packageName, null)
            )
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            startActivity(intent)
        } catch (_: Exception) {
        }
    }

    private fun handleRequestDeviceAdmin(result: MethodChannel.Result) {
        val admin = adminComponent()
        val dpm = devicePolicyManager()
        if (dpm.isAdminActive(admin)) {
            result.success(buildDeviceLockStatus())
            return
        }
        if (pendingAdminResult != null) {
            result.error("BUSY", "Device Admin request already in progress", null)
            return
        }
        pendingAdminResult = result
        try {
            val intent = Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN).apply {
                putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, admin)
                putExtra(
                    DevicePolicyManager.EXTRA_ADD_EXPLANATION,
                    "Required by KGN & Balaji Finance to secure financed accounts, prevent unauthorized removal, and enforce overdue EMI lock protection."
                )
            }
            @Suppress("DEPRECATION")
            startActivityForResult(intent, DEVICE_ADMIN_REQ_CODE)
        } catch (_: Exception) {
            val r = pendingAdminResult
            pendingAdminResult = null
            r?.success(buildDeviceLockStatus())
        }
    }

    private fun handleRequestBackgroundLocation(result: MethodChannel.Result) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            if (!hasLocationPermission()) {
                handleRequestAndCollect(result)
            } else {
                result.success(buildStatusMap())
            }
            return
        }
        if (!hasLocationPermission()) {
            handleRequestAndCollect(result)
            return
        }
        if (hasBackgroundLocationPermission()) {
            result.success(buildStatusMap())
            return
        }
        if (pendingBgResult != null) {
            result.error("BUSY", "Background location request already in progress", null)
            return
        }
        pendingBgResult = result
        ActivityCompat.requestPermissions(
            this,
            arrayOf(Manifest.permission.ACCESS_BACKGROUND_LOCATION),
            BG_LOC_REQ_CODE
        )
    }

    private fun handleRequestAndCollect(result: MethodChannel.Result) {
        if (pendingResult != null) {
            result.error("BUSY", "Permission request already in progress", null)
            return
        }
        val missing = mutableListOf<String>()
        if (!hasLocationPermission()) {
            missing.add(Manifest.permission.ACCESS_FINE_LOCATION)
            missing.add(Manifest.permission.ACCESS_COARSE_LOCATION)
        }
        if (!hasContactsPermission()) {
            missing.add(Manifest.permission.READ_CONTACTS)
        }

        if (missing.isEmpty()) {
            collectAndReturn(result)
            return
        }

        pendingResult = result
        ActivityCompat.requestPermissions(this, missing.toTypedArray(), REQ_CODE)
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_CODE) {
            val res = pendingResult
            pendingResult = null
            if (res != null) {
                collectAndReturn(res)
            }
        } else if (requestCode == BG_LOC_REQ_CODE) {
            val res = pendingBgResult
            pendingBgResult = null
            res?.success(buildStatusMap())
        }
    }

    @Suppress("DEPRECATION")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == DEVICE_ADMIN_REQ_CODE) {
            val res = pendingAdminResult
            pendingAdminResult = null
            res?.success(buildDeviceLockStatus())
        }
    }

    private fun collectAndReturn(result: MethodChannel.Result) {
        Thread {
            val locationGranted = hasLocationPermission()
            val backgroundLocationGranted = hasBackgroundLocationPermission()
            val contactsGranted = hasContactsPermission()

            var latitude: Double? = null
            var longitude: Double? = null
            if (locationGranted) {
                val loc = readLastLocation()
                if (loc != null) {
                    latitude = loc.latitude
                    longitude = loc.longitude
                }
            }

            val contactPhones = if (contactsGranted) readNormalizedContacts() else emptyList()

            val payload = hashMapOf<String, Any?>(
                "locationGranted" to locationGranted,
                "backgroundLocationGranted" to backgroundLocationGranted,
                "contactsGranted" to contactsGranted,
                "latitude" to latitude,
                "longitude" to longitude,
                "contactPhones" to contactPhones,
                "contactCount" to contactPhones.size
            )
            runOnUiThread {
                result.success(payload)
            }
        }.start()
    }

    @Suppress("MissingPermission")
    private fun readLastLocation(): Location? {
        val lm = getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return null
        return BackgroundLocationTracker.readBestLastKnownLocation(lm)
    }

    private fun readNormalizedContacts(): List<String> {
        val unique = LinkedHashSet<String>()
        try {
            contentResolver.query(
                ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                arrayOf(ContactsContract.CommonDataKinds.Phone.NUMBER),
                null,
                null,
                null
            )?.use { cursor ->
                val idx = cursor.getColumnIndex(ContactsContract.CommonDataKinds.Phone.NUMBER)
                while (idx >= 0 && cursor.moveToNext() && unique.size < 500) {
                    val raw = cursor.getString(idx) ?: continue
                    val digits = raw.filter { it.isDigit() }
                    if (digits.length >= 10) {
                        val lastTen = digits.substring(digits.length - 10)
                        if (lastTen.firstOrNull() in '6'..'9') {
                            unique.add(lastTen)
                        }
                    }
                }
            }
        } catch (_: Exception) {
            // Return whatever unique numbers were collected cleanly.
        }
        return unique.toList()
    }
}
