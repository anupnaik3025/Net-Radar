export interface GeoFix {
  lat: number;
  lon: number;
  accuracyM: number;
}

/**
 * Request browser geolocation with a bounded UI watchdog so pending
 * permission prompts never leave buttons stuck in a loading state.
 */
export function requestSafeCurrentPosition(timeoutMs = 4500): Promise<GeoFix> {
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
