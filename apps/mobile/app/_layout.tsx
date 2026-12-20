import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { MobileAuthProvider } from "@/auth-context";
import { MobileThemeProvider, useMobileTheme } from "@/theme-context";

function RootStack() {
  const { isDark, palette } = useMobileTheme();
  return (
    <>
      <StatusBar style={isDark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: palette.background },
        }}
      >
        <Stack.Screen name="(tabs)" />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <MobileThemeProvider>
        <MobileAuthProvider>
          <RootStack />
        </MobileAuthProvider>
      </MobileThemeProvider>
    </SafeAreaProvider>
  );
}
