import Ionicons from '@expo/vector-icons/Ionicons';
import { useSyncExternalStore } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, setThemeMode, themed, useThemeMode, type ThemeMode } from '../lib/theme';

// Open/closed lives outside the screens, so the sheet stays open while every screen redraws in the new colors.
let open = false;
const listeners = new Set<() => void>();
function setOpen(next: boolean) {
  open = next;
  listeners.forEach((l) => l());
}
export const openSettings = () => setOpen(true);

function useOpen() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => open,
    () => open,
  );
}

const MODES: { id: ThemeMode; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'dark', label: 'Dark', icon: 'moon' },
  { id: 'light', label: 'Light', icon: 'sunny' },
];

/** The gear button on the Today page. */
export function SettingsButton() {
  return (
    <Pressable onPress={openSettings} style={styles.gear} accessibilityRole="button" accessibilityLabel="Settings" hitSlop={8}>
      <Ionicons name="settings-outline" size={22} color={colors.ink} />
    </Pressable>
  );
}

/** The settings pop-up. Rendered once, in the root layout. */
export function SettingsSheet() {
  const visible = useOpen();
  const mode = useThemeMode();
  const close = () => setOpen(false);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <Pressable style={styles.backdrop} onPress={close}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.head}>
            <Text style={styles.heading}>Settings</Text>
            <Pressable onPress={close} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close settings">
              <Ionicons name="close" size={26} color={colors.muted} />
            </Pressable>
          </View>
          <ScrollView>
            <Text style={styles.section}>Appearance</Text>
            <View style={styles.segment}>
              {MODES.map((m) => {
                const on = mode === m.id;
                return (
                  <Pressable
                    key={m.id}
                    onPress={() => setThemeMode(m.id)}
                    style={[styles.option, on && styles.optionOn]}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                  >
                    <Ionicons name={m.icon} size={18} color={on ? '#fff' : colors.muted} />
                    <Text style={[styles.optionText, on && { color: '#fff' }]}>{m.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Text style={styles.hint}>{mode === 'dark' ? 'Black background, easy on the eyes at night.' : 'White background, easier to read in daylight.'}</Text>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    gear: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end', alignItems: 'center' },
    sheet: {
      backgroundColor: colors.card,
      borderTopWidth: 1,
      borderColor: colors.border,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      padding: 20,
      paddingBottom: 36,
      width: '100%',
      maxWidth: 560,
      maxHeight: '90%',
    },
    head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
    heading: { fontSize: 22, fontWeight: '700', color: colors.ink },
    section: { fontSize: 12, fontWeight: '700', color: colors.link, textTransform: 'uppercase', letterSpacing: 1, marginTop: 6, marginBottom: 10 },
    segment: { flexDirection: 'row', gap: 8, backgroundColor: colors.field, borderRadius: 14, padding: 4 },
    option: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, borderRadius: 11 },
    optionOn: { backgroundColor: colors.accent },
    optionText: { fontSize: 15, fontWeight: '700', color: colors.ink },
    hint: { fontSize: 13, color: colors.muted, marginTop: 8 },
  }),
);
