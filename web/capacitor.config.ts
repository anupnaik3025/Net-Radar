import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.netradar.app",
  appName: "NetRadar",
  webDir: "dist",
  backgroundColor: "#0f172a",
  server: {
    androidScheme: "https",
  },
  android: {
    path: "../android",
    allowMixedContent: true,
    webContentsDebuggingEnabled: true,
  },
  plugins: {
    StatusBar: {
      overlaysWebView: false,
      style: "LIGHT",
      backgroundColor: "#ffffff",
    },
  },
};

export default config;
