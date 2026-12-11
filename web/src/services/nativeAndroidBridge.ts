import { Capacitor, registerPlugin } from "@capacitor/core";
import type { NetworkType, Operator } from "../types/netradar";

export interface AndroidCellularSnapshot {
  carrierName: string | null;
  mappedOperator: Operator;
  networkType: NetworkType;
  signalDbm: number | null;
  isWifiConnected: boolean;
  permissionGranted: boolean;
}

interface NetRadarTelephonyPluginInterface {
  getLiveSignal(): Promise<AndroidCellularSnapshot>;
}

const NetRadarTelephony = registerPlugin<NetRadarTelephonyPluginInterface>("NetRadarTelephony");

const ANDROID_API_STORAGE_KEY = "netradar_android_api_base";
const DEFAULT_EMULATOR_API = "http://10.0.2.2:8000/api/v1";

export function isAndroidNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
  } catch {
    return false;
  }
}

export function normalizeBackendApiUrl(raw: string): string {
  const cleaned = raw.trim().replace(/\/+$/, "");
  if (!cleaned) return DEFAULT_EMULATOR_API;
  if (cleaned.endsWith("/api/v1")) return cleaned;
  return `${cleaned}/api/v1`;
}

export function getAndroidBackendApiUrl(): string {
  try {
    const saved = localStorage.getItem(ANDROID_API_STORAGE_KEY);
    if (saved && saved.trim()) {
      return normalizeBackendApiUrl(saved);
    }
  } catch {
    // Ignore storage error
  }
  const envUrl = import.meta.env.VITE_API_BASE_URL?.trim();
  if (envUrl && envUrl.startsWith("http")) {
    return envUrl.replace(/\/+$/, "");
  }
  return DEFAULT_EMULATOR_API;
}

export function setAndroidBackendApiUrl(url: string): string {
  const normalized = normalizeBackendApiUrl(url);
  try {
    localStorage.setItem(ANDROID_API_STORAGE_KEY, normalized);
  } catch {
    // Ignore storage error
  }
  return normalized;
}

export async function readLiveAndroidCellularTelemetry(): Promise<AndroidCellularSnapshot | null> {
  if (!isAndroidNativeApp()) return null;
  try {
    const snap = await NetRadarTelephony.getLiveSignal();
    return snap;
  } catch {
    return null;
  }
}
