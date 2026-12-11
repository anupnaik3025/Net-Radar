import { getApiBaseUrl } from "./apiClient";

export type SpeedTestPhase =
  | "idle"
  | "ping"
  | "download"
  | "upload"
  | "completed"
  | "failed";

export interface SpeedTestProgress {
  phase: SpeedTestPhase;
  percent: number;
  pingMs: number | null;
  jitterMs: number | null;
  downloadMbps: number | null;
  uploadMbps: number | null;
  durationMs: number;
  errorMessage: string | null;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2;
  }
  return sorted[mid];
}

function computeJitter(samples: number[]): number | null {
  if (samples.length < 2) return null;
  let diffs = 0;
  for (let i = 1; i < samples.length; i += 1) {
    diffs += Math.abs(samples[i] - samples[i - 1]);
  }
  return Number((diffs / (samples.length - 1)).toFixed(2));
}

export async function runAuthorizedSpeedTest(
  onProgress: (progress: SpeedTestProgress) => void,
  signal?: AbortSignal
): Promise<{
  status: "completed" | "failed" | "incomplete";
  downloadMbps: number | null;
  uploadMbps: number | null;
  pingMs: number | null;
  jitterMs: number | null;
  durationMs: number;
  serverEndpoint: string;
  failureReason: string | null;
}> {
  const baseUrl = getApiBaseUrl();
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return {
      status: "failed",
      downloadMbps: null,
      uploadMbps: null,
      pingMs: null,
      jitterMs: null,
      durationMs: 0,
      serverEndpoint: `${baseUrl}/speedtest`,
      failureReason: "Internet connectivity is required to run an active speed test.",
    };
  }

  const startedAt = performance.now();
  let pingMs: number | null = null;
  let jitterMs: number | null = null;
  let downloadMbps: number | null = null;
  let uploadMbps: number | null = null;

  try {
    // 1. Latency & jitter probes (5 sequential RTT checks)
    const rtts: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const t0 = performance.now();
      const resp = await fetch(`${baseUrl}/speedtest/ping?seq=${i}&t=${Date.now()}`, {
        cache: "no-store",
        signal,
      });
      if (!resp.ok) throw new Error(`Ping probe returned HTTP ${resp.status}`);
      await resp.json();
      rtts.push(performance.now() - t0);
      pingMs = Number(median(rtts).toFixed(2));
      jitterMs = computeJitter(rtts);
      onProgress({
        phase: "ping",
        percent: Math.round(((i + 1) / 5) * 25),
        pingMs,
        jitterMs,
        downloadMbps: null,
        uploadMbps: null,
        durationMs: Math.round(performance.now() - startedAt),
        errorMessage: null,
      });
    }

    // 2. Download throughput (stream 2 MB from authorized backend)
    const dlBytesTarget = 2 * 1024 * 1024;
    const dlStart = performance.now();
    const dlResp = await fetch(
      `${baseUrl}/speedtest/download?size_bytes=${dlBytesTarget}&t=${Date.now()}`,
      { cache: "no-store", signal }
    );
    if (!dlResp.ok) throw new Error(`Download probe returned HTTP ${dlResp.status}`);

    let downloadedBytes = 0;
    if (dlResp.body) {
      const reader = dlResp.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) downloadedBytes += value.byteLength;
        const elapsedSec = Math.max(0.001, (performance.now() - dlStart) / 1000);
        const currentMbps = Number(((downloadedBytes * 8) / elapsedSec / 1_000_000).toFixed(3));
        onProgress({
          phase: "download",
          percent: 25 + Math.min(40, Math.round((downloadedBytes / dlBytesTarget) * 40)),
          pingMs,
          jitterMs,
          downloadMbps: currentMbps,
          uploadMbps: null,
          durationMs: Math.round(performance.now() - startedAt),
          errorMessage: null,
        });
      }
    } else {
      const buf = await dlResp.arrayBuffer();
      downloadedBytes = buf.byteLength;
    }

    const dlSeconds = Math.max(0.001, (performance.now() - dlStart) / 1000);
    downloadMbps = Number(((downloadedBytes * 8) / dlSeconds / 1_000_000).toFixed(3));

    // 3. Upload throughput (send 1 MB incompressible random buffer)
    const ulSize = 1024 * 1024;
    const payload = new Uint8Array(ulSize);
    for (let i = 0; i < payload.length; i += 65_536) {
      const slice = payload.subarray(i, Math.min(i + 65_536, payload.length));
      crypto.getRandomValues(slice);
    }

    onProgress({
      phase: "upload",
      percent: 75,
      pingMs,
      jitterMs,
      downloadMbps,
      uploadMbps: null,
      durationMs: Math.round(performance.now() - startedAt),
      errorMessage: null,
    });

    const ulStart = performance.now();
    const ulResp = await fetch(`${baseUrl}/speedtest/upload`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: payload,
      signal,
    });
    if (!ulResp.ok) throw new Error(`Upload probe returned HTTP ${ulResp.status}`);
    await ulResp.json();
    const ulSeconds = Math.max(0.001, (performance.now() - ulStart) / 1000);
    uploadMbps = Number(((ulSize * 8) / ulSeconds / 1_000_000).toFixed(3));

    const totalMs = Math.round(performance.now() - startedAt);
    onProgress({
      phase: "completed",
      percent: 100,
      pingMs,
      jitterMs,
      downloadMbps,
      uploadMbps,
      durationMs: totalMs,
      errorMessage: null,
    });

    return {
      status: "completed",
      downloadMbps,
      uploadMbps,
      pingMs,
      jitterMs,
      durationMs: totalMs,
      serverEndpoint: `${baseUrl}/speedtest`,
      failureReason: null,
    };
  } catch (err) {
    const aborted = err instanceof DOMException && err.name === "AbortError";
    const reason = aborted
      ? "Speed test cancelled before completion."
      : err instanceof Error
        ? err.message
        : "Speed test failed due to connectivity error.";
    const totalMs = Math.round(performance.now() - startedAt);
    onProgress({
      phase: "failed",
      percent: 0,
      pingMs,
      jitterMs,
      downloadMbps,
      uploadMbps,
      durationMs: totalMs,
      errorMessage: reason,
    });
    return {
      status: aborted ? "incomplete" : "failed",
      downloadMbps: null,
      uploadMbps: null,
      pingMs,
      jitterMs,
      durationMs: totalMs,
      serverEndpoint: `${baseUrl}/speedtest`,
      failureReason: reason,
    };
  }
}
