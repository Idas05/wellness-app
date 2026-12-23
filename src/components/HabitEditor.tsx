import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { newHabitId, TIMES, type Habit, type HabitTime } from '../lib/habits';
import { ALL_DAYS, DAY_LABELS } from '../lib/reminders';
import { colors, themed } from '../lib/theme';

const EMOJIS = ['🫧', '💧', '🧴', '🧪', '🪥', '🦷', '💇', '🪒', '🧖', '💅', '👄', '🚰', '🧍', '🌿', '🛏️', '😴', '🥗', '💪', '🧘', '✨'];

type Props = {
  visible: boolean;
  initial: Habit | null; // null = adding a new habit
  nextOrder: number;
  onSave: (h: Habit) => void;
  onDelete: (h: Habit) => void;
  onClose: () => void;
};

export function HabitEditor({ visible, initial, nextOrder, onSave, onDelete, onClose }: Props) {
  const [name, setName] = useState('');
  const [emoji, setEmoji] = useState('✨');
  const [time, setTime] = useState<HabitTime>('morning');
  const [days, setDays] = useState<number[]>(ALL_DAYS);

  useEffect(() => {
    if (!visible) return;
    setName(initial?.name ?? '');
    setEmoji(initial?.emoji ?? '✨');
    setTime(initial?.time ?? 'morning');
    setDays(initial?.days ?? ALL_DAYS);
  }, [visible, initial]);

  const toggleDay = (d: number) => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort()));
  const canSave = name.trim().length > 0 && days.length > 0;

  const save = () =>
    canSave &&
    onSave({
      id: initial?.id ?? newHabitId(),
      order: initial?.order ?? nextOrder,
      updatedAt: '',
      name: name.trim(),
      emoji,
      time,
      days,
    });

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.sheet}>
          <ScrollView contentContainerStyle={{ padding: 20 }} keyboardShouldPersistTaps="handled">
            <Text style={styles.heading}>{initial ? 'Edit habit' : 'New habit'}</Text>

            <Text style={styles.label}>Name</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="e.g. Vitamin C serum"
              placeholderTextColor="#5B6680"
              style={styles.input}
              maxLength={40}
              returnKeyType="done"
              onSubmitEditing={save}
            />

            <Text style={styles.label}>Icon</Text>
            <View style={styles.wrap}>
              {EMOJIS.map((e) => (
                <Pressable key={e} onPress={() => setEmoji(e)} style={[styles.emoji, emoji === e && styles.on]} accessibilityLabel={`Icon ${e}`}>
                  <Text style={{ fontSize: 20 }}>{e}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>When</Text>
            <View style={styles.wrap}>
              {TIMES.map((t) => (
                <Pressable key={t.id} onPress={() => setTime(t.id)} style={[styles.chip, time === t.id && styles.on]}>
                  <Text style={[styles.chipText, time === t.id && { color: '#fff', fontWeight: '700' }]}>
                    {t.emoji} {t.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>Days</Text>
            <View style={styles.days}>
              {ALL_DAYS.map((d) => (
                <Pressable key={d} onPress={() => toggleDay(d)} style={[styles.day, days.includes(d) && styles.on]}>
                  <Text style={[styles.dayText, days.includes(d) && { color: '#fff' }]}>{DAY_LABELS[d - 1]}</Text>
                </Pressable>
              ))}
            </View>

            <Pressable onPress={save} disabled={!canSave} style={[styles.primary, !canSave && { opacity: 0.4 }]}>
              <Text style={styles.primaryText}>Save</Text>
            </Pressable>
            {initial && (
              <Pressable onPress={() => onDelete(initial)} style={styles.secondary}>
                <Text style={[styles.secondaryText, { color: '#F87171' }]}>Delete habit</Text>
              </Pressable>
            )}
            <Pressable onPress={onClose} style={styles.secondary}>
              <Text style={styles.secondaryText}>Cancel</Text>
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = themed(() => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    backgroundColor: colors.card,
    borderTopWidth: 1,
    borderColor: colors.border,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '92%',
    width: '100%',
    maxWidth: 560,
  },
  heading: { fontSize: 22, fontWeight: '700', color: colors.ink, marginBottom: 8 },
  label: { fontSize: 13, fontWeight: '600', color: colors.muted, marginTop: 18, marginBottom: 8, textTransform: 'uppercase' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.field },
  chipText: { fontSize: 14, color: colors.ink },
  emoji: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.field, borderWidth: 1, borderColor: colors.line },
  on: { backgroundColor: colors.accent, borderColor: colors.accent },
  input: { backgroundColor: colors.field, borderRadius: 12, borderWidth: 1, borderColor: colors.line, padding: 12, fontSize: 16, color: colors.ink },
  days: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.field, borderWidth: 1, borderColor: colors.line },
  dayText: { fontSize: 14, fontWeight: '700', color: colors.muted },
  primary: { marginTop: 28, backgroundColor: colors.accent, borderRadius: 14, padding: 16, alignItems: 'center' },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  secondary: { marginTop: 10, padding: 12, alignItems: 'center' },
  secondaryText: { fontSize: 16, color: colors.muted, fontWeight: '600' },
}));
