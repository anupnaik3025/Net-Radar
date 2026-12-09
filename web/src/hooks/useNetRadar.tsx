import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { NetRadarApiError, syncBulkMeasurements } from "../services/apiClient";
import {
  clearAllLocalCache,
  listLocalMeasurements,
  listPendingMeasurements,
  loadUserPreferences,
  saveLocalMeasurement,
  saveUserPreferences,
} from "../storage/offlineDb";
import type {
  LocalMeasurementRecord,
  MeasurementCreatePayload,
  UserPreferences,
} from "../types/netradar";

interface NetRadarContextValue {
  isOnline: boolean;
  preferences: UserPreferences;
  localRecords: LocalMeasurementRecord[];
  pendingCount: number;
  isSyncing: boolean;
  lastSyncSummary: string | null;
  updatePreferences: (next: Partial<UserPreferences>) => Promise<void>;
  enqueueOrSubmitMeasurement: (payload: MeasurementCreatePayload) => Promise<LocalMeasurementRecord>;
  syncNow: () => Promise<void>;
  clearLocalData: () => Promise<void>;
}

const NetRadarContext = createContext<NetRadarContextValue | null>(null);

export function NetRadarProvider({ children }: { children: ReactNode }) {
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [preferences, setPreferences] = useState<UserPreferences>({
    consentLocation: false,
    consentCrowdUpload: false,
    contributionPaused: false,
    preferredOperator: "JIO",
  });
  const [localRecords, setLocalRecords] = useState<LocalMeasurementRecord[]>([]);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncSummary, setLastSyncSummary] = useState<string | null>(null);
  const syncLockRef = useRef(false);

  const reloadLocal = useCallback(async () => {
    const [prefs, records] = await Promise.all([
      loadUserPreferences(),
      listLocalMeasurements(),
    ]);
    setPreferences(prefs);
    setLocalRecords(records);
  }, []);

  const syncNow = useCallback(async () => {
    if (syncLockRef.current) {
      return;
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setLastSyncSummary("Offline: pending measurements remain queued safely in IndexedDB.");
      return;
    }
    const pending = await listPendingMeasurements();
    if (pending.length === 0) {
      return;
    }
    syncLockRef.current = true;
    setIsSyncing(true);
    try {
      const response = await syncBulkMeasurements(pending.map((item) => item.payload));
      const now = new Date().toISOString();
      const mapById = new Map(pending.map((p) => [p.client_measurement_id, p]));
      for (const item of response.results) {
        if (!item.client_measurement_id) continue;
        const orig = mapById.get(item.client_measurement_id);
        if (!orig) continue;
        if (item.status === "accepted" || item.status === "duplicate_ignored") {
          await saveLocalMeasurement({
            ...orig,
            sync_status: "synced",
            error_message: null,
            updated_at: now,
          });
        } else {
          await saveLocalMeasurement({
            ...orig,
            sync_status: "failed_permanent",
            error_message: item.message ?? item.error_code ?? "Rejected by validation",
            updated_at: now,
          });
        }
      }
      setLastSyncSummary(
        `Synced ${response.accepted_count}, deduped ${response.duplicate_count}, rejected ${response.rejected_count}.`
      );
      await reloadLocal();
    } catch (err) {
      const msg =
        err instanceof NetRadarApiError
          ? err.message
          : "Sync deferred: server unreachable; local records preserved.";
      setLastSyncSummary(msg);
    } finally {
      syncLockRef.current = false;
      setIsSyncing(false);
    }
  }, [reloadLocal]);

  useEffect(() => {
    void reloadLocal();
  }, [reloadLocal]);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      void syncNow();
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [syncNow]);

  const updatePreferences = useCallback(
    async (partial: Partial<UserPreferences>) => {
      const updated = { ...preferences, ...partial };
      setPreferences(updated);
      await saveUserPreferences(updated);
    },
    [preferences]
  );

  const enqueueOrSubmitMeasurement = useCallback(
    async (payload: MeasurementCreatePayload): Promise<LocalMeasurementRecord> => {
      const record: LocalMeasurementRecord = {
        client_measurement_id: payload.client_measurement_id,
        payload,
        sync_status: "pending",
        error_message: null,
        updated_at: new Date().toISOString(),
      };
      await saveLocalMeasurement(record);
      await reloadLocal();

      if (isOnline && payload.consent_granted && !preferences.contributionPaused) {
        await syncNow();
      }
      const updated = (await listLocalMeasurements()).find(
        (r) => r.client_measurement_id === payload.client_measurement_id
      );
      return updated ?? record;
    },
    [isOnline, preferences.contributionPaused, reloadLocal, syncNow]
  );

  const clearLocalData = useCallback(async () => {
    await clearAllLocalCache();
    setLastSyncSummary("Cleared local IndexedDB cache and queue.");
    await reloadLocal();
  }, [reloadLocal]);

  const pendingCount = useMemo(
    () => localRecords.filter((r) => r.sync_status === "pending").length,
    [localRecords]
  );

  const value = useMemo<NetRadarContextValue>(
    () => ({
      isOnline,
      preferences,
      localRecords,
      pendingCount,
      isSyncing,
      lastSyncSummary,
      updatePreferences,
      enqueueOrSubmitMeasurement,
      syncNow,
      clearLocalData,
    }),
    [
      isOnline,
      preferences,
      localRecords,
      pendingCount,
      isSyncing,
      lastSyncSummary,
      updatePreferences,
      enqueueOrSubmitMeasurement,
      syncNow,
      clearLocalData,
    ]
  );

  return <NetRadarContext.Provider value={value}>{children}</NetRadarContext.Provider>;
}

export function useNetRadar(): NetRadarContextValue {
  const ctx = useContext(NetRadarContext);
  if (!ctx) {
    throw new Error("useNetRadar must be used inside NetRadarProvider");
  }
  return ctx;
}
