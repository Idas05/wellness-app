import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { CATEGORIES, type CategoryId } from '../lib/categories';
import { ALL_DAYS, DAY_LABELS, newId, type Reminder } from '../lib/reminders';
import { colors, themed } from '../lib/theme';

type Props = {
  visible: boolean;
  initial: Reminder | null; // null = creating a new reminder
  defaultCategory: CategoryId;
  onSave: (r: Reminder) => void;
  onDelete: (r: Reminder) => void;
  onClose: () => void;
};

export function ReminderEditor({ visible, initial, defaultCategory, onSave, onDelete, onClose }: Props) {
  const [category, setCategory] = useState<CategoryId>(defaultCategory);
  const [title, setTitle] = useState('');
  const [hour, setHour] = useState(8);
  const [minute, setMinute] = useState(0);
  const [days, setDays] = useState<number[]>(ALL_DAYS);

  useEffect(() => {
    if (!visible) return;
    setCategory(initial?.category ?? defaultCategory);
    setTitle(initial?.title ?? '');
    setHour(initial?.hour ?? 8);
    setMinute(initial?.minute ?? 0);
    setDays(initial?.days ?? ALL_DAYS);
  }, [visible, initial, defaultCategory]);

  const toggleDay = (d: number) =>
    setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort()));

  const save = () =>
    onSave({
      id: initial?.id ?? newId(),
      enabled: initial?.enabled ?? true,
      notificationIds: initial?.notificationIds,
      category,
      title: title.trim(),
      hour,
      minute,
      days,
    });

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.sheet}>
          <ScrollView contentContainerStyle={{ padding: 20 }}>
            <Text style={styles.heading}>{initial ? 'Edit reminder' : 'New reminder'}</Text>

            <Text style={styles.label}>Section</Text>
            <View style={styles.wrap}>
              {CATEGORIES.map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => setCategory(c.id)}
                  style={[styles.chip, category === c.id && { backgroundColor: c.color, borderColor: c.color }]}
                >
                  <Text style={[styles.chipText, category === c.id && { color: '#05070D', fontWeight: '600' }]}>
                    {c.emoji} {c.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>Note (optional)</Text>
            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="e.g. Brush teeth + skincare"
              placeholderTextColor="#5B6680"
              style={styles.input}
            />

            <Text style={styles.label}>Time</Text>
            <View style={styles.timeRow}>
              <Stepper label="Hour" onMinus={() => setHour((h) => (h + 23) % 24)} onPlus={() => setHour((h) => (h + 1) % 24)} />
              <TimeTyper key={`${visible}-${initial?.id ?? 'new'}`} hour={hour} minute={minute} onChange={(h, m) => (setHour(h), setMinute(m))} />
              <Stepper
                label="Min"
                onMinus={() => setMinute((m) => (m + 55) % 60)}
                onPlus={() => setMinute((m) => (m + 5) % 60)}
              />
            </View>

            <Text style={styles.label}>Repeat on</Text>
            <View style={styles.days}>
              {ALL_DAYS.map((d) => (
                <Pressable key={d} onPress={() => toggleDay(d)} style={[styles.day, days.includes(d) && styles.dayOn]}>
                  <Text style={[styles.dayText, days.includes(d) && { color: '#fff' }]}>{DAY_LABELS[d - 1]}</Text>
                </Pressable>
              ))}
            </View>

            <Pressable
              onPress={save}
              disabled={days.length === 0}
              style={[styles.primary, days.length === 0 && { opacity: 0.4 }]}
            >
              <Text style={styles.primaryText}>Save</Text>
            </Pressable>
            {initial && (
              <Pressable onPress={() => onDelete(initial)} style={styles.secondary}>
                <Text style={[styles.secondaryText, { color: '#F87171' }]}>Delete</Text>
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

/** Type the time straight in ("5" ":" "45"), and tap AM/PM, instead of stepping there with the arrows. */
function TimeTyper({ hour, minute, onChange }: { hour: number; minute: number; onChange: (h: number, m: number) => void }) {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  const pm = hour >= 12;
  const [hText, setHText] = useState(String(h12));
  const [mText, setMText] = useState(String(minute).padStart(2, '0'));
  useEffect(() => setHText(String(h12)), [h12]);
  useEffect(() => setMText(String(minute).padStart(2, '0')), [minute]);
  const to24 = (h: number, isPm: boolean) => (h % 12) + (isPm ? 12 : 0);

  return (
    <View style={styles.typer}>
      <View style={styles.typerRow}>
        <TextInput
          value={hText}
          onChangeText={(t) => {
            const v = t.replace(/[^0-9]/g, '').slice(0, 2);
            setHText(v);
            const n = parseInt(v, 10);
            // 1–12 keeps AM/PM; 0 and 13–23 are read as a 24-hour time.
            if (n >= 1 && n <= 12) onChange(to24(n, pm), minute);
            else if (n === 0 || (n >= 13 && n <= 23)) onChange(n, minute);
          }}
          onBlur={() => setHText(String(h12))}
          keyboardType="number-pad"
          selectTextOnFocus
          maxLength={2}
          accessibilityLabel="Hour"
          style={[styles.time, styles.timeInput]}
        />
        <Text style={styles.time}>:</Text>
        <TextInput
          value={mText}
          onChangeText={(t) => {
            const v = t.replace(/[^0-9]/g, '').slice(0, 2);
            setMText(v);
            const n = parseInt(v, 10);
            if (n >= 0 && n <= 59) onChange(hour, n);
          }}
          onBlur={() => {
            const n = parseInt(mText, 10);
            const m = n >= 0 && n <= 59 ? n : minute;
            onChange(hour, m);
            setMText(String(m).padStart(2, '0'));
          }}
          keyboardType="number-pad"
          selectTextOnFocus
          maxLength={2}
          accessibilityLabel="Minute"
          style={[styles.time, styles.timeInput]}
        />
      </View>
      <View style={styles.ampm}>
        {(['AM', 'PM'] as const).map((x) => {
          const on = (x === 'PM') === pm;
          return (
            <Pressable key={x} onPress={() => onChange(to24(h12, x === 'PM'), minute)} style={[styles.ampmBtn, on && styles.dayOn]} accessibilityRole="radio" accessibilityState={{ selected: on }}>
              <Text style={[styles.ampmText, on && { color: '#fff' }]}>{x}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Stepper({ label, onMinus, onPlus }: { label: string; onMinus: () => void; onPlus: () => void }) {
  return (
    <View style={{ alignItems: 'center' }}>
      <Pressable onPress={onPlus} style={styles.stepBtn} accessibilityLabel={`${label} up`}>
        <Text style={styles.stepText}>▲</Text>
      </Pressable>
      <Text style={styles.stepLabel}>{label}</Text>
      <Pressable onPress={onMinus} style={styles.stepBtn} accessibilityLabel={`${label} down`}>
        <Text style={styles.stepText}>▼</Text>
      </Pressable>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    backgroundColor: colors.card, borderTopWidth: 1, borderColor: colors.border,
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
  input: { backgroundColor: colors.field, borderRadius: 12, borderWidth: 1, borderColor: colors.line, padding: 12, fontSize: 16, color: colors.ink },
  timeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: colors.field, borderRadius: 12, padding: 12 },
  time: { fontSize: 32, fontWeight: '700', color: colors.ink },
  stepBtn: { padding: 8 },
  typer: { alignItems: 'center', gap: 8 },
  typerRow: { flexDirection: 'row', alignItems: 'center' },
  timeInput: { width: 58, textAlign: 'center', padding: 0, borderBottomWidth: 1, borderColor: colors.border },
  ampm: { flexDirection: 'row', gap: 6 },
  ampmBtn: { paddingVertical: 4, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: colors.border },
  ampmText: { fontSize: 13, fontWeight: '700', color: colors.ink },
  stepText: { fontSize: 18, color: colors.ink },
  stepLabel: { fontSize: 12, color: colors.muted },
  days: { flexDirection: 'row', justifyContent: 'space-between' },
  day: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.field, borderWidth: 1, borderColor: colors.line },
  dayOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  dayText: { fontWeight: '600', color: colors.ink },
  primary: { marginTop: 28, backgroundColor: colors.accent, borderRadius: 14, padding: 16, alignItems: 'center' },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  secondary: { marginTop: 10, padding: 12, alignItems: 'center' },
  secondaryText: { fontSize: 16, color: colors.muted, fontWeight: '600' },
}));
