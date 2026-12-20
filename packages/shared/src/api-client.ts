import type {
  AcademicLevel,
  CitationStyle,
  ExplainMode,
  HealthResponse,
  LanguageCode,
  PaperStatus,
  Passage,
  PlanLimit,
  Project,
  ReviewGoal,
} from "./types.js";

export interface ApiClientConfig {
  baseUrl: string;
  getToken?: () => string | null | Promise<string | null>;
}

export interface AuthUserProfile {
  id: string;
  email: string;
  fullName: string;
  academicLevel: AcademicLevel;
  defaultGoal: ReviewGoal;
  defaultCitationStyle: CitationStyle;
  explainMode: ExplainMode;
  language: LanguageCode;
  plan: string;
  onboardingCompleted: boolean;
  createdAt: string;
}

export interface ApiPaper {
  id: string;
  projectId: string;
  title: string;
  authors: string[];
  year: number | null;
  venue: string | null;
  doi: string | null;
  arxivId: string | null;
  source: string;
  hasFile: boolean;
  parseStatus: "queued" | "parsing" | "ocr" | "extracting" | "ready" | "failed";
  parseProgress: number;
  parserUsed: string | null;
  parseError: string | null;
  sectionsFound: string[];
  healthWarnings: string[];
  status: PaperStatus;
  tags: string[];
  pageCount: number | null;
  estimatedReadMinutes: number | null;
  qualityScore: number;
  reproducibility: Record<string, boolean>;
  verifiedReference: boolean;
  retractedAlert: boolean;
  passageCount: number;
  createdAt: string;
}

export interface ParseStatusResponse {
  paperId: string;
  parseStatus: ApiPaper["parseStatus"];
  parseProgress: number;
  parserUsed: string | null;
  parseError: string | null;
  pageCount: number | null;
  passageCount: number;
  sectionsFound: string[];
  healthWarnings: string[];
}

export interface MagicLinkResult {
  message: string;
  email: string;
  devToken: string | null;
  expiresInMinutes: number;
}

export interface AuthTokenResult {
  accessToken: string;
  tokenType: string;
  user: AuthUserProfile;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly detail?: unknown
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface MatrixPaperSummary {
  id: string;
  title: string;
  authors: string[];
  year: number | null;
  venue: string | null;
  doi: string | null;
  qualityScore: number;
  weightedScore: number;
  reproducibility: Record<string, boolean>;
  verifiedReference: boolean;
  parseStatus: string;
}

export interface LiveMatrixResponse {
  projectId: string;
  papers: MatrixPaperSummary[];
  columns: {
    id: string;
    projectId: string;
    name: string;
    key: string;
    definition: string;
    weight: number;
    order: number;
    isCustom: boolean;
  }[];
  cells: {
    id: string;
    paperId: string;
    columnId: string;
    value: string;
    tone: "strong" | "limited" | "weak" | "not_reported";
    confidence: "high" | "medium" | "low";
    passageIds: string[];
    warning?: string | null;
    userEdited: boolean;
  }[];
  passages: Record<string, Passage>;
  warnings: {
    id: string;
    severity: "amber" | "red";
    category: string;
    title: string;
    detail: string;
    affectedPaperIds: string[];
  }[];
}

export interface AskMatrixResponse {
  query: string;
  matches: {
    paperId: string;
    paperTitle: string;
    passageId: string;
    section: string;
    page: number;
    excerpt: string;
    score: number;
  }[];
}

export interface LiveReviewReference {
  paperId: string;
  index: number;
  inline: string;
  formatted: string;
  doi: string | null;
  verified: boolean;
}

export interface LiveReviewSentence {
  id: string;
  sectionId: string;
  text: string;
  passageIds: string[];
  verified: boolean;
  userEdited: boolean;
}

export interface LiveReviewSection {
  id: string;
  reviewId: string;
  heading: string;
  order: number;
  sentences: LiveReviewSentence[];
}

export interface LiveReviewResponse {
  id: string;
  projectId: string;
  title: string;
  structure: ReviewGoal;
  citationStyle: CitationStyle;
  explainMode: ExplainMode;
  status: string;
  updatedAt: string;
  sections: LiveReviewSection[];
  references: LiveReviewReference[];
  passages: Record<string, Passage>;
  droppedUnsupportedCount?: number;
}

export interface ClaimAnalysisItem {
  id: string;
  projectId: string;
  statement: string;
  consensusStatus: "consensus" | "mixed" | "contradiction" | "insufficient";
  links: {
    id: string;
    paperId: string;
    paperTitle: string;
    stance: "supports" | "opposes" | "not_addressed";
    passageIds: string[];
    note: string;
  }[];
}

export interface HeadToHeadResponse {
  paperA: { id: string; title: string; year: number | null; qualityScore: number; reproducibility: Record<string, boolean> };
  paperB: { id: string; title: string; year: number | null; qualityScore: number; reproducibility: Record<string, boolean> };
  qualityDiff: number;
  rows: {
    field: string;
    paperAValue: string;
    paperAPassageIds: string[];
    paperBValue: string;
    paperBPassageIds: string[];
  }[];
}

export interface TrustReportResponse {
  paperId: string;
  title: string;
  verifiedReference: boolean;
  retractedAlert: boolean;
  qualityScore: number;
  reproducibility: Record<string, boolean>;
  biasFindings: { severity: string; code: string; title: string; detail: string }[];
}

export interface OriginalityCheckResponse {
  reviewId: string;
  totalSentences: number;
  flaggedCount: number;
  results: { sentenceId: string; overlapPercent: number; flagged: boolean; tip: string }[];
}

export interface ProjectInsightsResponse {
  projectId: string;
  paperCount: number;
  crowdednessScore: number;
  crowdednessLabel: string;
  trendsByYear: { year: number; count: number }[];
  topTags?: { tag: string; count: number }[];
  gaps: { id: string; severity: string; title: string; detail: string }[];
  graph: {
    nodes: { id: string; label: string; type: "paper" | "topic"; score: number }[];
    edges: { source: string; target: string; label: string }[];
  };
  readingPriority: {
    paperId: string;
    title: string;
    year: number | null;
    qualityScore: number;
    estimatedReadMinutes: number;
    reason: string;
  }[];
  totalReadMinutes: number;
}

export interface LearningKitResponse {
  paperId: string;
  title: string;
  summaries: { oneLine: string; oneMinute: string; fiveMinute: string };
  quiz: {
    id: string;
    question: string;
    options: string[];
    answerIndex: number;
    passageId: string | null;
    explanation: string;
  }[];
  flashcards: { front: string; back: string; passageId: string | null }[];
  vivaQuestions: string[];
  audioScript: string;
}

export interface ProjectComment {
  id: string;
  projectId: string;
  targetType: string;
  targetId: string;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface WorkspaceMemberItem {
  id: string;
  userId: string;
  email: string;
  fullName: string;
  role: "owner" | "editor" | "viewer";
  joinedAt: string;
}

export class ReviewLensClient {
  private readonly baseUrl: string;
  private readonly getToken?: () => string | null | Promise<string | null>;

  constructor(config: ApiClientConfig) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.getToken = config.getToken;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    if (!headers.has("Content-Type") && init.body && !(init.body instanceof FormData)) {
      headers.set("Content-Type", "application/json");
    }
    const token = this.getToken ? await this.getToken() : null;
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers,
    });

    if (!res.ok) {
      let detail: unknown = undefined;
      try {
        detail = await res.json();
      } catch {
        detail = await res.text();
      }
      throw new ApiError(`Request failed (${res.status}) for ${path}`, res.status, detail);
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  health(): Promise<HealthResponse> {
    return this.request<HealthResponse>("/health");
  }

  getPlans(): Promise<PlanLimit[]> {
    return this.request<PlanLimit[]>("/plans");
  }

  requestMagicLink(email: string): Promise<MagicLinkResult> {
    return this.request<MagicLinkResult>("/auth/magic-link", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
  }

  verifyMagicLink(token: string): Promise<AuthTokenResult> {
    return this.request<AuthTokenResult>("/auth/verify", {
      method: "POST",
      body: JSON.stringify({ token }),
    });
  }

  getMe(): Promise<AuthUserProfile> {
    return this.request<AuthUserProfile>("/auth/me");
  }

  completeOnboarding(payload: {
    fullName?: string;
    academicLevel: AcademicLevel;
    defaultGoal: ReviewGoal;
    language: LanguageCode;
  }): Promise<AuthUserProfile> {
    return this.request<AuthUserProfile>("/auth/onboarding", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  }

  listProjects(): Promise<Project[]> {
    return this.request<Project[]>("/projects");
  }

  createProject(payload: {
    title: string;
    description?: string;
    goal?: ReviewGoal;
    citationStyle?: CitationStyle;
    explainMode?: ExplainMode;
  }): Promise<Project> {
    return this.request<Project>("/projects", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  createDemoProject(): Promise<Project> {
    return this.request<Project>("/projects/demo", { method: "POST" });
  }

  listPapers(projectId: string, params?: { q?: string; status?: PaperStatus }): Promise<ApiPaper[]> {
    const query = new URLSearchParams();
    if (params?.q) query.set("q", params.q);
    if (params?.status) query.set("status", params.status);
    const suffix = query.toString() ? `?${query.toString()}` : "";
    return this.request<ApiPaper[]>(`/projects/${projectId}/papers${suffix}`);
  }

  uploadPapers(projectId: string, files: File[]): Promise<ApiPaper[]> {
    const form = new FormData();
    for (const file of files) {
      form.append("files", file);
    }
    return this.request<ApiPaper[]>(`/projects/${projectId}/papers/upload`, {
      method: "POST",
      body: form,
    });
  }

  importBibtex(projectId: string, content: string): Promise<ApiPaper[]> {
    return this.request<ApiPaper[]>(`/projects/${projectId}/papers/import-bibtex`, {
      method: "POST",
      body: JSON.stringify({ content }),
    });
  }

  updatePaper(
    paperId: string,
    payload: Partial<{
      title: string;
      authors: string[];
      year: number | null;
      venue: string | null;
      doi: string | null;
      status: PaperStatus;
      tags: string[];
      sectionsFound: string[];
    }>
  ): Promise<ApiPaper> {
    return this.request<ApiPaper>(`/papers/${paperId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  }

  deletePaper(paperId: string): Promise<void> {
    return this.request<void>(`/papers/${paperId}`, { method: "DELETE" });
  }

  getParseStatus(paperId: string): Promise<ParseStatusResponse> {
    return this.request<ParseStatusResponse>(`/papers/${paperId}/parse-status`);
  }

  listPassages(paperId: string): Promise<Passage[]> {
    return this.request<Passage[]>(`/papers/${paperId}/passages`);
  }

  getSignedPdfUrl(paperId: string): Promise<{ paperId: string; url: string; expiresInSeconds: number }> {
    return this.request(`/papers/${paperId}/signed-url`);
  }

  getMatrix(projectId: string): Promise<LiveMatrixResponse> {
    return this.request<LiveMatrixResponse>(`/projects/${projectId}/matrix`);
  }

  buildMatrix(projectId: string, force = false): Promise<LiveMatrixResponse> {
    return this.request<LiveMatrixResponse>(
      `/projects/${projectId}/matrix/build?force=${force ? "true" : "false"}`,
      { method: "POST" }
    );
  }

  addMatrixColumn(
    projectId: string,
    payload: { name: string; definition?: string; weight?: number }
  ): Promise<LiveMatrixResponse["columns"][number]> {
    return this.request(`/projects/${projectId}/matrix/columns`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  updateMatrixCell(
    cellId: string,
    payload: {
      value: string;
      tone?: "strong" | "limited" | "weak" | "not_reported";
      confidence?: "high" | "medium" | "low";
    }
  ): Promise<LiveMatrixResponse["cells"][number]> {
    return this.request(`/matrix/cells/${cellId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  }

  askMatrix(projectId: string, query: string): Promise<AskMatrixResponse> {
    return this.request<AskMatrixResponse>(`/projects/${projectId}/matrix/ask`, {
      method: "POST",
      body: JSON.stringify({ query }),
    });
  }

  listReviews(projectId: string): Promise<LiveReviewResponse[]> {
    return this.request<LiveReviewResponse[]>(`/projects/${projectId}/reviews`);
  }

  createReview(
    projectId: string,
    payload: {
      title: string;
      structure: ReviewGoal;
      citationStyle: CitationStyle;
      explainMode: ExplainMode;
    }
  ): Promise<LiveReviewResponse> {
    return this.request<LiveReviewResponse>(`/projects/${projectId}/reviews`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  getReview(reviewId: string): Promise<LiveReviewResponse> {
    return this.request<LiveReviewResponse>(`/reviews/${reviewId}`);
  }

  generateReviewSection(reviewId: string, sectionId: string): Promise<LiveReviewResponse> {
    return this.request<LiveReviewResponse>(
      `/reviews/${reviewId}/sections/${sectionId}/generate`,
      { method: "POST" }
    );
  }

  generateAllReviewSections(reviewId: string): Promise<LiveReviewResponse> {
    return this.request<LiveReviewResponse>(`/reviews/${reviewId}/generate-all`, {
      method: "POST",
    });
  }

  updateSentence(sentenceId: string, text: string): Promise<LiveReviewSentence> {
    return this.request<LiveReviewSentence>(`/sentences/${sentenceId}`, {
      method: "PATCH",
      body: JSON.stringify({ text }),
    });
  }

  rewriteSentence(
    sentenceId: string,
    mode: "simplify" | "expand" | "shorten"
  ): Promise<LiveReviewSentence> {
    return this.request<LiveReviewSentence>(`/sentences/${sentenceId}/rewrite`, {
      method: "POST",
      body: JSON.stringify({ mode }),
    });
  }

  verifyAllPapers(projectId: string): Promise<
    {
      paperId: string;
      doi: string | null;
      registry: string;
      verified: boolean;
      retracted: boolean;
      predatoryVenueFlag: boolean;
      note: string;
    }[]
  > {
    return this.request(`/projects/${projectId}/verify-all`, { method: "POST" });
  }

  getPaperTrustReport(paperId: string): Promise<TrustReportResponse> {
    return this.request<TrustReportResponse>(`/papers/${paperId}/trust-report`);
  }

  listClaims(projectId: string): Promise<ClaimAnalysisItem[]> {
    return this.request<ClaimAnalysisItem[]>(`/projects/${projectId}/claims`);
  }

  analyzeClaims(projectId: string): Promise<ClaimAnalysisItem[]> {
    return this.request<ClaimAnalysisItem[]>(`/projects/${projectId}/claims/analyze`, {
      method: "POST",
    });
  }

  addCustomClaim(projectId: string, statement: string): Promise<ClaimAnalysisItem[]> {
    return this.request<ClaimAnalysisItem[]>(`/projects/${projectId}/claims`, {
      method: "POST",
      body: JSON.stringify({ statement }),
    });
  }

  getHeadToHead(projectId: string, paperA: string, paperB: string): Promise<HeadToHeadResponse> {
    return this.request<HeadToHeadResponse>(
      `/projects/${projectId}/compare/head-to-head?paper_a=${encodeURIComponent(paperA)}&paper_b=${encodeURIComponent(paperB)}`
    );
  }

  checkReviewOriginality(reviewId: string): Promise<OriginalityCheckResponse> {
    return this.request<OriginalityCheckResponse>(`/reviews/${reviewId}/originality-check`, {
      method: "POST",
    });
  }

  getInsights(projectId: string): Promise<ProjectInsightsResponse> {
    return this.request<ProjectInsightsResponse>(`/projects/${projectId}/insights`);
  }

  getLearningKit(paperId: string): Promise<LearningKitResponse> {
    return this.request<LearningKitResponse>(`/papers/${paperId}/learning-kit`);
  }

  listComments(projectId: string): Promise<ProjectComment[]> {
    return this.request<ProjectComment[]>(`/projects/${projectId}/comments`);
  }

  addComment(
    projectId: string,
    payload: { targetType: "paper" | "cell" | "sentence" | "section"; targetId: string; body: string }
  ): Promise<ProjectComment> {
    return this.request<ProjectComment>(`/projects/${projectId}/comments`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  deleteComment(commentId: string): Promise<void> {
    return this.request<void>(`/comments/${commentId}`, { method: "DELETE" });
  }

  listMembers(projectId: string): Promise<WorkspaceMemberItem[]> {
    return this.request<WorkspaceMemberItem[]>(`/projects/${projectId}/members`);
  }

  inviteMember(
    projectId: string,
    payload: { email: string; role: "owner" | "editor" | "viewer" }
  ): Promise<WorkspaceMemberItem> {
    return this.request<WorkspaceMemberItem>(`/projects/${projectId}/members`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  enableShareLink(projectId: string): Promise<{ projectId: string; shareToken: string }> {
    return this.request(`/projects/${projectId}/share`, { method: "POST" });
  }

  revokeShareLink(projectId: string): Promise<void> {
    return this.request<void>(`/projects/${projectId}/share`, { method: "DELETE" });
  }
}

export function createReviewLensClient(config: ApiClientConfig): ReviewLensClient {
  return new ReviewLensClient(config);
}
