import * as Clipboard from 'expo-clipboard';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { CopyRow } from '../../components/AppleWatchSetup';
import { HealthImport } from '../../components/HealthImport';
import { card, colors, Screen } from '../../components/Screen';
import { ProgressRing } from '../../components/ProgressRing';
import { TAB_COLORS } from '../../lib/tabs';
import { EXERCISE_GOAL, fetchFitnessDays, STEP_GOAL, type FitnessDay } from '../../lib/fitness';
import { todayKey } from '../../lib/nutrition';
import { loadWatchWorkouts, type WatchWorkout } from '../../lib/healthImport';
import { getOrCreateToken } from '../../lib/sleep';
import { useApp } from '../../lib/store';
import { themed } from '../../lib/theme';

const ENDPOINT = `${process.env.EXPO_PUBLIC_SUPABASE_URL ?? ''}/rest/v1/rpc/ingest_fitness`;
const KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';
const GUIDE = 'https://github.com/Idas05/wellness-app/blob/main/docs/apple-watch-fitness.md';

const fmt = (n: number | null | undefined, digits = 0) => (n == null ? '–' : n.toLocaleString(undefined, { maximumFractionDigits: digits }));

function dayLabel(day: string, long = false): string {
  if (day === todayKey()) return 'Today';
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (day === todayKey(yesterday)) return 'Yesterday';
  const d = new Date(`${day}T12:00:00`);
  return d.toLocaleDateString([], long ? { weekday: 'long', month: 'short', day: 'numeric' } : { weekday: 'short' });
}

export default function FitnessTrackScreen() {
  const { userEmail, setAuthOpen, syncTick, refreshSleep } = useApp();
  const [days, setDays] = useState<FitnessDay[]>([]);
  const [workouts, setWorkouts] = useState<WatchWorkout[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    try {
      const [d, w] = await Promise.all([fetchFitnessDays(400), loadWatchWorkouts()]);
      setDays(d);
      setWorkouts(w);
      setError(null);
    } catch (e: any) {
      const msg = String(e?.message ?? e);
      setError(/fitness_days/.test(msg) ? 'Fitness storage isn’t set up yet. Run supabase/fitness.sql in Supabase once.' : msg);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load, userEmail, syncTick]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const latest = days[0];
  const week = days.slice(0, 7).reverse();
  const maxSteps = Math.max(STEP_GOAL, ...week.map((d) => d.steps ?? 0));
  const months = monthlySteps(days);
  // The Shortcut counts as connected when a day from this week has arrived (an old import doesn't count).
  const weekAgoDate = new Date();
  weekAgoDate.setDate(weekAgoDate.getDate() - 7);
  const weekAgo = todayKey(weekAgoDate);
  const recent = !!latest && latest.day >= weekAgo;
  const maxMonth = Math.max(1, ...months.map((m) => m.avg));

  return (
    <Screen title="Fitness Track" subtitle="Your activity from Apple Watch" glow={TAB_COLORS.fitness} refreshing={refreshing} onRefresh={onRefresh}>
      {error ? (
        <View style={[card.box, styles.banner]}>
          <Text style={styles.bannerText}>{error}</Text>
        </View>
      ) : null}

      {latest ? (
        <>
          <View style={card.box}>
            <Text style={[card.heading, { color: TAB_COLORS.fitness }]}>{dayLabel(latest.day, true)}</Text>
            <View style={styles.dials}>
              <Dial label="Steps" value={latest.steps} goal={STEP_GOAL} color="#18E07A" />
              <Dial label="Exercise min" value={latest.exercise_min} goal={EXERCISE_GOAL} color="#2EA8FF" />
              <Dial label="Active cal" value={latest.active_cal} goal={MOVE_GOAL} color="#FFB020" />
            </View>
            <Strip label="Distance" value={fmt(latest.distance_mi, 2)} unit="mi" first />
            <Strip label="Flights climbed" value={fmt(latest.flights)} />
            <Strip label="Resting heart rate" value={fmt(latest.resting_hr)} unit="bpm" />
            <Strip label="Heart rate variability" value={fmt(latest.hrv_ms)} unit="ms" />
            <Strip label="Cardio fitness" value={fmt(latest.vo2max, 1)} unit="VO₂ max" />
          </View>

          {week.length > 1 ? (
            <View style={card.box}>
              <Text style={[card.heading, { color: TAB_COLORS.fitness }]}>Steps, last {week.length} days</Text>
              <View style={styles.chart}>
                {week.map((d) => {
                  const h = Math.max(4, ((d.steps ?? 0) / maxSteps) * 120);
                  const hit = (d.steps ?? 0) >= STEP_GOAL;
                  return (
                    <View key={d.day} style={styles.barCol}>
                      <Text style={styles.barValue}>{d.steps == null ? '' : d.steps >= 1000 ? `${(d.steps / 1000).toFixed(1)}k` : d.steps}</Text>
                      <View style={[styles.bar, { height: h, backgroundColor: hit ? TAB_COLORS.fitness : colors.border }]} />
                      <Text style={styles.barLabel}>{d.day === todayKey() ? 'Today' : new Date(`${d.day}T12:00:00`).toLocaleDateString([], { weekday: 'short' })}</Text>
                    </View>
                  );
                })}
              </View>
              <Text style={styles.muted}>Green days hit {STEP_GOAL.toLocaleString()} steps.</Text>
            </View>
          ) : null}

          {months.length > 1 ? (
            <View style={card.box}>
              <Text style={card.heading}>Average steps per day, by month</Text>
              {months.map((m) => (
                <View key={m.month} style={styles.monthRow}>
                  <Text style={styles.monthLabel}>{m.label}</Text>
                  <View style={[styles.track, { flex: 1 }]}>
                    <View style={[styles.fill, { width: `${(m.avg / maxMonth) * 100}%`, backgroundColor: m.avg >= STEP_GOAL ? TAB_COLORS.fitness : colors.link }]} />
                  </View>
                  <Text style={styles.monthValue}>{Math.round(m.avg).toLocaleString()}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </>
      ) : !error ? (
        <View style={card.box}>
          <Text style={styles.emptyTitle}>No fitness data yet</Text>
          <Text style={styles.body}>
            {userEmail
              ? 'Import your Apple Watch history below, and set up the free iPhone Shortcut once so new days keep coming in, just like Sleep.'
              : 'Sign in, then set up the free iPhone Shortcut below to bring in your Apple Watch activity.'}
          </Text>
        </View>
      ) : null}

      {workouts.length ? (
        <View style={card.box}>
          <Text style={card.heading}>Recent workouts</Text>
          {workouts.slice(0, 10).map((w) => (
            <View key={`${w.start}|${w.type}`} style={styles.workoutRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.workoutName}>{w.type}</Text>
                <Text style={styles.muted}>{new Date(`${w.start.slice(0, 10)}T12:00:00`).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}</Text>
              </View>
              <Text style={styles.workoutStats}>
                {w.min} min{w.cal != null ? ` · ${w.cal} cal` : ''}
                {w.mi != null ? ` · ${w.mi.toFixed(2)} mi` : ''}
              </Text>
            </View>
          ))}
        </View>
      ) : null}

      <HealthImport
        signedIn={!!userEmail}
        onSignIn={() => setAuthOpen(true)}
        onImported={() => {
          load();
          refreshSleep();
        }}
      />

      <FitnessSetup hasData={recent} count={days.filter((d) => d.day >= weekAgo).length} onCheck={onRefresh} signedIn={!!userEmail} onSignIn={() => setAuthOpen(true)} />
    </Screen>
  );
}

/** The last 12 months that have step counts, oldest first. */
function monthlySteps(days: FitnessDay[]) {
  const by = new Map<string, { total: number; n: number }>();
  for (const d of days) {
    if (d.steps == null) continue;
    const m = d.day.slice(0, 7);
    const acc = by.get(m) ?? { total: 0, n: 0 };
    by.set(m, { total: acc.total + d.steps, n: acc.n + 1 });
  }
  return [...by.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-12)
    .map(([month, { total, n }]) => ({
      month,
      avg: total / n,
      label: new Date(`${month}-15T12:00:00`).toLocaleDateString([], { month: 'short', year: '2-digit' }),
    }));
}

/** Active calories to aim for, like the Move ring on Apple Watch. */
const MOVE_GOAL = 500;

/** A round dial for one goal, with the number in the middle. */
function Dial({ label, value, goal, color }: { label: string; value: number | null; goal: number; color: string }) {
  const n = value ?? null;
  return (
    <View style={styles.dial} accessible accessibilityLabel={`${label}: ${n == null ? 'no data' : `${fmt(n)} of ${goal.toLocaleString()}`}`}>
      <ProgressRing size={96} stroke={8} progress={(n ?? 0) / goal} color={color}>
        <Text style={styles.dialValue} numberOfLines={1} adjustsFontSizeToFit>
          {fmt(n)}
        </Text>
      </ProgressRing>
      <Text style={styles.dialLabel}>{label}</Text>
    </View>
  );
}

/** One stat as a full-width row: label on the left, number on the right. */
function Strip({ label, value, unit, first }: { label: string; value: string; unit?: string; first?: boolean }) {
  return (
    <View style={[styles.strip, first && { borderTopWidth: 0 }]}>
      <Text style={styles.stripLabel}>{label}</Text>
      <Text style={styles.stripValue}>
        {value}
        {unit && value !== '–' ? <Text style={styles.statUnit}> {unit}</Text> : null}
      </Text>
    </View>
  );
}

/** The values the iPhone Shortcut needs. Folds away once data arrives. */
function FitnessSetup({ hasData, count, onCheck, signedIn, onSignIn }: { hasData: boolean; count: number; onCheck: () => void; signedIn: boolean; onSignIn: () => void }) {
  const [open, setOpen] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    setToken(null);
    setTokenError(null);
    if (!signedIn) return;
    getOrCreateToken()
      .then(setToken)
      .catch((e) => setTokenError(/sleep_tokens/.test(String(e?.message)) ? 'Run supabase/fitness.sql in Supabase once to finish setup.' : String(e?.message ?? e)));
  }, [signedIn]);

  const copy = async (label: string, value: string) => {
    await Clipboard.setStringAsync(value);
    setCopied(label);
    setTimeout(() => setCopied((c) => (c === label ? null : c)), 2000);
  };

  return (
    <View style={card.box}>
      <Text style={card.heading}>⌚ Connect Apple Watch</Text>
      {!signedIn ? (
        <>
          <Text style={styles.body}>Sign in first, then come back here to connect your Apple Watch.</Text>
          <Pressable style={styles.button} onPress={onSignIn}>
            <Text style={styles.buttonText}>Sign in</Text>
          </Pressable>
        </>
      ) : tokenError ? (
        <Text style={[styles.body, { color: colors.dangerText }]}>{tokenError}</Text>
      ) : hasData && !open ? (
        <>
          <Text style={styles.body}>Connected. {count} day(s) received this week.</Text>
          <Pressable onPress={() => setOpen(true)}>
            <Text style={[styles.small, styles.link]}>Show setup details ›</Text>
          </Pressable>
        </>
      ) : (
        <>
          <Text style={styles.body}>
            A free iPhone Shortcut reads today’s activity from the Health app and sends it here. Build it once with these three values (tap to copy). If you
            already made the sleep Shortcut, your code is the same.
          </Text>
          <CopyRow label="Your code" value={token ?? 'Loading…'} copied={copied} onCopy={copy} disabled={!token} />
          <CopyRow label="Web address" value={ENDPOINT} copied={copied} onCopy={copy} />
          <CopyRow label="Key" value={KEY} copied={copied} onCopy={copy} />
          <Text style={styles.small}>Keep your code private, like a password.</Text>
          <Pressable onPress={() => Linking.openURL(GUIDE)}>
            <Text style={[styles.small, styles.link]}>Open the step-by-step Shortcut guide ›</Text>
          </Pressable>
          <Pressable style={[styles.button, styles.buttonLight]} onPress={onCheck}>
            <Text style={[styles.buttonText, { color: colors.ink }]}>Check for new fitness data</Text>
          </Pressable>
        </>
      )}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  banner: { backgroundColor: colors.dangerBg },
  bannerText: { color: colors.dangerText, fontSize: 14, fontWeight: '600' },
  big: { fontSize: 44, fontWeight: '800', color: colors.ink, lineHeight: 48 },
  bigUnit: { fontSize: 15, fontWeight: '600', color: colors.muted },
  goalHead: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 6 },
  goalLabel: { fontSize: 14, fontWeight: '700', color: colors.ink },
  goalValue: { fontSize: 13, fontWeight: '600', color: colors.muted },
  track: { height: 10, borderRadius: 5, backgroundColor: colors.line, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 16, marginHorizontal: -4 },
  stat: { width: '50%', padding: 4 },
  statLabel: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase' },
  statValue: { fontSize: 20, fontWeight: '800', color: colors.ink, marginTop: 2, marginBottom: 10 },
  dials: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4, marginBottom: 14 },
  dial: { flex: 1, alignItems: 'center' },
  dialValue: { fontSize: 19, fontWeight: '800', color: colors.ink, maxWidth: 74 },
  dialLabel: { fontSize: 10, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 1.2, marginTop: 8, textAlign: 'center' },
  strip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  stripLabel: { fontSize: 11, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 1.2, flexShrink: 1 },
  stripValue: { fontSize: 18, fontWeight: '800', color: colors.ink },
  statUnit: { fontSize: 13, fontWeight: '600', color: colors.muted },
  chart: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', height: 160, marginBottom: 8 },
  barCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end' },
  bar: { width: 22, borderRadius: 6 },
  barValue: { fontSize: 11, color: colors.muted, marginBottom: 4 },
  barLabel: { fontSize: 12, fontWeight: '600', color: colors.muted, marginTop: 6 },
  monthRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 },
  monthLabel: { width: 52, fontSize: 13, fontWeight: '600', color: colors.muted },
  monthValue: { width: 54, textAlign: 'right', fontSize: 13, fontWeight: '700', color: colors.ink },
  workoutRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.line },
  workoutName: { fontSize: 15, fontWeight: '700', color: colors.ink },
  workoutStats: { fontSize: 13, fontWeight: '600', color: colors.muted },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: colors.ink, marginBottom: 6 },
  body: { fontSize: 15, color: colors.ink, lineHeight: 21 },
  muted: { fontSize: 13, color: colors.muted },
  small: { fontSize: 13, color: colors.muted, marginTop: 10 },
  link: { color: colors.link, fontWeight: '700' },
  button: { marginTop: 14, backgroundColor: colors.accent, borderRadius: 14, padding: 14, alignItems: 'center' },
  buttonLight: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
}));
