import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { AuthSheet } from '../components/AuthSheet';
import { AppProvider, useApp } from '../lib/store';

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
  return (
    <AppProvider>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#05070D' } }}>
        <Stack.Screen name="(tabs)" />
      </Stack>
      <GlobalSheets />
    </AppProvider>
  );
}
