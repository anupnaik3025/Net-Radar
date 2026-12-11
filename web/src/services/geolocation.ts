import { Geolocation } from "@capacitor/geolocation";
import { isAndroidNativeApp } from "./nativeAndroidBridge";

export interface GeoFix {
  lat: number;
  lon: number;
  accuracyM: number;
}

/**
 * Request device GPS location natively via Capacitor on Android or safely
 * via browser geolocation with a bounded UI watchdog on web.
 */
export async function requestSafeCurrentPosition(timeoutMs = 4500): Promise<GeoFix> {
  if (isAndroidNativeApp()) {
    const perms = await Geolocation.checkPermissions();
    if (perms.location !== "granted" && perms.coarseLocation !== "granted") {
      await Geolocation.requestPermissions();
    }
    const pos = await Geolocation.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: timeoutMs,
      maximumAge: 30_000,
    });
    return {
      lat: pos.coords.latitude,
      lon: pos.coords.longitude,
      accuracyM: Math.round(pos.coords.accuracy),
    };
  }

  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("Geolocation is not supported in this browser."));
      return;
    }

    let settled = false;
    const guardTimer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(
        new Error(
          "Location request timed out or is awaiting browser permission. Allow location access or search any area manually."
        )
      );
    }, timeoutMs);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(guardTimer);
        resolve({
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
          accuracyM: Math.round(pos.coords.accuracy),
        });
      },
      (err) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(guardTimer);
        reject(new Error(err.message || "Location access denied."));
      },
      {
        enableHighAccuracy: false,
        maximumAge: 60_000,
        timeout: timeoutMs,
      }
    );
  });
}
