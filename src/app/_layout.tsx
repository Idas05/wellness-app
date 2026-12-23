import { Stack, type ErrorBoundaryProps } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { Fragment, useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { AuthSheet } from '../components/AuthSheet';
import { SettingsSheet } from '../components/SettingsSheet';
import { AppProvider, useApp } from '../lib/store';
import { loadAppPrefs } from '../lib/prefs';
import { colors, loadThemeMode, useAccent, useThemeMode } from '../lib/theme';
import { loadUnits, useUnits } from '../lib/units';

function GlobalSheets() {
  const { authOpen, setAuthOpen, recovering, setRecovering } = useApp();
  return (
    <AuthSheet
      visible={authOpen}
      recovering={recovering}
      onRecovered={() => setRecovering(false)}
      onClose={() => {
        setAuthOpen(false);
        setRecovering(false);
      }}
    />
  );
}

export default function RootLayout() {
  const mode = useThemeMode();
  const accent = useAccent();
  const units = useUnits();
  const [themeReady, setThemeReady] = useState(false);
  useEffect(() => {
    Promise.all([loadThemeMode(), loadUnits(), loadAppPrefs()]).finally(() => setThemeReady(true));
  }, []);
  if (!themeReady) return null;
  return (
    <AppProvider>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      {/* Redraw every screen when light/dark, the accent color or units change, so everything switches at once. */}
      <Fragment key={`${mode}-${accent}-${units}`}>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
          <Stack.Screen name="(tabs)" />
        </Stack>
        <GlobalSheets />
      </Fragment>
      <SettingsSheet />
    </AppProvider>
  );
}

/** Shown if a screen crashes, instead of a blank page. Your data is safe: it lives on the device and in your account. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <Text style={{ fontSize: 40 }}>🩹</Text>
      <Text style={{ fontSize: 22, fontWeight: '800', color: colors.ink, marginTop: 12, textAlign: 'center' }}>Something went wrong</Text>
      <Text style={{ fontSize: 15, color: colors.muted, marginTop: 8, textAlign: 'center', maxWidth: 360, lineHeight: 21 }}>
        This screen hit an error. Your data is safe. Try again, and if it keeps happening, restart the app.
      </Text>
      <Text style={{ fontSize: 12, color: colors.muted, marginTop: 12, textAlign: 'center', maxWidth: 360 }} numberOfLines={3}>
        {error.message}
      </Text>
      <Pressable onPress={retry} accessibilityRole="button" style={{ marginTop: 20, backgroundColor: colors.accent, paddingVertical: 12, paddingHorizontal: 28, borderRadius: 14 }}>
        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 16 }}>Try again</Text>
      </Pressable>
    </View>
  );
}
