import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.commandcenter.mobile",
  appName: "Command Center",
  webDir: "www",
  server: {
    url: "https://oi-kind-greeting-garden.lovable.app",
    cleartext: false,
    androidScheme: "https"
  }
};

export default config;
