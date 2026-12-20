"use client";

import type { AskMatrixResponse, LiveMatrixResponse, Project } from "@reviewlens/shared";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit3,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { ComparisonMatrixPreview } from "@/components/comparison-matrix-preview";
import { MatrixBadge } from "@/components/matrix-badge";
import { usePrefs } from "@/components/prefs-provider";
import { SourceChip } from "@/components/source-chip";
import { TrustSmartPanel } from "@/components/trust-tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { API_BASE_URL, apiClient, getStoredToken } from "@/lib/api";
import { cn } from "@/lib/utils";

export default function ComparePage() {
  const { openInspector } = usePrefs();
  const [signedIn, setSignedIn] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>("");
  const [matrix, setMatrix] = useState<LiveMatrixResponse | null>(null);
  const [building, setBuilding] = useState(false);
  const [selectedCellId, setSelectedCellId] = useState<string | null>(null);
  const [askQuery, setAskQuery] = useState("");
  const [askResult, setAskResult] = useState<AskMatrixResponse | null>(null);
  const [showAddCol, setShowAddCol] = useState(false);
  const [newColName, setNewColName] = useState("");
  const [newColDef, setNewColDef] = useState("");
  const [newColWeight, setNewColWeight] = useState(6);
  const [editingCell, setEditingCell] = useState<LiveMatrixResponse["cells"][number] | null>(null);
  const [editValue, setEditValue] = useState("");
  const [editTone, setEditTone] = useState<"strong" | "limited" | "weak" | "not_reported">("strong");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;
    let cancelled = false;
    apiClient
      .listProjects()
      .then((list) => {
        if (cancelled) return;
        setSignedIn(true);
        setProjects(list);
        if (list.length > 0) setActiveProjectId(list[0]!.id);
      })
      .catch(() => {
        if (!cancelled) setSignedIn(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!signedIn || !activeProjectId) return;
    let cancelled = false;
    apiClient
      .getMatrix(activeProjectId)
      .then((data) => {
        if (!cancelled) setMatrix(data);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load matrix.");
      });
    return () => {
      cancelled = true;
    };
  }, [signedIn, activeProjectId]);

  const handleBuildMatrix = async () => {
    if (!activeProjectId) return;
    setBuilding(true);
    setError(null);
    setNotice(null);
    try {
      const data = await apiClient.buildMatrix(activeProjectId, false);
      setMatrix(data);
      setNotice("Matrix built from verified passages. User-edited cells were preserved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to build matrix.");
    } finally {
      setBuilding(false);
    }
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProjectId || !askQuery.trim()) return;
    setError(null);
    try {
      const res = await apiClient.askMatrix(activeProjectId, askQuery.trim());
      setAskResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed.");
    }
  };

  const handleAddColumn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProjectId || !newColName.trim()) return;
    setError(null);
    try {
      await apiClient.addMatrixColumn(activeProjectId, {
        name: newColName.trim(),
        definition: newColDef.trim(),
        weight: newColWeight,
      });
      setNewColName("");
      setNewColDef("");
      setShowAddCol(false);
      const rebuilt = await apiClient.buildMatrix(activeProjectId, false);
      setMatrix(rebuilt);
      setNotice("Custom column added and matched against paper passages.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add column.");
    }
  };

  const handleSaveCell = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCell) return;
    setError(null);
    try {
      await apiClient.updateMatrixCell(editingCell.id, { value: editValue.trim(), tone: editTone });
      setEditingCell(null);
      const updated = await apiClient.getMatrix(activeProjectId);
      setMatrix(updated);
      setNotice("Saved cell edit — protected from future AI re-runs.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save cell.");
    }
  };

  const handleExport = async (format: "csv" | "xlsx") => {
    if (!activeProjectId) return;
    const token = getStoredToken();
    try {
      const res = await fetch(
        `${API_BASE_URL}/projects/${activeProjectId}/matrix/export?format=${format}`,
        { headers: token ? { Authorization: `Bearer ${token}` } : {} }
      );
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `reviewlens-matrix.${format}`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export failed.");
    }
  };

  return (
    <AppShell currentStep={2} pageTitle="Compare Matrix">
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Badge variant="primary">Step 2 of 3 · Comparison-first matrix</Badge>
            <h1 className="mt-2 text-2xl font-bold tracking-tight">Compare Papers Side by Side</h1>
            <p className="mt-1 text-sm text-muted">
              Click any cell or source chip to inspect its exact passage. User edits are never overwritten.
            </p>
          </div>
          {!signedIn && (
            <Link
              href="/library"
              className="inline-flex h-9 items-center rounded-[10px] bg-primary px-4 text-xs font-semibold text-primary-foreground hover:bg-primary-hover"
            >
              Sign in for live matrix →
            </Link>
          )}
        </div>

        {!signedIn || !matrix ? (
          <ComparisonMatrixPreview />
        ) : (
          <>
            {/* Controls bar */}
            <Card>
              <CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Select project"
                    value={activeProjectId}
                    onChange={(e) => setActiveProjectId(e.target.value)}
                    className="h-9 rounded-[10px] border border-border bg-surface px-3 text-sm"
                  >
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                  </select>
                  <Button onClick={handleBuildMatrix} disabled={building} size="sm">
                    <RefreshCw className={cn("h-3.5 w-3.5", building && "animate-spin")} aria-hidden="true" />
                    <span>{building ? "Building…" : "Build / Refresh matrix"}</span>
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => setShowAddCol((v) => !v)}>
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Add column</span>
                  </Button>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="secondary" size="sm" onClick={() => void handleExport("csv")}>
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>CSV</span>
                  </Button>
                  <Button variant="soft" size="sm" onClick={() => void handleExport("xlsx")}>
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Excel (.xlsx)</span>
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Ask the matrix */}
            <form onSubmit={handleAsk} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute start-3 top-2.5 h-4 w-4 text-muted" aria-hidden="true" />
                <input
                  value={askQuery}
                  onChange={(e) => setAskQuery(e.target.value)}
                  placeholder="Ask the matrix (e.g., statistical significance, monsoon clouds, private dataset)…"
                  className="h-10 w-full rounded-[10px] border border-border bg-surface ps-9 pe-3 text-sm"
                />
              </div>
              <Button type="submit">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>Ask</span>
              </Button>
            </form>

            {showAddCol && (
              <Card>
                <CardHeader>
                  <CardTitle>Add Custom Weighted Column</CardTitle>
                  <CardDescription>Matched automatically against extracted paper passages.</CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleAddColumn} className="grid gap-3 sm:grid-cols-3">
                    <input
                      value={newColName}
                      onChange={(e) => setNewColName(e.target.value)}
                      required
                      placeholder="Column name (e.g., Edge Latency)"
                      className="h-10 rounded-[10px] border border-border bg-surface px-3 text-sm"
                    />
                    <input
                      value={newColDef}
                      onChange={(e) => setNewColDef(e.target.value)}
                      placeholder="Keywords / definition"
                      className="h-10 rounded-[10px] border border-border bg-surface px-3 text-sm"
                    />
                    <div className="flex items-center gap-2">
                      <label className="text-xs text-muted">Weight</label>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        value={newColWeight}
                        onChange={(e) => setNewColWeight(Number(e.target.value))}
                        className="h-10 w-20 rounded-[10px] border border-border bg-surface px-2 text-sm"
                      />
                      <Button type="submit" size="sm">Save</Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            )}

            {notice && (
              <div className="rounded-[10px] border border-success/30 bg-success-soft px-4 py-2 text-xs font-medium text-success">
                {notice}
              </div>
            )}
            {error && (
              <div className="rounded-[10px] border border-danger/30 bg-danger-soft px-4 py-2 text-xs font-medium text-danger">
                {error}
              </div>
            )}

            {askResult && (
              <Card className="border-accent/40">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <div>
                    <CardTitle className="text-sm">Ask-the-matrix results for “{askResult.query}”</CardTitle>
                    <CardDescription>{askResult.matches.length} matching source passage(s)</CardDescription>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setAskResult(null)}>Clear</Button>
                </CardHeader>
                <CardContent className="grid gap-2 sm:grid-cols-2">
                  {askResult.matches.slice(0, 4).map((m) => (
                    <div key={m.passageId} className="rounded-[10px] border border-border bg-surface-muted/40 p-3 text-xs">
                      <p className="font-semibold text-foreground">{m.paperTitle}</p>
                      <p className="mt-1 text-muted">{m.excerpt}</p>
                      <div className="mt-2">
                        <SourceChip
                          passageId={m.passageId}
                          onClick={() => {
                            const psg = matrix.passages[m.passageId];
                            if (psg) openInspector({ title: m.paperTitle, subtitle: `${m.section} · p.${m.page}`, passages: [psg] });
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            {/* Live comparison table */}
            <Card className="overflow-hidden">
              {matrix.warnings.length > 0 && (
                <div className="flex flex-col gap-2 border-b border-border bg-warning-soft/50 px-5 py-3">
                  {matrix.warnings.map((w) => (
                    <div key={w.id} className="flex items-start gap-2 text-xs">
                      <AlertTriangle
                        className={cn("mt-0.5 h-3.5 w-3.5 shrink-0", w.severity === "red" ? "text-danger" : "text-warning")}
                        aria-hidden="true"
                      />
                      <span>
                        <strong className="text-foreground">{w.title}: </strong>
                        <span className="text-muted">{w.detail}</span>
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <CardContent className="overflow-x-auto p-0">
                <table className="w-full min-w-[760px] border-collapse text-start text-sm">
                  <thead>
                    <tr className="border-b border-border bg-surface-muted/60">
                      <th scope="col" className="w-[230px] px-4 py-3 text-start text-xs font-semibold uppercase tracking-wide text-muted">
                        Paper &amp; Score
                      </th>
                      {matrix.columns.map((col) => (
                        <th key={col.id} scope="col" className="px-3 py-3 text-start text-xs font-semibold uppercase tracking-wide text-muted">
                          <div className="flex items-center justify-between gap-1">
                            <span>{col.name}</span>
                            <span className="rounded bg-surface px-1.5 py-0.5 text-[10px]">w{Math.round(col.weight)}</span>
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {matrix.papers.map((paper) => (
                      <tr key={paper.id} className="border-b border-border last:border-b-0">
                        <th scope="row" className="px-4 py-3 text-start align-top font-normal">
                          <p className="text-sm font-semibold text-foreground">{paper.title}</p>
                          <p className="mt-1 text-xs text-muted">{paper.authors.join(", ")} · {paper.year ?? "n.d."}</p>
                          <div className="mt-2 flex flex-wrap gap-1">
                            <Badge variant="primary">Q {paper.qualityScore}</Badge>
                            <Badge variant="accent">W {paper.weightedScore}%</Badge>
                            {paper.verifiedReference && (
                              <Badge variant="success">
                                <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> Verified
                              </Badge>
                            )}
                          </div>
                        </th>
                        {matrix.columns.map((col) => {
                          const cell = matrix.cells.find((c) => c.paperId === paper.id && c.columnId === col.id);
                          if (!cell) {
                            return (
                              <td key={col.id} className="px-3 py-3 text-xs text-subtle">
                                Click &ldquo;Build matrix&rdquo;
                              </td>
                            );
                          }
                          const isSelected = selectedCellId === cell.id;
                          return (
                            <td key={cell.id} className={cn("px-2.5 py-2.5 align-top", isSelected && "bg-primary-soft/50")}>
                              <div className="flex flex-col gap-1.5 rounded-[10px] border border-transparent p-2 hover:border-border hover:bg-surface">
                                <div className="flex items-center justify-between gap-1">
                                  <MatrixBadge tone={cell.tone} compact />
                                  <button
                                    type="button"
                                    aria-label={`Edit ${col.name} for ${paper.title}`}
                                    onClick={() => {
                                      setEditingCell(cell);
                                      setEditValue(cell.value);
                                      setEditTone(cell.tone);
                                    }}
                                    className="rounded p-1 text-subtle hover:bg-surface-muted hover:text-foreground cursor-pointer"
                                  >
                                    <Edit3 className="h-3 w-3" aria-hidden="true" />
                                  </button>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedCellId(cell.id);
                                    const psgs = cell.passageIds
                                      .map((id) => matrix.passages[id])
                                      .filter((p): p is NonNullable<typeof p> => Boolean(p));
                                    openInspector({
                                      title: `${col.name} — ${paper.authors[0] ?? "Paper"}`,
                                      subtitle: `${paper.title} · Confidence: ${cell.confidence}${cell.userEdited ? " · User edited" : ""}`,
                                      passages: psgs,
                                      warning: cell.warning ?? undefined,
                                    });
                                  }}
                                  className="text-start text-xs leading-snug text-foreground cursor-pointer"
                                >
                                  {cell.value}
                                </button>
                                <div className="flex flex-wrap items-center gap-1">
                                  {cell.passageIds[0] && (
                                    <span className="rounded-full bg-accent-soft px-2 py-0.5 font-mono text-[10px] font-semibold text-accent">
                                      {cell.passageIds[0]}
                                    </span>
                                  )}
                                  {cell.userEdited && <Badge variant="primary">Edited</Badge>}
                                </div>
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>

            {editingCell && (
              <Card className="border-primary">
                <CardHeader>
                  <CardTitle>Edit Matrix Cell</CardTitle>
                  <CardDescription>Protected from future AI re-runs once saved.</CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleSaveCell} className="flex flex-col gap-3">
                    <textarea
                      rows={3}
                      value={editValue}
                      onChange={(e) => setEditValue(e.target.value)}
                      className="rounded-[10px] border border-border bg-surface p-3 text-sm"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={editTone}
                        onChange={(e) => setEditTone(e.target.value as typeof editTone)}
                        className="h-9 rounded-[10px] border border-border bg-surface px-3 text-sm"
                      >
                        <option value="strong">Strong evidence</option>
                        <option value="limited">Limited evidence</option>
                        <option value="weak">Missing or weak</option>
                        <option value="not_reported">Not reported</option>
                      </select>
                      <Button type="submit" size="sm">Save edit</Button>
                      <Button variant="secondary" size="sm" onClick={() => setEditingCell(null)}>Cancel</Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            )}

            <TrustSmartPanel
              projectId={activeProjectId}
              matrix={matrix}
              onRefreshMatrix={() => {
                apiClient
                  .getMatrix(activeProjectId)
                  .then((data) => setMatrix(data))
                  .catch(() => undefined);
              }}
            />
          </>
        )}
      </div>
    </AppShell>
  );
}
