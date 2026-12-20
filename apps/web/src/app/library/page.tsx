"use client";

import type { ApiPaper, AuthUserProfile, PaperStatus, Project } from "@reviewlens/shared";
import {
  AlertTriangle,
  CheckCircle2,
  FileSearch,
  FileText,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { AuthOnboardingCard } from "@/components/auth-onboarding";
import { usePrefs } from "@/components/prefs-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { API_ORIGIN, apiClient, getStoredToken, setStoredToken } from "@/lib/api";

const STATUS_LABELS: Record<PaperStatus, string> = {
  to_read: "To read",
  reading: "Reading",
  included: "Included",
  excluded: "Excluded",
};

export default function LibraryPage() {
  const { openInspector } = usePrefs();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [authChecked, setAuthChecked] = useState(false);
  const [user, setUser] = useState<AuthUserProfile | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>("");
  const [papers, setPapers] = useState<ApiPaper[]>([]);
  const [loadingPapers, setLoadingPapers] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [newProjectTitle, setNewProjectTitle] = useState("");
  const [showBibtex, setShowBibtex] = useState(false);
  const [bibtexText, setBibtexText] = useState("");
  const [editingPaper, setEditingPaper] = useState<ApiPaper | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editAuthors, setEditAuthors] = useState("");
  const [editDoi, setEditDoi] = useState("");
  const [editYear, setEditYear] = useState("");
  const [editStatus, setEditStatus] = useState<PaperStatus>("to_read");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadProjects = useCallback(async () => {
    const list = await apiClient.listProjects();
    setProjects(list);
    if (list.length > 0 && !activeProjectId) {
      setActiveProjectId(list[0]!.id);
    }
  }, [activeProjectId]);

  const loadPapers = useCallback(async (projectId: string, q?: string, status?: string) => {
    if (!projectId) return;
    setLoadingPapers(true);
    try {
      const list = await apiClient.listPapers(projectId, {
        q: q || undefined,
        status: (status || undefined) as PaperStatus | undefined,
      });
      setPapers(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load papers.");
    } finally {
      setLoadingPapers(false);
    }
  }, []);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      queueMicrotask(() => setAuthChecked(true));
      return;
    }
    apiClient
      .getMe()
      .then((me) => {
        setUser(me);
        return loadProjects();
      })
      .catch(() => {
        setStoredToken(null);
        setUser(null);
      })
      .finally(() => setAuthChecked(true));
  }, [loadProjects]);

  useEffect(() => {
    if (!user || !activeProjectId) return;
    let cancelled = false;
    apiClient
      .listPapers(activeProjectId, {
        q: searchQuery || undefined,
        status: (statusFilter || undefined) as PaperStatus | undefined,
      })
      .then((list) => {
        if (!cancelled) setPapers(list);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load papers.");
      });
    return () => {
      cancelled = true;
    };
  }, [user, activeProjectId, searchQuery, statusFilter]);

  // Poll any queued/parsing papers until ready
  useEffect(() => {
    const pending = papers.filter((p) => p.parseStatus === "queued" || p.parseStatus === "parsing");
    if (pending.length === 0) return;
    const timer = setInterval(async () => {
      for (const p of pending) {
        try {
          const st = await apiClient.getParseStatus(p.id);
          if (st.parseStatus !== p.parseStatus || st.parseProgress !== p.parseProgress) {
            void loadPapers(activeProjectId, searchQuery, statusFilter);
            break;
          }
        } catch {
          // Ignore transient poll errors
        }
      }
    }, 1500);
    return () => clearInterval(timer);
  }, [papers, activeProjectId, searchQuery, statusFilter, loadPapers]);

  const handleSeedDemo = async () => {
    setError(null);
    setNotice(null);
    try {
      const demo = await apiClient.createDemoProject();
      await loadProjects();
      setActiveProjectId(demo.id);
      setNotice("Loaded 5 demo papers with sample passages.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load demo project.");
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectTitle.trim()) return;
    setError(null);
    try {
      const created = await apiClient.createProject({ title: newProjectTitle.trim() });
      setNewProjectTitle("");
      setProjects((prev) => [created, ...prev]);
      setActiveProjectId(created.id);
      setNotice(`Created project "${created.title}". Now upload PDFs below.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create project.");
    }
  };

  const handleUploadFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !activeProjectId) return;
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      const uploaded = await apiClient.uploadPapers(activeProjectId, Array.from(fileList));
      setNotice(`Uploaded ${uploaded.length} PDF(s). Parsing started in background.`);
      await loadPapers(activeProjectId, searchQuery, statusFilter);
    } catch (err) {
      setError(err instanceof Error ? err.message : "PDF upload failed.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleImportBibtex = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProjectId || !bibtexText.trim()) return;
    setError(null);
    try {
      const imported = await apiClient.importBibtex(activeProjectId, bibtexText);
      setBibtexText("");
      setShowBibtex(false);
      setNotice(`Imported ${imported.length} paper(s) from BibTeX.`);
      await loadPapers(activeProjectId, searchQuery, statusFilter);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not parse BibTeX.");
    }
  };

  const openHealthCheck = (paper: ApiPaper) => {
    setEditingPaper(paper);
    setEditTitle(paper.title);
    setEditAuthors(paper.authors.join(", "));
    setEditDoi(paper.doi ?? "");
    setEditYear(paper.year ? String(paper.year) : "");
    setEditStatus(paper.status);
  };

  const saveHealthCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPaper) return;
    setError(null);
    try {
      await apiClient.updatePaper(editingPaper.id, {
        title: editTitle.trim(),
        authors: editAuthors.split(",").map((s) => s.trim()).filter(Boolean),
        doi: editDoi.trim() || null,
        year: editYear ? Number(editYear) : null,
        status: editStatus,
      });
      setEditingPaper(null);
      setNotice("Paper health check saved.");
      await loadPapers(activeProjectId, searchQuery, statusFilter);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save paper updates.");
    }
  };

  const inspectPassages = async (paper: ApiPaper) => {
    try {
      const passages = await apiClient.listPassages(paper.id);
      openInspector({
        title: paper.title,
        subtitle: `${paper.authors.join(", ") || "Unknown authors"} · ${passages.length} passages`,
        passages: passages.slice(0, 8),
        warning: paper.healthWarnings[0],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load passages.");
    }
  };

  const openSignedPdf = async (paper: ApiPaper) => {
    try {
      const res = await apiClient.getSignedPdfUrl(paper.id);
      window.open(`${API_ORIGIN}${res.url}`, "_blank", "noopener,noreferrer");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open PDF.");
    }
  };

  const handleDeletePaper = async (paper: ApiPaper) => {
    try {
      await apiClient.deletePaper(paper.id);
      await loadPapers(activeProjectId, searchQuery, statusFilter);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not delete paper.");
    }
  };

  const handleSignOut = () => {
    setStoredToken(null);
    setUser(null);
    setProjects([]);
    setPapers([]);
    setActiveProjectId("");
  };

  return (
    <AppShell currentStep={1} pageTitle="Library">
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Badge variant="primary">Step 1 of 3 · Add &amp; verify papers</Badge>
            <h1 className="mt-2 text-2xl font-bold tracking-tight">Paper Library</h1>
            <p className="mt-1 text-sm text-muted">
              Bulk-upload PDFs, import BibTeX, and verify extracted metadata with the Paper Health Check.
            </p>
          </div>
          {user && (
            <div className="flex items-center gap-2">
              <Badge variant="neutral">{user.email}</Badge>
              <Button variant="secondary" size="sm" onClick={handleSignOut}>
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign out</span>
              </Button>
            </div>
          )}
        </div>

        {!authChecked ? (
          <div className="space-y-3">
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : !user || !user.onboardingCompleted ? (
          <AuthOnboardingCard
            user={user}
            onSignedIn={(u) => {
              setUser(u);
              if (u.onboardingCompleted) void loadProjects();
            }}
            onOnboarded={(u) => {
              setUser(u);
              void loadProjects();
            }}
          />
        ) : (
          <>
            {/* Project bar */}
            <Card>
              <CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:items-center lg:justify-between">
                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor="project-select" className="text-xs font-semibold text-muted">
                    Project:
                  </label>
                  <select
                    id="project-select"
                    value={activeProjectId}
                    onChange={(e) => setActiveProjectId(e.target.value)}
                    className="h-9 rounded-[10px] border border-border bg-surface px-3 text-sm"
                  >
                    {projects.length === 0 && <option value="">No projects yet</option>}
                    {projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title} ({p.paperCount})
                      </option>
                    ))}
                  </select>
                  <Button variant="soft" size="sm" onClick={handleSeedDemo}>
                    Try with 5 demo papers
                  </Button>
                </div>
                <form onSubmit={handleCreateProject} className="flex gap-2">
                  <input
                    value={newProjectTitle}
                    onChange={(e) => setNewProjectTitle(e.target.value)}
                    placeholder="New project title…"
                    className="h-9 rounded-[10px] border border-border bg-surface px-3 text-sm"
                  />
                  <Button type="submit" size="sm">
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Create</span>
                  </Button>
                </form>
              </CardContent>
            </Card>

            {notice && (
              <div className="rounded-[10px] border border-success/30 bg-success-soft px-4 py-2.5 text-xs font-medium text-success">
                {notice}
              </div>
            )}
            {error && (
              <div className="rounded-[10px] border border-danger/30 bg-danger-soft px-4 py-2.5 text-xs font-medium text-danger">
                {error}
              </div>
            )}

            {/* Upload zone */}
            {activeProjectId && (
              <Card className="border-dashed border-border-strong bg-surface-muted/35">
                <CardContent className="flex flex-col items-center gap-3 p-6 text-center">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-soft text-primary">
                    <Upload className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">Upload research paper PDFs (bulk supported)</p>
                    <p className="mt-0.5 text-xs text-muted">
                      Parsed once per paper with PyMuPDF/pdfplumber + optional GROBID &amp; OCR. Max 25 MB each.
                    </p>
                  </div>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/pdf"
                    multiple
                    hidden
                    onChange={(e) => void handleUploadFiles(e.target.files)}
                  />
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploading}
                    >
                      <Upload className="h-4 w-4" aria-hidden="true" />
                      <span>{uploading ? "Uploading…" : "Choose PDF files"}</span>
                    </Button>
                    <Button variant="secondary" onClick={() => setShowBibtex((v) => !v)}>
                      Import BibTeX
                    </Button>
                  </div>
                  {showBibtex && (
                    <form onSubmit={handleImportBibtex} className="mt-2 flex w-full max-w-xl flex-col gap-2 text-start">
                      <textarea
                        rows={4}
                        value={bibtexText}
                        onChange={(e) => setBibtexText(e.target.value)}
                        placeholder="@article{key2025, title={...}, author={...}, year={2025}}"
                        className="rounded-[10px] border border-border bg-surface p-3 font-mono text-xs"
                      />
                      <Button type="submit" size="sm" className="w-fit">
                        Parse &amp; import entries
                      </Button>
                    </form>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Search & filter bar */}
            {activeProjectId && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[220px]">
                  <Search className="pointer-events-none absolute start-3 top-2.5 h-4 w-4 text-muted" aria-hidden="true" />
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search title, author, or DOI…"
                    className="h-9 w-full rounded-[10px] border border-border bg-surface ps-9 pe-3 text-sm"
                  />
                </div>
                <select
                  aria-label="Filter papers by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="h-9 rounded-[10px] border border-border bg-surface px-3 text-sm"
                >
                  <option value="">All statuses</option>
                  <option value="to_read">To read</option>
                  <option value="reading">Reading</option>
                  <option value="included">Included</option>
                  <option value="excluded">Excluded</option>
                </select>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => void loadPapers(activeProjectId, searchQuery, statusFilter)}
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Refresh</span>
                </Button>
              </div>
            )}

            {/* Paper cards list */}
            {loadingPapers ? (
              <div className="grid gap-3 md:grid-cols-2">
                <Skeleton className="h-36 w-full" />
                <Skeleton className="h-36 w-full" />
              </div>
            ) : papers.length === 0 ? (
              <Card>
                <CardHeader>
                  <CardTitle>No papers in this project yet</CardTitle>
                  <CardDescription>
                    Upload one or more PDFs above, import BibTeX, or click &ldquo;Try with 5 demo papers&rdquo;.
                  </CardDescription>
                </CardHeader>
              </Card>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {papers.map((paper) => (
                  <Card key={paper.id} className="flex flex-col justify-between">
                    <CardHeader className="pb-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge
                          variant={
                            paper.parseStatus === "ready"
                              ? "success"
                              : paper.parseStatus === "failed"
                                ? "danger"
                                : "warning"
                          }
                        >
                          {paper.parseStatus === "ready" ? (
                            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          ) : (
                            <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                          )}
                          {paper.parseStatus} · {paper.parseProgress}%
                        </Badge>
                        <Badge variant="neutral">{STATUS_LABELS[paper.status]}</Badge>
                      </div>
                      <CardTitle className="mt-1 text-base">{paper.title}</CardTitle>
                      <CardDescription>
                        {paper.authors.length > 0 ? paper.authors.join(", ") : "Authors not detected"}
                        {paper.year ? ` · ${paper.year}` : ""}
                        {paper.doi ? ` · DOI: ${paper.doi}` : ""}
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-col gap-3">
                      <div className="flex flex-wrap gap-1.5 text-[11px] text-muted">
                        <Badge variant="primary">Quality {paper.qualityScore}/100</Badge>
                        <Badge variant="default">{paper.passageCount} passages</Badge>
                        {paper.estimatedReadMinutes && (
                          <Badge variant="default">~{paper.estimatedReadMinutes} min read</Badge>
                        )}
                      </div>
                      {paper.healthWarnings.length > 0 && (
                        <p className="rounded-[8px] border border-warning/30 bg-warning-soft/60 px-2.5 py-1.5 text-xs text-warning">
                          Health check: {paper.healthWarnings[0]}
                        </p>
                      )}
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" variant="soft" onClick={() => void inspectPassages(paper)}>
                          <FileSearch className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Passages</span>
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => openHealthCheck(paper)}>
                          Health check
                        </Button>
                        {paper.hasFile && (
                          <Button size="sm" variant="secondary" onClick={() => void openSignedPdf(paper)}>
                            <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>PDF</span>
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          aria-label={`Delete ${paper.title}`}
                          onClick={() => void handleDeletePaper(paper)}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-danger" aria-hidden="true" />
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}

            {/* Paper Health Check editor */}
            {editingPaper && (
              <Card className="border-primary">
                <CardHeader>
                  <CardTitle>Paper Health Check — Edit Metadata</CardTitle>
                  <CardDescription>
                    Fix any detected field. User edits are preserved when re-running extraction.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={saveHealthCheck} className="grid gap-3 sm:grid-cols-2">
                    <div className="sm:col-span-2">
                      <label className="mb-1 block text-xs font-semibold text-muted">Title</label>
                      <input
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        required
                        className="h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-muted">
                        Authors (comma-separated)
                      </label>
                      <input
                        value={editAuthors}
                        onChange={(e) => setEditAuthors(e.target.value)}
                        className="h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-muted">DOI</label>
                      <input
                        value={editDoi}
                        onChange={(e) => setEditDoi(e.target.value)}
                        className="h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-muted">Year</label>
                      <input
                        type="number"
                        value={editYear}
                        onChange={(e) => setEditYear(e.target.value)}
                        className="h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-sm"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-muted">Status</label>
                      <select
                        value={editStatus}
                        onChange={(e) => setEditStatus(e.target.value as PaperStatus)}
                        className="h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-sm"
                      >
                        <option value="to_read">To read</option>
                        <option value="reading">Reading</option>
                        <option value="included">Included</option>
                        <option value="excluded">Excluded</option>
                      </select>
                    </div>
                    <div className="flex gap-2 sm:col-span-2">
                      <Button type="submit">Save corrections</Button>
                      <Button variant="secondary" onClick={() => setEditingPaper(null)}>
                        Cancel
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
