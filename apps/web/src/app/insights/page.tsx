"use client";

import type {
  LearningKitResponse,
  Project,
  ProjectInsightsResponse,
} from "@reviewlens/shared";
import { BookOpen, Clock, Lightbulb, Volume2, VolumeX } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { apiClient, getStoredToken } from "@/lib/api";
import { cn } from "@/lib/utils";

export default function InsightsPage() {
  const [signedIn, setSignedIn] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState("");
  const [insights, setInsights] = useState<ProjectInsightsResponse | null>(null);
  const [kit, setKit] = useState<LearningKitResponse | null>(null);
  const [quizChoice, setQuizChoice] = useState<Record<string, number>>({});
  const [flippedCard, setFlippedCard] = useState<number | null>(null);
  const [speaking, setSpeaking] = useState(false);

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
      .getInsights(activeProjectId)
      .then((data) => {
        if (!cancelled) setInsights(data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [signedIn, activeProjectId]);

  const loadLearningKit = async (paperId: string) => {
    const data = await apiClient.getLearningKit(paperId);
    setKit(data);
    setQuizChoice({});
    setFlippedCard(null);
  };

  const toggleAudio = (script: string) => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (speaking) {
      window.speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const utter = new SpeechSynthesisUtterance(script);
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const maxTrend = Math.max(1, ...(insights?.trendsByYear.map((t) => t.count) ?? [1]));

  return (
    <AppShell currentStep={2} pageTitle="Insights">
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Badge variant="primary">Insights &amp; Learning Studio</Badge>
            <h1 className="mt-2 text-2xl font-bold tracking-tight">Research Insights &amp; Tutor Mode</h1>
            <p className="mt-1 text-sm text-muted">
              Gap finder, crowdedness score, trends, topic map, viva helper, quizzes, and audio summaries.
            </p>
          </div>
          {signedIn && projects.length > 0 && (
            <select
              aria-label="Select project"
              value={activeProjectId}
              onChange={(e) => {
                setActiveProjectId(e.target.value);
                setKit(null);
              }}
              className="h-9 rounded-[10px] border border-border bg-surface px-3 text-sm"
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.title}</option>
              ))}
            </select>
          )}
        </div>

        {!signedIn ? (
          <Card>
            <CardHeader>
              <CardTitle>Sign in to generate insights from your papers</CardTitle>
              <CardDescription>
                Open Library and load the 5-paper demo project to explore gaps, trends, quizzes, and viva questions.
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
        ) : !insights ? (
          <Card><CardHeader><CardTitle>Loading insights…</CardTitle></CardHeader></Card>
        ) : (
          <>
            {/* Top KPI row */}
            <div className="grid gap-4 md:grid-cols-3">
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Is this topic crowded?</CardDescription>
                  <CardTitle className="text-3xl text-primary">
                    {insights.crowdednessScore}/100
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted">{insights.crowdednessLabel}</CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Research gaps identified</CardDescription>
                  <CardTitle className="text-3xl text-accent">{insights.gaps.length}</CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted">
                  Derived directly from matrix &amp; reproducibility flags.
                </CardContent>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Estimated total reading time</CardDescription>
                  <CardTitle className="flex items-center gap-2 text-3xl">
                    <Clock className="h-6 w-6 text-primary" aria-hidden="true" />
                    {insights.totalReadMinutes} min
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-xs text-muted">
                  Across {insights.paperCount} paper(s) ranked by quality &amp; recency.
                </CardContent>
              </Card>
            </div>

            {/* Trends + Topic Map */}
            <div className="grid gap-4 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Publications by Year</CardTitle>
                  <CardDescription>Distribution of included papers over time</CardDescription>
                </CardHeader>
                <CardContent className="flex items-end gap-3 pt-4" style={{ minHeight: 160 }}>
                  {insights.trendsByYear.length === 0 ? (
                    <p className="text-xs text-muted">No publication years detected yet.</p>
                  ) : (
                    insights.trendsByYear.map((t) => (
                      <div key={t.year} className="flex flex-1 flex-col items-center gap-1.5">
                        <span className="text-xs font-semibold text-foreground">{t.count}</span>
                        <div
                          className="w-full rounded-t-[8px] bg-primary transition-all"
                          style={{ height: `${Math.max(18, (t.count / maxTrend) * 110)}px` }}
                          aria-label={`${t.year}: ${t.count} paper(s)`}
                        />
                        <span className="text-[11px] text-muted">{t.year}</span>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Topic &amp; Paper Map</CardTitle>
                  <CardDescription>
                    {insights.graph.nodes.length} nodes · {insights.graph.edges.length} connections
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  {insights.graph.nodes.map((node) => (
                    <Badge
                      key={node.id}
                      variant={node.type === "topic" ? "accent" : "primary"}
                      className="px-3 py-1"
                    >
                      {node.type === "topic" ? `# ${node.label}` : node.label}
                    </Badge>
                  ))}
                </CardContent>
              </Card>
            </div>

            {/* Research Gap Finder */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Lightbulb className="h-4 w-4 text-accent" aria-hidden="true" />
                  Research Gap Finder
                </CardTitle>
                <CardDescription>Potential thesis / journal contributions surfaced from your matrix</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 md:grid-cols-2">
                {insights.gaps.map((g) => (
                  <div key={g.id} className="rounded-[12px] border border-border p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-semibold text-foreground">{g.title}</p>
                      <Badge variant={g.severity === "high" ? "danger" : "warning"}>{g.severity}</Badge>
                    </div>
                    <p className="mt-1 text-muted">{g.detail}</p>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Reading Priority List + Tutor trigger */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />
                  Reading Priority List &amp; Tutor Mode
                </CardTitle>
                <CardDescription>
                  Click &ldquo;Tutor kit&rdquo; on any paper for summaries, quiz, flashcards, viva helper, and audio.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {insights.readingPriority.map((item, idx) => (
                  <div
                    key={item.paperId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-border p-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-foreground">
                        {idx + 1}. {item.title}
                      </p>
                      <p className="mt-0.5 text-muted">
                        {item.year ?? "n.d."} · Quality {item.qualityScore}/100 · ~{item.estimatedReadMinutes} min · {item.reason}
                      </p>
                    </div>
                    <Button size="sm" variant="soft" onClick={() => void loadLearningKit(item.paperId)}>
                      Tutor kit
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Learning Kit Panel */}
            {kit && (
              <Card className="border-primary">
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle>Tutor Mode — {kit.title}</CardTitle>
                    <CardDescription>{kit.summaries.oneLine}</CardDescription>
                  </div>
                  <Button size="sm" variant={speaking ? "danger" : "accent"} onClick={() => toggleAudio(kit.audioScript)}>
                    {speaking ? <VolumeX className="h-3.5 w-3.5" aria-hidden="true" /> : <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />}
                    <span>{speaking ? "Stop audio" : "Listen audio summary"}</span>
                  </Button>
                </CardHeader>
                <CardContent className="grid gap-4 lg:grid-cols-2">
                  <div className="space-y-3">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Quiz</h3>
                    {kit.quiz.map((q) => {
                      const picked = quizChoice[q.id];
                      return (
                        <div key={q.id} className="rounded-[10px] border border-border p-3 text-xs">
                          <p className="font-semibold text-foreground">{q.question}</p>
                          <div className="mt-2 flex flex-col gap-1.5">
                            {q.options.map((opt, idx) => (
                              <button
                                key={opt}
                                type="button"
                                onClick={() => setQuizChoice((prev) => ({ ...prev, [q.id]: idx }))}
                                className={cn(
                                  "rounded-[8px] border px-2.5 py-1.5 text-start cursor-pointer",
                                  picked === idx
                                    ? idx === q.answerIndex
                                      ? "border-success bg-success-soft text-success"
                                      : "border-danger bg-danger-soft text-danger"
                                    : "border-border hover:bg-surface-muted"
                                )}
                              >
                                {opt}
                              </button>
                            ))}
                          </div>
                          {picked !== undefined && <p className="mt-2 text-muted">{q.explanation}</p>}
                        </div>
                      );
                    })}
                  </div>

                  <div className="space-y-4">
                    <div>
                      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                        Flashcards (click to flip)
                      </h3>
                      <div className="grid gap-2">
                        {kit.flashcards.map((fc, idx) => (
                          <button
                            key={fc.front}
                            type="button"
                            onClick={() => setFlippedCard(flippedCard === idx ? null : idx)}
                            className="rounded-[10px] border border-accent/40 bg-accent-soft/40 p-3 text-start text-xs cursor-pointer"
                          >
                            <p className="font-semibold text-foreground">
                              {flippedCard === idx ? "Answer:" : fc.front}
                            </p>
                            {flippedCard === idx && <p className="mt-1 text-foreground">{fc.back}</p>}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">
                        Viva Question Helper
                      </h3>
                      <ul className="space-y-1.5 text-xs text-muted">
                        {kit.vivaQuestions.map((vq) => (
                          <li key={vq} className="rounded-[8px] border border-border bg-surface-muted/40 p-2.5 text-foreground">
                            • {vq}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
