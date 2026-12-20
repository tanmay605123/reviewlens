"use client";

import { CITATION_STYLES, EXPLAIN_MODES, PLAN_LIMITS } from "@reviewlens/shared";
import { Check, Download, Eye, Languages, Monitor, Moon, Sun, Trash2, Type } from "lucide-react";
import { useState } from "react";
import { AppShell } from "@/components/app-shell";
import { usePrefs } from "@/components/prefs-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { API_BASE_URL, getStoredToken } from "@/lib/api";
import { cn } from "@/lib/utils";

export default function SettingsPage() {
  const {
    theme,
    setTheme,
    highContrast,
    setHighContrast,
    dyslexicFont,
    setDyslexicFont,
    explainMode,
    setExplainMode,
    language,
    setLanguage,
    citationStyle,
    setCitationStyle,
  } = usePrefs();
  const [privacyMsg, setPrivacyMsg] = useState<string | null>(null);

  const handleExportData = async () => {
    const token = getStoredToken();
    if (!token) {
      setPrivacyMsg("Sign in on the Library page to export your account data.");
      return;
    }
    const res = await fetch(`${API_BASE_URL}/account/export-data`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) {
      setPrivacyMsg("Could not export account data.");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "reviewlens-data-export.json";
    a.click();
    URL.revokeObjectURL(url);
    setPrivacyMsg("Downloaded reviewlens-data-export.json.");
  };

  const handleDeleteAll = async () => {
    const token = getStoredToken();
    if (!token) {
      setPrivacyMsg("Sign in on the Library page first.");
      return;
    }
    if (!window.confirm("Delete ALL projects, papers, and uploaded PDFs permanently?")) return;
    const res = await fetch(`${API_BASE_URL}/account/delete-all-data`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    setPrivacyMsg(
      res.ok ? "All user projects, papers, and PDFs deleted." : "Deletion failed."
    );
  };

  const themeOptions = [
    { id: "system" as const, label: "System", desc: "Follows OS setting", icon: Monitor },
    { id: "light" as const, label: "Light", desc: "Academic off-white", icon: Sun },
    { id: "dark" as const, label: "Dark", desc: "Low-glare slate", icon: Moon },
  ];

  return (
    <AppShell currentStep={1} pageTitle="Settings">
      <div className="mx-auto flex max-w-4xl flex-col gap-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Settings &amp; Accessibility</h1>
          <p className="mt-1 text-sm text-muted">
            All theme, readability, explanation, and citation defaults persist across sessions.
          </p>
        </div>

        {/* Appearance / 3-state Theme */}
        <Card>
          <CardHeader>
            <CardTitle>Appearance</CardTitle>
            <CardDescription>
              Choose System default, Light, or Dark mode. Synced across tabs without flash on load.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-3" role="radiogroup" aria-label="Color theme">
            {themeOptions.map((opt) => {
              const Icon = opt.icon;
              const selected = theme === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setTheme(opt.id)}
                  className={cn(
                    "flex flex-col items-start gap-2 rounded-[12px] border p-4 text-start transition-colors cursor-pointer",
                    selected
                      ? "border-primary bg-primary-soft"
                      : "border-border bg-surface hover:bg-surface-muted"
                  )}
                >
                  <div className="flex w-full items-center justify-between">
                    <Icon
                      className={cn("h-4 w-4", selected ? "text-primary" : "text-muted")}
                      aria-hidden="true"
                    />
                    {selected && <Check className="h-4 w-4 text-primary" aria-hidden="true" />}
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-foreground">{opt.label}</p>
                    <p className="text-xs text-muted">{opt.desc}</p>
                  </div>
                </button>
              );
            })}
          </CardContent>
        </Card>

        {/* Accessibility toggles */}
        <Card>
          <CardHeader>
            <CardTitle>Accessibility</CardTitle>
            <CardDescription>Designed for WCAG AA contrast and comfortable long reading sessions.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-[12px] border border-border p-4 hover:bg-surface-muted/40">
              <div className="flex items-start gap-3">
                <Eye className="mt-0.5 h-4 w-4 text-primary" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold">High-contrast mode</p>
                  <p className="text-xs text-muted">Stronger borders and darker secondary text for clarity.</p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={highContrast}
                onChange={(e) => setHighContrast(e.target.checked)}
                className="h-4 w-4 cursor-pointer accent-primary"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-[12px] border border-border p-4 hover:bg-surface-muted/40">
              <div className="flex items-start gap-3">
                <Type className="mt-0.5 h-4 w-4 text-accent" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold">Dyslexia-friendly reading font</p>
                  <p className="text-xs text-muted">Switches UI to Atkinson Hyperlegible with extra spacing.</p>
                </div>
              </div>
              <input
                type="checkbox"
                checked={dyslexicFont}
                onChange={(e) => setDyslexicFont(e.target.checked)}
                className="h-4 w-4 cursor-pointer accent-primary"
              />
            </label>
          </CardContent>
        </Card>

        {/* Language, Explain mode & Citation style */}
        <Card>
          <CardHeader>
            <CardTitle>Research &amp; Explanation Defaults</CardTitle>
            <CardDescription>Applied automatically to new projects and the Explain / Source panel.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <div>
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-muted">
                <Languages className="h-3.5 w-3.5" aria-hidden="true" /> Explanation language
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setLanguage("en")}
                  className={cn(
                    "rounded-[10px] border px-4 py-2 text-sm font-medium cursor-pointer",
                    language === "en" ? "border-primary bg-primary-soft text-primary" : "border-border"
                  )}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage("hi")}
                  className={cn(
                    "rounded-[10px] border px-4 py-2 text-sm font-medium cursor-pointer",
                    language === "hi" ? "border-primary bg-primary-soft text-primary" : "border-border"
                  )}
                >
                  हिन्दी (Hindi explanations)
                </button>
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold text-muted">Default explain mode</p>
              <div className="grid gap-2 sm:grid-cols-3">
                {EXPLAIN_MODES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setExplainMode(m.id)}
                    className={cn(
                      "rounded-[10px] border p-3 text-start cursor-pointer",
                      explainMode === m.id ? "border-primary bg-primary-soft" : "border-border"
                    )}
                  >
                    <p className="text-sm font-semibold">{m.label}</p>
                    <p className="mt-0.5 text-xs text-muted">{m.description}</p>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-xs font-semibold text-muted">Default citation style</p>
              <div className="flex flex-wrap gap-2">
                {CITATION_STYLES.map((style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => setCitationStyle(style)}
                    className={cn(
                      "rounded-full border px-3.5 py-1.5 text-xs font-semibold cursor-pointer",
                      citationStyle === style
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-surface hover:bg-surface-muted"
                    )}
                  >
                    {style}
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Billing tiers preview */}
        <Card>
          <CardHeader>
            <CardTitle>Plans (Razorpay)</CardTitle>
            <CardDescription>Server-enforced limits. Indian student pricing in INR.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-3">
            {PLAN_LIMITS.map((plan) => (
              <div
                key={plan.tier}
                className={cn(
                  "flex flex-col gap-2 rounded-[12px] border p-4",
                  plan.tier === "student" ? "border-primary bg-primary-soft/40" : "border-border"
                )}
              >
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold">{plan.label}</p>
                  {plan.tier === "student" && <Badge variant="primary">Popular</Badge>}
                </div>
                <p className="text-2xl font-bold">
                  ₹{plan.priceInrMonthly}
                  <span className="text-xs font-normal text-muted">/mo</span>
                </p>
                <ul className="mt-1 space-y-1 text-xs text-muted">
                  {plan.highlights.map((item) => (
                    <li key={item}>• {item}</li>
                  ))}
                </ul>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Privacy & Data Controls */}
        <Card>
          <CardHeader>
            <CardTitle>Privacy &amp; Data Controls</CardTitle>
            <CardDescription>
              Your uploaded papers are private by default and never used to train AI models.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" size="sm" onClick={() => void handleExportData()}>
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Export all my data (JSON)</span>
              </Button>
              <Button variant="danger" size="sm" onClick={() => void handleDeleteAll()}>
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Delete all my data</span>
              </Button>
            </div>
            {privacyMsg && <p className="text-xs font-medium text-muted">{privacyMsg}</p>}
          </CardContent>
        </Card>
      </div>
    </AppShell>
  );
}
