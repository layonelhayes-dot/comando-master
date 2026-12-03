package com.commandcenter.mobile

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/** First-party KSIC Android implementation for device, network and local key/value storage. */
@CapacitorPlugin(name = "KSINative")
class KSINativePlugin : Plugin() {
    @PluginMethod
    fun getDeviceInfo(call: PluginCall) {
        val result = JSObject()
        result.put("platform", "android")
        result.put("model", Build.MODEL ?: "unknown")
        result.put("operatingSystem", "Android")
        result.put("osVersion", Build.VERSION.RELEASE ?: "unknown")
        result.put("manufacturer", Build.MANUFACTURER ?: "unknown")
        result.put("isVirtual", Build.FINGERPRINT?.contains("generic", ignoreCase = true) == true)
        call.resolve(result)
    }

    @PluginMethod
    fun getNetworkStatus(call: PluginCall) {
        val manager = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val capabilities = manager.activeNetwork?.let { manager.getNetworkCapabilities(it) }
        val connected = capabilities?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
        val type = when {
            capabilities?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true -> "wifi"
            capabilities?.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) == true -> "cellular"
            capabilities?.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) == true -> "ethernet"
            connected -> "unknown"
            else -> "none"
        }
        val result = JSObject()
        result.put("connected", connected)
        result.put("connectionType", type)
        call.resolve(result)
    }

    @PluginMethod
    fun setValue(call: PluginCall) {
        val key = call.getString("key")?.trim()
        val value = call.getString("value")
        if (key.isNullOrEmpty() || key.length > 120 || !key.matches(Regex("[a-zA-Z0-9._-]+")) || value == null || value.length > 150_000) {
            call.reject("Invalid KSIC storage key or value.")
            return
        }
        context.getSharedPreferences("ksi.runtime.v1", Context.MODE_PRIVATE).edit().putString("ksi.core.$key", value).apply()
        call.resolve()
    }

    @PluginMethod
    fun getValue(call: PluginCall) {
        val key = call.getString("key")?.trim()
        if (key.isNullOrEmpty() || key.length > 120 || !key.matches(Regex("[a-zA-Z0-9._-]+"))) {
            call.reject("Invalid KSIC storage key.")
            return
        }
        val result = JSObject()
        result.put("value", context.getSharedPreferences("ksi.runtime.v1", Context.MODE_PRIVATE).getString("ksi.core.$key", null))
        call.resolve(result)
    }
}
