import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { BarcodeScanner } from '../../components/BarcodeScanner';
import { ProfileForm } from '../../components/ProfileForm';
import { SyncNotice } from '../../components/SyncNotice';
import { UndoBar } from '../../components/UndoBar';
import { MACRO_COLORS, MACRO_LABELS } from '../../components/MacroLine';
import { ProgressRing } from '../../components/ProgressRing';
import { TAB_COLORS } from '../../lib/tabs';
import { card, colors, Screen } from '../../components/Screen';
import {
  ACTIVITY_LEVELS,
  calculatePlan,
  getActivity,
  foodSyncError,
  loadDay,
  MEALS,
  mealOf,
  loadProfile,
  saveDay,
  saveProfile,
  foodDayKey,
  FOOD_DAY_START,
  type ActivityLevel,
  type CalorieProfile,
  type FoodEntry,
  type MealId,
  type Sex,
} from '../../lib/nutrition';
import { macroGoals, roundMacros, sumMacros, type Macros } from '../../lib/macros';
import { newId } from '../../lib/reminders';
import { shiftDay } from '../../lib/streaks';
import * as haptics from '../../lib/haptics';
import { decimalText, digitsText } from '../../lib/numbers';
import { useApp } from '../../lib/store';
import { themed } from '../../lib/theme';
import { fmtW, isMetric } from '../../lib/units';

const MIN_LABEL: Record<Sex, string> = { male: '1,500 cal', female: '1,200 cal' };

export default function CaloriesScreen() {
  const [profile, setProfile] = useState<CalorieProfile | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [day, setDay] = useState(foodDayKey());
  const [foods, setFoods] = useState<FoodEntry[]>([]);
  const [scanMeal, setScanMeal] = useState<MealId | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [yesterday, setYesterday] = useState<FoodEntry[]>([]);
  const [removed, setRemoved] = useState<{ entry: FoodEntry; day: string } | null>(null);
  const { userEmail, syncTick } = useApp();

  // Reload on every visit (and after signing in) so foods added on another device show up.
  // A new day starts with an empty bar.
  useFocusEffect(
    useCallback(() => {
      const today = foodDayKey();
      setDay(today);
      loadProfile().then(setProfile);
      loadDay(today).then((f) => {
        setFoods(f);
        setSyncError(foodSyncError);
      });
      loadDay(shiftDay(today, -1)).then(setYesterday).catch(() => setYesterday([]));
    }, [userEmail, syncTick]),
  );

  // Left open overnight: when the food day changes, start the new day's bar without waiting for a tab switch.
  const dayRef = useRef(day);
  dayRef.current = day;
  useFocusEffect(
    useCallback(() => {
      const timer = setInterval(() => {
        const today = foodDayKey();
        if (today === dayRef.current) return;
        dayRef.current = today;
        setDay(today);
        loadDay(today).then((f) => {
          setFoods(f);
          setSyncError(foodSyncError);
        });
      }, 30_000);
      return () => clearInterval(timer);
    }, []),
  );

  if (profile === undefined) return <Screen title="Cal Counter">{null}</Screen>;

  // Profiles saved before the activity question existed get asked once more.
  if (!profile || editing || !profile.activity) {
    return (
      <Screen title="Cal Counter" subtitle="A few questions to work out your daily calories">
        <ProfileForm
          initial={profile}
          onCancel={profile?.activity ? () => setEditing(false) : undefined}
          onDone={async (p) => {
            await saveProfile(p);
            setProfile(p);
            setEditing(false);
          }}
        />
      </Screen>
    );
  }

  const plan = calculatePlan(profile);
  const eaten = foods.reduce((s, f) => s + f.calories, 0);
  const macrosEaten = sumMacros(foods);
  const macroGoal = macroGoals(plan, profile);

  const updateFoods = async (next: FoodEntry[]) => {
    setFoods(next);
    await saveDay(day, next);
    setSyncError(foodSyncError);
  };

  return (
    <Screen title="Cal Counter" subtitle={new Date().getHours() < FOOD_DAY_START ? `Today · late-night food counts until ${FOOD_DAY_START} AM` : 'Today'} glow={TAB_COLORS.calories} pinned={<CalorieBar eaten={eaten} goal={plan.dailyCalories} macros={macrosEaten} macroGoal={macroGoal} />}
      overlay={
        <UndoBar
          message={removed ? `Removed ${removed.entry.name.split(' · ')[0]}` : null}
          onDone={() => setRemoved(null)}
          onUndo={() => {
            if (!removed) return;
            const back = removed.entry;
            setRemoved(null);
            // Put it back with a new id, so a sync can't mistake it for the deleted one.
            if (removed.day === day && !foods.some((f) => f.id === back.id)) {
              const { synced: _s, ...rest } = back;
              updateFoods([...foods, { ...rest, id: newId() }]);
            }
          }}
        />
      }>
      <SyncNotice />
      {syncError ? (
        <View style={[card.box, { backgroundColor: colors.dangerBg }]}>
          <Text style={{ color: colors.dangerText, fontSize: 14, fontWeight: '600' }}>{syncError}</Text>
        </View>
      ) : null}
      {MEALS.map((m) => (
        <MealSection
          key={m.id}
          meal={m}
          foods={foods.filter((f) => mealOf(f) === m.id)}
          onRemove={(id) => {
            const entry = foods.find((x) => x.id === id);
            if (entry) setRemoved({ entry, day });
            updateFoods(foods.filter((x) => x.id !== id));
          }}
          onScan={() => setScanMeal(m.id)}
          yesterday={yesterday.filter((f) => mealOf(f) === m.id)}
          onCopyYesterday={(items) => {
            haptics.success();
            const at = new Date().toISOString();
            updateFoods([...foods, ...items.map(({ synced: _s, ...f }) => ({ ...f, id: newId(), at, meal: m.id }))]);
          }}
        />
      ))}

      <BarcodeScanner
        visible={scanMeal !== null}
        onClose={() => setScanMeal(null)}
        onAdd={async (name, calories, macros) => {
          const meal = scanMeal ?? 'snack';
          setScanMeal(null);
          const entry: FoodEntry = { id: newId(), name, calories, ...(macros ? roundMacros(macros) : {}), at: new Date().toISOString(), meal };
          // If the page was left open past midnight, start the new day instead of adding to yesterday.
          const today = foodDayKey();
          if (today !== day) {
            const next = [...(await loadDay(today)), entry];
            setDay(today);
            setFoods(next);
            await saveDay(today, next);
            setSyncError(foodSyncError);
            return;
          }
          updateFoods([...foods, entry]);
        }}
      />

      <View style={card.box}>
        <Text style={card.heading}>Your plan</Text>
        <Text style={styles.body}>
          {plan.goal === 'lose' && plan.floored && plan.dailyCalories >= plan.maintenance
            ? `Eat about ${plan.dailyCalories.toLocaleString()} calories a day and move more to go from ${fmtW(profile.weightLb)} to ${fmtW(profile.goalWeightLb)}.`
            : plan.goal === 'lose'
            ? `Eat about ${plan.dailyCalories.toLocaleString()} calories a day to go from ${fmtW(profile.weightLb)} to ${fmtW(profile.goalWeightLb)}.`
            : plan.goal === 'gain'
              ? `Eat about ${plan.dailyCalories.toLocaleString()} calories a day to go from ${fmtW(profile.weightLb)} to ${fmtW(profile.goalWeightLb)}.`
              : `Eat about ${plan.dailyCalories.toLocaleString()} calories a day to stay at ${fmtW(profile.weightLb)}.`}
        </Text>
        {plan.floored ? (
          <Text style={styles.muted}>
            {plan.dailyCalories >= plan.maintenance
              ? `${MIN_LABEL[profile.sex]} is the least we suggest eating without a doctor's advice, and it's about what your body burns. To lose weight, add more daily movement, like walks and the workouts in Workout.`
              : `${MIN_LABEL[profile.sex]} is the least we suggest eating without a doctor's advice, so the pace is slower than the usual ${isMetric() ? '0.5 kg' : '1 lb'} a week.`}
          </Text>
        ) : null}
        {plan.weeksToGoal ? (
          <Text style={styles.muted}>At this pace, you'd reach your goal in about {plan.weeksToGoal} weeks.</Text>
        ) : null}
        <Text style={styles.small}>
          Based on your age, height, sex, weight and {getActivity(profile.activity).label.toLowerCase()}. Your body burns
          about{' '}
          {plan.maintenance.toLocaleString()} calories a day.
        </Text>
        <Pressable onPress={() => setEditing(true)}>
          <Text style={styles.link}>Update my details ›</Text>
        </Pressable>
        <Pressable onPress={() => router.navigate('/workout')} accessibilityRole="link">
          <Text style={styles.link}>Workout ›</Text>
        </Pressable>
      </View>
    </Screen>
  );
}

function CalorieBar({ eaten, goal, macros, macroGoal }: { eaten: number; goal: number; macros: Macros; macroGoal: Macros }) {
  const pct = goal > 0 ? eaten / goal : 0;
  const over = eaten > goal;
  const left = goal - eaten;
  return (
    <View style={[card.box, styles.barCard]}>
      <View accessible accessibilityRole="progressbar" accessibilityLabel={over ? `${(-left).toLocaleString()} calories over` : `${left.toLocaleString()} calories left`} accessibilityValue={{ min: 0, max: goal, now: eaten }}>
        <ProgressRing size={100} stroke={11} progress={pct} color={over ? '#F29E6D' : colors.accent}>
          <Text style={[styles.ringBig, over && { color: '#F29E6D' }]}>{Math.abs(left).toLocaleString()}</Text>
          <Text style={styles.ringSmall}>{over ? 'cal over' : 'cal left'}</Text>
        </ProgressRing>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.barBig}>{eaten.toLocaleString()}</Text>
        <Text style={styles.barOf}>of {goal.toLocaleString()} eaten</Text>
        <View style={styles.macroCol}>
          {(['protein', 'carbs', 'fat'] as const).map((k) => (
            <MacroBar key={k} label={MACRO_LABELS[k]} color={MACRO_COLORS[k]} eaten={macros[k]} goal={macroGoal[k]} />
          ))}
        </View>
      </View>
    </View>
  );
}

/** A smaller counter for one macro: grams eaten out of the day's target. */
function MacroBar({ label, color, eaten, goal }: { label: string; color: string; eaten: number; goal: number }) {
  const pct = goal > 0 ? Math.min(eaten / goal, 1) : 0;
  return (
    <View style={styles.macro} accessibilityLabel={`${label}: ${Math.round(eaten)} of ${goal} grams`}>
      <View style={styles.macroTop}>
        <View style={[styles.macroDot, { backgroundColor: color }]} />
        <Text style={styles.macroLabel} numberOfLines={1}>{label}</Text>
        <Text style={styles.macroNum}>
          {Math.round(eaten)}
          <Text style={styles.macroOf}> / {goal} g</Text>
        </Text>
      </View>
      <View style={styles.macroTrack}>
        <View style={[styles.macroFill, { width: `${pct * 100}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
}

function MealSection({
  meal,
  foods,
  onRemove,
  onScan,
  yesterday,
  onCopyYesterday,
}: {
  meal: (typeof MEALS)[number];
  foods: FoodEntry[];
  onRemove: (id: string) => void;
  onScan: () => void;
  yesterday: FoodEntry[];
  onCopyYesterday: (items: FoodEntry[]) => void;
}) {
  const yTotal = Math.round(yesterday.reduce((s, f) => s + f.calories, 0));
  const total = foods.reduce((s, f) => s + f.calories, 0);
  const noun = meal.id === 'snack' ? 'snack' : meal.label.toLowerCase();

  return (
    <View style={card.box}>
      <View style={styles.mealHead}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.mealTitle}>{meal.label}</Text>
          <Text style={styles.mealTotal}>{total > 0 ? `${total.toLocaleString()} cal` : 'Nothing yet'}</Text>
        </View>
        <Pressable onPress={onScan} style={({ pressed }) => [styles.circle, styles.circleSoft, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel={`Scan a barcode for ${noun}`} hitSlop={6}>
          <Ionicons name="barcode-outline" size={18} color={colors.link} />
        </Pressable>
        <Pressable onPress={() => router.push({ pathname: '/add-food', params: { meal: meal.id } })} style={({ pressed }) => [styles.circle, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel={`Add ${noun}`} hitSlop={6}>
          <Ionicons name="add" size={22} color="#fff" />
        </Pressable>
      </View>

      {foods.map((f) => (
        <View key={f.id} style={styles.foodRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.foodName}>{f.name}</Text>
            <Text style={styles.muted}>
              {new Date(f.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
              {f.protein != null || f.carbs != null || f.fat != null
                ? `  ·  ${Math.round(f.protein ?? 0)}P ${Math.round(f.carbs ?? 0)}C ${Math.round(f.fat ?? 0)}F`
                : ''}
            </Text>
          </View>
          <Text style={styles.foodCal}>{f.calories} cal</Text>
          <Pressable onPress={() => onRemove(f.id)} accessibilityLabel={`Remove ${f.name}`} hitSlop={10} style={{ paddingLeft: 12 }}>
            <Text style={styles.remove}>✕</Text>
          </Pressable>
        </View>
      ))}

      {foods.length === 0 && yesterday.length > 0 ? (
        <Pressable
          onPress={() => onCopyYesterday(yesterday)}
          style={styles.copyRow}
          accessibilityRole="button"
          accessibilityLabel={`Copy yesterday's ${noun}: ${yesterday.length} items, ${yTotal} calories`}
        >
          <Text style={styles.copyText} numberOfLines={1}>
            ↺ Same as yesterday: {yesterday.map((f) => f.name.split(' · ')[0]).join(', ')}
          </Text>
          <Text style={styles.copyCal}>{yTotal} cal</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  copyRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border },
  copyText: { flex: 1, fontSize: 13, color: colors.link, fontWeight: '600' },
  copyCal: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  body: { fontSize: 16, color: colors.ink, lineHeight: 22 },
  problems: { fontSize: 14, color: colors.dangerText, marginTop: 10, textAlign: 'center', lineHeight: 20 },
  muted: { fontSize: 14, color: colors.muted, marginTop: 4 },
  small: { fontSize: 13, color: colors.muted, marginTop: 10, lineHeight: 18 },
  link: { color: colors.link, fontWeight: '700', fontSize: 14, marginTop: 12 },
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
  mealHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  mealTitle: { fontSize: 18, fontWeight: '700', color: colors.ink },
  mealTotal: { fontSize: 13, fontWeight: '600', color: colors.muted, marginTop: 2 },
  lightButton: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  lightText: { fontSize: 15, fontWeight: '700', color: colors.ink },
  darkButton: { backgroundColor: colors.accent, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  scanButton: { backgroundColor: colors.accent, borderRadius: 14, padding: 16, alignItems: 'center' },
  scanText: { color: '#fff', fontSize: 17, fontWeight: '700' },
  or: { textAlign: 'center', color: colors.muted, fontSize: 13, marginVertical: 10 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  ringBig: { fontSize: 22, fontWeight: '800', color: colors.ink },
  ringSmall: { fontSize: 11, fontWeight: '600', color: colors.muted },
  macroCol: { gap: 7, marginTop: 8 },
  macroTop: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  macroDot: { width: 8, height: 8, borderRadius: 4 },
  circle: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center', marginLeft: 8 },
  circleSoft: { backgroundColor: colors.field, borderWidth: 1, borderColor: colors.line },
  barCard: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 6, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  barTop: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 10 },
  barBig: { fontSize: 24, fontWeight: '800', color: colors.ink },
  barOf: { fontSize: 13, fontWeight: '600', color: colors.muted },
  barLeft: { fontSize: 15, fontWeight: '700', color: '#34D399' },
  track: { height: 16, borderRadius: 8, backgroundColor: colors.line, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 8 },
  macro: { minWidth: 0 },
  macroLabel: { flex: 1, fontSize: 12, fontWeight: '600', color: colors.muted },
  macroNum: { fontSize: 13, fontWeight: '800', color: colors.ink },
  macroOf: { fontSize: 12, fontWeight: '600', color: colors.muted },
  macroTrack: { height: 4, borderRadius: 3, backgroundColor: colors.line, overflow: 'hidden' },
  macroFill: { height: '100%', borderRadius: 3 },
  foodRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.line },
  foodName: { fontSize: 16, fontWeight: '600', color: colors.ink },
  foodCal: { fontSize: 15, fontWeight: '700', color: colors.ink },
  remove: { fontSize: 16, color: colors.muted },
}));
