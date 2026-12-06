package com.commandcenter.mobile;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.webkit.WebView;

import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.FileInputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;

/**
 * First-party KSI host transport.
 *
 * Only the bundled KSI origin and main frame can call this bridge. The method
 * allowlist is intentionally small; new native capabilities must be added
 * explicitly with validation and tests.
 */
public final class KSIWebMessageHost implements WebViewCompat.WebMessageListener {
    private static final String OBJECT_NAME = "KSIHost";
    private static final String ALLOWED_ORIGIN = "https://localhost";
    private static final int MAX_MESSAGE_CHARS = 200_000;
    private final Context context;

    private KSIWebMessageHost(Context context) {
        this.context = context.getApplicationContext();
    }

    public static boolean install(WebView webView, Context context) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return false;
        WebViewCompat.addWebMessageListener(
            webView,
            OBJECT_NAME,
            java.util.Collections.singleton(ALLOWED_ORIGIN),
            new KSIWebMessageHost(context)
        );
        return true;
    }

    @Override
    public void onPostMessage(WebView view, WebMessageCompat message,
            android.net.Uri sourceOrigin, boolean isMainFrame,
            androidx.webkit.JavaScriptReplyProxy replyProxy) {
        String raw = message.getData();
        if (!isMainFrame || sourceOrigin == null || !ALLOWED_ORIGIN.equals(sourceOrigin.toString())
                || raw == null || raw.length() > MAX_MESSAGE_CHARS) {
            return;
        }

        JSONObject request;
        String id = null;
        try {
            request = new JSONObject(raw);
            id = request.optString("id", "");
            if (!id.matches("[A-Za-z0-9_-]{1,100}")) throw new IllegalArgumentException("Invalid KSI request ID.");
            String method = request.optString("method", "");
            JSONObject args = request.optJSONObject("args");
            if (args == null) args = new JSONObject();
            JSONObject result = dispatch(method, args);
            JSONObject response = new JSONObject();
            response.put("id", id);
            response.put("ok", true);
            response.put("result", result);
            replyProxy.postMessage(response.toString());
        } catch (Exception error) {
            try {
                JSONObject response = new JSONObject();
                response.put("id", id == null ? "" : id);
                response.put("ok", false);
                response.put("error", error.getMessage() == null ? "KSI host request failed." : error.getMessage());
                replyProxy.postMessage(response.toString());
            } catch (Exception ignored) {
                // The WebView may have navigated away while the request was handled.
            }
        }
    }

    private JSONObject dispatch(String method, JSONObject args) throws Exception {
        switch (method) {
            case "device.info":
                return deviceInfo();
            case "network.status":
                return networkStatus();
            case "storage.get":
                return storageGet(args);
            case "storage.set":
                return storageSet(args);
            case "file.read":
                return fileRead(args);
            case "file.write":
                return fileWrite(args);
            default:
                throw new IllegalArgumentException("KSI host method is not available: " + method);
        }
    }

    private JSONObject deviceInfo() throws Exception {
        JSONObject result = new JSONObject();
        result.put("platform", "android");
        result.put("model", Build.MODEL == null ? "unknown" : Build.MODEL);
        result.put("operatingSystem", "Android");
        result.put("osVersion", Build.VERSION.RELEASE == null ? "unknown" : Build.VERSION.RELEASE);
        result.put("manufacturer", Build.MANUFACTURER == null ? "unknown" : Build.MANUFACTURER);
        result.put("isVirtual", Build.FINGERPRINT != null && Build.FINGERPRINT.toLowerCase().contains("generic"));
        return result;
    }

    private JSONObject networkStatus() throws Exception {
        ConnectivityManager manager = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
        Network network = manager == null ? null : manager.getActiveNetwork();
        NetworkCapabilities caps = manager == null || network == null ? null : manager.getNetworkCapabilities(network);
        boolean connected = caps != null && caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET);
        String type = "none";
        if (connected && caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) type = "wifi";
        else if (connected && caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) type = "cellular";
        else if (connected && caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) type = "ethernet";
        else if (connected) type = "unknown";
        JSONObject result = new JSONObject();
        result.put("connected", connected);
        result.put("connectionType", type);
        return result;
    }

    private JSONObject storageGet(JSONObject args) throws Exception {
        String key = args.optString("key", "");
        validateKey(key);
        String value = context.getSharedPreferences("ksi.runtime.v1", Context.MODE_PRIVATE)
            .getString("ksi.core." + key, null);
        JSONObject result = new JSONObject();
        result.put("value", value == null ? JSONObject.NULL : value);
        return result;
    }

    private JSONObject storageSet(JSONObject args) throws Exception {
        String key = args.optString("key", "");
        String value = args.optString("value", null);
        validateKey(key);
        if (value == null || value.length() > 150_000) throw new IllegalArgumentException("Invalid KSI storage value.");
        boolean committed = context.getSharedPreferences("ksi.runtime.v1", Context.MODE_PRIVATE)
            .edit().putString("ksi.core." + key, value).commit();
        if (!committed) throw new IllegalStateException("KSI storage could not commit the value to device storage.");
        return new JSONObject().put("saved", true);
    }

    private JSONObject fileRead(JSONObject args) throws Exception {
        String name = args.optString("name", "");
        validateFileName(name);
        File target = new File(new File(context.getFilesDir(), "ksi"), name);
        if (!target.isFile() || target.length() > 150_000) throw new IllegalArgumentException("KSI file not found or exceeds size limit.");
        ByteArrayOutputStream buffer = new ByteArrayOutputStream();
        try (FileInputStream input = new FileInputStream(target)) {
            byte[] chunk = new byte[8192];
            int count;
            while ((count = input.read(chunk)) != -1) buffer.write(chunk, 0, count);
        }
        JSONObject result = new JSONObject();
        result.put("data", new String(buffer.toByteArray(), StandardCharsets.UTF_8));
        return result;
    }

    private JSONObject fileWrite(JSONObject args) throws Exception {
        String name = args.optString("name", "");
        String data = args.optString("data", null);
        validateFileName(name);
        if (data == null || data.getBytes(StandardCharsets.UTF_8).length > 150_000) throw new IllegalArgumentException("Invalid KSI file content.");
        File directory = new File(context.getFilesDir(), "ksi");
        if (!directory.exists() && !directory.mkdirs()) throw new IllegalStateException("Cannot create KSI data directory.");
        File target = new File(directory, name);
        File temporary = File.createTempFile(name + ".", ".tmp", directory);
        try {
            try (FileOutputStream output = new FileOutputStream(temporary)) {
                output.write(data.getBytes(StandardCharsets.UTF_8));
                output.getFD().sync();
            }
            // Same-directory rename atomically replaces the old file; unique
            // temporary names prevent concurrent writes from clobbering each other.
            android.system.Os.rename(temporary.getAbsolutePath(), target.getAbsolutePath());
        } catch (Exception error) {
            // Keep the previous target intact when the atomic commit fails.
            //noinspection ResultOfMethodCallIgnored
            temporary.delete();
            throw new IllegalStateException("Cannot commit KSI file.", error);
        }
        return new JSONObject().put("uri", target.getAbsolutePath());
    }

    private static void validateKey(String key) {
        if (key == null || !key.matches("[a-zA-Z0-9._-]{1,120}")) throw new IllegalArgumentException("Invalid KSI storage key.");
    }

    private static void validateFileName(String name) {
        if (name == null || name.equals(".") || name.equals("..") || !name.matches("[a-zA-Z0-9._-]{1,100}")) throw new IllegalArgumentException("Invalid KSI file name.");
    }
}
