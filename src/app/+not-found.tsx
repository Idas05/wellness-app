import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { colors } from '../lib/theme';

/** Shown for an address that doesn't exist, instead of Expo's developer page. */
export default function NotFound() {
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <Text style={{ fontSize: 40 }}>🧭</Text>
      <Text style={{ fontSize: 22, fontWeight: '800', color: colors.ink, marginTop: 12, textAlign: 'center' }}>This page doesn't exist</Text>
      <Text style={{ fontSize: 15, color: colors.muted, marginTop: 8, textAlign: 'center', maxWidth: 360, lineHeight: 21 }}>
        The link may be old or mistyped. Everything you've logged is still in the app.
      </Text>
      <Pressable onPress={() => router.replace('/')} accessibilityRole="button" style={{ marginTop: 20, backgroundColor: colors.accent, paddingVertical: 12, paddingHorizontal: 28, borderRadius: 14 }}>
        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 16 }}>Go to Today</Text>
      </Pressable>
    </View>
  );
}
