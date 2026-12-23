import { Stack } from 'expo-router';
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
