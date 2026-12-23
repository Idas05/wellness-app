import { Stack } from 'expo-router';
import { Fragment, useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { AuthSheet } from '../components/AuthSheet';
import { SettingsSheet } from '../components/SettingsSheet';
import { AppProvider, useApp } from '../lib/store';
import { colors, loadThemeMode, useThemeMode } from '../lib/theme';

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
  const [themeReady, setThemeReady] = useState(false);
  useEffect(() => {
    loadThemeMode().finally(() => setThemeReady(true));
  }, []);
  if (!themeReady) return null;
  return (
    <AppProvider>
      <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
      {/* Redraw every screen when light/dark changes, so all colors switch at once. */}
      <Fragment key={mode}>
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
          <Stack.Screen name="(tabs)" />
        </Stack>
        <GlobalSheets />
      </Fragment>
      <SettingsSheet />
    </AppProvider>
  );
}
