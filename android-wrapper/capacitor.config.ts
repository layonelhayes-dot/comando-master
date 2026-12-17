import type { CapacitorConfig } from "@capacitor/cli";

// KS-C owns Capacitor packaging; the installed application identity remains KSI.
const config: CapacitorConfig = {
  appId: "com.commandcenter.mobile",
  appName: "KSI",
  webDir: "www",
  // No remote server.url: Capacitor loads the bundled files from the APK.
  server: {
    androidScheme: "https"
  }
};

export default config;
