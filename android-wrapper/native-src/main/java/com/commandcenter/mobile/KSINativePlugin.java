package com.commandcenter.mobile;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** First-party KSIC bridge for device, network and app-private key/value storage. */
@CapacitorPlugin(name = "KSINative")
public class KSINativePlugin extends Plugin {
    @PluginMethod
    public void getDeviceInfo(PluginCall call) {
        JSObject result = new JSObject();
        result.put("platform", "android");
        result.put("model", Build.MODEL == null ? "unknown" : Build.MODEL);
        result.put("operatingSystem", "Android");
        result.put("osVersion", Build.VERSION.RELEASE == null ? "unknown" : Build.VERSION.RELEASE);
        result.put("manufacturer", Build.MANUFACTURER == null ? "unknown" : Build.MANUFACTURER);
        result.put("isVirtual", Build.FINGERPRINT != null && Build.FINGERPRINT.toLowerCase().contains("generic"));
        call.resolve(result);
    }

    @PluginMethod
    public void getNetworkStatus(PluginCall call) {
        ConnectivityManager manager = (ConnectivityManager) getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
        Network network = manager == null ? null : manager.getActiveNetwork();
        NetworkCapabilities caps = manager == null || network == null ? null : manager.getNetworkCapabilities(network);
        boolean connected = caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        String type = "none";
        if (connected && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) type = "wifi";
        else if (connected && caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) type = "cellular";
        else if (connected && caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) type = "ethernet";
        else if (connected) type = "unknown";
        JSObject result = new JSObject();
        result.put("connected", connected);
        result.put("connectionType", type);
        call.resolve(result);
    }

    @PluginMethod
    public void setValue(PluginCall call) {
        String key = call.getString("key");
        String value = call.getString("value");
        if (key == null || !key.matches("[a-zA-Z0-9._-]{1,120}") || value == null || value.length() > 150000) {
            call.reject("Invalid KSIC storage key or value.");
            return;
        }
        getContext().getSharedPreferences("ksi.runtime.v1", Context.MODE_PRIVATE)
            .edit().putString("ksi.core." + key, value).apply();
        call.resolve();
    }

    @PluginMethod
    public void getValue(PluginCall call) {
        String key = call.getString("key");
        if (key == null || !key.matches("[a-zA-Z0-9._-]{1,120}")) {
            call.reject("Invalid KSIC storage key.");
            return;
        }
        String value = getContext().getSharedPreferences("ksi.runtime.v1", Context.MODE_PRIVATE)
            .getString("ksi.core." + key, null);
        JSObject result = new JSObject();
        result.put("value", value);
        call.resolve(result);
    }
}
