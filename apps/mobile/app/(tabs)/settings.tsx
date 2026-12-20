import { EXPLAIN_MODES, radii, spacing, type ThemePreference } from "@reviewlens/shared";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { MOBILE_API_BASE_URL } from "@/api";
import { useMobileAuth } from "@/auth-context";
import { useMobileTheme } from "@/theme-context";

export default function SettingsScreen() {
  const {
    palette,
    themePref,
    setThemePref,
    explainMode,
    setExplainMode,
    language,
    setLanguage,
  } = useMobileTheme();
  const { user, signOut } = useMobileAuth();

  const themes: ThemePreference[] = ["system", "light", "dark"];

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: palette.background }}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }}
    >
      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.title, { color: palette.text }]}>Theme</Text>
        <View style={styles.row}>
          {themes.map((t) => (
            <Pressable
              key={t}
              onPress={() => setThemePref(t)}
              style={[
                styles.chip,
                {
                  borderColor: themePref === t ? palette.primary : palette.border,
                  backgroundColor: themePref === t ? palette.primarySoft : palette.surface,
                },
              ]}
            >
              <Text style={{ color: themePref === t ? palette.primary : palette.text, fontWeight: "600" }}>
                {t.charAt(0).toUpperCase() + t.slice(1)}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.title, { color: palette.text }]}>Explain Mode</Text>
        <View style={styles.row}>
          {EXPLAIN_MODES.map((m) => (
            <Pressable
              key={m.id}
              onPress={() => setExplainMode(m.id)}
              style={[
                styles.chip,
                {
                  borderColor: explainMode === m.id ? palette.primary : palette.border,
                  backgroundColor: explainMode === m.id ? palette.primarySoft : palette.surface,
                },
              ]}
            >
              <Text style={{ color: explainMode === m.id ? palette.primary : palette.text, fontWeight: "600" }}>
                {m.label}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.title, { color: palette.text }]}>Explanation Language</Text>
        <View style={styles.row}>
          <Pressable
            onPress={() => setLanguage("en")}
            style={[
              styles.chip,
              {
                borderColor: language === "en" ? palette.primary : palette.border,
                backgroundColor: language === "en" ? palette.primarySoft : palette.surface,
              },
            ]}
          >
            <Text style={{ color: language === "en" ? palette.primary : palette.text, fontWeight: "600" }}>
              English
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setLanguage("hi")}
            style={[
              styles.chip,
              {
                borderColor: language === "hi" ? palette.primary : palette.border,
                backgroundColor: language === "hi" ? palette.primarySoft : palette.surface,
              },
            ]}
          >
            <Text style={{ color: language === "hi" ? palette.primary : palette.text, fontWeight: "600" }}>
              हिन्दी
            </Text>
          </Pressable>
        </View>
      </View>

      <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]}>
        <Text style={[styles.title, { color: palette.text }]}>Account &amp; API</Text>
        <Text style={{ color: palette.textMuted, fontSize: 12 }}>
          Endpoint: {MOBILE_API_BASE_URL}
        </Text>
        {user ? (
          <>
            <Text style={{ color: palette.text, fontSize: 13 }}>Signed in as {user.email}</Text>
            <Pressable
              onPress={signOut}
              style={[styles.btn, { backgroundColor: palette.dangerSoft }]}
            >
              <Text style={{ color: palette.danger, fontWeight: "700" }}>Sign out</Text>
            </Pressable>
          </>
        ) : (
          <Text style={{ color: palette.textMuted, fontSize: 12 }}>
            Not signed in. Sign in from the Home tab.
          </Text>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.md,
  },
  title: { fontSize: 16, fontWeight: "700" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  chip: {
    borderRadius: radii.full,
    borderWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  btn: {
    borderRadius: radii.md,
    paddingVertical: spacing.md,
    alignItems: "center",
  },
});
