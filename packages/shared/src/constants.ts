import type {
  AcademicLevel,
  CitationStyle,
  DemoComparisonSnapshot,
  ExplainMode,
  PlanLimit,
  ReviewGoal,
} from "./types.js";

export const APP_NAME = "ReviewLens";
export const APP_TAGLINE =
  "Compare research papers side by side and write literature reviews where every sentence links to its exact source.";

export const CITATION_STYLES: CitationStyle[] = ["APA", "IEEE", "MLA", "Harvard", "Chicago"];

export const EXPLAIN_MODES: { id: ExplainMode; label: string; description: string }[] = [
  { id: "simple", label: "Simple", description: "Plain-language summary for quick understanding" },
  { id: "standard", label: "Standard", description: "Balanced academic explanation for coursework" },
  { id: "expert", label: "Expert", description: "Methodological rigor and statistical nuances" },
];

export const ACADEMIC_LEVELS: {
  id: AcademicLevel;
  label: string;
  defaultCitationStyle: CitationStyle;
  defaultExplainMode: ExplainMode;
}[] = [
  { id: "school", label: "School Student", defaultCitationStyle: "APA", defaultExplainMode: "simple" },
  { id: "ug", label: "Undergraduate (UG)", defaultCitationStyle: "IEEE", defaultExplainMode: "simple" },
  { id: "pg", label: "Postgraduate (PG)", defaultCitationStyle: "APA", defaultExplainMode: "standard" },
  { id: "phd", label: "PhD Scholar", defaultCitationStyle: "IEEE", defaultExplainMode: "expert" },
  { id: "researcher", label: "Supervisor / Researcher", defaultCitationStyle: "APA", defaultExplainMode: "expert" },
];

export const REVIEW_GOALS: { id: ReviewGoal; label: string; defaultLengthWords: number }[] = [
  { id: "assignment", label: "Assignment", defaultLengthWords: 1200 },
  { id: "thesis", label: "Thesis Chapter", defaultLengthWords: 5000 },
  { id: "journal", label: "Journal Related Work", defaultLengthWords: 2000 },
  { id: "survey", label: "Survey Paper", defaultLengthWords: 6000 },
  { id: "prisma", label: "PRISMA Systematic Review", defaultLengthWords: 4500 },
];

export const GUIDED_STEPS = [
  { step: 1 as const, label: "Add papers", href: "/library", short: "Papers" },
  { step: 2 as const, label: "Compare", href: "/compare", short: "Matrix" },
  { step: 3 as const, label: "Generate review", href: "/write", short: "Review" },
];

export const PLAN_LIMITS: PlanLimit[] = [
  {
    tier: "free",
    label: "Free",
    priceInrMonthly: 0,
    maxProjects: 3,
    maxPapersPerProject: 10,
    highlights: ["3 projects, 10 papers each", "Evidence-linked matrix", "APA & IEEE exports"],
  },
  {
    tier: "student",
    label: "Student",
    priceInrMonthly: 299,
    maxProjects: null,
    maxPapersPerProject: null,
    highlights: [
      "Unlimited papers & projects",
      "All templates incl. PRISMA",
      "Insights, gaps & tutor mode",
    ],
  },
  {
    tier: "team",
    label: "Team / University",
    priceInrMonthly: 1499,
    maxProjects: null,
    maxPapersPerProject: null,
    highlights: ["Shared workspaces & roles", "Supervisor review mode", "Admin dashboard"],
  },
];

/**
 * Preview snapshot for Phase 1 UI shell verification (explicitly labeled as demo data).
 * Phase 2/3 replaces this with live backend data stored in PostgreSQL / SQLite.
 */
export const DEMO_SNAPSHOT: DemoComparisonSnapshot = {
  project: {
    id: "demo-solar-forecasting",
    workspaceId: "demo-ws",
    title: "Demo: Transformer vs. LSTM for Solar Power Forecasting",
    description: "Preloaded 5-paper starter matrix showing evidence-linked cells and fairness warnings.",
    goal: "thesis",
    citationStyle: "IEEE",
    explainMode: "standard",
    isDemo: true,
    paperCount: 5,
    updatedAt: "2026-12-20T08:00:00Z",
    createdAt: "2026-12-20T08:00:00Z",
  },
  papers: [
    {
      id: "p1",
      projectId: "demo-solar-forecasting",
      title: "SolarFormer: Multi-Horizon PV Forecasting with Patch Attention",
      authors: ["A. Sharma", "R. Nair"],
      year: 2024,
      venue: "IEEE Transactions on Sustainable Energy",
      doi: "10.1109/demo.2024.001",
      arxivId: null,
      source: "demo",
      fileUrl: null,
      parseStatus: "ready",
      parseProgress: 100,
      status: "included",
      tags: ["Transformer", "India"],
      pageCount: 14,
      estimatedReadMinutes: 22,
      qualityScore: 91,
      reproducibility: {
        codeAvailable: true,
        datasetAvailable: true,
        sampleSizeReported: true,
        baselinesIncluded: true,
        statisticalTestsReported: true,
      },
      verifiedReference: true,
      retractedAlert: false,
      createdAt: "2026-12-20T08:00:00Z",
    },
    {
      id: "p2",
      projectId: "demo-solar-forecasting",
      title: "Bi-LSTM with Weather Fusion for Rooftop Solar Grids",
      authors: ["M. Patel", "S. Kulkarni"],
      year: 2023,
      venue: "Applied Energy",
      doi: "10.1016/demo.2023.002",
      arxivId: null,
      source: "demo",
      fileUrl: null,
      parseStatus: "ready",
      parseProgress: 100,
      status: "included",
      tags: ["LSTM", "Weather"],
      pageCount: 11,
      estimatedReadMinutes: 18,
      qualityScore: 76,
      reproducibility: {
        codeAvailable: false,
        datasetAvailable: true,
        sampleSizeReported: true,
        baselinesIncluded: true,
        statisticalTestsReported: false,
      },
      verifiedReference: true,
      retractedAlert: false,
      createdAt: "2026-12-20T08:00:00Z",
    },
    {
      id: "p3",
      projectId: "demo-solar-forecasting",
      title: "Lightweight Informer Variants for Edge Solar Inverters",
      authors: ["K. Rao", "L. Chen"],
      year: 2024,
      venue: "Renewable Energy",
      doi: "10.1016/demo.2024.003",
      arxivId: null,
      source: "demo",
      fileUrl: null,
      parseStatus: "ready",
      parseProgress: 100,
      status: "included",
      tags: ["Edge AI", "Transformer"],
      pageCount: 9,
      estimatedReadMinutes: 15,
      qualityScore: 68,
      reproducibility: {
        codeAvailable: true,
        datasetAvailable: false,
        sampleSizeReported: true,
        baselinesIncluded: true,
        statisticalTestsReported: false,
      },
      verifiedReference: true,
      retractedAlert: false,
      createdAt: "2026-12-20T08:00:00Z",
    },
  ],
  columns: [
    { id: "c-method", projectId: "demo-solar-forecasting", name: "Method", key: "method", definition: "Core forecasting architecture", weight: 8, order: 1, isCustom: false },
    { id: "c-dataset", projectId: "demo-solar-forecasting", name: "Dataset", key: "dataset", definition: "Data source and horizon", weight: 9, order: 2, isCustom: false },
    { id: "c-results", projectId: "demo-solar-forecasting", name: "Key Result", key: "results", definition: "Primary reported error metric", weight: 10, order: 3, isCustom: false },
    { id: "c-stats", projectId: "demo-solar-forecasting", name: "Stat Tests", key: "stat_tests", definition: "Significance testing reported", weight: 6, order: 4, isCustom: false },
  ],
  cells: [
    { id: "p1-method", paperId: "p1", columnId: "c-method", value: "Patch-based Transformer", tone: "strong", confidence: "high", passageIds: ["P1-S3-01"], userEdited: false },
    { id: "p1-dataset", paperId: "p1", columnId: "c-dataset", value: "NIWE India 5-site (15 min)", tone: "strong", confidence: "high", passageIds: ["P1-S4-02"], userEdited: false },
    { id: "p1-results", paperId: "p1", columnId: "c-results", value: "RMSE 0.041 (24h horizon)", tone: "strong", confidence: "high", passageIds: ["P1-S5-04"], userEdited: false },
    { id: "p1-stats", paperId: "p1", columnId: "c-stats", value: "Diebold-Mariano (p < 0.01)", tone: "strong", confidence: "high", passageIds: ["P1-S5-07"], userEdited: false },
    { id: "p2-method", paperId: "p2", columnId: "c-method", value: "Bi-LSTM + Attention", tone: "strong", confidence: "high", passageIds: ["P2-S3-02"], userEdited: false },
    { id: "p2-dataset", paperId: "p2", columnId: "c-dataset", value: "Pune Rooftop (hourly)", tone: "limited", confidence: "medium", passageIds: ["P2-S4-01"], warning: "Different sampling interval than P1", userEdited: false },
    { id: "p2-results", paperId: "p2", columnId: "c-results", value: "MAE 0.058 (24h horizon)", tone: "limited", confidence: "high", passageIds: ["P2-S5-02"], warning: "Reports MAE instead of RMSE", userEdited: false },
    { id: "p2-stats", paperId: "p2", columnId: "c-stats", value: "Not reported", tone: "not_reported", confidence: "low", passageIds: [], userEdited: false },
    { id: "p3-method", paperId: "p3", columnId: "c-method", value: "Pruned Informer", tone: "strong", confidence: "high", passageIds: ["P3-S3-01"], userEdited: false },
    { id: "p3-dataset", paperId: "p3", columnId: "c-dataset", value: "Private Utility Log", tone: "weak", confidence: "medium", passageIds: ["P3-S4-01"], warning: "Dataset unavailable for replication", userEdited: false },
    { id: "p3-results", paperId: "p3", columnId: "c-results", value: "RMSE 0.064 (6h horizon)", tone: "weak", confidence: "medium", passageIds: ["P3-S5-01"], warning: "Shorter horizon (6h vs 24h)", userEdited: false },
    { id: "p3-stats", paperId: "p3", columnId: "c-stats", value: "Not reported", tone: "not_reported", confidence: "low", passageIds: [], userEdited: false },
  ],
  passages: {
    "P1-S3-01": { id: "P1-S3-01", paperId: "p1", section: "Method", text: "We divide 7-day irradiance series into 16-step non-overlapping patches and apply multi-head self-attention with exogenous cloud-cover tokens.", page: 4, bbox: { x0: 72, y0: 210, x1: 520, y1: 274 }, tokenCount: 24 },
    "P1-S4-02": { id: "P1-S4-02", paperId: "p1", section: "Dataset", text: "Experiments use 15-minute measurements from five NIWE solar monitoring stations across Rajasthan, Gujarat, and Tamil Nadu (2019–2023).", page: 6, bbox: { x0: 72, y0: 140, x1: 520, y1: 196 }, tokenCount: 22 },
    "P1-S5-04": { id: "P1-S5-04", paperId: "p1", section: "Results", text: "At the 24-hour horizon, SolarFormer achieves a normalized RMSE of 0.041, outperforming the Bi-LSTM baseline (0.056) across all five stations.", page: 9, bbox: { x0: 72, y0: 310, x1: 520, y1: 368 }, tokenCount: 25 },
    "P1-S5-07": { id: "P1-S5-07", paperId: "p1", section: "Results", text: "Diebold-Mariano tests confirm the error reduction is statistically significant at p < 0.01 for every site evaluated.", page: 10, bbox: { x0: 72, y0: 185, x1: 520, y1: 230 }, tokenCount: 19 },
    "P2-S3-02": { id: "P2-S3-02", paperId: "p2", section: "Method", text: "A two-layer bidirectional LSTM processes lagged PV output while an additive attention layer weights temperature and humidity readings.", page: 4, bbox: { x0: 68, y0: 290, x1: 518, y1: 344 }, tokenCount: 22 },
    "P2-S4-01": { id: "P2-S4-01", paperId: "p2", section: "Dataset", text: "Data were collected hourly from a single 120 kW rooftop array in Pune over 18 months.", page: 5, bbox: { x0: 68, y0: 160, x1: 518, y1: 204 }, tokenCount: 18 },
    "P2-S5-02": { id: "P2-S5-02", paperId: "p2", section: "Results", text: "The weather-fused Bi-LSTM achieves a normalized MAE of 0.058 over 24-hour forecasts; RMSE values are not provided.", page: 8, bbox: { x0: 68, y0: 250, x1: 518, y1: 298 }, tokenCount: 21 },
    "P3-S3-01": { id: "P3-S3-01", paperId: "p3", section: "Method", text: "Structured pruning removes 40% of ProbSparse attention heads to fit within a 4 MB microcontroller budget.", page: 3, bbox: { x0: 70, y0: 410, x1: 515, y1: 454 }, tokenCount: 18 },
    "P3-S4-01": { id: "P3-S4-01", paperId: "p3", section: "Dataset", text: "Evaluation is conducted on a proprietary utility log that cannot be released publicly due to NDA restrictions.", page: 5, bbox: { x0: 70, y0: 120, x1: 515, y1: 168 }, tokenCount: 20 },
    "P3-S5-01": { id: "P3-S5-01", paperId: "p3", section: "Results", text: "On 6-hour ahead forecasts, the pruned Informer records an RMSE of 0.064 with 11 ms inference latency.", page: 7, bbox: { x0: 70, y0: 220, x1: 515, y1: 266 }, tokenCount: 19 },
  },
  warnings: [
    {
      id: "w-metric",
      severity: "amber",
      category: "metric",
      title: "Metrics are not directly comparable",
      detail: "P1 and P3 report RMSE while P2 reports only MAE. Avoid ranking P2 directly without normalizing.",
      affectedPaperIds: ["p1", "p2", "p3"],
    },
    {
      id: "w-horizon",
      severity: "red",
      category: "split",
      title: "Forecast horizon mismatch (6h vs 24h)",
      detail: "P3 evaluates a 6-hour horizon, which is substantially easier than the 24-hour horizon used in P1 and P2.",
      affectedPaperIds: ["p1", "p3"],
    },
  ],
  sampleReviewSentence: {
    text: "Across multi-site Indian solar records, patch-based attention reduced 24-hour normalized RMSE to 0.041 compared with 0.056 for a Bi-LSTM baseline, with statistical significance confirmed by Diebold-Mariano testing (p < 0.01).",
    passageIds: ["P1-S5-04", "P1-S5-07"],
    verified: true,
    explanations: {
      simple: "A newer attention-based model predicted tomorrow's solar power much more accurately than an older LSTM model across five stations in India, and the improvement was not due to luck.",
      standard: "SolarFormer outperformed the Bi-LSTM baseline on 24-hour ahead PV forecasts across five NIWE stations (RMSE 0.041 vs 0.056), validated with Diebold-Mariano tests at p < 0.01.",
      expert: "Using 15-minute multi-site NIWE telemetry (2019–2023), patch tokenization with exogenous cloud-cover tokens yielded a statistically significant 26.8% nRMSE reduction over Bi-LSTM (DM test, p < 0.01); however, direct comparison against P2/P3 requires harmonizing metric and horizon.",
      hindi: "पाँच भारतीय सौर केंद्रों के डेटा पर, नए पैच-अटेंशन मॉडल ने 24 घंटे के सौर उत्पादन के पूर्वानुमान में पुराने Bi-LSTM मॉडल की तुलना में अधिक सटीकता (RMSE 0.041 बनाम 0.056) दिखाई, और सांख्यिकीय परीक्षण (p < 0.01) ने पुष्टि की कि यह सुधार विश्वसनीय है।",
    },
  },
};
