"use client";

import { APP_NAME, type StepNumber } from "@reviewlens/shared";
import {
  BookOpenCheck,
  Download,
  FileText,
  Home,
  Library,
  Lightbulb,
  Menu,
  PanelRightOpen,
  Settings,
  SlidersHorizontal,
  Table2,
  Users,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ExplainPanel } from "./explain-panel";
import { usePrefs } from "./prefs-provider";
import { StepBar } from "./step-bar";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";

const NAV_ITEMS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/library", label: "Library", icon: Library },
  { href: "/compare", label: "Compare", icon: Table2 },
  { href: "/insights", label: "Insights", icon: Lightbulb },
  { href: "/write", label: "Write", icon: FileText },
  { href: "/export", label: "Export", icon: Download },
  { href: "/team", label: "Team", icon: Users },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({
  children,
  currentStep = 2,
  pageTitle,
  advancedContent,
}: {
  children: ReactNode;
  currentStep?: StepNumber;
  pageTitle: string;
  advancedContent?: ReactNode;
}) {
  const pathname = usePathname();
  const { inspectorOpen, setInspectorOpen, advancedOpen, setAdvancedOpen, explainMode } =
    usePrefs();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [apiStatus, setApiStatus] = useState<"checking" | "online" | "offline">("checking");

  useEffect(() => {
    const apiBase = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";
    let active = true;
    fetch(`${apiBase}/health`)
      .then((res) => (res.ok ? "online" : "offline"))
      .catch(() => "offline")
      .then((status) => {
        if (active) setApiStatus(status as "online" | "offline");
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Top header */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-border bg-surface px-4 sm:px-5">
        <div className="flex items-center gap-3">
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            onClick={() => setMobileMenuOpen((v) => !v)}
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </Button>
          <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-[9px] bg-primary text-primary-foreground">
              <BookOpenCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-base text-foreground">{APP_NAME}</span>
          </Link>
          <span className="hidden text-border-strong sm:inline" aria-hidden="true">
            /
          </span>
          <span className="hidden truncate text-sm font-medium text-muted sm:inline">
            {pageTitle}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Badge
            variant={apiStatus === "online" ? "success" : apiStatus === "offline" ? "neutral" : "primary"}
            className="hidden sm:inline-flex"
          >
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                apiStatus === "online"
                  ? "bg-success"
                  : apiStatus === "offline"
                    ? "bg-subtle"
                    : "bg-primary"
              )}
              aria-hidden="true"
            />
            {apiStatus === "online"
              ? "API Online"
              : apiStatus === "offline"
                ? "API Offline · Demo"
                : "Connecting…"}
          </Badge>

          <Badge variant="primary" className="hidden md:inline-flex">
            {explainMode.charAt(0).toUpperCase() + explainMode.slice(1)}
          </Badge>

          <Button
            variant={advancedOpen ? "soft" : "secondary"}
            size="sm"
            onClick={() => setAdvancedOpen(!advancedOpen)}
            aria-expanded={advancedOpen}
            aria-controls="advanced-drawer"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Advanced</span>
          </Button>

          {!inspectorOpen && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setInspectorOpen(true)}
              aria-label="Open Explain and Source panel"
            >
              <PanelRightOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Sources</span>
            </Button>
          )}
        </div>
      </header>

      {/* Guided 3-step bar */}
      <StepBar currentStep={currentStep} />

      {/* Progressive disclosure Advanced drawer */}
      {advancedOpen && (
        <section
          id="advanced-drawer"
          aria-label="Advanced controls"
          className="border-b border-border bg-surface-muted/70 px-4 py-3 sm:px-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-muted">
              {advancedContent ?? (
                <span>
                  <strong className="text-foreground">Advanced controls:</strong> Strict citation
                  enforcement (<code className="font-mono text-primary">no source, no sentence</code>
                  ), custom column weights, Crossref/OpenAlex verification rules, and RAG passage
                  limits appear here per screen as later phases ship.
                </span>
              )}
            </div>
            <Button variant="ghost" size="sm" onClick={() => setAdvancedOpen(false)}>
              Close
            </Button>
          </div>
        </section>
      )}

      {/* Main 3-column workspace */}
      <div className="flex flex-1 flex-col lg:flex-row">
        {/* Sidebar nav */}
        <aside
          aria-label="Primary navigation"
          className={cn(
            "border-b border-border bg-surface md:block md:w-52 md:shrink-0 md:border-b-0 md:border-e",
            mobileMenuOpen ? "block" : "hidden"
          )}
        >
          <nav className="flex flex-col gap-1 p-3">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active =
                item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2.5 rounded-[10px] px-3 py-2 text-sm font-medium transition-colors",
                    active
                      ? "bg-primary-soft text-primary"
                      : "text-muted hover:bg-surface-muted hover:text-foreground"
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
          <div className="mx-3 mt-2 rounded-[12px] border border-border bg-surface-muted/60 p-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-primary">
              Phase 1 Shell
            </p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              Monorepo &amp; design system ready. Demo matrix shown with preview data.
            </p>
          </div>
        </aside>

        {/* Page content */}
        <main id="main-content" className="min-w-0 flex-1 p-4 sm:p-6">
          {children}
        </main>

        {/* Persistent right-side Explain / Source panel */}
        <ExplainPanel />
      </div>
    </div>
  );
}
