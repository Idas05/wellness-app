import { useCallback, type ReactNode } from 'react';
import { useFocusEffect } from 'expo-router';
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, themed } from '../lib/theme';
import { Glow } from './Glow';

type Props = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  /** Rendered outside the scroll area, e.g. a floating button. */
  overlay?: ReactNode;
  /** Stays pinned under the title while the page scrolls. */
  pinned?: ReactNode;
  /** Shown to the right of the title, e.g. a settings button. */
  headerRight?: ReactNode;
  /** The tab's own color, shown as a soft glow at the top of the page. */
  glow?: string;
};

/** A tab page: safe-area top, big title, scrolls, and leaves room for the tab bar. */
export function Screen({ title, subtitle, children, refreshing, onRefresh, overlay, pinned, headerRight, glow }: Props) {
  // On the website, name the browser tab after the page ("Workout · Wellness").
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS === 'web' && typeof document !== 'undefined') document.title = title === 'Today' ? 'Wellness' : `${title} · Wellness`;
    }, [title]),
  );
  return (
    <SafeAreaView edges={['top']} style={styles.safe}>
      {glow ? <Glow color={glow} /> : null}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {pinned ? (
          <View style={styles.pinned}>
            <TitleRow title={title} right={headerRight} />
            {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            {pinned}
          </View>
        ) : null}
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} /> : undefined}
        >
          {pinned ? null : (
            <>
              <TitleRow title={title} right={headerRight} />
              {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            </>
          )}
          {children}
          {/* Room for the tab bar, plus a floating bar (like the rest timer) when the page has one. */}
          <View style={{ height: overlay ? 210 : 140 }} />
        </ScrollView>
      </KeyboardAvoidingView>
      {overlay}
    </SafeAreaView>
  );
}

function TitleRow({ title, right }: { title: string; right?: ReactNode }) {
  if (!right) return <Text style={styles.title}>{title}</Text>;
  return (
    <View style={styles.titleRow}>
      <Text style={[styles.title, { flex: 1 }]}>{title}</Text>
      {right}
    </View>
  );
}

export { colors };

export const card = themed(() => StyleSheet.create({
  box: { backgroundColor: colors.card, borderRadius: 18, padding: 16, marginBottom: 14, borderWidth: 1, borderColor: colors.line },
  heading: { fontSize: 12, fontWeight: '700', color: colors.link, textTransform: 'uppercase', letterSpacing: 1, marginBottom: 10 },
}));

const styles = themed(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  pinned: { paddingHorizontal: 16, paddingTop: 8, width: '100%', maxWidth: 640, alignSelf: 'center' },
  container: { padding: 16, paddingTop: 8, width: '100%', maxWidth: 640, alignSelf: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  title: { fontSize: 32, fontWeight: '800', color: colors.ink, letterSpacing: -0.5 },
  subtitle: { fontSize: 15, color: colors.muted, marginBottom: 14 },
}));
