"use client";

import type { LiveReviewResponse, Project } from "@reviewlens/shared";
import { Download, FileCode2, FileSpreadsheet, FileText, Presentation } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { API_BASE_URL, apiClient, getStoredToken } from "@/lib/api";

const REVIEW_EXPORTS = [
  { format: "docx", label: "Word (.docx)", ext: "docx", icon: FileText, desc: "Editable thesis/assignment document with references" },
  { format: "pdf", label: "PDF (.pdf)", ext: "pdf", icon: FileText, desc: "Print-ready paginated A4 PDF" },
  { format: "latex", label: "LaTeX (.tex)", ext: "tex", icon: FileCode2, desc: "Journal-ready LaTeX source" },
  { format: "markdown", label: "Markdown (.md)", ext: "md", icon: FileCode2, desc: "Portable text with inline passage tags" },
  { format: "slides", label: "Slide Outline (.md)", ext: "md", icon: Presentation, desc: "Presentation structure from key sections" },
] as const;

export default function ExportPage() {
  const [signedIn, setSignedIn] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState("");
  const [reviews, setReviews] = useState<LiveReviewResponse[]>([]);
  const [activeReview, setActiveReview] = useState<LiveReviewResponse | null>(null);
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
      .listReviews(activeProjectId)
      .then((list) => {
        if (cancelled) return;
        setReviews(list);
        setActiveReview(list[0] ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [signedIn, activeProjectId]);

  const downloadFromApi = async (urlPath: string, filename: string) => {
    setError(null);
    setNotice(null);
    const token = getStoredToken();
    try {
      const res = await fetch(`${API_BASE_URL}${urlPath}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error(`Export failed (${res.status})`);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      setNotice(`Downloaded ${filename}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Download failed.");
    }
  };

  return (
    <AppShell currentStep={3} pageTitle="Export">
      <div className="mx-auto flex max-w-5xl flex-col gap-5">
        <div>
          <Badge variant="primary">Export Center · Live Preview</Badge>
          <h1 className="mt-2 text-2xl font-bold tracking-tight">Export Review &amp; Matrix</h1>
          <p className="mt-1 text-sm text-muted">
            Download Word, PDF, LaTeX, Markdown, Slide Outline, and Excel/CSV matrices.
          </p>
        </div>

        {!signedIn ? (
          <Card>
            <CardHeader>
              <CardTitle>Sign in to export your reviews</CardTitle>
              <CardDescription>
                Create or open a project in Library, build the matrix, and generate a draft in Write.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Link
                href="/library"
                className="inline-flex h-10 items-center rounded-[10px] bg-primary px-4 text-sm font-semibold text-primary-foreground"
              >
                Go to Library →
              </Link>
            </CardContent>
          </Card>
        ) : (
          <>
            <Card>
              <CardContent className="flex flex-wrap items-center gap-3 p-4">
                <select
                  aria-label="Select project"
                  value={activeProjectId}
                  onChange={(e) => setActiveProjectId(e.target.value)}
                  className="h-9 rounded-[10px] border border-border bg-surface px-3 text-sm"
                >
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.title}</option>
                  ))}
                </select>
                {reviews.length > 0 && (
                  <select
                    aria-label="Select review"
                    value={activeReview?.id ?? ""}
                    onChange={(e) =>
                      setActiveReview(reviews.find((r) => r.id === e.target.value) ?? null)
                    }
                    className="h-9 rounded-[10px] border border-border bg-surface px-3 text-sm"
                  >
                    {reviews.map((r) => (
                      <option key={r.id} value={r.id}>{r.title}</option>
                    ))}
                  </select>
                )}
              </CardContent>
            </Card>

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

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {REVIEW_EXPORTS.map((item) => {
                const Icon = item.icon;
                return (
                  <Card key={item.format} className="flex flex-col justify-between">
                    <CardHeader className="pb-2">
                      <CardTitle className="flex items-center gap-2 text-sm">
                        <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
                        <span>{item.label}</span>
                      </CardTitle>
                      <CardDescription>{item.desc}</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Button
                        size="sm"
                        disabled={!activeReview}
                        onClick={() =>
                          activeReview &&
                          void downloadFromApi(
                            `/reviews/${activeReview.id}/export?format=${item.format}`,
                            `reviewlens-${item.format}.${item.ext}`
                          )
                        }
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Download</span>
                      </Button>
                    </CardContent>
                  </Card>
                );
              })}

              <Card className="flex flex-col justify-between">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <FileSpreadsheet className="h-4 w-4 text-accent" aria-hidden="true" />
                    <span>Matrix Excel (.xlsx)</span>
                  </CardTitle>
                  <CardDescription>Color-coded matrix + fairness warnings sheet</CardDescription>
                </CardHeader>
                <CardContent className="flex gap-2">
                  <Button
                    size="sm"
                    variant="accent"
                    disabled={!activeProjectId}
                    onClick={() =>
                      void downloadFromApi(
                        `/projects/${activeProjectId}/matrix/export?format=xlsx`,
                        "reviewlens-matrix.xlsx"
                      )
                    }
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Excel</span>
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={!activeProjectId}
                    onClick={() =>
                      void downloadFromApi(
                        `/projects/${activeProjectId}/matrix/export?format=csv`,
                        "reviewlens-matrix.csv"
                      )
                    }
                  >
                    CSV
                  </Button>
                </CardContent>
              </Card>
            </div>

            {activeReview && (
              <Card>
                <CardHeader>
                  <CardTitle>Live Preview — {activeReview.title}</CardTitle>
                  <CardDescription>
                    {activeReview.structure.toUpperCase()} · {activeReview.citationStyle} ·{" "}
                    {activeReview.references.length} verified reference(s)
                  </CardDescription>
                </CardHeader>
                <CardContent className="review-prose max-h-[420px] space-y-4 overflow-y-auto text-sm">
                  {activeReview.sections.map((sec) => (
                    <section key={sec.id}>
                      <h3 className="font-sans text-sm font-bold text-primary">{sec.heading}</h3>
                      <div className="mt-1 space-y-1.5">
                        {sec.sentences.map((s) => (
                          <p key={s.id}>{s.text}</p>
                        ))}
                      </div>
                    </section>
                  ))}
                </CardContent>
              </Card>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
