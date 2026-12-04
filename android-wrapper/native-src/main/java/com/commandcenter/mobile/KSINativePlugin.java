package com.commandcenter.mobile;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.provider.MediaStore;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;

import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.getcapacitor.PermissionState;
import com.getcapacitor.annotation.CapacitorPlugin;

/** First-party KSIC bridge for device, network and app-private key/value storage. */
@CapacitorPlugin(name = "KSINative", permissions = { @Permission(alias = "camera", strings = { Manifest.permission.CAMERA }), @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) })
public class KSINativePlugin extends Plugin {
    @PluginMethod
    public void checkCameraPermission(PluginCall call) {
        JSObject result = new JSObject();
        result.put("camera", getPermissionState("camera").toString().toLowerCase());
        call.resolve(result);
    }

    @PluginMethod
    public void requestCameraPermission(PluginCall call) {
        if (getPermissionState("camera") == PermissionState.GRANTED) {
            JSObject result = new JSObject();
            result.put("camera", "granted");
            call.resolve(result);
            return;
        }
        requestPermissionForAlias("camera", call, "cameraPermissionCallback");
    }

    @PermissionCallback
    private void cameraPermissionCallback(PluginCall call) {
        JSObject result = new JSObject();
        result.put("camera", getPermissionState("camera").toString().toLowerCase());
        call.resolve(result);
    }

    @PluginMethod
    public void checkNotificationPermission(PluginCall call) {
        JSObject result = new JSObject();
        if (Build.VERSION.SDK_INT < 33) result.put("display", "granted");
        else result.put("display", getPermissionState("notifications").toString().toLowerCase());
        call.resolve(result);
    }

    @PluginMethod
    public void requestNotificationPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED) {
            JSObject result = new JSObject();
            result.put("display", "granted");
            call.resolve(result);
            return;
        }
        requestPermissionForAlias("notifications", call, "notificationPermissionCallback");
    }

    @PermissionCallback
    private void notificationPermissionCallback(PluginCall call) {
        JSObject result = new JSObject();
        result.put("display", getPermissionState("notifications").toString().toLowerCase());
        call.resolve(result);
    }

    @PluginMethod
    public void scheduleNotification(PluginCall call) {
        String title = call.getString("title");
        String body = call.getString("body");
        long at = call.getData().optLong("at", System.currentTimeMillis());
        int notificationId = call.getData().optInt("id", (int) (System.currentTimeMillis() & 0x7fffffff));
        if (title == null || title.trim().isEmpty() || title.length() > 100 || body == null || body.trim().isEmpty() || body.length() > 500) {
            call.reject("Invalid KSIC notification title or body.");
            return;
        }
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            call.reject("Notification permission has not been granted.");
            return;
        }
        try {
            Intent intent = new Intent(getContext(), KSINotificationReceiver.class);
            intent.putExtra("title", title);
            intent.putExtra("body", body);
            intent.putExtra("notificationId", notificationId);
            PendingIntent pending = PendingIntent.getBroadcast(
                getContext(), notificationId, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0)
            );
            AlarmManager alarm = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
            if (alarm == null) throw new IllegalStateException("Alarm service unavailable");
            long triggerAt = Math.max(at, System.currentTimeMillis());
            alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pending);
            JSObject result = new JSObject();
            result.put("id", notificationId);
            call.resolve(result);
        } catch (Exception error) {
            call.reject("KSIC notification scheduling failed.", error);
        }
    }

    @PluginMethod
    public void capturePhoto(PluginCall call) {
        Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        if (intent.resolveActivity(getContext().getPackageManager()) == null) {
            call.reject("No camera application is available on this device.");
            return;
        }
        startActivityForResult(call, intent, "cameraCaptureResult");
    }

    @com.getcapacitor.annotation.ActivityCallback
    private void cameraCaptureResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getExtras() == null) {
            call.reject("Camera capture was cancelled or returned no image.");
            return;
        }
        Object image = result.getData().getExtras().get("data");
        if (!(image instanceof android.graphics.Bitmap)) {
            call.reject("Camera did not return a supported image.");
            return;
        }
        try {
            java.io.ByteArrayOutputStream bytes = new java.io.ByteArrayOutputStream();
            ((android.graphics.Bitmap) image).compress(android.graphics.Bitmap.CompressFormat.JPEG, 88, bytes);
            JSObject response = new JSObject();
            response.put("data", android.util.Base64.encodeToString(bytes.toByteArray(), android.util.Base64.NO_WRAP));
            response.put("format", "jpeg");
            call.resolve(response);
        } catch (Exception error) {
            call.reject("KSIC could not encode the captured photo.", error);
        }
    }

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
        boolean committed = getContext().getSharedPreferences("ksi.runtime.v1", Context.MODE_PRIVATE)
            .edit().putString("ksi.core." + key, value).commit();
        if (!committed) {
            call.reject("KSI storage could not commit the value to device storage.");
            return;
        }
        call.resolve();
    }

    @PluginMethod
    public void writeFile(PluginCall call) {
        String name = call.getString("name");
        String data = call.getString("data");
        if (name == null || name.equals(".") || name.equals("..") || !name.matches("[a-zA-Z0-9._-]{1,100}") || data == null || data.getBytes(java.nio.charset.StandardCharsets.UTF_8).length > 150000) {
            call.reject("Invalid KSIC file name or content.");
            return;
        }
        try {
            java.io.File directory = new java.io.File(getContext().getFilesDir(), "ksi");
            if (!directory.exists() && !directory.mkdirs()) throw new java.io.IOException("Cannot create KSIC directory");
            java.io.File target = new java.io.File(directory, name);
            // Each concurrent write gets its own temporary file; a shared .tmp
            // name could let one write replace or delete another write's data.
            java.io.File temporary = java.io.File.createTempFile("ksi-" + name + ".", ".tmp", directory);
            try {
                try (java.io.FileOutputStream output = new java.io.FileOutputStream(temporary)) {
                    output.write(data.getBytes(java.nio.charset.StandardCharsets.UTF_8));
                    output.getFD().sync();
                }
                android.system.Os.rename(temporary.getAbsolutePath(), target.getAbsolutePath());
            } catch (Exception error) {
                // Keep the previous target intact when the atomic commit fails.
                //noinspection ResultOfMethodCallIgnored
                temporary.delete();
                throw new java.io.IOException("Cannot commit KSIC file", error);
            }
            JSObject result = new JSObject();
            result.put("uri", target.getAbsolutePath());
            call.resolve(result);
        } catch (Exception error) {
            call.reject("KSIC file write failed.", error);
        }
    }

    @PluginMethod
    public void readFile(PluginCall call) {
        String name = call.getString("name");
        if (name == null || name.equals(".") || name.equals("..") || !name.matches("[a-zA-Z0-9._-]{1,100}")) {
            call.reject("Invalid KSIC file name.");
            return;
        }
        try {
            java.io.File target = new java.io.File(new java.io.File(getContext().getFilesDir(), "ksi"), name);
            if (!target.isFile() || target.length() > 150000) {
                call.reject("KSIC file not found or exceeds size limit.");
                return;
            }
            byte[] bytes = java.nio.file.Files.readAllBytes(target.toPath());
            JSObject result = new JSObject();
            result.put("data", new String(bytes, java.nio.charset.StandardCharsets.UTF_8));
            call.resolve(result);
        } catch (Exception error) {
            call.reject("KSIC file read failed.", error);
        }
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
