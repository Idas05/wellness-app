import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ACTIVITY_LEVELS, type ActivityLevel, type CalorieProfile, type Sex } from '../lib/nutrition';
import { decimalText, digitsText } from '../lib/numbers';
import { colors, themed } from '../lib/theme';
import { isMetric, showLen, showW, toIn, toLb, wUnit } from '../lib/units';
import { card } from './Screen';

/** Age, height, sex, weight, goal and activity. Used by Cal Counter and by Settings › Profile and goals. */
export function ProfileForm({
  initial,
  onDone,
  onCancel,
  buttonLabel = 'Work out my calories',
}: {
  initial: CalorieProfile | null;
  onDone: (p: CalorieProfile) => void;
  onCancel?: () => void;
  buttonLabel?: string;
}) {
  const [age, setAge] = useState(initial ? String(initial.age) : '');
  const metric = isMetric();
  const [feet, setFeet] = useState(initial ? String(Math.floor(initial.heightIn / 12)) : '');
  const [inches, setInches] = useState(initial ? String(initial.heightIn % 12) : '');
  const [cm, setCm] = useState(initial ? String(Math.round(showLen(initial.heightIn))) : '');
  const [sex, setSex] = useState<Sex | null>(initial?.sex ?? null);
  const [weight, setWeight] = useState(initial ? String(showW(initial.weightLb)) : '');
  const [goal, setGoal] = useState(initial ? String(showW(initial.goalWeightLb)) : '');
  const [activity, setActivity] = useState<ActivityLevel | null>(initial?.activity ?? null);

  const num = (s: string) => parseFloat(s);
  const heightIn = metric ? toIn(num(cm)) : num(feet) * 12 + (num(inches) || 0);
  const weightLb = toLb(num(weight));
  const goalLb = toLb(num(goal));
  const wRange = `${showW(70)} to ${showW(600)} ${wUnit()}`;
  const problems: string[] = [];
  if (!(num(age) >= 13 && num(age) <= 100)) problems.push('age (13 to 100)');
  if (!metric && !(num(inches || '0') >= 0 && num(inches || '0') <= 11)) problems.push('inches (0 to 11)');
  else if (!(heightIn >= 48 && heightIn <= 90)) problems.push(metric ? 'height (122 to 229 cm)' : 'height (4 ft to 7 ft 6 in)');
  if (!sex) problems.push('sex');
  if (!(weightLb >= 69.9 && weightLb <= 600.1)) problems.push(`weight (${wRange})`);
  if (!(goalLb >= 69.9 && goalLb <= 600.1)) problems.push(`goal weight (${wRange})`);
  else if (heightIn >= 48 && heightIn <= 90 && weightLb >= 69.9 && weightLb <= 600.1) {
    // A goal has to be a weight that's safe for your height (BMI 16 to 35). Losing toward that range is always fine.
    const lbAtBmi = (bmi: number) => (bmi * heightIn * heightIn) / 703;
    const low = lbAtBmi(16);
    const high = Math.max(lbAtBmi(35), weightLb);
    if (goalLb < low - 0.1 || goalLb > high + 0.1) {
      problems.push(`a goal weight that's safe for your height (${Math.ceil(showW(low))} to ${Math.floor(showW(high))} ${wUnit()})`);
    }
  }
  if (!activity) problems.push('daily activity');
  const ok = problems.length === 0;

  const digits = (set: (s: string) => void, decimal = false) => (t: string) => set(decimal ? decimalText(t) : digitsText(t));
  // Only point out answers you've started on, so a blank form isn't a wall of red.
  const touched = [age, feet, inches, cm, weight, goal].some((x) => x !== '') || sex !== null || activity !== null;

  return (
    <View style={card.box}>
      <Field label="Age">
        <TextInput value={age} onChangeText={digits(setAge)} keyboardType="number-pad" placeholder="e.g. 20" placeholderTextColor="#5B6680" style={styles.input} />
      </Field>

      <Field label="Height">
        {metric ? (
          <View style={styles.unitBox}>
            <TextInput value={cm} onChangeText={digits(setCm)} keyboardType="number-pad" placeholder="178" placeholderTextColor="#5B6680" style={[styles.input, { flex: 1 }]} />
            <Text style={styles.unit}>cm</Text>
          </View>
        ) : (
        <View style={styles.addRow}>
          <View style={styles.unitBox}>
            <TextInput value={feet} onChangeText={digits(setFeet)} keyboardType="number-pad" placeholder="5" placeholderTextColor="#5B6680" style={[styles.input, { flex: 1 }]} />
            <Text style={styles.unit}>ft</Text>
          </View>
          <View style={styles.unitBox}>
            <TextInput value={inches} onChangeText={digits(setInches)} keyboardType="number-pad" placeholder="10" placeholderTextColor="#5B6680" style={[styles.input, { flex: 1 }]} />
            <Text style={styles.unit}>in</Text>
          </View>
        </View>
        )}
      </Field>

      <Field label="Sex">
        <View style={styles.addRow}>
          {(['male', 'female'] as const).map((s) => (
            <Pressable key={s} onPress={() => setSex(s)} style={[styles.chip, sex === s && styles.chipOn]}>
              <Text style={[styles.chipText, sex === s && { color: '#fff' }]}>{s === 'male' ? 'Male' : 'Female'}</Text>
            </Pressable>
          ))}
        </View>
      </Field>

      <Field label="Weight">
        <View style={styles.unitBox}>
          <TextInput value={weight} onChangeText={digits(setWeight, true)} keyboardType="decimal-pad" placeholder={metric ? "e.g. 80" : "e.g. 180"} placeholderTextColor="#5B6680" style={[styles.input, { flex: 1 }]} />
          <Text style={styles.unit}>{wUnit()}</Text>
        </View>
      </Field>

      <Field label="Goal weight">
        <View style={styles.unitBox}>
          <TextInput value={goal} onChangeText={digits(setGoal, true)} keyboardType="decimal-pad" placeholder={metric ? "e.g. 75" : "e.g. 165"} placeholderTextColor="#5B6680" style={[styles.input, { flex: 1 }]} />
          <Text style={styles.unit}>{wUnit()}</Text>
        </View>
      </Field>

      <Field label="Daily activity">
        {ACTIVITY_LEVELS.map((a) => (
          <Pressable
            key={a.id}
            onPress={() => setActivity(a.id)}
            style={[styles.option, activity === a.id && styles.chipOn]}
            accessibilityRole="radio"
            accessibilityState={{ selected: activity === a.id }}
          >
            <Text style={[styles.chipText, activity === a.id && { color: '#fff' }]}>{a.label}</Text>
            <Text style={[styles.optionHint, activity === a.id && { color: 'rgba(255,255,255,0.75)' }]}>{a.hint}</Text>
          </Pressable>
        ))}
      </Field>

      <Pressable
        disabled={!ok}
        style={[styles.button, { marginTop: 20 }, !ok && { opacity: 0.4 }]}
        onPress={() =>
          sex &&
          activity &&
          onDone({
            activity,
            age: Math.round(num(age)),
            heightIn: Math.round(heightIn),
            sex,
            // Typed in pounds stays whole, like before. Typed in kg keeps a decimal so it shows back the same.
            weightLb: metric ? Math.round(weightLb * 10) / 10 : Math.round(weightLb),
            goalWeightLb: metric ? Math.round(goalLb * 10) / 10 : Math.round(goalLb),
          })
        }
      >
        <Text style={styles.buttonText}>{buttonLabel}</Text>
      </Pressable>
      {!ok && touched ? <Text style={styles.problems}>Still needed: {problems.join(', ')}.</Text> : null}
      {onCancel && (
        <Pressable onPress={onCancel} style={{ padding: 12, alignItems: 'center' }}>
          <Text style={[styles.muted, { fontWeight: '600' }]}>Cancel</Text>
        </Pressable>
      )}
    </View>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

const styles = themed(() =>
  StyleSheet.create({
  problems: { fontSize: 14, color: colors.dangerText, marginTop: 10, textAlign: 'center', lineHeight: 20 },
  muted: { fontSize: 14, color: colors.muted, marginTop: 4 },
  label: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', marginBottom: 6 },
  input: {
    backgroundColor: colors.bg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
    fontSize: 16,
    color: colors.ink,
    minWidth: 0,
  },
  addRow: { flexDirection: 'row', gap: 10 },
  unitBox: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 },
  unit: { fontSize: 15, color: colors.muted, fontWeight: '600' },
  chip: { flex: 1, paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg, alignItems: 'center' },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  option: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.bg,
    marginBottom: 8,
  },
  optionHint: { fontSize: 13, color: colors.muted, marginTop: 2 },
  chipText: { fontSize: 16, fontWeight: '600', color: colors.ink },
  button: { marginTop: 12, backgroundColor: colors.accent, borderRadius: 14, padding: 14, alignItems: 'center' },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  }),
);
