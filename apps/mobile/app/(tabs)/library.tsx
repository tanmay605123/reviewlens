import { radii, spacing, type ApiPaper, type PaperStatus } from "@reviewlens/shared";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { mobileApi } from "@/api";
import { useMobileAuth } from "@/auth-context";
import { useMobileTheme } from "@/theme-context";

const STATUS_FILTERS: { id: PaperStatus | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "included", label: "Included" },
  { id: "reading", label: "Reading" },
  { id: "to_read", label: "To read" },
];

export default function LibraryScreen() {
  const { palette } = useMobileTheme();
  const { user, activeProjectId } = useMobileAuth();
  const [papers, setPapers] = useState<ApiPaper[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<PaperStatus | "all">("all");
  const [bibtex, setBibtex] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user || !activeProjectId) return;
    let cancelled = false;
    mobileApi
      .listPapers(activeProjectId, {
        q: search.trim() || undefined,
        status: statusFilter === "all" ? undefined : statusFilter,
      })
      .then((list) => {
        if (!cancelled) setPapers(list);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load papers.");
      });
    return () => {
      cancelled = true;
    };
  }, [user, activeProjectId, search, statusFilter]);

  const handleImportBibtex = async () => {
    if (!activeProjectId || !bibtex.trim()) return;
    setError(null);
    try {
      const imported = await mobileApi.importBibtex(activeProjectId, bibtex);
      setBibtex("");
      setNotice(`Imported ${imported.length} paper(s).`);
      const list = await mobileApi.listPapers(activeProjectId);
      setPapers(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid BibTeX.");
    }
  };

  if (!user || !activeProjectId) {
    return (
      <ScrollView
        style={{ flex: 1, backgroundColor: palette.background }}
        contentContainerStyle={{ padding: spacing.lg }}
      >
        <View
          style={[
            styles.card,
            { backgroundColor: palette.surface, borderColor: palette.borderStrong, borderStyle: "dashed" },
          ]}
        >
          <Text style={[styles.title, { color: palette.text }]}>Step 1: Add papers</Text>
          <Text style={[styles.body, { color: palette.textMuted }]}>
            Sign in on the Home tab and select or load the 5-paper demo project to manage your
            library on mobile.
          </Text>
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.md }}
    >
      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Search title, author, or DOI…"
        placeholderTextColor={palette.textSubtle}
        style={[
          styles.input,
          { backgroundColor: palette.surface, borderColor: palette.border, color: palette.text },
        ]}
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm }}>
        {STATUS_FILTERS.map((f) => {
          const active = statusFilter === f.id;
          return (
            <Pressable
              key={f.id}
              onPress={() => setStatusFilter(f.id)}
              style={[
                styles.chip,
                {
                  borderColor: active ? palette.primary : palette.border,
                  backgroundColor: active ? palette.primarySoft : palette.surface,
                },
              ]}
            >
              <Text style={{ color: active ? palette.primary : palette.text, fontWeight: "600", fontSize: 12 }}>
                {f.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {notice && <Text style={{ color: palette.success, fontSize: 12 }}>{notice}</Text>}
      {error && <Text style={{ color: palette.danger, fontSize: 12 }}>{error}</Text>}

      {papers.map((paper) => (
        <View
          key={paper.id}
          style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}
        >
          <Text style={[styles.paperTitle, { color: palette.text }]}>{paper.title}</Text>
          <Text style={[styles.body, { color: palette.textMuted }]}>
            {paper.authors.join(", ") || "Unknown authors"} · {paper.year ?? "n.d."}
          </Text>
          <View style={styles.row}>
            <View style={[styles.badge, { backgroundColor: palette.primarySoft }]}>
              <Text style={[styles.badgeText, { color: palette.primary }]}>
                Quality {paper.qualityScore}/100
              </Text>
            </View>
            <View style={[styles.badge, { backgroundColor: palette.accentSoft }]}>
              <Text style={[styles.badgeText, { color: palette.accent }]}>
                {paper.passageCount} passages
              </Text>
            </View>
          </View>
          {paper.healthWarnings.length > 0 && (
            <Text style={{ color: palette.warning, fontSize: 11 }}>
              Health check: {paper.healthWarnings[0]}
            </Text>
          )}
        </View>
      ))}

      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.paperTitle, { color: palette.text }]}>Quick BibTeX Import</Text>
        <TextInput
          value={bibtex}
          onChangeText={setBibtex}
          multiline
          placeholder="@article{key2025, title={...}, author={...}, year={2025}}"
          placeholderTextColor={palette.textSubtle}
          style={[
            styles.input,
            {
              minHeight: 72,
              backgroundColor: palette.surfaceMuted,
              borderColor: palette.border,
              color: palette.text,
            },
          ]}
        />
        <Pressable
          onPress={() => void handleImportBibtex()}
          style={[styles.btn, { backgroundColor: palette.primary }]}
        >
          <Text style={{ color: palette.primaryForeground, fontWeight: "700", fontSize: 13 }}>
            Import BibTeX
          </Text>
        </Pressable>
      </View>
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
  paperTitle: { fontSize: 15, fontWeight: "700" },
  body: { fontSize: 13, lineHeight: 18 },
  input: {
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    fontSize: 13,
  },
  chip: {
    borderRadius: radii.full,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  badge: { borderRadius: radii.full, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { fontSize: 11, fontWeight: "600" },
  btn: { borderRadius: radii.md, paddingVertical: spacing.sm, alignItems: "center" },
});
