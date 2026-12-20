/**
 * ReviewLens shared domain types.
 * Mirrors the PostgreSQL schema and /api/v1 REST contracts.
 */

export type AcademicLevel = "school" | "ug" | "pg" | "phd" | "researcher";
export type ReviewGoal = "assignment" | "thesis" | "journal" | "survey" | "prisma";
export type CitationStyle = "APA" | "IEEE" | "MLA" | "Harvard" | "Chicago";
export type ExplainMode = "simple" | "standard" | "expert";
export type LanguageCode = "en" | "hi";
export type ThemePreference = "system" | "light" | "dark";
export type PlanTier = "free" | "student" | "team";
export type WorkspaceRole = "owner" | "editor" | "viewer";
export type PaperStatus = "to_read" | "reading" | "included" | "excluded";
export type ParseStatus = "queued" | "parsing" | "ocr" | "extracting" | "ready" | "failed";
export type ConfidenceLevel = "high" | "medium" | "low";
export type EvidenceTone = "strong" | "limited" | "weak" | "not_reported";
export type ClaimStance = "supports" | "opposes" | "not_addressed";
export type ReviewStatus = "outline" | "drafting" | "ready" | "exported";
export type ExportFormat = "docx" | "pdf" | "latex" | "markdown" | "xlsx" | "csv" | "slides";
export type StepNumber = 1 | 2 | 3;

export interface BoundingBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface User {
  id: string;
  email: string;
  fullName: string;
  academicLevel: AcademicLevel;
  defaultGoal: ReviewGoal;
  defaultCitationStyle: CitationStyle;
  explainMode: ExplainMode;
  language: LanguageCode;
  plan: PlanTier;
  createdAt: string;
}

export interface Workspace {
  id: string;
  name: string;
  ownerId: string;
  plan: PlanTier;
  createdAt: string;
}

export interface WorkspaceMember {
  id: string;
  workspaceId: string;
  userId: string;
  role: WorkspaceRole;
  joinedAt: string;
}

export interface Project {
  id: string;
  workspaceId: string;
  title: string;
  description: string;
  goal: ReviewGoal;
  citationStyle: CitationStyle;
  explainMode: ExplainMode;
  isDemo: boolean;
  paperCount: number;
  updatedAt: string;
  createdAt: string;
}

export interface ReproducibilityChecklist {
  codeAvailable: boolean;
  datasetAvailable: boolean;
  sampleSizeReported: boolean;
  baselinesIncluded: boolean;
  statisticalTestsReported: boolean;
}

export interface Paper {
  id: string;
  projectId: string;
  title: string;
  authors: string[];
  year: number | null;
  venue: string | null;
  doi: string | null;
  arxivId: string | null;
  source: "upload" | "doi" | "arxiv" | "openalex" | "semantic_scholar" | "pubmed" | "bibtex" | "demo";
  fileUrl: string | null;
  parseStatus: ParseStatus;
  parseProgress: number;
  status: PaperStatus;
  tags: string[];
  pageCount: number | null;
  estimatedReadMinutes: number | null;
  qualityScore: number; // 0-100
  reproducibility: ReproducibilityChecklist;
  verifiedReference: boolean;
  retractedAlert: boolean;
  createdAt: string;
}

export interface Passage {
  id: string;
  paperId: string;
  section: string;
  text: string;
  page: number;
  bbox: BoundingBox | null;
  tokenCount: number;
}

export interface Extraction {
  id: string;
  paperId: string;
  field:
    | "problem"
    | "method"
    | "dataset"
    | "metrics"
    | "results"
    | "sample_size"
    | "limitations"
    | "future_work";
  value: string;
  confidence: ConfidenceLevel;
  passageIds: string[];
  userEdited: boolean;
  updatedAt: string;
}

export interface MatrixColumn {
  id: string;
  projectId: string;
  name: string;
  key: string;
  definition: string;
  weight: number; // 0-10
  order: number;
  isCustom: boolean;
}

export interface MatrixCell {
  id: string;
  paperId: string;
  columnId: string;
  value: string;
  tone: EvidenceTone;
  confidence: ConfidenceLevel;
  passageIds: string[];
  warning?: string;
  userEdited: boolean;
}

export interface Claim {
  id: string;
  projectId: string;
  statement: string;
  consensusStatus: "consensus" | "mixed" | "contradiction" | "insufficient";
}

export interface ClaimLink {
  id: string;
  paperId: string;
  claimId: string;
  stance: ClaimStance;
  passageIds: string[];
  note: string;
}

export interface FairComparisonWarning {
  id: string;
  severity: "amber" | "red";
  category: "dataset" | "metric" | "split" | "sample_size" | "baseline";
  title: string;
  detail: string;
  affectedPaperIds: string[];
}

export interface ReviewSentence {
  id: string;
  sectionId: string;
  text: string;
  passageIds: string[];
  verified: boolean;
  userEdited: boolean;
}

export interface ReviewSection {
  id: string;
  reviewId: string;
  heading: string;
  order: number;
  sentences: ReviewSentence[];
}

export interface Review {
  id: string;
  projectId: string;
  title: string;
  structure: ReviewGoal;
  citationStyle: CitationStyle;
  explainMode: ExplainMode;
  status: ReviewStatus;
  sections: ReviewSection[];
  updatedAt: string;
}

export interface VerifiedReference {
  id: string;
  paperId: string;
  doi: string | null;
  registry: "crossref" | "openalex" | "pubmed" | "unverified";
  verified: boolean;
  retracted: boolean;
  predatoryVenueFlag: boolean;
  checkedAt: string;
}

export interface CommentItem {
  id: string;
  projectId: string;
  targetType: "paper" | "cell" | "sentence" | "section";
  targetId: string;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface ExportJob {
  id: string;
  projectId: string;
  format: ExportFormat;
  status: "queued" | "processing" | "ready" | "failed";
  downloadUrl: string | null;
  createdAt: string;
}

export interface Subscription {
  id: string;
  userId: string;
  plan: PlanTier;
  status: "active" | "trial" | "cancelled";
  razorpaySubscriptionId: string | null;
  renewsAt: string | null;
}

export interface UsageEvent {
  id: string;
  userId: string;
  action: string;
  metadata: Record<string, string | number | boolean>;
  createdAt: string;
}

export interface HealthResponse {
  status: "ok";
  service: string;
  version: string;
  environment: string;
  features: {
    databaseMode: "postgres" | "sqlite_fallback";
    jobsMode: "redis" | "inline_fallback";
    aiConfigured: boolean;
    grobidConfigured: boolean;
  };
}

export interface PlanLimit {
  tier: PlanTier;
  label: string;
  priceInrMonthly: number;
  maxProjects: number | null;
  maxPapersPerProject: number | null;
  highlights: string[];
}

export interface DemoComparisonSnapshot {
  project: Project;
  papers: Paper[];
  columns: MatrixColumn[];
  cells: MatrixCell[];
  passages: Record<string, Passage>;
  warnings: FairComparisonWarning[];
  sampleReviewSentence: {
    text: string;
    passageIds: string[];
    verified: boolean;
    explanations: {
      simple: string;
      standard: string;
      expert: string;
      hindi: string;
    };
  };
}
