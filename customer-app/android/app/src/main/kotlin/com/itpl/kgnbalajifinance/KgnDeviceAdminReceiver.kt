package com.itpl.kgnbalajifinance

import android.app.admin.DeviceAdminReceiver
import android.content.Context
import android.content.Intent

class KgnDeviceAdminReceiver : DeviceAdminReceiver() {
    override fun onEnabled(context: Context, intent: Intent) {
        super.onEnabled(context, intent)
    }

    override fun onDisableRequested(context: Context, intent: Intent): CharSequence {
        return "Disabling Device Admin violates your KGN & Balaji Finance loan security shield."
    }

    override fun onDisabled(context: Context, intent: Intent) {
        super.onDisabled(context, intent)
    }
}
