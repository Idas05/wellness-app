import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { card, colors, Screen } from '../../components/Screen';
import { SettingsButton } from '../../components/SettingsSheet';
import { SyncNotice } from '../../components/SyncNotice';
import { getCategory } from '../../lib/categories';
import { fetchFitnessDays, STEP_GOAL, type FitnessDay } from '../../lib/fitness';
import { macroGoals, sumMacros } from '../../lib/macros';
import { calculatePlan, foodDayKey, loadDay, loadProfile, todayKey, type CalorieProfile, type FoodEntry } from '../../lib/nutrition';
import { formatTime } from '../../lib/reminders';
import { formatMinutes, scoreColor, scoreLabel, sleepScore } from '../../lib/sleep';
import { useApp } from '../../lib/store';
import { buildWorkoutPlan, isFilled, loadHistory, loadWorkoutDay, setCount, type HistoryEntry, type LoggedSet } from '../../lib/workout';
import { themed } from '../../lib/theme';

function greeting(h: number) {
  if (h >= 4 && h < 12) return 'Good morning';
  if (h >= 12 && h < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Your food, workout, sleep and reminders for today at a glance. Tap a card to open its tab. */
export default function TodayScreen() {
  const { reminders, refreshSleep, userEmail, syncTick } = useApp();
  const [profile, setProfile] = useState<CalorieProfile | null | undefined>(undefined);
  const [foods, setFoods] = useState<FoodEntry[]>([]);
  const [log, setLog] = useState<Record<string, LoggedSet[]>>({});
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [fitness, setFitness] = useState<FitnessDay | null>(null);
  const [now, setNow] = useState(new Date());
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setNow(new Date());
    await Promise.all([
      loadProfile().then(setProfile),
      loadDay(foodDayKey()).then(setFoods),
      loadWorkoutDay(todayKey()).then(setLog),
      loadHistory().then(setHistory),
      fetchFitnessDays(1)
        .then((d) => setFitness(d[0]?.day === todayKey() ? d[0] : null))
        .catch(() => setFitness(null)),
    ]);
  }, []);

  // Reload on every visit and after a change on the other device, so the cards match the other tabs.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load, userEmail, syncTick]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([load(), refreshSleep()]);
    setRefreshing(false);
  };

  const subtitle = `${greeting(now.getHours())} · ${now.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}`;

  return (
    <Screen title="Today" subtitle={subtitle} refreshing={refreshing} onRefresh={onRefresh} headerRight={<SettingsButton />}>
      <SyncNotice />
      <FoodCard profile={profile} foods={foods} />
      <WorkoutCard profile={profile} log={log} history={history} fitness={fitness} />
      <SleepCard />
      <RemindersCard now={now} reminders={reminders} />
    </Screen>
  );
}

function Tile({ icon, title, to, action, children }: { icon: string; title: string; to: Href; action: string; children: ReactNode }) {
  return (
    <Pressable onPress={() => router.navigate(to)} style={({ pressed }) => [card.box, pressed && { opacity: 0.8 }]} accessibilityRole="button" accessibilityLabel={`${title}. ${action}`}>
      <View style={styles.tileHead}>
        <Text style={[card.heading, { marginBottom: 0 }]}>
          {icon} {title}
        </Text>
        <View style={styles.open}>
          <Text style={styles.openText}>{action}</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.link} />
        </View>
      </View>
      {children}
    </Pressable>
  );
}

function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  const pct = max > 0 ? Math.min(1, value / max) : 0;
  return (
    <View style={styles.track}>
      <View style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: color }]} />
    </View>
  );
}

function FoodCard({ profile, foods }: { profile: CalorieProfile | null | undefined; foods: FoodEntry[] }) {
  if (profile === undefined) return null;
  if (!profile || !profile.activity) {
    return (
      <Tile icon="🍽️" title="Food" to="/calories" action="Set up">
        <Text style={styles.muted}>Answer a few questions in Cal Counter to get your daily calorie goal.</Text>
      </Tile>
    );
  }
  const plan = calculatePlan(profile);
  const eaten = Math.round(foods.reduce((s, f) => s + f.calories, 0));
  const left = plan.dailyCalories - eaten;
  const protein = Math.round(sumMacros(foods).protein);
  const proteinGoal = macroGoals(plan, profile).protein;
  return (
    <Tile icon="🍽️" title="Food" to="/calories" action="Log food">
      <View style={styles.bigRow}>
        <Text style={styles.big}>{eaten.toLocaleString()}</Text>
        <Text style={styles.bigUnit}> / {plan.dailyCalories.toLocaleString()} cal</Text>
      </View>
      <Bar value={eaten} max={plan.dailyCalories} color={left < 0 ? '#F29E6D' : colors.accent} />
      <Text style={styles.line}>
        {left >= 0 ? `${left.toLocaleString()} cal left` : `${(-left).toLocaleString()} cal over`} · {protein} of {proteinGoal} g protein
      </Text>
      {foods.length === 0 ? <Text style={styles.muted}>Nothing logged yet today.</Text> : null}
    </Tile>
  );
}

function WorkoutCard({
  profile,
  log,
  history,
  fitness,
}: {
  profile: CalorieProfile | null | undefined;
  log: Record<string, LoggedSet[]>;
  history: HistoryEntry[];
  fitness: FitnessDay | null;
}) {
  if (profile === undefined) return null;
  const steps = fitness?.steps;
  const stepsLine =
    steps != null ? (
      <>
        <Text style={[styles.line, { marginTop: 12 }]}>
          👟 {steps.toLocaleString()} of {STEP_GOAL.toLocaleString()} steps
          {fitness?.exercise_min != null ? ` · ${fitness.exercise_min} min exercise` : ''}
        </Text>
        <Bar value={steps} max={STEP_GOAL} color="#5BBF7A" />
      </>
    ) : null;

  if (!profile || !profile.activity) {
    return (
      <Tile icon="🏋️" title="Workout" to="/workout" action="Open">
        <Text style={styles.muted}>Your plan is built from your Cal Counter answers. Fill those in first.</Text>
        {stepsLine}
      </Tile>
    );
  }
  const day = buildWorkoutPlan(profile).days[new Date().getDay()];
  if (!day.exercises.length) {
    return (
      <Tile icon="🏋️" title="Workout" to="/workout" action="Open">
        <Text style={styles.big}>{day.title} day</Text>
        <Text style={styles.line}>{day.focus}</Text>
        {stepsLine}
      </Tile>
    );
  }
  const today = todayKey();
  const total = day.exercises.reduce((n, e) => n + setCount(e.sets), 0);
  const done = day.exercises.reduce((n, e) => n + Math.min(setCount(e.sets), (log[e.name] ?? []).filter(isFilled).length), 0);
  const saved = day.exercises.filter((e) => history.some((h) => h.date === today && h.exercise === e.name)).length;
  const next = day.exercises.find((e) => (log[e.name] ?? []).filter(isFilled).length < setCount(e.sets));
  return (
    <Tile icon="🏋️" title="Workout" to="/workout" action={done ? 'Keep going' : 'Start'}>
      <View style={styles.bigRow}>
        <Text style={styles.big}>{day.title}</Text>
        <Text style={styles.bigUnit}> · {done} of {total} sets</Text>
      </View>
      <Bar value={done} max={total} color="#6EC6E8" />
      <Text style={styles.line}>
        {next ? `Next: ${next.name} (${next.sets})` : 'All sets logged. Nice work!'}
        {saved ? ` · ${saved} set in stone` : ''}
      </Text>
      {day.cardio ? <Text style={styles.muted}>Then {day.cardio.minutes} min {day.cardio.what.toLowerCase()}</Text> : null}
      {stepsLine}
    </Tile>
  );
}

function SleepCard() {
  const { sleep, userEmail } = useApp();
  const last = sleep[0];
  // Only "last night" counts here. Older data would look like today's.
  const fresh = last && last.night === todayKey() ? last : null;
  if (!fresh) {
    return (
      <Tile icon="🌙" title="Sleep" to="/sleep" action="Open">
        <Text style={styles.muted}>
          {!userEmail
            ? 'Sign in and set up the iPhone Shortcut to see last night’s sleep score.'
            : last
              ? 'Last night’s sleep hasn’t come in yet. It arrives when your iPhone Shortcut runs in the morning.'
              : 'Set up the free iPhone Shortcut in the Sleep tab to see your score every morning.'}
        </Text>
      </Tile>
    );
  }
  const score = sleepScore(fresh, sleep);
  return (
    <Tile icon="🌙" title="Sleep" to="/sleep" action="Details">
      <View style={styles.sleepRow}>
        <View style={[styles.ring, { borderColor: scoreColor(score.total) }]}>
          <Text style={styles.ringNum}>{score.total}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.big}>{scoreLabel(score.total)}</Text>
          <Text style={styles.line}>
            {formatMinutes(fresh.asleep_min)} asleep · {formatMinutes(fresh.deep_min + fresh.rem_min)} deep + REM
          </Text>
        </View>
      </View>
    </Tile>
  );
}

function RemindersCard({ now, reminders }: { now: Date; reminders: ReturnType<typeof useApp>['reminders'] }) {
  const weekday = now.getDay() + 1; // reminders use 1 = Sunday
  const mins = now.getHours() * 60 + now.getMinutes();
  const todays = reminders
    .filter((r) => r.enabled && r.days.includes(weekday))
    .sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));
  const upcoming = todays.filter((r) => r.hour * 60 + r.minute >= mins);
  const past = todays.length - upcoming.length;
  const shown = upcoming.slice(0, 4);
  return (
    <Tile icon="🔔" title="Reminders" to="/reminders" action={reminders.length ? 'Edit' : 'Add'}>
      {todays.length === 0 ? (
        <Text style={styles.muted}>{reminders.length ? 'No reminders on for today.' : 'No reminders yet. Add some for waking up, meals, gym and bedtime.'}</Text>
      ) : shown.length === 0 ? (
        <Text style={styles.line}>All {todays.length} of today’s reminders are done. See you tomorrow!</Text>
      ) : (
        <>
          {shown.map((r, i) => {
            const cat = getCategory(r.category);
            return (
              <View key={r.id} style={[styles.reminder, { borderLeftColor: cat.color }, i === 0 && styles.reminderNext]}>
                <Text style={styles.reminderTime}>{formatTime(r.hour, r.minute)}</Text>
                <Text style={styles.reminderTitle} numberOfLines={1}>
                  {cat.emoji} {r.title || cat.label}
                </Text>
                {i === 0 ? <Text style={styles.nextTag}>Next</Text> : null}
              </View>
            );
          })}
          <Text style={styles.muted}>
            {[upcoming.length > shown.length ? `${upcoming.length - shown.length} more later` : '', past ? `${past} earlier today` : ''].filter(Boolean).join(' · ') ||
              `${todays.length} today`}
          </Text>
        </>
      )}
    </Tile>
  );
}

const styles = themed(() => StyleSheet.create({
  tileHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  open: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  openText: { color: colors.link, fontSize: 13, fontWeight: '700' },
  bigRow: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap' },
  big: { fontSize: 24, fontWeight: '800', color: colors.ink },
  bigUnit: { fontSize: 15, color: colors.muted, fontWeight: '600' },
  line: { fontSize: 14, color: colors.ink, marginTop: 8 },
  muted: { fontSize: 14, color: colors.muted, marginTop: 6, lineHeight: 20 },
  track: { height: 8, borderRadius: 999, backgroundColor: colors.field, overflow: 'hidden', marginTop: 10 },
  fill: { height: '100%', borderRadius: 999 },
  sleepRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  ring: { width: 64, height: 64, borderRadius: 32, borderWidth: 5, alignItems: 'center', justifyContent: 'center' },
  ringNum: { fontSize: 22, fontWeight: '800', color: colors.ink },
  reminder: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.field, borderRadius: 10, paddingVertical: 10, paddingHorizontal: 12, marginBottom: 6, borderLeftWidth: 4 },
  reminderNext: { backgroundColor: colors.highlight },
  reminderTime: { fontSize: 15, fontWeight: '700', color: colors.ink, width: 76 },
  reminderTitle: { flex: 1, fontSize: 14, color: colors.ink },
  nextTag: { fontSize: 11, fontWeight: '800', color: colors.accent, textTransform: 'uppercase', letterSpacing: 0.5 },
}));
