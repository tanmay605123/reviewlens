import { APP_NAME, APP_TAGLINE, DEMO_SNAPSHOT, radii, spacing } from "@reviewlens/shared";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { mobileApi } from "@/api";
import { useMobileAuth } from "@/auth-context";
import { useMobileTheme } from "@/theme-context";

export default function HomeScreen() {
  const { palette } = useMobileTheme();
  const {
    user,
    projects,
    activeProjectId,
    setActiveProjectId,
    setAuthenticatedUser,
    loadDemoProject,
  } = useMobileAuth();

  const [email, setEmail] = useState("");
  const [devToken, setDevToken] = useState<string | null>(null);
  const [tokenInput, setTokenInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleRequestLink = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await mobileApi.requestMagicLink(email.trim());
      setDevToken(res.devToken);
      if (res.devToken) setTokenInput(res.devToken);
      setMessage("Magic link generated. Tap Verify & Sign in below.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reach API.");
    } finally {
      setBusy(false);
    }
  };

  const handleVerify = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await mobileApi.verifyMagicLink(tokenInput.trim());
      setAuthenticatedUser(res.user, res.accessToken);
      setDevToken(null);
      setMessage(`Signed in as ${res.user.email}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Verification failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleLoadDemo = async () => {
    setError(null);
    setBusy(true);
    try {
      await loadDemoProject();
      setMessage("5 demo papers loaded!");
      router.push("/compare");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load demo project.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }}
    >
      <View
        style={[
          styles.card,
          { backgroundColor: palette.surface, borderColor: palette.border },
        ]}
      >
        <View style={[styles.pill, { backgroundColor: palette.accentSoft }]}>
          <Text style={[styles.pillText, { color: palette.accent }]}>
            Evidence-linked · No source, no sentence
          </Text>
        </View>
        <Text style={[styles.title, { color: palette.text }]}>{APP_NAME}</Text>
        <Text style={[styles.body, { color: palette.textMuted }]}>{APP_TAGLINE}</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push("/compare")}
          style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
        >
          <Text style={[styles.primaryBtnText, { color: palette.primaryForeground }]}>
            Open Comparison Matrix
          </Text>
        </Pressable>
      </View>

      {!user ? (
        <View
          style={[
            styles.card,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: palette.text }]}>
            Sign in with Magic Link
          </Text>
          {!devToken ? (
            <>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="you@university.edu.in"
                placeholderTextColor={palette.textSubtle}
                autoCapitalize="none"
                keyboardType="email-address"
                style={[
                  styles.input,
                  {
                    backgroundColor: palette.surfaceMuted,
                    borderColor: palette.border,
                    color: palette.text,
                  },
                ]}
              />
              <Pressable
                disabled={busy || !email.trim()}
                onPress={() => void handleRequestLink()}
                style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
              >
                <Text style={[styles.primaryBtnText, { color: palette.accentForeground }]}>
                  {busy ? "Sending…" : "Send magic link"}
                </Text>
              </Pressable>
            </>
          ) : (
            <>
              <TextInput
                value={tokenInput}
                onChangeText={setTokenInput}
                placeholder="Paste verification token"
                placeholderTextColor={palette.textSubtle}
                style={[
                  styles.input,
                  {
                    backgroundColor: palette.surfaceMuted,
                    borderColor: palette.border,
                    color: palette.text,
                  },
                ]}
              />
              <Pressable
                disabled={busy}
                onPress={() => void handleVerify()}
                style={[styles.primaryBtn, { backgroundColor: palette.primary }]}
              >
                <Text style={[styles.primaryBtnText, { color: palette.primaryForeground }]}>
                  {busy ? "Verifying…" : "Verify & Sign in"}
                </Text>
              </Pressable>
            </>
          )}
          {message && <Text style={{ color: palette.success, fontSize: 12 }}>{message}</Text>}
          {error && <Text style={{ color: palette.danger, fontSize: 12 }}>{error}</Text>}
        </View>
      ) : (
        <View
          style={[
            styles.card,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: palette.text }]}>
            Your Projects ({projects.length})
          </Text>
          {projects.map((p) => {
            const active = p.id === activeProjectId;
            return (
              <Pressable
                key={p.id}
                onPress={() => setActiveProjectId(p.id)}
                style={[
                  styles.projectRow,
                  {
                    borderColor: active ? palette.primary : palette.border,
                    backgroundColor: active ? palette.primarySoft : palette.surfaceMuted,
                  },
                ]}
              >
                <Text style={[styles.cardTitle, { color: palette.text }]}>{p.title}</Text>
                <Text style={[styles.body, { color: palette.textMuted }]}>
                  {p.paperCount} papers · {p.citationStyle}
                </Text>
              </Pressable>
            );
          })}
          <Pressable
            disabled={busy}
            onPress={() => void handleLoadDemo()}
            style={[styles.primaryBtn, { backgroundColor: palette.accent }]}
          >
            <Text style={[styles.primaryBtnText, { color: palette.accentForeground }]}>
              Try with 5 demo papers
            </Text>
          </Pressable>
          {message && <Text style={{ color: palette.success, fontSize: 12 }}>{message}</Text>}
          {error && <Text style={{ color: palette.danger, fontSize: 12 }}>{error}</Text>}
        </View>
      )}

      {!user && (
        <View
          style={[
            styles.card,
            { backgroundColor: palette.surface, borderColor: palette.border },
          ]}
        >
          <Text style={[styles.sectionTitle, { color: palette.text }]}>Demo Preview</Text>
          <Text style={[styles.cardTitle, { color: palette.text }]}>
            {DEMO_SNAPSHOT.project.title}
          </Text>
          <Text style={[styles.body, { color: palette.textMuted }]}>
            {DEMO_SNAPSHOT.project.paperCount} papers · {DEMO_SNAPSHOT.warnings.length} fairness
            warnings
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.xl,
    gap: spacing.md,
  },
  pill: {
    alignSelf: "flex-start",
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.full,
  },
  pillText: { fontSize: 12, fontWeight: "600" },
  title: { fontSize: 26, fontWeight: "700" },
  sectionTitle: { fontSize: 13, fontWeight: "700", textTransform: "uppercase" },
  cardTitle: { fontSize: 15, fontWeight: "700" },
  body: { fontSize: 13, lineHeight: 19 },
  input: {
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    fontSize: 14,
  },
  projectRow: {
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
    gap: 2,
  },
  primaryBtn: {
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    alignItems: "center",
  },
  primaryBtnText: { fontSize: 14, fontWeight: "700" },
});
