"use client";

import { DEMO_SNAPSHOT, EXPLAIN_MODES } from "@reviewlens/shared";
import { AlertTriangle, BookOpenCheck, Languages, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { usePrefs, type InspectorTarget } from "./prefs-provider";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";

export function ExplainPanel({ className }: { className?: string }) {
  const {
    inspectorOpen,
    setInspectorOpen,
    inspectorTarget,
    explainMode,
    setExplainMode,
    language,
    setLanguage,
  } = usePrefs();

  if (!inspectorOpen) return null;

  const fallbackTarget: InspectorTarget = {
    title: "Evidence-linked review sentence",
    subtitle: "Demo preview · click any matrix cell or source chip",
    passages: DEMO_SNAPSHOT.sampleReviewSentence.passageIds
      .map((id) => DEMO_SNAPSHOT.passages[id])
      .filter((p): p is NonNullable<typeof p> => Boolean(p)),
    explanations: DEMO_SNAPSHOT.sampleReviewSentence.explanations,
  };

  const target = inspectorTarget ?? fallbackTarget;
  const activeExplanation = target.explanations
    ? language === "hi"
      ? target.explanations.hindi
      : target.explanations[explainMode]
    : null;

  return (
    <aside
      aria-label="Explain and source evidence panel"
      className={cn(
        "flex w-full flex-col border-t border-border bg-surface lg:w-[340px] lg:shrink-0 lg:border-t-0 lg:border-s xl:w-[360px]",
        className
      )}
    >
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <div className="flex items-center gap-2">
          <BookOpenCheck className="h-4 w-4 text-accent" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-foreground">Explain / Source</h2>
        </div>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Close Explain and Source panel"
          onClick={() => setInspectorOpen(false)}
          className="h-7 w-7"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>

      <div className="flex flex-col gap-4 overflow-y-auto p-4">
        {/* Explain mode + Hindi toggle */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted">Explain level</span>
            <button
              type="button"
              onClick={() => setLanguage(language === "hi" ? "en" : "hi")}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer",
                language === "hi"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-surface-muted text-foreground hover:border-border-strong"
              )}
              aria-pressed={language === "hi"}
            >
              <Languages className="h-3 w-3" aria-hidden="true" />
              <span>{language === "hi" ? "हिन्दी ON" : "हिन्दी"}</span>
            </button>
          </div>
          <div
            role="radiogroup"
            aria-label="Explanation complexity"
            className="grid grid-cols-3 gap-1 rounded-[10px] border border-border bg-surface-muted p-1"
          >
            {EXPLAIN_MODES.map((mode) => {
              const selected = explainMode === mode.id && language === "en";
              return (
                <button
                  key={mode.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => {
                    setLanguage("en");
                    setExplainMode(mode.id);
                  }}
                  className={cn(
                    "rounded-[7px] px-2 py-1 text-xs font-medium transition-colors cursor-pointer",
                    selected
                      ? "bg-surface text-primary shadow-xs"
                      : "text-muted hover:text-foreground"
                  )}
                >
                  {mode.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Selected target summary */}
        <div className="rounded-[12px] border border-border bg-surface-muted/60 p-3">
          <p className="text-sm font-semibold text-foreground">{target.title}</p>
          {target.subtitle && <p className="mt-0.5 text-xs text-muted">{target.subtitle}</p>}
          {target.warning && (
            <div className="mt-2.5 flex items-start gap-2 rounded-[8px] border border-warning/35 bg-warning-soft p-2 text-xs text-warning">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{target.warning}</span>
            </div>
          )}
        </div>

        {/* Explanation card */}
        {activeExplanation && (
          <div className="rounded-[12px] border border-primary/25 bg-primary-soft/60 p-3">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-primary">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {language === "hi"
                  ? "सरल हिन्दी व्याख्या"
                  : `${explainMode.charAt(0).toUpperCase() + explainMode.slice(1)} explanation`}
              </span>
            </div>
            <p className="text-sm leading-relaxed text-foreground">{activeExplanation}</p>
          </div>
        )}

        {/* Source passages */}
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted">
              Verified source passages
            </span>
            <Badge variant={target.passages.length > 0 ? "success" : "warning"}>
              {target.passages.length} linked
            </Badge>
          </div>

          {target.passages.length === 0 ? (
            <div className="rounded-[12px] border border-dashed border-border-strong bg-surface-muted/40 p-3 text-xs text-muted">
              Not reported in this paper. Under the ReviewLens evidence rule, sentences without a
              valid passage ID are never generated.
            </div>
          ) : (
            target.passages.map((passage) => (
              <article
                key={passage.id}
                className="rounded-[12px] border border-accent/35 bg-surface p-3 shadow-xs"
              >
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="rounded bg-accent-soft px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent">
                    {passage.id}
                  </span>
                  <span className="text-[11px] text-muted">
                    {passage.section} · p. {passage.page}
                  </span>
                </div>
                <blockquote className="review-prose border-s-2 border-accent ps-2.5 text-[13px] text-foreground">
                  “{passage.text}”
                </blockquote>
                <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-subtle">
                  <span>Show me the proof · Page {passage.page}</span>
                  {passage.bbox ? (
                    <span className="rounded bg-surface-muted px-1.5 py-0.5 font-mono text-[10px]">
                      box ({Math.round(passage.bbox.x0)},{Math.round(passage.bbox.y0)})
                    </span>
                  ) : (
                    <span>Text excerpt</span>
                  )}
                </div>
              </article>
            ))
          )}
        </div>
      </div>
    </aside>
  );
}
