import { APP_TAGLINE, DEMO_SNAPSHOT } from "@reviewlens/shared";
import { ArrowRight, Plus, ShieldCheck, Sparkles, Upload } from "lucide-react";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { ComparisonMatrixPreview } from "@/components/comparison-matrix-preview";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function HomePage() {
  return (
    <AppShell currentStep={2} pageTitle="Home">
      <div className="mx-auto flex max-w-6xl flex-col gap-6">
        {/* Compact comparison-first header with single primary action */}
        <section className="flex flex-col justify-between gap-4 rounded-[16px] border border-border bg-surface p-5 shadow-xs sm:flex-row sm:items-center sm:p-6">
          <div className="max-w-2xl">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge variant="accent">
                <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                Evidence-linked · No source, no sentence
              </Badge>
              <Badge variant="neutral">Phase 1 · Design system live</Badge>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Compare papers first. Write reviews you can prove.
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">{APP_TAGLINE}</p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2.5">
            <Link
              href="/library"
              className="inline-flex h-11 items-center gap-2 rounded-[10px] bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-xs transition-colors hover:bg-primary-hover"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>New Review</span>
            </Link>
            <Link
              href="/compare"
              className="inline-flex h-11 items-center gap-2 rounded-[10px] border border-border bg-surface px-4 text-sm font-medium text-foreground transition-colors hover:bg-surface-muted"
            >
              <span>Try demo matrix</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </section>

        {/* Main comparison-first surface */}
        <ComparisonMatrixPreview compact />

        {/* Quick next steps + starter project card */}
        <section className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle>Recent project</CardTitle>
              <CardDescription>{DEMO_SNAPSHOT.project.title}</CardDescription>
            </CardHeader>
            <CardContent className="flex items-center justify-between text-xs text-muted">
              <span>{DEMO_SNAPSHOT.project.paperCount} papers · {DEMO_SNAPSHOT.project.citationStyle}</span>
              <Link href="/compare" className="font-semibold text-primary hover:underline">
                Open matrix →
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Upload className="h-4 w-4 text-accent" aria-hidden="true" />
                Start with your PDFs
              </CardTitle>
              <CardDescription>
                Upload papers, paste a DOI or arXiv ID, or import BibTeX/RIS.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Link href="/library" className="text-xs font-semibold text-primary hover:underline">
                Go to Step 1: Add papers →
              </Link>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
                Made for Indian students
              </CardTitle>
              <CardDescription>
                Switch Simple, Standard, Expert, or हिन्दी explanations in the right panel anytime.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Link href="/settings" className="text-xs font-semibold text-primary hover:underline">
                Customize accessibility &amp; theme →
              </Link>
            </CardContent>
          </Card>
        </section>
      </div>
    </AppShell>
  );
}
