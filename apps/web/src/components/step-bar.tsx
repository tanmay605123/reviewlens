"use client";

import { GUIDED_STEPS, type StepNumber } from "@reviewlens/shared";
import { ArrowRight, Check } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

export function StepBar({ currentStep }: { currentStep: StepNumber }) {
  const nextStep = GUIDED_STEPS.find((s) => s.step === currentStep + 1);

  return (
    <nav
      aria-label="Guided review steps"
      className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface px-4 py-2.5 sm:px-6"
    >
      <ol className="flex flex-wrap items-center gap-2 sm:gap-3">
        {GUIDED_STEPS.map((item, index) => {
          const isActive = item.step === currentStep;
          const isDone = item.step < currentStep;
          return (
            <li key={item.step} className="flex items-center gap-2">
              <Link
                href={item.href}
                aria-current={isActive ? "step" : undefined}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold transition-colors",
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : isDone
                      ? "bg-success-soft text-success hover:opacity-90"
                      : "bg-surface-muted text-muted hover:text-foreground"
                )}
              >
                <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-background/20 text-[10px]">
                  {isDone ? <Check className="h-3 w-3" aria-hidden="true" /> : item.step}
                </span>
                <span className="hidden sm:inline">{item.label}</span>
                <span className="sm:hidden">{item.short}</span>
              </Link>
              {index < GUIDED_STEPS.length - 1 && (
                <span className="text-border-strong" aria-hidden="true">
                  →
                </span>
              )}
            </li>
          );
        })}
      </ol>

      {nextStep ? (
        <Link
          href={nextStep.href}
          className="inline-flex h-8 items-center gap-1.5 rounded-[10px] bg-primary px-3 text-xs font-semibold text-primary-foreground transition-colors hover:bg-primary-hover"
        >
          <span>Next: {nextStep.label}</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      ) : (
        <Link
          href="/export"
          className="inline-flex h-8 items-center gap-1.5 rounded-[10px] bg-accent px-3 text-xs font-semibold text-accent-foreground transition-opacity hover:opacity-90"
        >
          <span>Next: Export</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      )}
    </nav>
  );
}
