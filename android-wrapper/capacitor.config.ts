import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.commandcenter.mobile",
  appName: "Command Center",
  webDir: "www",
  // No remote server.url: Capacitor loads the bundled files from the APK.
  server: {
    androidScheme: "https"
  }
};

export default config;
