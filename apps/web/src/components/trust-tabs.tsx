"use client";

import type {
  ClaimAnalysisItem,
  HeadToHeadResponse,
  LiveMatrixResponse,
  TrustReportResponse,
} from "@reviewlens/shared";
import { AlertTriangle, CheckCircle2, Scale, ShieldCheck, Sparkles } from "lucide-react";
import { useState } from "react";
import { apiClient } from "@/lib/api";
import { cn } from "@/lib/utils";
import { usePrefs } from "./prefs-provider";
import { SourceChip } from "./source-chip";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";

export function TrustSmartPanel({
  projectId,
  matrix,
  onRefreshMatrix,
}: {
  projectId: string;
  matrix: LiveMatrixResponse;
  onRefreshMatrix: () => void;
}) {
  const { openInspector } = usePrefs();
  const [tab, setTab] = useState<"claims" | "h2h" | "trust">("claims");
  const [claims, setClaims] = useState<ClaimAnalysisItem[]>([]);
  const [customClaim, setCustomClaim] = useState("");
  const [paperA, setPaperA] = useState(matrix.papers[0]?.id ?? "");
  const [paperB, setPaperB] = useState(matrix.papers[1]?.id ?? matrix.papers[0]?.id ?? "");
  const [h2h, setH2h] = useState<HeadToHeadResponse | null>(null);
  const [reports, setReports] = useState<Record<string, TrustReportResponse>>({});
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleAnalyzeClaims = async () => {
    setBusy(true);
    try {
      setClaims(await apiClient.analyzeClaims(projectId));
    } finally {
      setBusy(false);
    }
  };

  const handleAddClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customClaim.trim()) return;
    setBusy(true);
    try {
      setClaims(await apiClient.addCustomClaim(projectId, customClaim.trim()));
      setCustomClaim("");
    } finally {
      setBusy(false);
    }
  };

  const handleLoadH2H = async () => {
    if (!paperA || !paperB) return;
    setBusy(true);
    try {
      setH2h(await apiClient.getHeadToHead(projectId, paperA, paperB));
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyAll = async () => {
    setBusy(true);
    setVerifyMsg(null);
    try {
      const results = await apiClient.verifyAllPapers(projectId);
      const verifiedCount = results.filter((r) => r.verified).length;
      const retractedCount = results.filter((r) => r.retracted).length;
      setVerifyMsg(
        `Checked ${results.length} paper(s): ${verifiedCount} verified online, ${retractedCount} retraction alert(s).`
      );
      const loaded: Record<string, TrustReportResponse> = {};
      for (const p of matrix.papers) {
        loaded[p.id] = await apiClient.getPaperTrustReport(p.id);
      }
      setReports(loaded);
      onRefreshMatrix();
    } finally {
      setBusy(false);
    }
  };

  const handleLoadBiasReports = async () => {
    setBusy(true);
    try {
      const loaded: Record<string, TrustReportResponse> = {};
      for (const p of matrix.papers) {
        loaded[p.id] = await apiClient.getPaperTrustReport(p.id);
      }
      setReports(loaded);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 border-b border-border sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="text-base">Trust Layer &amp; Smart Comparison</CardTitle>
          <CardDescription>
            Detect contradictions across papers, compare head-to-head, or audit bias &amp; citations.
          </CardDescription>
        </div>
        <div className="flex flex-wrap gap-1 rounded-[10px] border border-border bg-surface-muted p-1">
          {[
            { id: "claims" as const, label: "Claim-by-Claim", icon: Sparkles },
            { id: "h2h" as const, label: "Head-to-Head", icon: Scale },
            { id: "trust" as const, label: "Trust & Bias", icon: ShieldCheck },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-[7px] px-3 py-1.5 text-xs font-semibold cursor-pointer",
                  tab === item.id ? "bg-surface text-primary shadow-xs" : "text-muted hover:text-foreground"
                )}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </CardHeader>

      <CardContent className="pt-4">
        {tab === "claims" && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" onClick={() => void handleAnalyzeClaims()} disabled={busy}>
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{busy ? "Analyzing…" : "Detect consensus & contradictions"}</span>
              </Button>
              <form onSubmit={handleAddClaim} className="flex flex-1 gap-2 min-w-[240px]">
                <input
                  value={customClaim}
                  onChange={(e) => setCustomClaim(e.target.value)}
                  placeholder="Test a custom claim across papers…"
                  className="h-8 flex-1 rounded-[8px] border border-border bg-surface px-3 text-xs"
                />
                <Button type="submit" size="sm" variant="secondary" disabled={busy}>
                  Add claim
                </Button>
              </form>
            </div>

            {claims.length === 0 ? (
              <p className="text-xs text-muted">
                Click &ldquo;Detect consensus &amp; contradictions&rdquo; to compare how each paper
                addresses key claims.
              </p>
            ) : (
              <div className="space-y-3">
                {claims.map((claim) => (
                  <div key={claim.id} className="rounded-[12px] border border-border p-3.5">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-foreground">{claim.statement}</p>
                      <Badge
                        variant={
                          claim.consensusStatus === "consensus"
                            ? "success"
                            : claim.consensusStatus === "contradiction"
                              ? "danger"
                              : "warning"
                        }
                      >
                        {claim.consensusStatus.toUpperCase()}
                      </Badge>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {claim.links.map((lk) => (
                        <div
                          key={lk.id}
                          className="rounded-[8px] border border-border bg-surface-muted/40 p-2.5 text-xs"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate font-medium text-foreground">
                              {lk.paperTitle.split(":")[0]}
                            </span>
                            <Badge
                              variant={
                                lk.stance === "supports"
                                  ? "success"
                                  : lk.stance === "opposes"
                                    ? "danger"
                                    : "neutral"
                              }
                            >
                              {lk.stance.replace("_", " ")}
                            </Badge>
                          </div>
                          <p className="mt-1 text-[11px] text-muted">{lk.note}</p>
                          {lk.passageIds[0] && (
                            <div className="mt-1.5">
                              <SourceChip
                                passageId={lk.passageIds[0]}
                                onClick={() => {
                                  const psg = matrix.passages[lk.passageIds[0]!];
                                  if (psg) {
                                    openInspector({
                                      title: lk.paperTitle,
                                      subtitle: `Claim stance: ${lk.stance}`,
                                      passages: [psg],
                                    });
                                  }
                                }}
                              />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "h2h" && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="Paper A"
                value={paperA}
                onChange={(e) => setPaperA(e.target.value)}
                className="h-9 max-w-[260px] rounded-[10px] border border-border bg-surface px-2 text-xs"
              >
                {matrix.papers.map((p) => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </select>
              <span className="text-xs font-semibold text-muted">vs</span>
              <select
                aria-label="Paper B"
                value={paperB}
                onChange={(e) => setPaperB(e.target.value)}
                className="h-9 max-w-[260px] rounded-[10px] border border-border bg-surface px-2 text-xs"
              >
                {matrix.papers.map((p) => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </select>
              <Button size="sm" onClick={() => void handleLoadH2H()} disabled={busy}>
                Compare
              </Button>
            </div>

            {h2h && (
              <div className="overflow-x-auto rounded-[12px] border border-border">
                <table className="w-full min-w-[540px] border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border bg-surface-muted/60">
                      <th className="px-3 py-2 text-start font-semibold text-muted">Field</th>
                      <th className="px-3 py-2 text-start font-semibold text-foreground">
                        {h2h.paperA.title} (Q{h2h.paperA.qualityScore})
                      </th>
                      <th className="px-3 py-2 text-start font-semibold text-foreground">
                        {h2h.paperB.title} (Q{h2h.paperB.qualityScore})
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {h2h.rows.map((row) => (
                      <tr key={row.field} className="border-b border-border last:border-b-0">
                        <th className="px-3 py-2 text-start font-semibold uppercase text-muted">
                          {row.field.replace("_", " ")}
                        </th>
                        <td className="px-3 py-2 text-foreground">{row.paperAValue}</td>
                        <td className="px-3 py-2 text-foreground">{row.paperBValue}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === "trust" && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => void handleVerifyAll()} disabled={busy}>
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Verify DOIs (Crossref / OpenAlex)</span>
              </Button>
              <Button size="sm" variant="secondary" onClick={() => void handleLoadBiasReports()} disabled={busy}>
                Run limitation &amp; bias scanner
              </Button>
            </div>
            {verifyMsg && (
              <div className="rounded-[8px] border border-accent/35 bg-accent-soft px-3 py-2 text-xs text-foreground">
                {verifyMsg}
              </div>
            )}
            <div className="grid gap-3 md:grid-cols-2">
              {matrix.papers.map((p) => {
                const rep = reports[p.id];
                return (
                  <div key={p.id} className="rounded-[12px] border border-border p-3.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-foreground">{p.title}</p>
                      <Badge variant={p.verifiedReference ? "success" : "warning"}>
                        {p.verifiedReference ? (
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                        ) : (
                          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        )}
                        {p.verifiedReference ? "Verified" : "Unverified"}
                      </Badge>
                    </div>
                    {rep && rep.biasFindings.length > 0 ? (
                      <ul className="mt-2 space-y-1">
                        {rep.biasFindings.map((bf) => (
                          <li
                            key={bf.code}
                            className={cn(
                              "rounded px-2 py-1",
                              bf.severity === "red"
                                ? "bg-danger-soft text-danger"
                                : "bg-warning-soft text-warning"
                            )}
                          >
                            <strong>{bf.title}:</strong> {bf.detail}
                          </li>
                        ))}
                      </ul>
                    ) : rep ? (
                      <p className="mt-2 text-success">No bias or reproducibility flags detected.</p>
                    ) : (
                      <p className="mt-2 text-muted">Click above to scan this paper.</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
