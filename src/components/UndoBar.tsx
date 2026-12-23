import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, themed } from '../lib/theme';

/** "Removed Banana · Undo" above the tab bar for a few seconds after deleting something. */
export function UndoBar({ message, onUndo, onDone, seconds = 5 }: { message: string | null; onUndo: () => void; onDone: () => void; seconds?: number }) {
  const insets = useSafeAreaInsets();
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onDone, seconds * 1000);
    return () => clearTimeout(t);
  }, [message]);
  if (!message) return null;
  return (
    <View pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom, 12) + 62 }]}>
      <View style={styles.box} accessibilityLiveRegion="polite">
        <Text style={styles.text} numberOfLines={1}>
          {message}
        </Text>
        <Pressable onPress={onUndo} hitSlop={10} accessibilityRole="button" accessibilityLabel="Undo">
          <Text style={styles.undo}>Undo</Text>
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
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 14,
    backgroundColor: colors.ink,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  text: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.bg },
  undo: { fontSize: 15, fontWeight: '800', color: colors.accent },
}));
