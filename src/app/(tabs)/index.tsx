import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, type Href } from 'expo-router';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { card, colors, Screen } from '../../components/Screen';
import { SettingsButton } from '../../components/SettingsSheet';
import { SyncNotice } from '../../components/SyncNotice';
import { ProgressRing } from '../../components/ProgressRing';
import { TAB_COLORS } from '../../lib/tabs';
import { getCategory } from '../../lib/categories';
import { fetchFitnessDays, STEP_GOAL, type FitnessDay } from '../../lib/fitness';
import { macroGoals, sumMacros } from '../../lib/macros';
import { allFoods, calculatePlan, foodDayKey, loadDay, loadProfile, saveProfile, todayKey, type CalorieProfile, type FoodEntry } from '../../lib/nutrition';
import { loadEntries, saveEntry, type BodyEntry } from '../../lib/body';
import { applyAdjust, suggestAdjust, weightTrend } from '../../lib/checkin';
import { fmtW, isMetric, toLb, wUnit } from '../../lib/units';
import { decimalText } from '../../lib/numbers';
import { GLASS_ML, loadWater, setWater, WATER_GOAL } from '../../lib/water';
import { average, dayStreak, lastWeek, shiftDay } from '../../lib/streaks';
import { useUnits } from '../../lib/units';
import * as haptics from '../../lib/haptics';
import { formatTime } from '../../lib/reminders';
import { formatMinutes, scoreColor, scoreLabel, sleepScore } from '../../lib/sleep';
import { useApp } from '../../lib/store';
import { buildWorkoutPlan, isFilled, loadHistory, loadWorkoutLog, setCount, setsFor, type HistoryEntry, type LoggedSet } from '../../lib/workout';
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
  const [water, setWaterState] = useState<Record<string, number>>({});
  const [week, setWeek] = useState<WeekData | null>(null);
  const [body, setBody] = useState<BodyEntry[]>([]);
  const [startedShown, setStartedShown] = useState(false);

  const load = useCallback(async () => {
    setNow(new Date());
    // One read of the workout log feeds both today's sets and the weekly numbers.
    const lifts = loadWorkoutLog().catch(() => ({}) as Awaited<ReturnType<typeof loadWorkoutLog>>);
    await Promise.all([
      loadProfile().then(setProfile),
      loadDay(foodDayKey()).then(setFoods),
      lifts.then((l) => setLog(l[todayKey()] ?? {})),
      loadHistory().then(setHistory),
      fetchFitnessDays(1)
        .then((d) => setFitness(d[0]?.day === todayKey() ? d[0] : null))
        .catch(() => setFitness(null)),
      loadWater().then(setWaterState),
      loadEntries().then(setBody).catch(() => setBody([])),
      Promise.all([allFoods(shiftDay(foodDayKey(), -365)), lifts])
        .then(([food, l]) => {
          const liftedOn = new Set(Object.entries(l).filter(([, d]) => Object.values(d).some((sets) => sets.some(isFilled))).map(([k]) => k));
          setWeek({ food, liftedOn });
        })
        .catch(() => setWeek(null)),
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
    <Screen title="Today" subtitle={subtitle} refreshing={refreshing} onRefresh={onRefresh} headerRight={<SettingsButton />} glow={TAB_COLORS.today}>
      <RingsRow profile={profile} foods={foods} fitness={fitness} />
      {/* Get started already has a "Sign in to sync" step, so skip the second sign-in banner while it shows. */}
      {startedShown ? null : <SyncNotice />}
      <GetStarted profile={profile} reminders={reminders.length} onShown={setStartedShown} />
      <StreakRow week={week} />
      <FocusCard
        profile={profile}
        foods={foods}
        log={log}
        glasses={water[foodDayKey()] ?? 0}
        now={now}
        streak={week ? dayStreak((d) => (week.food[d]?.length ?? 0) > 0, foodDayKey()) : 0}
      />
      <FoodCard profile={profile} foods={foods} />
      <WaterCard
        glasses={water[foodDayKey()] ?? 0}
        onChange={async (n) => {
          const day = foodDayKey();
          if (n === WATER_GOAL) haptics.success();
          else haptics.tap();
          setWaterState((w) => ({ ...w, [day]: Math.max(0, n) }));
          await setWater(day, n);
        }}
      />
      <WorkoutCard profile={profile} log={log} history={history} fitness={fitness} />
      <SleepCard />
      <RemindersCard now={now} reminders={reminders} />
      <WeekCard week={week} water={water} profile={profile} />
      <CheckInCard profile={profile} body={body} week={week} onProfile={setProfile} onBody={setBody} />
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

/** Three rings at the top: food eaten of the goal, steps of the goal, and last night's sleep score. Each opens its tab. */
function RingsRow({ profile, foods, fitness }: { profile: CalorieProfile | null | undefined; foods: FoodEntry[]; fitness: FitnessDay | null }) {
  const { sleep } = useApp();
  const plan = profile && profile.activity ? calculatePlan(profile) : null;
  const eaten = Math.round(foods.reduce((s, f) => s + f.calories, 0));
  const foodPct = plan && plan.dailyCalories > 0 ? eaten / plan.dailyCalories : 0;
  const steps = fitness?.steps ?? null;
  const last = sleep[0] && sleep[0].night === todayKey() ? sleep[0] : null;
  const score = last ? sleepScore(last, sleep).total : null;
  const rings = [
    { key: 'food', label: 'Food', to: '/calories' as Href, color: '#8FA2FF', progress: foodPct, value: plan ? `${Math.round(foodPct * 100)}%` : '–', a11y: plan ? `${eaten} of ${plan.dailyCalories} calories` : 'not set up' },
    { key: 'steps', label: 'Steps', to: '/fitness-track' as Href, color: '#7FE3C0', progress: (steps ?? 0) / STEP_GOAL, value: steps == null ? '–' : steps >= 1000 ? `${(steps / 1000).toFixed(1)}k` : String(steps), a11y: steps == null ? 'no data yet' : `${steps} of ${STEP_GOAL}` },
    { key: 'sleep', label: 'Sleep', to: '/sleep' as Href, color: '#C9A8FF', progress: (score ?? 0) / 100, value: score == null ? '–' : String(score), a11y: score == null ? 'no score yet' : `score ${score}` },
  ];
  return (
    <View style={styles.rings}>
      {rings.map((r) => (
        <Pressable key={r.key} onPress={() => router.navigate(r.to)} style={({ pressed }) => [styles.ringItem, pressed && { opacity: 0.7 }]} accessibilityRole="button" accessibilityLabel={`${r.label}: ${r.a11y}`}>
          <ProgressRing size={92} stroke={9} progress={r.progress} color={r.color}>
            <Text style={styles.ringValue}>{r.value}</Text>
          </ProgressRing>
          <Text style={styles.ringLabel}>{r.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const STARTED_KEY = 'settings.getStartedDone';

/** A short setup list for new users. Hides itself when everything is done or you close it. */
function GetStarted({ profile, reminders, onShown }: { profile: CalorieProfile | null | undefined; reminders: number; onShown: (shown: boolean) => void }) {
  const { userEmail, sleep, setAuthOpen } = useApp();
  const [hidden, setHidden] = useState<boolean | null>(null);
  useEffect(() => {
    AsyncStorage.getItem(STARTED_KEY).then((v) => setHidden(v === '1')).catch(() => setHidden(false));
  }, []);
  const steps = [
    { done: !!profile?.activity, label: 'Set your calorie goal', hint: 'A few questions in Cal Counter', go: () => router.navigate('/calories') },
    { done: reminders > 0, label: 'Add a reminder', hint: 'Wake up, meals, gym, bedtime', go: () => router.navigate('/reminders') },
    { done: !!userEmail, label: 'Sign in to sync', hint: 'Keeps your phone and the website in step', go: () => setAuthOpen(true) },
    { done: sleep.length > 0, label: 'Connect Apple Watch sleep', hint: 'A free iPhone Shortcut, about 5 minutes', go: () => router.navigate('/sleep') },
  ];
  const done = steps.filter((s) => s.done).length;
  const visible = hidden === false && profile !== undefined && done < steps.length;
  useEffect(() => onShown(visible), [visible]);
  if (!visible) return null;
  const close = () => {
    setHidden(true);
    AsyncStorage.setItem(STARTED_KEY, '1').catch(() => {});
  };
  return (
    <View style={card.box}>
      <View style={styles.tileHead}>
        <Text style={[card.heading, { marginBottom: 0 }]}>🚀 Get started · {done} of {steps.length}</Text>
        <Pressable onPress={close} hitSlop={10} accessibilityRole="button" accessibilityLabel="Hide get started">
          <Ionicons name="close" size={18} color={colors.muted} />
        </Pressable>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${(done / steps.length) * 100}%`, backgroundColor: colors.accent }]} />
      </View>
      {steps.map((s) => (
        <Pressable key={s.label} onPress={s.done ? undefined : s.go} disabled={s.done} style={styles.startRow} accessibilityRole="button" accessibilityState={{ checked: s.done }}>
          <Ionicons name={s.done ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={s.done ? '#5BBF7A' : colors.muted} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.startLabel, s.done && styles.startDone]}>{s.label}</Text>
            {!s.done ? <Text style={styles.statSub}>{s.hint}</Text> : null}
          </View>
          {!s.done ? <Ionicons name="chevron-forward" size={16} color={colors.link} /> : null}
        </Pressable>
      ))}
    </View>
  );
}

/** One or two plain sentences on what matters most right now, like a coach would say it. */
function FocusCard({ profile, foods, log, glasses, now, streak }: { profile: CalorieProfile | null | undefined; foods: FoodEntry[]; log: Record<string, LoggedSet[]>; glasses: number; now: Date; streak: number }) {
  const { sleep } = useApp();
  if (profile === undefined) return null;
  const tips: string[] = [];
  const h = now.getHours();
  const last = sleep[0];
  if (last && last.night === todayKey()) {
    const s = sleepScore(last, sleep).total;
    if (s >= 85) tips.push(`Great sleep last night (${s}).`);
    else if (s < 60) tips.push(`Short on sleep (${s}), so go easy and get to bed early tonight.`);
  }
  if (!profile || !profile.activity) {
    tips.push('Answer the Cal Counter questions to get your calorie, protein and workout plan.');
  } else {
    const plan = calculatePlan(profile);
    const eaten = Math.round(foods.reduce((t, f) => t + f.calories, 0));
    const left = plan.dailyCalories - eaten;
    const proteinLeft = Math.round(macroGoals(plan, profile).protein - sumMacros(foods).protein);
    const day = buildWorkoutPlan(profile).days[now.getDay()];
    const setsDone = day.exercises.reduce((n, e) => n + setsFor(e, log).length, 0);
    if (day.exercises.length && setsDone === 0) tips.push(`It's ${day.title.toLowerCase()} day.`);
    if (eaten === 0 && h < 11) tips.push(`Start with breakfast: about ${Math.round((plan.dailyCalories * 0.25) / 10) * 10} cal with some protein.`);
    else if (left < 0) tips.push(`You're ${(-left).toLocaleString()} cal over today, so keep the rest light.`);
    else if (proteinLeft > 20) tips.push(`${left.toLocaleString()} cal and ${proteinLeft} g protein left: make protein the star of your next meal.`);
    else if (eaten > 0) tips.push(`${left.toLocaleString()} cal left and protein is on track. Nice.`);
  }
  // Evening with nothing logged: the food streak ends at the end of the day.
  if (h >= 18 && foods.length === 0 && streak > 1) tips.unshift(`Log something today to keep your ${streak}-day streak going 🔥`);
  if (h >= 13 && glasses < Math.floor((WATER_GOAL * (h - 7)) / 15)) tips.push(`Only ${glasses} glass${glasses === 1 ? '' : 'es'} of water so far, so have one now.`);
  if (!tips.length) return null;
  return (
    <View style={[card.box, styles.focus]}>
      <Text style={card.heading}>✨ Today's focus</Text>
      <Text style={styles.focusText}>{tips.slice(0, 3).join(' ')}</Text>
    </View>
  );
}

type WeekData = { food: Record<string, FoodEntry[]>; liftedOn: Set<string> };

/** Days in a row with food logged, and days in a row with a workout logged. */
function StreakRow({ week }: { week: WeekData | null }) {
  if (!week) return null;
  const today = foodDayKey();
  const food = dayStreak((d) => (week.food[d]?.length ?? 0) > 0, today);
  const lift = dayStreak((d) => week.liftedOn.has(d), todayKey());
  const weekLifts = lastWeek(todayKey()).filter((d) => week.liftedOn.has(d)).length;
  return (
    <View style={styles.streakRow}>
      <View style={styles.streakChip} accessibilityLabel={`${food} day food logging streak`}>
        <Text style={styles.streakNum}>🔥 {food}</Text>
        <Text style={styles.streakLabel}>day{food === 1 ? '' : 's'} logging food</Text>
      </View>
      <View style={styles.streakChip} accessibilityLabel={`${weekLifts} workouts in the last 7 days`}>
        <Text style={styles.streakNum}>💪 {weekLifts}</Text>
        <Text style={styles.streakLabel}>workout{weekLifts === 1 ? '' : 's'} this week{lift > 1 ? ` · ${lift} in a row` : ''}</Text>
      </View>
    </View>
  );
}

/** Tap a glass to fill up to it, tap the last full one to empty it. */
function WaterCard({ glasses, onChange }: { glasses: number; onChange: (n: number) => void }) {
  const units = useUnits();
  const amount = units === 'metric' ? `${(glasses * GLASS_ML) / 1000} L` : `${glasses * 8} oz`;
  // Always 8 glass buttons; extra glasses show in the count above.
  const shown = WATER_GOAL;
  return (
    <View style={card.box}>
      <View style={styles.tileHead}>
        <Text style={[card.heading, { marginBottom: 0 }]}>💧 Water</Text>
        <Text style={styles.openText}>{glasses >= WATER_GOAL ? 'Goal reached' : `${WATER_GOAL - glasses} to go`}</Text>
      </View>
      <View style={styles.bigRow}>
        <Text style={styles.big}>{glasses}</Text>
        <Text style={styles.bigUnit}> / {WATER_GOAL} glasses · {amount}</Text>
      </View>
      <View style={styles.glasses}>
        {Array.from({ length: shown }, (_, i) => {
          const full = i < glasses;
          return (
            <Pressable
              key={i}
              onPress={() => onChange(full && i === Math.min(glasses, WATER_GOAL) - 1 && glasses <= WATER_GOAL ? i : i + 1)}
              hitSlop={4}
              accessibilityRole="button"
              accessibilityLabel={full ? `Glass ${i + 1}, full` : `Fill glass ${i + 1}`}
              style={[styles.glass, full && styles.glassFull]}
            >
              <Ionicons name={full ? 'water' : 'water-outline'} size={18} color={full ? '#fff' : colors.muted} />
            </Pressable>
          );
        })}
      </View>
      <View style={styles.waterBtns}>
        <Pressable onPress={() => onChange(glasses - 1)} disabled={glasses === 0} style={[styles.waterBtn, glasses === 0 && { opacity: 0.4 }]} accessibilityLabel="Remove a glass">
          <Text style={styles.waterBtnText}>−</Text>
        </Pressable>
        <Pressable onPress={() => onChange(glasses + 1)} style={[styles.waterBtn, styles.waterAdd]} accessibilityLabel="Add a glass of water">
          <Text style={[styles.waterBtnText, { color: '#fff' }]}>+ Glass</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** The last 7 days: average calories, workouts, water and sleep. */
function WeekCard({ week, water, profile }: { week: WeekData | null; water: Record<string, number>; profile: CalorieProfile | null | undefined }) {
  const { sleep } = useApp();
  const [copied, setCopied] = useState(false);
  if (!week) return null;
  const days = lastWeek(foodDayKey());
  const cals = days.map((d) => Math.round((week.food[d] ?? []).reduce((s, f) => s + f.calories, 0)));
  const avgCal = average(cals);
  const goal = profile?.activity ? calculatePlan(profile).dailyCalories : null;
  const onTarget = goal ? cals.filter((c) => c > 0 && Math.abs(c - goal) <= goal * 0.1).length : 0;
  const lifts = lastWeek(todayKey()).filter((d) => week.liftedOn.has(d)).length;
  const avgWater = average(days.map((d) => water[d]));
  const nights = sleep.filter((n) => days.includes(n.night));
  const avgSleep = average(nights.map((n) => n.asleep_min));
  const max = Math.max(goal ?? 0, ...cals, 1);
  const share = async () => {
    const msg = [
      'My last 7 days in Wellness',
      avgCal ? `🍽️ ${avgCal.toLocaleString()} cal a day on average${goal ? ` (${onTarget} of 7 days on target)` : ''}` : '',
      `💪 ${lifts} workout${lifts === 1 ? '' : 's'}`,
      avgWater ? `💧 ${avgWater} glasses of water a day` : '',
      avgSleep ? `🌙 ${formatMinutes(avgSleep)} of sleep a night` : '',
    ]
      .filter(Boolean)
      .join('\n');
    try {
      await Share.share({ message: msg });
    } catch {
      // Browsers without a share sheet: copy it instead.
      await Clipboard.setStringAsync(msg).catch(() => {});
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };
  return (
    <View style={card.box}>
      <View style={styles.tileHead}>
        <Text style={[card.heading, { marginBottom: 0 }]}>📈 Last 7 days</Text>
        <Pressable onPress={share} hitSlop={8} accessibilityRole="button" accessibilityLabel="Share my week" style={styles.open}>
          <Ionicons name={copied ? 'checkmark' : 'share-outline'} size={15} color={colors.link} />
          <Text style={styles.openText}> {copied ? 'Copied' : 'Share'}</Text>
        </Pressable>
      </View>
      <View style={styles.weekBars}>
        {days.map((d, i) => {
          const [y, m, dd] = d.split('-').map(Number);
          const label = new Date(y, m - 1, dd).toLocaleDateString([], { weekday: 'narrow' });
          const over = goal ? cals[i] > goal * 1.1 : false;
          return (
            <View key={d} style={styles.weekCol} accessibilityLabel={`${d}: ${cals[i]} calories`}>
              <View style={styles.weekTrack}>
                <View style={[styles.weekFill, { height: `${(cals[i] / max) * 100}%`, backgroundColor: over ? '#F29E6D' : colors.accent }]} />
                {/* Drawn after the bar so the goal line stays visible on top of it. */}
                {goal ? <View style={[styles.weekGoal, { bottom: `${(goal / max) * 100}%` }]} /> : null}
              </View>
              <Text style={[styles.weekDay, i === 6 && { color: colors.ink, fontWeight: '800' }]}>{label}</Text>
            </View>
          );
        })}
      </View>
      {goal ? <Text style={styles.statSub}>Dashed line: your {goal.toLocaleString()} cal goal. Orange: more than 10% over.</Text> : null}
      <View style={styles.statGrid}>
        <Stat label="Avg calories" value={avgCal ? avgCal.toLocaleString() : '–'} sub={goal ? `${onTarget} of 7 days on target` : 'Set a goal in Cal Counter'} />
        <Stat label="Workouts" value={String(lifts)} sub="days with sets logged" />
        <Stat label="Avg water" value={avgWater ? `${avgWater}` : '–'} sub={`glasses · goal ${WATER_GOAL}`} />
        <Stat label="Avg sleep" value={avgSleep ? formatMinutes(avgSleep) : '–'} sub={nights.length ? `${nights.length} night${nights.length === 1 ? '' : 's'} tracked` : 'No sleep data yet'} />
      </View>
    </View>
  );
}

/**
 * Weekly check-in: your weight trend over the last 4 weeks, and a one-tap change to your calorie target
 * when the trend doesn't match your goal (see lib/checkin.ts for the rules).
 */
function CheckInCard({
  profile,
  body,
  week,
  onProfile,
  onBody,
}: {
  profile: CalorieProfile | null | undefined;
  body: BodyEntry[];
  week: WeekData | null;
  onProfile: (p: CalorieProfile) => void;
  onBody: (entries: BodyEntry[]) => void;
}) {
  useUnits();
  const [typed, setTyped] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  if (!profile?.activity || !week) return null;
  const today = todayKey();
  const todays = body.find((e) => e.date === today);
  // Saves to the same log as Body progress, keeping any other measurements already in today's entry.
  const logWeight = async () => {
    const n = parseFloat(typed);
    if (!(n > 0)) return;
    const lb = isMetric() ? Math.round(toLb(n) * 10) / 10 : Math.round(n * 10) / 10;
    // Say why nothing saved, so a typo like 17 for 170 isn't silently ignored.
    if (lb < 60 || lb > 700) {
      setSavedMsg(`${typed} ${wUnit()} doesn't look right. Enter a weight between ${fmtW(60)} and ${fmtW(700)}.`);
      setTimeout(() => setSavedMsg(''), 4000);
      return;
    }
    haptics.select();
    const next = await saveEntry(today, { ...(todays?.values ?? {}), weight: lb });
    onBody(next);
    setTyped('');
    setSavedMsg(`Saved ${fmtW(lb)} for today.`);
    setTimeout(() => setSavedMsg(''), 2500);
    // Today's weigh-in becomes your current weight, so every plan uses it (same as Body progress).
    const planLb = isMetric() ? lb : Math.round(lb);
    if (profile.weightLb !== planLb) {
      const updated = { ...profile, weightLb: planLb };
      onProfile(updated);
      await saveProfile(updated);
    }
  };
  const trend = weightTrend(body, today);
  const suggestion = suggestAdjust(profile, body, week.food, today, foodDayKey());
  const plan = calculatePlan(profile);
  const save = async (p: CalorieProfile) => {
    haptics.select();
    onProfile(p);
    await saveProfile(p);
  };
  const shortDay = (d: string) => {
    const [y, m, dd] = d.split('-').map(Number);
    return new Date(y, m - 1, dd).toLocaleDateString([], { month: 'short', day: 'numeric' });
  };
  return (
    <View style={card.box}>
      <View style={styles.tileHead}>
        <Text style={[card.heading, { marginBottom: 0 }]}>⚖️ Weekly check-in</Text>
        <Pressable onPress={() => router.push('/body')} hitSlop={8} accessibilityRole="link" style={styles.open}>
          <Text style={styles.openText}>All body stats ›</Text>
        </Pressable>
      </View>
      <View style={styles.weighRow}>
        <TextInput
          value={typed}
          onChangeText={(t) => setTyped(decimalText(t))}
          onSubmitEditing={logWeight}
          placeholder={todays?.values.weight ? `Today: ${fmtW(todays.values.weight)}` : `Today's weight (${wUnit()})`}
          placeholderTextColor="#5B6680"
          keyboardType="decimal-pad"
          returnKeyType="done"
          accessibilityLabel={`Today's weight in ${wUnit()}`}
          style={styles.weighInput}
        />
        <Pressable
          onPress={logWeight}
          disabled={!(parseFloat(typed) > 0)}
          accessibilityRole="button"
          style={[styles.weighBtn, !(parseFloat(typed) > 0) && { opacity: 0.4 }]}
        >
          <Text style={styles.checkBtnText}>{todays?.values.weight ? 'Update' : 'Save'}</Text>
        </Pressable>
      </View>
      {savedMsg ? <Text style={[styles.weighSaved, !savedMsg.startsWith('Saved') && { color: '#F29E6D' }]}>{savedMsg}</Text> : null}
      {trend && trend.weighIns >= 2 && trend.days >= 1 ? (
        <>
          <Text style={styles.big}>{fmtW(trend.latest)}</Text>
          <Text style={styles.line}>
            {trend.change === 0 ? 'No change' : `${trend.change > 0 ? 'Up' : 'Down'} ${fmtW(Math.abs(trend.change))}`} over{' '}
            {trend.days} day{trend.days === 1 ? '' : 's'} · about {trend.perWeek > 0 ? '+' : trend.perWeek < 0 ? '−' : ''}
            {fmtW(Math.abs(trend.perWeek))} a week
          </Text>
        </>
      ) : (
        <Text style={styles.line}>
          {trend ? `${fmtW(trend.latest)} so far. ` : ''}Weigh in at least 3 times over 2 weeks and log your food on 10 of the last 14 days, and your calorie target will be checked against how your weight is really moving.
        </Text>
      )}
      {suggestion ? (
        <View style={styles.checkBox}>
          <Text style={styles.checkWhy}>{suggestion.why}</Text>
          <Text style={styles.line}>
            {suggestion.delta < 0 ? 'Lower' : 'Raise'} your target from {suggestion.from.toLocaleString()} to {suggestion.to.toLocaleString()} cal a day?
          </Text>
          <Pressable onPress={() => save(applyAdjust(profile, suggestion, today))} accessibilityRole="button" style={styles.checkBtn}>
            <Text style={styles.checkBtnText}>Update to {suggestion.to.toLocaleString()} cal</Text>
          </Pressable>
        </View>
      ) : plan.adjusted ? (
        <View style={styles.checkRow}>
          <Text style={[styles.muted, { flex: 1 }]}>
            Your target is {Math.abs(plan.adjusted)} cal {plan.adjusted < 0 ? 'lower' : 'higher'} than the formula
            {profile.adjustedOn ? ` since ${shortDay(profile.adjustedOn)}` : ''}.
          </Text>
          <Pressable
            onPress={() => save({ ...profile, calorieAdjust: 0, adjustedOn: undefined })}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Reset calorie target to the formula"
          >
            <Text style={styles.openText}>Reset</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statLabel}>{label}</Text>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statSub}>{sub}</Text>
    </View>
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
          {fitness?.active_cal != null ? ` · ${Math.round(fitness.active_cal).toLocaleString()} active cal` : ''}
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
  const done = day.exercises.reduce((n, e) => n + Math.min(setCount(e.sets), setsFor(e, log).length), 0);
  const saved = day.exercises.filter((e) => history.some((h) => h.date === today && (h.exercise === e.name || e.alts.includes(h.exercise)))).length;
  const next = day.exercises.find((e) => setsFor(e, log).length < setCount(e.sets));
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
  rings: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16, marginTop: 2 },
  ringItem: { alignItems: 'center', flex: 1 },
  ringValue: { fontSize: 20, fontWeight: '800', color: colors.ink },
  ringLabel: { fontSize: 13, color: colors.muted, marginTop: 6, fontWeight: '600' },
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
  startRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  startLabel: { fontSize: 15, fontWeight: '700', color: colors.ink },
  startDone: { color: colors.muted, textDecorationLine: 'line-through', fontWeight: '600' },
  focus: { backgroundColor: colors.highlight, borderColor: colors.border },
  focusText: { fontSize: 16, lineHeight: 23, color: colors.ink, fontWeight: '500' },
  streakRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  streakChip: { flex: 1, backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.line, paddingVertical: 12, paddingHorizontal: 14 },
  streakNum: { fontSize: 22, fontWeight: '800', color: colors.ink },
  streakLabel: { fontSize: 12, color: colors.muted, marginTop: 2, fontWeight: '600' },
  glasses: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  glass: { flexGrow: 1, flexBasis: 28, maxWidth: 48, height: 40, borderRadius: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.field, alignItems: 'center', justifyContent: 'center' },
  glassFull: { backgroundColor: '#38BDF8', borderColor: '#38BDF8' },
  waterBtns: { flexDirection: 'row', gap: 10, marginTop: 12 },
  waterBtn: { paddingVertical: 10, paddingHorizontal: 18, borderRadius: 12, backgroundColor: colors.field, alignItems: 'center' },
  waterAdd: { flex: 1, backgroundColor: colors.accent },
  waterBtnText: { fontSize: 15, fontWeight: '700', color: colors.ink },
  weekBars: { flexDirection: 'row', gap: 8, height: 110, marginBottom: 6 },
  weekCol: { flex: 1, alignItems: 'center' },
  weekTrack: { flex: 1, width: '100%', maxWidth: 28, borderRadius: 8, backgroundColor: colors.field, justifyContent: 'flex-end', overflow: 'hidden' },
  weekFill: { width: '100%', borderRadius: 8 },
  weekGoal: { position: 'absolute', left: -2, right: -2, height: 0, borderTopWidth: 2, borderStyle: 'dashed', borderColor: colors.ink, opacity: 0.55 },
  weekDay: { fontSize: 11, color: colors.muted, marginTop: 4, fontWeight: '600' },
  weighRow: { flexDirection: 'row', gap: 8, marginTop: 12, marginBottom: 6 },
  weighInput: { flex: 1, minWidth: 0, backgroundColor: colors.field, borderRadius: 12, borderWidth: 1, borderColor: colors.line, paddingVertical: 12, paddingHorizontal: 14, fontSize: 16, color: colors.ink },
  weighBtn: { backgroundColor: colors.accent, borderRadius: 12, paddingHorizontal: 18, justifyContent: 'center' },
  weighSaved: { fontSize: 13, color: '#34D399', fontWeight: '600', marginBottom: 4 },
  checkBox: { marginTop: 12, backgroundColor: colors.field, borderRadius: 12, padding: 12 },
  checkWhy: { fontSize: 14, fontWeight: '700', color: colors.ink, marginBottom: 4, lineHeight: 20 },
  checkBtn: { marginTop: 10, backgroundColor: colors.accent, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  checkBtnText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 },
  stat: { flexBasis: '47%', flexGrow: 1, backgroundColor: colors.field, borderRadius: 12, padding: 12 },
  statLabel: { fontSize: 11, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  statValue: { fontSize: 22, fontWeight: '800', color: colors.ink, marginTop: 4 },
  statSub: { fontSize: 12, color: colors.muted, marginTop: 2 },
  nextTag: { fontSize: 11, fontWeight: '800', color: colors.accent, textTransform: 'uppercase', letterSpacing: 0.5 },
}));
