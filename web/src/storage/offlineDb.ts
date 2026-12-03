import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type {
  AnalyticsHistoryResponse,
  AreaSummary,
  LocalMeasurementRecord,
  UserPreferences,
} from "../types/netradar";

interface NetRadarDbSchema extends DBSchema {
  local_measurements: {
    key: string;
    value: LocalMeasurementRecord;
    indexes: { "by-status": string };
  };
  cached_snapshots: {
    key: string;
    value: {
      key: string;
      updated_at: string;
      data: AreaSummary[] | AnalyticsHistoryResponse;
    };
  };
  preferences: {
    key: string;
    value: UserPreferences;
  };
}

const DB_NAME = "netradar_offline_db";
const DB_VERSION = 1;

const DEFAULT_PREFERENCES: UserPreferences = {
  consentLocation: false,
  consentCrowdUpload: false,
  contributionPaused: false,
  preferredOperator: "JIO",
};

let memoryMeasurements = new Map<string, LocalMeasurementRecord>();
let memorySnapshots = new Map<string, { key: string; updated_at: string; data: unknown }>();
let memoryPrefs: UserPreferences = { ...DEFAULT_PREFERENCES };

async function getDb(): Promise<IDBPDatabase<NetRadarDbSchema> | null> {
  if (typeof indexedDB === "undefined") {
    return null;
  }
  return openDB<NetRadarDbSchema>(DB_NAME, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains("local_measurements")) {
        const store = db.createObjectStore("local_measurements", {
          keyPath: "client_measurement_id",
        });
        store.createIndex("by-status", "sync_status");
      }
      if (!db.objectStoreNames.contains("cached_snapshots")) {
        db.createObjectStore("cached_snapshots", { keyPath: "key" });
      }
      if (!db.objectStoreNames.contains("preferences")) {
        db.createObjectStore("preferences");
      }
    },
  });
}

export async function saveLocalMeasurement(record: LocalMeasurementRecord): Promise<void> {
  const db = await getDb();
  if (!db) {
    memoryMeasurements.set(record.client_measurement_id, record);
    return;
  }
  await db.put("local_measurements", record);
}

export async function listLocalMeasurements(): Promise<LocalMeasurementRecord[]> {
  const db = await getDb();
  const rows = db
    ? await db.getAll("local_measurements")
    : Array.from(memoryMeasurements.values());
  return rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export async function listPendingMeasurements(): Promise<LocalMeasurementRecord[]> {
  const db = await getDb();
  if (!db) {
    return Array.from(memoryMeasurements.values()).filter((r) => r.sync_status === "pending");
  }
  return db.getAllFromIndex("local_measurements", "by-status", "pending");
}

export async function clearAllLocalCache(): Promise<void> {
  memoryMeasurements = new Map();
  memorySnapshots = new Map();
  const db = await getDb();
  if (!db) return;
  await db.clear("local_measurements");
  await db.clear("cached_snapshots");
}

export async function saveCachedAreas(areas: AreaSummary[]): Promise<string> {
  const updated_at = new Date().toISOString();
  const db = await getDb();
  if (!db) {
    memorySnapshots.set("areas", { key: "areas", updated_at, data: areas });
    return updated_at;
  }
  await db.put("cached_snapshots", { key: "areas", updated_at, data: areas });
  return updated_at;
}

export async function loadCachedAreas(): Promise<{
  areas: AreaSummary[];
  updated_at: string | null;
}> {
  const db = await getDb();
  const entry = db ? await db.get("cached_snapshots", "areas") : memorySnapshots.get("areas");
  if (!entry) {
    return { areas: [], updated_at: null };
  }
  return {
    areas: (entry.data as AreaSummary[]) ?? [],
    updated_at: entry.updated_at,
  };
}

export async function saveCachedHistory(history: AnalyticsHistoryResponse): Promise<void> {
  const updated_at = new Date().toISOString();
  const db = await getDb();
  if (!db) {
    memorySnapshots.set("history", { key: "history", updated_at, data: history });
    return;
  }
  await db.put("cached_snapshots", { key: "history", updated_at, data: history });
}

export async function loadCachedHistory(): Promise<AnalyticsHistoryResponse | null> {
  const db = await getDb();
  const entry = db ? await db.get("cached_snapshots", "history") : memorySnapshots.get("history");
  return (entry?.data as AnalyticsHistoryResponse) ?? null;
}

export async function loadUserPreferences(): Promise<UserPreferences> {
  const db = await getDb();
  if (!db) return { ...memoryPrefs };
  const saved = await db.get("preferences", "user");
  return saved ?? { ...DEFAULT_PREFERENCES };
}

export async function saveUserPreferences(prefs: UserPreferences): Promise<void> {
  memoryPrefs = { ...prefs };
  const db = await getDb();
  if (!db) return;
  await db.put("preferences", prefs, "user");
}
