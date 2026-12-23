import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, themed } from '../lib/theme';
import { success } from '../lib/haptics';

/** "45–60 sec" → 60, "2 min" → 120. The top of the range, so you're fully rested. */
export function restSeconds(rest: string): number {
  const nums = rest.match(/\d+/g)?.map(Number) ?? [];
  const n = nums.length ? nums[nums.length - 1] : 90;
  return /min/i.test(rest) ? n * 60 : n;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

/**
 * Floats above the tab bar after you log a set and counts down your rest.
 * Buzzes on iPhone when it's time for the next set.
 */
export function RestTimer({ endsAt, total, onChange }: { endsAt: number | null; total: number; onChange: (endsAt: number | null) => void }) {
  const insets = useSafeAreaInsets();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!endsAt) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [endsAt]);
  const left = endsAt ? Math.max(0, Math.ceil((endsAt - now) / 1000)) : 0;
  const done = !!endsAt && left === 0;
  useEffect(() => {
    if (!done) return;
    if (Platform.OS !== 'web') {
      success();
      Vibration.vibrate([0, 300, 150, 300]);
    }
    // Hide a few seconds after it reaches zero.
    const t = setTimeout(() => onChange(null), 6000);
    return () => clearTimeout(t);
  }, [done]);
  if (!endsAt) return null;
  const pct = total > 0 ? Math.min(1, left / total) : 0;
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom, 12) + 62 }]}>
      <View style={[styles.box, done && styles.boxDone]} accessibilityLiveRegion="polite" accessibilityLabel={done ? 'Rest over. Next set.' : `Rest ${clock(left)}`}>
        <View style={[styles.progress, { width: `${pct * 100}%` }]} />
        <Text style={styles.label}>{done ? 'Next set!' : 'Rest'}</Text>
        <Text style={styles.time}>{clock(left)}</Text>
        <View style={{ flex: 1 }} />
        {!done ? (
          <>
            <Pressable onPress={() => onChange(Math.max(Date.now(), endsAt - 15000))} style={styles.btn} accessibilityLabel="15 seconds less">
              <Text style={styles.btnText}>−15</Text>
            </Pressable>
            <Pressable onPress={() => onChange(endsAt + 15000)} style={styles.btn} accessibilityLabel="15 seconds more">
              <Text style={styles.btnText}>+15</Text>
            </Pressable>
          </>
        ) : null}
        <Pressable onPress={() => onChange(null)} style={[styles.btn, styles.skip]} accessibilityLabel={done ? 'Close rest timer' : 'Skip rest'}>
          <Text style={[styles.btnText, { color: '#fff' }]}>{done ? 'Close' : 'Skip'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  wrap: { position: 'absolute', left: 10, right: 10, alignItems: 'center' },
  box: {
    width: '100%',
    maxWidth: 480,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.accent,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  boxDone: { borderColor: '#5BBF7A' },
  progress: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: colors.highlight },
  label: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  time: { fontSize: 24, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  btn: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.field },
  skip: { backgroundColor: colors.accent },
  btnText: { fontSize: 14, fontWeight: '700', color: colors.ink },
}));
