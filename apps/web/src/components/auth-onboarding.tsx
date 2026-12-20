"use client";

import {
  ACADEMIC_LEVELS,
  REVIEW_GOALS,
  type AcademicLevel,
  type AuthUserProfile,
  type ReviewGoal,
} from "@reviewlens/shared";
import { Mail, Sparkles } from "lucide-react";
import { useState } from "react";
import { apiClient, setStoredToken } from "@/lib/api";
import { cn } from "@/lib/utils";
import { usePrefs } from "./prefs-provider";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/card";

export function AuthOnboardingCard({
  user,
  onSignedIn,
  onOnboarded,
}: {
  user: AuthUserProfile | null;
  onSignedIn: (user: AuthUserProfile) => void;
  onOnboarded: (user: AuthUserProfile) => void;
}) {
  const { setCitationStyle, setExplainMode, setLanguage } = usePrefs();
  const [email, setEmail] = useState("");
  const [devToken, setDevToken] = useState<string | null>(null);
  const [tokenInput, setTokenInput] = useState("");
  const [level, setLevel] = useState<AcademicLevel>("ug");
  const [goal, setGoal] = useState<ReviewGoal>("assignment");
  const [lang, setLang] = useState<"en" | "hi">("en");
  const [fullName, setFullName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRequestLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiClient.requestMagicLink(email);
      setDevToken(res.devToken);
      if (res.devToken) setTokenInput(res.devToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not request sign-in link.");
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiClient.verifyMagicLink(tokenInput);
      setStoredToken(res.accessToken);
      onSignedIn(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid or expired magic link token.");
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteOnboarding = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const updated = await apiClient.completeOnboarding({
        fullName: fullName || undefined,
        academicLevel: level,
        defaultGoal: goal,
        language: lang,
      });
      setCitationStyle(updated.defaultCitationStyle);
      setExplainMode(updated.explainMode);
      setLanguage(updated.language);
      onOnboarded(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save onboarding preferences.");
    } finally {
      setBusy(false);
    }
  };

  if (!user) {
    return (
      <Card className="mx-auto max-w-lg">
        <CardHeader>
          <Badge variant="primary" className="w-fit">
            Private by default · Email magic link
          </Badge>
          <CardTitle className="mt-1 text-xl">Sign in to upload &amp; manage papers</CardTitle>
          <CardDescription>
            Your PDFs stay in per-user isolated storage and are never used to train models.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {!devToken ? (
            <form onSubmit={handleRequestLink} className="flex flex-col gap-3">
              <label className="text-xs font-semibold text-muted" htmlFor="rl-email">
                Email address
              </label>
              <input
                id="rl-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@university.edu.in"
                className="h-10 rounded-[10px] border border-border bg-surface px-3 text-sm text-foreground"
              />
              <Button type="submit" disabled={busy}>
                <Mail className="h-4 w-4" aria-hidden="true" />
                <span>{busy ? "Sending…" : "Send magic link"}</span>
              </Button>
            </form>
          ) : (
            <form onSubmit={handleVerify} className="flex flex-col gap-3">
              <div className="rounded-[10px] border border-accent/35 bg-accent-soft p-3 text-xs text-foreground">
                <strong>Local dev mode:</strong> Magic link token generated for{" "}
                <span className="font-mono">{email}</span>. Click below to verify and sign in.
              </div>
              <input
                aria-label="Magic link verification token"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                className="h-10 rounded-[10px] border border-border bg-surface px-3 font-mono text-xs text-foreground"
              />
              <div className="flex gap-2">
                <Button type="submit" disabled={busy} className="flex-1">
                  {busy ? "Verifying…" : "Verify & Sign in"}
                </Button>
                <Button variant="secondary" onClick={() => setDevToken(null)}>
                  Back
                </Button>
              </div>
            </form>
          )}
          {error && <p className="text-xs font-medium text-danger">{error}</p>}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="mx-auto max-w-2xl">
      <CardHeader>
        <Badge variant="accent" className="w-fit">
          <Sparkles className="h-3 w-3" aria-hidden="true" />
          60-second setup
        </Badge>
        <CardTitle className="mt-1 text-xl">Quickly tailor your defaults</CardTitle>
        <CardDescription>
          Tell us your level and goal so ReviewLens picks the right citation style, review length,
          and explanation depth automatically.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleCompleteOnboarding} className="flex flex-col gap-4">
          <div>
            <label htmlFor="rl-name" className="mb-1.5 block text-xs font-semibold text-muted">
              Your name (optional)
            </label>
            <input
              id="rl-name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g., Tanmay Sharma"
              className="h-10 w-full rounded-[10px] border border-border bg-surface px-3 text-sm"
            />
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold text-muted">1. Your academic level</p>
            <div className="flex flex-wrap gap-2">
              {ACADEMIC_LEVELS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setLevel(item.id)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-xs font-semibold cursor-pointer",
                    level === item.id
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-surface hover:bg-surface-muted"
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold text-muted">2. What are you writing?</p>
            <div className="flex flex-wrap gap-2">
              {REVIEW_GOALS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setGoal(item.id)}
                  className={cn(
                    "rounded-full border px-3 py-1.5 text-xs font-semibold cursor-pointer",
                    goal === item.id
                      ? "border-accent bg-accent text-accent-foreground"
                      : "border-border bg-surface hover:bg-surface-muted"
                  )}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-semibold text-muted">3. Preferred explanation language</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setLang("en")}
                className={cn(
                  "rounded-[10px] border px-3.5 py-1.5 text-xs font-semibold cursor-pointer",
                  lang === "en" ? "border-primary bg-primary-soft text-primary" : "border-border"
                )}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLang("hi")}
                className={cn(
                  "rounded-[10px] border px-3.5 py-1.5 text-xs font-semibold cursor-pointer",
                  lang === "hi" ? "border-primary bg-primary-soft text-primary" : "border-border"
                )}
              >
                हिन्दी explanations
              </button>
            </div>
          </div>

          {error && <p className="text-xs font-medium text-danger">{error}</p>}
          <Button type="submit" disabled={busy} className="w-fit">
            {busy ? "Saving…" : "Save & open my library"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
