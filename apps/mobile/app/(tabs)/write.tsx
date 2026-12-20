import {
  DEMO_SNAPSHOT,
  radii,
  spacing,
  type LiveReviewResponse,
  type OriginalityCheckResponse,
} from "@reviewlens/shared";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { mobileApi } from "@/api";
import { useMobileAuth } from "@/auth-context";
import { useMobileTheme } from "@/theme-context";

export default function WriteScreen() {
  const { palette, explainMode } = useMobileTheme();
  const { user, activeProjectId } = useMobileAuth();
  const [review, setReview] = useState<LiveReviewResponse | null>(null);
  const [activeSecIdx, setActiveSecIdx] = useState(0);
  const [selectedPid, setSelectedPid] = useState<string | null>(null);
  const [orig, setOrig] = useState<OriginalityCheckResponse | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user || !activeProjectId) return;
    let cancelled = false;
    mobileApi
      .listReviews(activeProjectId)
      .then((list) => {
        if (!cancelled) setReview(list[0] ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user, activeProjectId]);

  const handleCreateAndGenerate = async () => {
    if (!activeProjectId) return;
    setBusy(true);
    try {
      const created = await mobileApi.createReview(activeProjectId, {
        title: "Mobile Literature Review Draft",
        structure: "assignment",
        citationStyle: "IEEE",
        explainMode,
      });
      const generated = await mobileApi.generateAllReviewSections(created.id);
      setReview(generated);
      setActiveSecIdx(0);
      setOrig(null);
    } finally {
      setBusy(false);
    }
  };

  const handleOriginality = async () => {
    if (!review) return;
    setBusy(true);
    try {
      setOrig(await mobileApi.checkReviewOriginality(review.id));
    } finally {
      setBusy(false);
    }
  };

  const activeSection = review?.sections[activeSecIdx];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }}
    >
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.title, { color: palette.text }]}>Step 3: Review Studio</Text>
        <Text style={[styles.body, { color: palette.textMuted }]}>
          No source, no sentence — tap any Source chip to prove its passage.
        </Text>
        {user && activeProjectId ? (
          <View style={styles.row}>
            <Pressable
              disabled={busy}
              onPress={() => void handleCreateAndGenerate()}
              style={[styles.btn, { backgroundColor: palette.primary, flex: 1 }]}
            >
              <Text style={{ color: palette.primaryForeground, fontWeight: "700", fontSize: 13 }}>
                {busy ? "Generating…" : review ? "Regenerate Draft" : "Generate Review"}
              </Text>
            </Pressable>
            {review && (
              <Pressable
                disabled={busy}
                onPress={() => void handleOriginality()}
                style={[styles.btn, { backgroundColor: palette.accent, paddingHorizontal: spacing.lg }]}
              >
                <Text style={{ color: palette.accentForeground, fontWeight: "700", fontSize: 13 }}>
                  Originality
                </Text>
              </Pressable>
            )}
          </View>
        ) : (
          <View style={[styles.preview, { backgroundColor: palette.primarySoft }]}>
            <Text style={[styles.previewText, { color: palette.text }]}>
              {DEMO_SNAPSHOT.sampleReviewSentence.text}
            </Text>
          </View>
        )}
      </View>

      {orig && (
        <View
          style={[
            styles.card,
            { backgroundColor: palette.warningSoft, borderColor: palette.warning },
          ]}
        >
          <Text style={{ color: palette.warning, fontWeight: "700", fontSize: 13 }}>
            Originality check: {orig.flaggedCount}/{orig.totalSentences} sentence(s) flagged for ≥25%
            overlap
          </Text>
        </View>
      )}

      {review && (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
            {review.sections.map((sec, idx) => (
              <Pressable
                key={sec.id}
                onPress={() => setActiveSecIdx(idx)}
                style={[
                  styles.chip,
                  {
                    borderColor: activeSecIdx === idx ? palette.primary : palette.border,
                    backgroundColor: activeSecIdx === idx ? palette.primarySoft : palette.surface,
                  },
                ]}
              >
                <Text
                  style={{
                    color: activeSecIdx === idx ? palette.primary : palette.text,
                    fontSize: 12,
                    fontWeight: "600",
                  }}
                >
                  {sec.heading}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          {activeSection?.sentences.map((s) => (
            <View
              key={s.id}
              style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
            >
              <Text style={[styles.previewText, { color: palette.text }]}>{s.text}</Text>
              <View style={styles.row}>
                {s.passageIds.map((pid) => (
                  <Pressable
                    key={pid}
                    onPress={() => setSelectedPid(pid)}
                    style={[styles.sourceChip, { backgroundColor: palette.accentSoft }]}
                  >
                    <Text style={{ color: palette.accent, fontSize: 11, fontWeight: "700" }}>
                      Source · {pid}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ))}

          {selectedPid && review.passages[selectedPid] && (
            <View
              style={[
                styles.card,
                { backgroundColor: palette.surface, borderColor: palette.accent, borderWidth: 1.5 },
              ]}
            >
              <Text style={{ color: palette.accent, fontWeight: "700", fontSize: 12 }}>
                Verified passage · {selectedPid} (p. {review.passages[selectedPid]?.page})
              </Text>
              <Text style={[styles.body, { color: palette.text, fontStyle: "italic" }]}>
                “{review.passages[selectedPid]?.text}”
              </Text>
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  title: { fontSize: 18, fontWeight: "700" },
  body: { fontSize: 13, lineHeight: 19 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  btn: { borderRadius: radii.md, paddingVertical: spacing.md, alignItems: "center" },
  chip: {
    borderRadius: radii.full,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  sourceChip: {
    borderRadius: radii.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  preview: { borderRadius: radii.md, padding: spacing.md },
  previewText: { fontSize: 14, lineHeight: 22 },
});
