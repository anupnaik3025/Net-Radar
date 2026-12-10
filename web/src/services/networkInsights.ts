/** Consumer-friendly translations of cellular speeds, latency, and dBm signal levels. */

export function describeSpeedForPeople(downloadMbps: number | null | undefined): {
  headline: string;
  useCase: string;
  tone: "emerald" | "sky" | "amber" | "rose" | "slate";
} {
  if (downloadMbps === null || downloadMbps === undefined) {
    return {
      headline: "Not Enough Data Yet",
      useCase: "Run a quick test or inspect the closest mapped area nearby.",
      tone: "slate",
    };
  }
  if (downloadMbps >= 100) {
    return {
      headline: "Ultra Fast",
      useCase: "Ideal for 4K streaming, online gaming, large uploads & multi-device hotspots.",
      tone: "emerald",
    };
  }
  if (downloadMbps >= 35) {
    return {
      headline: "Very Fast",
      useCase: "Smooth for Full HD movies, video calls & everyday remote work.",
      tone: "emerald",
    };
  }
  if (downloadMbps >= 15) {
    return {
      headline: "Good Everyday Speed",
      useCase: "Handles HD video, WhatsApp/Zoom calls & social browsing reliably.",
      tone: "sky",
    };
  }
  if (downloadMbps >= 5) {
    return {
      headline: "Basic Speed",
      useCase: "Fine for maps, UPI payments & music; HD video or large uploads may pause.",
      tone: "amber",
    };
  }
  return {
    headline: "Slow / Congested",
    useCase: "Calls or video may buffer here — switching to another operator is recommended.",
    tone: "rose",
  };
}

export function describeSignalBars(signalDbm: number | null | undefined): string {
  if (signalDbm === null || signalDbm === undefined) return "Signal pending";
  if (signalDbm >= -80) return "5/5 Bars · Excellent Signal";
  if (signalDbm >= -89) return "4/5 Bars · Strong Signal";
  if (signalDbm >= -98) return "3/5 Bars · Good Signal";
  if (signalDbm >= -106) return "2/5 Bars · Weak Signal";
  return "1/5 Bars · Very Weak";
}

export function describeLatency(pingMs: number | null | undefined): string {
  if (pingMs === null || pingMs === undefined) return "—";
  if (pingMs <= 25) return `${Math.round(pingMs)} ms (Instant · Gaming & Calls Ready)`;
  if (pingMs <= 50) return `${Math.round(pingMs)} ms (Responsive)`;
  if (pingMs <= 90) return `${Math.round(pingMs)} ms (Moderate delay)`;
  return `${Math.round(pingMs)} ms (High delay / Laggy)`;
}

export function describeActivityReadiness(
  downloadMbps: number | null | undefined,
  pingMs: number | null | undefined
): Array<{ label: string; status: "Great" | "OK" | "Poor"; ok: boolean }> {
  const dl = downloadMbps ?? 0;
  const ping = pingMs ?? 999;
  return [
    {
      label: "4K Video & Streaming",
      status: dl >= 25 ? "Great" : dl >= 10 ? "OK" : "Poor",
      ok: dl >= 10,
    },
    {
      label: "Zoom / WhatsApp Video Calls",
      status: dl >= 12 && ping <= 65 ? "Great" : dl >= 5 ? "OK" : "Poor",
      ok: dl >= 5,
    },
    {
      label: "UPI Payments & Navigation",
      status: dl >= 2 ? "Great" : "Poor",
      ok: dl >= 2,
    },
    {
      label: "Online Gaming / Live Meet",
      status: dl >= 25 && ping <= 35 ? "Great" : dl >= 10 && ping <= 65 ? "OK" : "Poor",
      ok: dl >= 10 && ping <= 65,
    },
  ];
}
