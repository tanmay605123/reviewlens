"use client";

import { FileSearch } from "lucide-react";
import { cn } from "@/lib/utils";

export function SourceChip({
  passageId,
  label,
  onClick,
  active = false,
  className,
}: {
  passageId: string;
  label?: string;
  onClick: () => void;
  active?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "source-chip inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors cursor-pointer",
        active
          ? "border-primary bg-primary text-primary-foreground"
          : "border-accent/35 bg-accent-soft text-accent hover:border-accent",
        className
      )}
      aria-label={`Open source passage ${passageId}`}
    >
      <FileSearch className="h-3 w-3 shrink-0" aria-hidden="true" />
      <span>{label ?? passageId}</span>
    </button>
  );
}
