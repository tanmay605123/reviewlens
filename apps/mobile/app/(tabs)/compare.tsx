import {
  DEMO_SNAPSHOT,
  matrixToneLabels,
  radii,
  spacing,
  type LiveMatrixResponse,
} from "@reviewlens/shared";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { mobileApi } from "@/api";
import { useMobileAuth } from "@/auth-context";
import { useMobileTheme } from "@/theme-context";

export default function CompareScreen() {
  const { palette, language, explainMode } = useMobileTheme();
  const { user, activeProjectId } = useMobileAuth();
  const [liveMatrix, setLiveMatrix] = useState<LiveMatrixResponse | null>(null);
  const [building, setBuilding] = useState(false);
  const [askQuery, setAskQuery] = useState("");
  const [askMatch, setAskMatch] = useState<string | null>(null);
  const [selectedPassageId, setSelectedPassageId] = useState<string>("P1-S5-04");

  useEffect(() => {
    if (!user || !activeProjectId) return;
    let cancelled = false;
    mobileApi
      .getMatrix(activeProjectId)
      .then((data) => {
        if (!cancelled) {
          setLiveMatrix(data);
          const firstPid = Object.keys(data.passages)[0];
          if (firstPid) setSelectedPassageId(firstPid);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [user, activeProjectId]);

  const handleBuild = async () => {
    if (!activeProjectId) return;
    setBuilding(true);
    try {
      const data = await mobileApi.buildMatrix(activeProjectId);
      setLiveMatrix(data);
      const firstPid = Object.keys(data.passages)[0];
      if (firstPid) setSelectedPassageId(firstPid);
    } finally {
      setBuilding(false);
    }
  };

  const handleAsk = async () => {
    if (!activeProjectId || !askQuery.trim()) return;
    const res = await mobileApi.askMatrix(activeProjectId, askQuery.trim());
    const top = res.matches[0];
    if (top) {
      setSelectedPassageId(top.passageId);
      setAskMatch(`${top.paperTitle}: ${top.excerpt}`);
    } else {
      setAskMatch("No matching passage found.");
    }
  };

  const activeData = liveMatrix ?? {
    papers: DEMO_SNAPSHOT.papers.map((p) => ({
      id: p.id,
      title: p.title,
      authors: p.authors,
      year: p.year,
      qualityScore: p.qualityScore,
      weightedScore: p.qualityScore,
    })),
    columns: DEMO_SNAPSHOT.columns,
    cells: DEMO_SNAPSHOT.cells,
    passages: DEMO_SNAPSHOT.passages,
    warnings: DEMO_SNAPSHOT.warnings,
  };

  const selectedPassage = activeData.passages[selectedPassageId];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }}
    >
      <View style={styles.headerRow}>
        <Text style={[styles.heading, { color: palette.text }]}>
          {liveMatrix ? "Live Matrix Cards" : "Demo Matrix Cards"}
        </Text>
        {user && activeProjectId && (
          <Pressable
            disabled={building}
            onPress={() => void handleBuild()}
            style={[styles.smallBtn, { backgroundColor: palette.primary }]}
          >
            <Text style={{ color: palette.primaryForeground, fontSize: 12, fontWeight: "700" }}>
              {building ? "Building…" : "Refresh Matrix"}
            </Text>
          </Pressable>
        )}
      </View>

      {user && activeProjectId && (
        <View style={styles.askRow}>
          <TextInput
            value={askQuery}
            onChangeText={setAskQuery}
            placeholder="Ask the matrix…"
            placeholderTextColor={palette.textSubtle}
            style={[
              styles.input,
              {
                flex: 1,
                backgroundColor: palette.surface,
                borderColor: palette.border,
                color: palette.text,
              },
            ]}
          />
          <Pressable
            onPress={() => void handleAsk()}
            style={[styles.smallBtn, { backgroundColor: palette.accent }]}
          >
            <Text style={{ color: palette.accentForeground, fontSize: 12, fontWeight: "700" }}>
              Ask
            </Text>
          </Pressable>
        </View>
      )}

      {askMatch && (
        <View
          style={[
            styles.warnBox,
            { backgroundColor: palette.accentSoft, borderColor: palette.accent },
          ]}
        >
          <Text style={{ color: palette.text, fontSize: 12 }}>{askMatch}</Text>
        </View>
      )}

      {activeData.warnings.length > 0 && (
        <View
          style={[
            styles.warnBox,
            { backgroundColor: palette.warningSoft, borderColor: palette.warning },
          ]}
        >
          <Text style={{ color: palette.warning, fontWeight: "700", fontSize: 12 }}>
            Fair-comparison alert: {activeData.warnings[0]?.title}
          </Text>
          <Text style={{ color: palette.textMuted, fontSize: 11 }}>
            {activeData.warnings[0]?.detail}
          </Text>
        </View>
      )}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={{ gap: spacing.md, paddingEnd: spacing.lg }}
      >
        {activeData.papers.map((paper) => {
          const paperCells = activeData.cells.filter((c) => c.paperId === paper.id);
          return (
            <View
              key={paper.id}
              style={[
                styles.paperCard,
                { backgroundColor: palette.surface, borderColor: palette.border },
              ]}
            >
              <Text style={[styles.paperTitle, { color: palette.text }]}>{paper.title}</Text>
              <Text style={[styles.meta, { color: palette.textMuted }]}>
                {paper.authors.join(", ")} · {paper.year ?? "n.d."} · Q{paper.qualityScore}
              </Text>
              {paperCells.slice(0, 5).map((cell) => {
                const col = activeData.columns.find((c) => c.id === cell.columnId);
                const toneMeta = matrixToneLabels[cell.tone];
                const toneBg =
                  cell.tone === "strong"
                    ? palette.successSoft
                    : cell.tone === "limited"
                      ? palette.warningSoft
                      : cell.tone === "weak"
                        ? palette.dangerSoft
                        : palette.neutralSoft;
                const toneFg =
                  cell.tone === "strong"
                    ? palette.success
                    : cell.tone === "limited"
                      ? palette.warning
                      : cell.tone === "weak"
                        ? palette.danger
                        : palette.neutralText;
                const firstPassage = cell.passageIds[0];
                return (
                  <Pressable
                    key={cell.id}
                    accessibilityRole="button"
                    onPress={() => firstPassage && setSelectedPassageId(firstPassage)}
                    style={[styles.cell, { borderColor: palette.border }]}
                  >
                    <View style={styles.cellHeader}>
                      <Text style={[styles.cellLabel, { color: palette.textMuted }]}>
                        {col?.name ?? "Field"}
                      </Text>
                      <View style={[styles.badge, { backgroundColor: toneBg }]}>
                        <Text style={[styles.badgeText, { color: toneFg }]}>
                          {toneMeta.symbol} {toneMeta.short}
                        </Text>
                      </View>
                    </View>
                    <Text style={[styles.cellValue, { color: palette.text }]} numberOfLines={3}>
                      {cell.value}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          );
        })}
      </ScrollView>

      <View
        style={[
          styles.explainCard,
          { backgroundColor: palette.surface, borderColor: palette.accent },
        ]}
      >
        <Text style={[styles.sectionLabel, { color: palette.accent }]}>
          Show me the proof · {selectedPassageId}
        </Text>
        <Text style={[styles.quote, { color: palette.text }]}>
          “{selectedPassage?.text ?? "Tap any cell with a linked passage to inspect proof."}”
        </Text>
        {!liveMatrix && (
          <Text style={[styles.meta, { color: palette.textMuted }]}>
            {language === "hi"
              ? DEMO_SNAPSHOT.sampleReviewSentence.explanations.hindi
              : DEMO_SNAPSHOT.sampleReviewSentence.explanations[explainMode]}
          </Text>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  headerRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  askRow: { flexDirection: "row", gap: 8, alignItems: "center" },
  heading: { fontSize: 18, fontWeight: "700" },
  smallBtn: { borderRadius: radii.md, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  input: {
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 13,
  },
  warnBox: {
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
    gap: 2,
  },
  paperCard: {
    width: 300,
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  paperTitle: { fontSize: 15, fontWeight: "700" },
  meta: { fontSize: 12, lineHeight: 18 },
  cell: {
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.xs,
  },
  cellHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cellLabel: { fontSize: 11, fontWeight: "600", textTransform: "uppercase" },
  cellValue: { fontSize: 13, fontWeight: "500" },
  badge: { borderRadius: radii.full, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { fontSize: 11, fontWeight: "600" },
  explainCard: {
    borderRadius: radii.lg,
    borderWidth: 1.5,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  sectionLabel: { fontSize: 12, fontWeight: "700", textTransform: "uppercase" },
  quote: { fontSize: 14, lineHeight: 21, fontStyle: "italic" },
});
