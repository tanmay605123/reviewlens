"use client";

import {
  CITATION_STYLES,
  DEMO_SNAPSHOT,
  REVIEW_GOALS,
  type CitationStyle,
  type LiveReviewResponse,
  type LiveReviewSentence,
  type OriginalityCheckResponse,
  type Project,
  type ReviewGoal,
} from "@reviewlens/shared";
import { Edit3, FileText, Plus, ShieldCheck, Sparkles, Wand2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { usePrefs } from "@/components/prefs-provider";
import { SourceChip } from "@/components/source-chip";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { apiClient, getStoredToken } from "@/lib/api";
import { cn } from "@/lib/utils";

export default function WritePage() {
  const { openInspector, explainMode, citationStyle: defaultCitation } = usePrefs();
  const [signedIn, setSignedIn] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState("");
  const [reviews, setReviews] = useState<LiveReviewResponse[]>([]);
  const [activeReview, setActiveReview] = useState<LiveReviewResponse | null>(null);
  const [activeSectionId, setActiveSectionId] = useState("");
  const [newTitle, setNewTitle] = useState("Literature Review Draft");
  const [newStructure, setNewStructure] = useState<ReviewGoal>("thesis");
  const [newStyle, setNewStyle] = useState<CitationStyle>(defaultCitation);
  const [busy, setBusy] = useState(false);
  const [editingSentence, setEditingSentence] = useState<LiveReviewSentence | null>(null);
  const [editText, setEditText] = useState("");
  const [originality, setOriginality] = useState<OriginalityCheckResponse | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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
        if (list.length > 0) {
          setActiveReview(list[0]!);
          setActiveSectionId(list[0]!.sections[0]?.id ?? "");
        } else {
          setActiveReview(null);
          setActiveSectionId("");
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load reviews.");
      });
    return () => {
      cancelled = true;
    };
  }, [signedIn, activeProjectId]);

  const handleCreateReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProjectId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const created = await apiClient.createReview(activeProjectId, {
        title: newTitle.trim(),
        structure: newStructure,
        citationStyle: newStyle,
        explainMode,
      });
      setReviews((prev) => [created, ...prev]);
      setActiveReview(created);
      setActiveSectionId(created.sections[0]?.id ?? "");
      setNotice("Outline created. Click 'Generate all sections' to produce cited text.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create review.");
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateAll = async () => {
    if (!activeReview) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await apiClient.generateAllReviewSections(activeReview.id);
      setActiveReview(updated);
      setNotice(
        `Draft generated with verified passage IDs. Unsupported sentences rejected: ${updated.droppedUnsupportedCount ?? 0}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generation failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateSection = async (sectionId: string) => {
    if (!activeReview) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await apiClient.generateReviewSection(activeReview.id, sectionId);
      setActiveReview(updated);
      setNotice("Section regenerated — user-edited sentences preserved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Section generation failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleRewrite = async (sentenceId: string, mode: "simplify" | "expand" | "shorten") => {
    if (!activeReview) return;
    setBusy(true);
    setError(null);
    try {
      await apiClient.rewriteSentence(sentenceId, mode);
      const refreshed = await apiClient.getReview(activeReview.id);
      setActiveReview(refreshed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Rewrite failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSentence = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSentence || !activeReview) return;
    setBusy(true);
    setError(null);
    try {
      await apiClient.updateSentence(editingSentence.id, editText.trim());
      setEditingSentence(null);
      const refreshed = await apiClient.getReview(activeReview.id);
      setActiveReview(refreshed);
      setNotice("Saved edit — protected from future section regenerations.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save edit.");
    } finally {
      setBusy(false);
    }
  };

  const activeSection =
    activeReview?.sections.find((s) => s.id === activeSectionId) ?? activeReview?.sections[0];

  return (
    <AppShell currentStep={3} pageTitle="Write Review">
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Badge variant="accent">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              Step 3 of 3 · No source, no sentence
            </Badge>
            <h1 className="mt-2 text-2xl font-bold tracking-tight">Review Studio</h1>
            <p className="mt-1 text-sm text-muted">
              Outline-first editor where every sentence links to its exact source passage.
            </p>
          </div>
          {activeReview && (
            <Link
              href="/export"
              className="inline-flex h-9 items-center rounded-[10px] bg-accent px-4 text-xs font-semibold text-accent-foreground hover:opacity-90"
            >
              Go to Export →
            </Link>
          )}
        </div>

        {!signedIn ? (
          <Card>
            <CardHeader>
              <CardTitle>Preview: Evidence-linked drafting</CardTitle>
              <CardDescription>
                Sign in on the Library page to generate and edit full reviews from your own PDFs or
                the 5-paper demo project.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="review-prose rounded-[12px] border border-border bg-surface-muted/40 p-4 text-sm">
                {DEMO_SNAPSHOT.sampleReviewSentence.text}{" "}
                {DEMO_SNAPSHOT.sampleReviewSentence.passageIds.map((id) => (
                  <SourceChip
                    key={id}
                    passageId={id}
                    className="ms-1 align-middle"
                    onClick={() => {
                      const psg = DEMO_SNAPSHOT.passages[id];
                      if (psg) {
                        openInspector({
                          title: "Verified sentence citation",
                          subtitle: "Demo preview",
                          passages: [psg],
                          explanations: DEMO_SNAPSHOT.sampleReviewSentence.explanations,
                        });
                      }
                    }}
                  />
                ))}
              </p>
              <Link
                href="/library"
                className="inline-flex h-9 items-center rounded-[10px] bg-primary px-4 text-xs font-semibold text-primary-foreground"
              >
                Sign in to start writing →
              </Link>
            </CardContent>
          </Card>
        ) : (
          <>
            <Card>
              <CardContent className="flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-center gap-2">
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
                      aria-label="Select review draft"
                      value={activeReview?.id ?? ""}
                      onChange={(e) => {
                        const found = reviews.find((r) => r.id === e.target.value) ?? null;
                        setActiveReview(found);
                        setActiveSectionId(found?.sections[0]?.id ?? "");
                      }}
                      className="h-9 rounded-[10px] border border-border bg-surface px-3 text-sm"
                    >
                      {reviews.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.title} ({r.citationStyle})
                        </option>
                      ))}
                    </select>
                  )}
                  {activeReview && (
                    <>
                      <Button onClick={handleGenerateAll} disabled={busy} size="sm">
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{busy ? "Generating…" : "Generate all sections"}</span>
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            const res = await apiClient.checkReviewOriginality(activeReview.id);
                            setOriginality(res);
                            setNotice(
                              `Originality check: ${res.flaggedCount}/${res.totalSentences} sentence(s) have ≥25% verbatim source overlap.`
                            );
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Check originality</span>
                      </Button>
                    </>
                  )}
                </div>

                <form onSubmit={handleCreateReview} className="grid gap-2 sm:grid-cols-4">
                  <input
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    required
                    placeholder="Review title…"
                    className="h-9 rounded-[10px] border border-border bg-surface px-3 text-sm sm:col-span-2"
                  />
                  <select
                    aria-label="Review structure template"
                    value={newStructure}
                    onChange={(e) => setNewStructure(e.target.value as ReviewGoal)}
                    className="h-9 rounded-[10px] border border-border bg-surface px-2 text-sm"
                  >
                    {REVIEW_GOALS.map((g) => (
                      <option key={g.id} value={g.id}>{g.label}</option>
                    ))}
                  </select>
                  <div className="flex gap-2">
                    <select
                      aria-label="Citation style"
                      value={newStyle}
                      onChange={(e) => setNewStyle(e.target.value as CitationStyle)}
                      className="h-9 flex-1 rounded-[10px] border border-border bg-surface px-2 text-sm"
                    >
                      {CITATION_STYLES.map((st) => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                    <Button type="submit" size="sm" disabled={busy}>
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>New</span>
                    </Button>
                  </div>
                </form>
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

            {activeReview && (
              <div className="grid gap-4 lg:grid-cols-[240px_1fr]">
                <Card className="h-fit">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Outline</CardTitle>
                    <CardDescription>
                      {activeReview.structure.toUpperCase()} · {activeReview.citationStyle}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-1 p-3 pt-0">
                    {activeReview.sections.map((sec) => {
                      const active = sec.id === activeSection?.id;
                      return (
                        <button
                          key={sec.id}
                          type="button"
                          onClick={() => setActiveSectionId(sec.id)}
                          className={cn(
                            "flex flex-col items-start gap-0.5 rounded-[10px] px-3 py-2 text-start text-xs transition-colors cursor-pointer",
                            active
                              ? "bg-primary-soft font-semibold text-primary"
                              : "text-muted hover:bg-surface-muted hover:text-foreground"
                          )}
                        >
                          <span>{sec.heading}</span>
                          <span className="text-[10px] opacity-80">
                            {sec.sentences.length} verified sentence(s)
                          </span>
                        </button>
                      );
                    })}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-border">
                    <div>
                      <CardTitle>{activeSection?.heading ?? "Section"}</CardTitle>
                      <CardDescription>
                        Click any Source chip to open its exact passage on the right.
                      </CardDescription>
                    </div>
                    {activeSection && (
                      <Button
                        size="sm"
                        variant="soft"
                        disabled={busy}
                        onClick={() => void handleGenerateSection(activeSection.id)}
                      >
                        <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Generate section</span>
                      </Button>
                    )}
                  </CardHeader>
                  <CardContent className="flex flex-col gap-4 pt-4">
                    {!activeSection || activeSection.sentences.length === 0 ? (
                      <div className="rounded-[12px] border border-dashed border-border-strong p-6 text-center text-sm text-muted">
                        <FileText className="mx-auto mb-2 h-5 w-5 text-subtle" aria-hidden="true" />
                        No sentences generated yet. Click <strong>Generate section</strong> or{" "}
                        <strong>Generate all sections</strong>.
                      </div>
                    ) : (
                      activeSection.sentences.map((sent) => (
                        <article
                          key={sent.id}
                          className="rounded-[12px] border border-border bg-surface-muted/30 p-4"
                        >
                          <p className="review-prose text-[15px] text-foreground">{sent.text}</p>
                          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {sent.passageIds.map((pid) => (
                                <SourceChip
                                  key={pid}
                                  passageId={pid}
                                  label={`Source · ${pid}`}
                                  onClick={() => {
                                    const psg = activeReview.passages[pid];
                                    if (psg) {
                                      openInspector({
                                        title: "Verified sentence citation",
                                        subtitle: `${psg.section} · p. ${psg.page}`,
                                        passages: [psg],
                                      });
                                    }
                                  }}
                                />
                              ))}
                              {sent.userEdited && <Badge variant="primary">User edited</Badge>}
                              {originality?.results.find((r) => r.sentenceId === sent.id)?.flagged && (
                                <Badge variant="warning">
                                  {originality.results.find((r) => r.sentenceId === sent.id)?.overlapPercent}% overlap
                                </Badge>
                              )}
                            </div>
                            <div className="flex flex-wrap gap-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => {
                                  setEditingSentence(sent);
                                  setEditText(sent.text);
                                }}
                              >
                                <Edit3 className="h-3 w-3" aria-hidden="true" />
                                <span>Edit</span>
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={() => void handleRewrite(sent.id, "simplify")}
                              >
                                Simplify
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={() => void handleRewrite(sent.id, "expand")}
                              >
                                Expand
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={() => void handleRewrite(sent.id, "shorten")}
                              >
                                Shorten
                              </Button>
                            </div>
                          </div>
                        </article>
                      ))
                    )}

                    {editingSentence && (
                      <form
                        onSubmit={handleSaveSentence}
                        className="flex flex-col gap-2 rounded-[12px] border border-primary bg-primary-soft/30 p-3"
                      >
                        <label className="text-xs font-semibold text-primary">
                          Edit sentence (preserved across regenerations)
                        </label>
                        <textarea
                          rows={3}
                          value={editText}
                          onChange={(e) => setEditText(e.target.value)}
                          className="review-prose rounded-[10px] border border-border bg-surface p-3 text-sm"
                        />
                        <div className="flex gap-2">
                          <Button type="submit" size="sm" disabled={busy}>Save edit</Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setEditingSentence(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      </form>
                    )}

                    {activeReview.references.length > 0 && (
                      <section className="mt-2 border-t border-border pt-4">
                        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                          References ({activeReview.citationStyle})
                        </h3>
                        <ul className="space-y-1.5 text-xs text-muted">
                          {activeReview.references.map((ref) => (
                            <li key={ref.paperId} className="leading-relaxed">
                              {ref.formatted}
                            </li>
                          ))}
                        </ul>
                      </section>
                    )}
                  </CardContent>
                </Card>
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
