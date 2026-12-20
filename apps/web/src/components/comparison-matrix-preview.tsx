"use client";

import {
  DEMO_SNAPSHOT,
  type MatrixCell,
  type Paper,
  type MatrixColumn,
} from "@reviewlens/shared";
import { AlertTriangle, CheckCircle2, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { MatrixBadge } from "./matrix-badge";
import { usePrefs } from "./prefs-provider";
import { SourceChip } from "./source-chip";
import { Badge } from "./ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";

export function ComparisonMatrixPreview({ compact = false }: { compact?: boolean }) {
  const { openInspector } = usePrefs();
  const [selectedCellId, setSelectedCellId] = useState<string | null>("p1-results");

  const { papers, columns, cells, passages, warnings } = DEMO_SNAPSHOT;

  const findCell = (paperId: string, columnId: string): MatrixCell | undefined =>
    cells.find((c) => c.paperId === paperId && c.columnId === columnId);

  const handleSelectCell = (paper: Paper, column: MatrixColumn, cell: MatrixCell) => {
    setSelectedCellId(cell.id);
    const linked = cell.passageIds
      .map((id) => passages[id])
      .filter((p): p is NonNullable<typeof p> => Boolean(p));

    openInspector({
      title: `${column.name} — ${paper.authors[0] ?? "Author"} (${paper.year ?? "n.d."})`,
      subtitle: `${paper.title} · Confidence: ${cell.confidence}`,
      passages: linked,
      warning: cell.warning,
      explanations:
        cell.id === "p1-results" ? DEMO_SNAPSHOT.sampleReviewSentence.explanations : undefined,
    });
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader className="flex flex-col gap-3 border-b border-border bg-surface-muted/35 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>Comparison matrix</CardTitle>
            <Badge variant="primary">Demo preview</Badge>
            <Badge variant="success">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              References verified
            </Badge>
          </div>
          <CardDescription className="mt-1">
            {DEMO_SNAPSHOT.project.title} — click any cell to inspect its exact source passage.
          </CardDescription>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
          <MatrixBadge tone="strong" compact />
          <MatrixBadge tone="limited" compact />
          <MatrixBadge tone="weak" compact />
          <MatrixBadge tone="not_reported" compact />
        </div>
      </CardHeader>

      {warnings.length > 0 && (
        <div
          role="region"
          aria-label="Fair comparison warnings"
          className="flex flex-col gap-2 border-b border-border bg-warning-soft/50 px-5 py-3"
        >
          {warnings.slice(0, compact ? 1 : warnings.length).map((warning) => (
            <div key={warning.id} className="flex items-start gap-2 text-xs">
              <AlertTriangle
                className={cn(
                  "mt-0.5 h-3.5 w-3.5 shrink-0",
                  warning.severity === "red" ? "text-danger" : "text-warning"
                )}
                aria-hidden="true"
              />
              <div>
                <span className="font-semibold text-foreground">{warning.title}: </span>
                <span className="text-muted">{warning.detail}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <CardContent className="overflow-x-auto p-0">
        <table className="w-full min-w-[680px] border-collapse text-start text-sm">
          <thead>
            <tr className="border-b border-border bg-surface-muted/60">
              <th
                scope="col"
                className="w-[240px] px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-muted"
              >
                Paper &amp; Quality Score
              </th>
              {columns.map((col) => (
                <th
                  key={col.id}
                  scope="col"
                  className="px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-muted"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span>{col.name}</span>
                    <span className="rounded bg-surface px-1.5 py-0.5 text-[10px] font-medium text-subtle">
                      w{col.weight}
                    </span>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {papers.map((paper) => (
              <tr
                key={paper.id}
                className="border-b border-border last:border-b-0 hover:bg-surface-muted/25"
              >
                <th scope="row" className="px-4 py-3.5 text-start align-top font-normal">
                  <p className="text-sm font-semibold text-foreground">{paper.title}</p>
                  <p className="mt-1 text-xs text-muted">
                    {paper.authors.join(", ")} · {paper.year}
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant={
                        paper.qualityScore >= 85
                          ? "success"
                          : paper.qualityScore >= 70
                            ? "warning"
                            : "danger"
                      }
                    >
                      Quality {paper.qualityScore}/100
                    </Badge>
                    {paper.verifiedReference && (
                      <Badge variant="neutral">
                        <CheckCircle2 className="h-3 w-3 text-success" aria-hidden="true" />
                        Verified
                      </Badge>
                    )}
                  </div>
                </th>

                {columns.map((col) => {
                  const cell = findCell(paper.id, col.id);
                  if (!cell) return <td key={col.id} className="px-4 py-3.5" />;
                  const isSelected = selectedCellId === cell.id;
                  return (
                    <td
                      key={cell.id}
                      className={cn(
                        "px-3 py-3 align-top transition-colors",
                        isSelected && "bg-primary-soft/60"
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectCell(paper, col, cell)}
                        className={cn(
                          "flex w-full flex-col items-start gap-2 rounded-[10px] border p-2.5 text-start transition-colors cursor-pointer",
                          isSelected
                            ? "border-primary bg-surface shadow-xs"
                            : "border-transparent hover:border-border hover:bg-surface"
                        )}
                      >
                        <MatrixBadge tone={cell.tone} compact />
                        <span className="text-xs font-medium leading-snug text-foreground">
                          {cell.value}
                        </span>
                        {cell.passageIds[0] ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-accent/30 bg-accent-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-accent">
                            {cell.passageIds[0]}
                          </span>
                        ) : (
                          <span className="text-[10px] text-subtle">No source passage</span>
                        )}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>

      {/* Evidence-linked sentence demo strip */}
      <div className="border-t border-border bg-surface-muted/30 px-5 py-3.5">
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-primary">
          Evidence-linked review sentence preview
        </p>
        <p className="review-prose text-sm text-foreground">
          {DEMO_SNAPSHOT.sampleReviewSentence.text}{" "}
          {DEMO_SNAPSHOT.sampleReviewSentence.passageIds.map((id) => (
            <SourceChip
              key={id}
              passageId={id}
              label={`Source · ${id}`}
              className="ms-1 align-middle"
              onClick={() => {
                const passage = passages[id];
                if (!passage) return;
                openInspector({
                  title: "Verified sentence citation",
                  subtitle: "No source, no sentence rule passed",
                  passages: [passage],
                  explanations: DEMO_SNAPSHOT.sampleReviewSentence.explanations,
                });
              }}
            />
          ))}
        </p>
      </div>
    </Card>
  );
}
