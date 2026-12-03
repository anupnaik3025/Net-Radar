import type { ConfidenceCategory, PerformanceCategory } from "../types/netradar";

const PERF_STYLES: Record<
  PerformanceCategory,
  { bg: string; text: string; border: string; icon: string; label: string }
> = {
  strong: {
    bg: "bg-emerald-500/15",
    text: "text-emerald-300",
    border: "border-emerald-500/40",
    icon: "▲",
    label: "Strong Measured",
  },
  moderate: {
    bg: "bg-amber-500/15",
    text: "text-amber-300",
    border: "border-amber-500/40",
    icon: "●",
    label: "Moderate Measured",
  },
  weak: {
    bg: "bg-rose-500/15",
    text: "text-rose-300",
    border: "border-rose-500/40",
    icon: "▼",
    label: "Weak Measured",
  },
  insufficient_data: {
    bg: "bg-slate-700/40",
    text: "text-slate-300",
    border: "border-slate-600",
    icon: "?",
    label: "Insufficient Data",
  },
};

const CONF_STYLES: Record<
  ConfidenceCategory,
  { bg: string; text: string; border: string; icon: string; label: string }
> = {
  high: {
    bg: "bg-cyan-500/15",
    text: "text-cyan-300",
    border: "border-cyan-500/40",
    icon: "★★★",
    label: "High Confidence",
  },
  medium: {
    bg: "bg-sky-500/15",
    text: "text-sky-300",
    border: "border-sky-500/40",
    icon: "★★☆",
    label: "Medium Confidence",
  },
  low: {
    bg: "bg-orange-500/15",
    text: "text-orange-300",
    border: "border-orange-500/40",
    icon: "★☆☆",
    label: "Low Confidence",
  },
  insufficient: {
    bg: "bg-slate-800",
    text: "text-slate-400",
    border: "border-slate-700",
    icon: "☆☆☆",
    label: "Insufficient Evidence",
  },
};

export function PerformanceBadge({ category }: { category: PerformanceCategory }) {
  const style = PERF_STYLES[category];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${style.bg} ${style.text} ${style.border}`}
    >
      <span aria-hidden="true">{style.icon}</span>
      <span>{style.label}</span>
    </span>
  );
}

export function ConfidenceBadge({ category }: { category: ConfidenceCategory }) {
  const style = CONF_STYLES[category];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${style.bg} ${style.text} ${style.border}`}
    >
      <span aria-hidden="true">{style.icon}</span>
      <span>{style.label}</span>
    </span>
  );
}
