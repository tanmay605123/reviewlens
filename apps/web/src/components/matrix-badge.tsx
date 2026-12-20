import { matrixToneLabels, type EvidenceTone } from "@reviewlens/shared";
import { AlertTriangle, CheckCircle2, CircleDot, Minus } from "lucide-react";
import { cn } from "@/lib/utils";

const toneStyles: Record<EvidenceTone, string> = {
  strong: "bg-success-soft text-success border-success/30",
  limited: "bg-warning-soft text-warning border-warning/35",
  weak: "bg-danger-soft text-danger border-danger/35",
  not_reported: "bg-neutral-soft text-neutral-text border-border",
};

const toneIcons: Record<EvidenceTone, typeof CheckCircle2> = {
  strong: CheckCircle2,
  limited: CircleDot,
  weak: AlertTriangle,
  not_reported: Minus,
};

export function MatrixBadge({
  tone,
  compact = false,
  className,
}: {
  tone: EvidenceTone;
  compact?: boolean;
  className?: string;
}) {
  const Icon = toneIcons[tone];
  const meta = matrixToneLabels[tone];

  return (
    <span
      className={cn(
        "matrix-cell-badge inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold",
        toneStyles[tone],
        className
      )}
      aria-label={meta.label}
    >
      <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{compact ? meta.short : meta.label}</span>
    </span>
  );
}
