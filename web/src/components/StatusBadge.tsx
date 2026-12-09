import type { ConfidenceCategory, Operator, PerformanceCategory } from "../types/netradar";

const PERF_STYLES: Record<
  PerformanceCategory,
  { bg: string; text: string; border: string; dot: string; label: string }
> = {
  strong: {
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    border: "border-emerald-200",
    dot: "bg-emerald-500",
    label: "Strong Speed",
  },
  moderate: {
    bg: "bg-amber-50",
    text: "text-amber-800",
    border: "border-amber-200",
    dot: "bg-amber-500",
    label: "Moderate",
  },
  weak: {
    bg: "bg-rose-50",
    text: "text-rose-700",
    border: "border-rose-200",
    dot: "bg-rose-500",
    label: "Weak Signal",
  },
  insufficient_data: {
    bg: "bg-slate-100",
    text: "text-slate-600",
    border: "border-slate-200",
    dot: "bg-slate-400",
    label: "Insufficient Data",
  },
};

const CONF_STYLES: Record<
  ConfidenceCategory,
  { bg: string; text: string; border: string; icon: string; label: string }
> = {
  high: {
    bg: "bg-sky-50",
    text: "text-sky-700",
    border: "border-sky-200",
    icon: "★★★",
    label: "High Confidence",
  },
  medium: {
    bg: "bg-indigo-50",
    text: "text-indigo-700",
    border: "border-indigo-200",
    icon: "★★☆",
    label: "Medium Confidence",
  },
  low: {
    bg: "bg-orange-50",
    text: "text-orange-700",
    border: "border-orange-200",
    icon: "★☆☆",
    label: "Low Confidence",
  },
  insufficient: {
    bg: "bg-slate-100",
    text: "text-slate-500",
    border: "border-slate-200",
    icon: "☆☆☆",
    label: "Insufficient Evidence",
  },
};

export const OPERATOR_THEME: Record<
  Operator,
  { label: string; bg: string; text: string; border: string; hex: string }
> = {
  JIO: {
    label: "Jio",
    bg: "bg-sky-50",
    text: "text-sky-700",
    border: "border-sky-200",
    hex: "#0284C7",
  },
  AIRTEL: {
    label: "Airtel",
    bg: "bg-rose-50",
    text: "text-rose-700",
    border: "border-rose-200",
    hex: "#E11D48",
  },
  VI: {
    label: "Vi",
    bg: "bg-violet-50",
    text: "text-violet-700",
    border: "border-violet-200",
    hex: "#7C3AED",
  },
  BSNL: {
    label: "BSNL",
    bg: "bg-teal-50",
    text: "text-teal-700",
    border: "border-teal-200",
    hex: "#0D9488",
  },
  OTHER: {
    label: "Other",
    bg: "bg-slate-100",
    text: "text-slate-700",
    border: "border-slate-200",
    hex: "#64748B",
  },
};

export function PerformanceBadge({ category }: { category: PerformanceCategory }) {
  const style = PERF_STYLES[category];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${style.bg} ${style.text} ${style.border}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      <span>{style.label}</span>
    </span>
  );
}

export function ConfidenceBadge({ category }: { category: ConfidenceCategory }) {
  const style = CONF_STYLES[category];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${style.bg} ${style.text} ${style.border}`}
    >
      <span aria-hidden="true" className="text-[10px]">
        {style.icon}
      </span>
      <span>{style.label}</span>
    </span>
  );
}

export function OperatorBadge({ operator, compact = false }: { operator: Operator; compact?: boolean }) {
  const theme = OPERATOR_THEME[operator] ?? OPERATOR_THEME.OTHER;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border font-bold tracking-tight ${
        compact ? "px-1.5 py-0.5 text-[11px]" : "px-2 py-0.5 text-xs"
      } ${theme.bg} ${theme.text} ${theme.border}`}
    >
      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: theme.hex }} aria-hidden="true" />
      <span>{operator}</span>
    </span>
  );
}

export function SourceDatasetBadge({ badge }: { badge?: string | null }) {
  if (badge === "reference_baseline") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
        Baseline Ref
      </span>
    );
  }
  if (badge === "mixed") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
        Live + Baseline
      </span>
    );
  }
  if (badge === "user_report") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
        User Report
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-700">
      Live Test
    </span>
  );
}

export function SignalBars({
  signalDbm,
  quality,
  showValue = true,
}: {
  signalDbm?: number | null;
  quality?: "excellent" | "good" | "fair" | "poor" | null;
  showValue?: boolean;
}) {
  if (signalDbm === null || signalDbm === undefined) {
    return <span className="text-xs text-slate-400">— dBm</span>;
  }

  let activeBars = 1;
  let barColor = "bg-rose-500";
  let textColor = "text-rose-700";

  if (signalDbm >= -80) {
    activeBars = 5;
    barColor = "bg-emerald-500";
    textColor = "text-emerald-700";
  } else if (signalDbm >= -89) {
    activeBars = 4;
    barColor = "bg-emerald-500";
    textColor = "text-emerald-700";
  } else if (signalDbm >= -98) {
    activeBars = 3;
    barColor = "bg-sky-500";
    textColor = "text-sky-700";
  } else if (signalDbm >= -106) {
    activeBars = 2;
    barColor = "bg-amber-500";
    textColor = "text-amber-700";
  }

  const heights = ["h-1.5", "h-2.5", "h-3", "h-3.5", "h-4"];

  return (
    <span className="inline-flex items-center gap-2">
      <span className="inline-flex items-end gap-0.5" aria-label={`Signal ${Math.round(signalDbm)} dBm`}>
        {heights.map((h, idx) => (
          <span
            key={h}
            className={`w-1 rounded-xs transition-colors ${h} ${idx < activeBars ? barColor : "bg-slate-200"}`}
          />
        ))}
      </span>
      {showValue && (
        <span className={`font-mono text-xs font-semibold ${textColor}`}>
          {Math.round(signalDbm)} dBm
          {quality ? <span className="ml-1 font-sans text-[10px] font-medium capitalize text-slate-500">({quality})</span> : null}
        </span>
      )}
    </span>
  );
}
