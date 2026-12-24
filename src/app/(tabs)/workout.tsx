import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Linking, Platform, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { card, colors, Screen } from '../../components/Screen';
import { TAB_COLORS } from '../../lib/tabs';
import { RestTimer, restSeconds } from '../../components/RestTimer';
import * as haptics from '../../lib/haptics';
import { useApp } from '../../lib/store';
import { SyncNotice } from '../../components/SyncNotice';
import { loadProfile, todayKey, type CalorieProfile } from '../../lib/nutrition';
import {
  applySwaps,
  buildWorkoutPlan,
  isFilled,
  loadHistory,
  loadUnlocked,
  dayTitleFor,
  type Unlocked,
  loadLastTimes,
  loadBests,
  loadSwaps,
  loadWorkoutDay,
  saveSwap,
  lockExercise,
  saveWorkoutDay,
  setCount,
  type Exercise,
  type HistoryEntry,
  type LoggedSet,
  volume,
} from '../../lib/workout';
import { decimalText, digitsText } from '../../lib/numbers';
import { daysSinceLast, loadEntries, series, type BodyEntry } from '../../lib/body';
import { themed } from '../../lib/theme';
import { demoUrl } from '../../lib/demos';
import { showW, showWText, toLbText, wUnit } from '../../lib/units';

/** A coach showing the move on YouTube, so you can check form before your first set. */
const openDemo = (exercise: string) => Linking.openURL(demoUrl(exercise));

export default function WorkoutScreen() {
  const [profile, setProfile] = useState<CalorieProfile | null | undefined>(undefined);
  const today = new Date().getDay();
  const [selected, setSelected] = useState(today);
  const [date, setDate] = useState(todayKey());
  const [log, setLog] = useState<Record<string, LoggedSet[]>>({});
  const [lastTimes, setLastTimes] = useState<Record<string, { date: string; sets: LoggedSet[] }>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [body, setBody] = useState<BodyEntry[]>([]);
  const [unlocked, setUnlocked] = useState<Unlocked[]>([]);
  const [bests, setBests] = useState<Record<string, number>>({});
  const [restEnds, setRestEnds] = useState<number | null>(null);
  const [restTotal, setRestTotal] = useState(0);
  const [swaps, setSwaps] = useState<Record<string, string>>({});

  // Re-read every visit so changes made in the Cal Counter questions show up here.
  useFocusEffect(
    useCallback(() => {
      const d = todayKey();
      setDate(d);
      // The tab stays open in the background, so a visit after midnight should land on the new day's plan.
      setSelected(new Date().getDay());
      loadProfile().then(setProfile);
      loadWorkoutDay(d).then(setLog);
      loadSwaps(d).then(setSwaps);
      loadLastTimes(d).then(setLastTimes);
      loadHistory().then(setHistory);
      loadEntries().then(setBody);
    }, []),
  );

  // A change on the other device. Skipped while you're typing a set, so a reload can't eat a keystroke.
  const { syncTick } = useApp();
  const lastEdit = useRef(0);
  useEffect(() => {
    if (!syncTick || Date.now() - lastEdit.current < 4000) return;
    const d = todayKey();
    loadProfile().then(setProfile);
    loadWorkoutDay(d).then(setLog);
    loadSwaps(d).then(setSwaps);
    loadLastTimes(d).then(setLastTimes);
    loadHistory().then(setHistory);
    loadEntries().then(setBody);
  }, [syncTick]);

  // "Diff workout": do another move that hits the same part today, and keep the row open on it.
  const swap = async (planned: string, alt: string | null) => {
    haptics.select();
    setSwaps(await saveSwap(date, planned, alt));
    setOpen(alt ?? planned);
  };

  const updateSets = (name: string, sets: LoggedSet[], restAfter?: number) => {
    lastEdit.current = Date.now();
    // A set just got its reps: start the rest timer.
    const before = (log[name] ?? []).filter((s) => s.reps.trim() !== '').length;
    const after = sets.filter((s) => s.reps.trim() !== '').length;
    if (restAfter && after > before) {
      haptics.select();
      setRestTotal(restAfter);
      setRestEnds(Date.now() + restAfter * 1000);
    }
    setLog((prev) => {
      const next = { ...prev, [name]: sets };
      saveWorkoutDay(date, next);
      return next;
    });
  };

  const lock = (dayTitle: string, name: string, sets: LoggedSet[]) => {
    const go = async () => {
      setHistory(await lockExercise(date, dayTitle, name, sets));
      setOpen(null);
    };
    const msg = `${name}: ${summary(sets)}. You won't be able to change it after this.`;
    if (Platform.OS === 'web') {
      if (window.confirm(`Set in stone?\n\n${msg}`)) go();
    } else {
      Alert.alert('Set in stone?', msg, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Set in stone', onPress: go },
      ]);
    }
  };
  useEffect(() => {
    loadBests(date, history).then(setBests).catch(() => {});
  }, [history, date]);

  // Typed sets that never got "Set in stone" (today's and the last two weeks'), so they can be saved in one go.
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => loadUnlocked(history, date).then((u) => live && setUnlocked(u)), 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [history, log, date]);

  const lockAll = (plan: ReturnType<typeof buildWorkoutPlan>) => {
    const go = async () => {
      let h = history;
      for (const u of unlocked) h = await lockExercise(u.date, dayTitleFor(plan, u.exercise, u.date), u.exercise, u.sets);
      setHistory(h);
    };
    const msg = `${unlocked.length} exercise${unlocked.length === 1 ? '' : 's'} will be saved to your progress. You won't be able to change ${unlocked.length === 1 ? 'it' : 'them'} after this.`;
    if (Platform.OS === 'web') {
      if (window.confirm(`Set all in stone?\n\n${msg}`)) go();
    } else {
      Alert.alert('Set all in stone?', msg, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Set in stone', onPress: go },
      ]);
    }
  };

  const lockedToday = new Set(history.filter((h) => h.date === date).map((h) => h.exercise));

  if (profile === undefined) return <Screen title="Workout">{null}</Screen>;

  if (!profile || !profile.activity) {
    return (
      <Screen title="Workout" subtitle="Push, pull, legs with cardio after">
        <View style={card.box}>
          <Text style={styles.body}>
            Your workout plan is built from your weight and goal weight. Answer the questions in Cal Counter first.
          </Text>
          <Pressable onPress={() => router.navigate('/calories')} style={styles.button}>
            <Text style={styles.buttonText}>Go to Cal Counter</Text>
          </Pressable>
        </View>
      </Screen>
    );
  }

  const plan = buildWorkoutPlan(profile);
  const day = plan.days[selected];
  // Swaps are saved for today only, so other days of the week show their own plan.
  const exercises = selected === today ? applySwaps(day.exercises, swaps) : day.exercises;

  return (
    <Screen
      title="Workout"
      subtitle="Push, pull, legs with cardio after"
      glow={TAB_COLORS.workout}
      overlay={<RestTimer endsAt={restEnds} total={restTotal} onChange={setRestEnds} />}
    >
      <SyncNotice />
      <View style={card.box}>
        <Text style={card.heading}>Your plan</Text>
        <Text style={styles.body}>{plan.summary}</Text>
        <Text style={styles.small}>
          {plan.daysPerWeek} days a week. {plan.repStyle}. Rest {plan.rest} between sets. {plan.cardioMinutes} minutes of cardio after
          every workout.
        </Text>
      </View>

      <View style={styles.week}>
        {plan.days.map((d) => {
          const on = d.weekday === selected;
          return (
            <Pressable
              key={d.weekday}
              onPress={() => setSelected(d.weekday)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${d.short} ${d.title}`}
              style={[styles.dayChip, on && styles.dayChipOn]}
            >
              <Text style={[styles.dayShort, on && styles.onText]}>{d.short}</Text>
              <Text style={[styles.dayTitle, on && styles.onText]}>{d.title}</Text>
              {d.weekday === today ? <View style={[styles.dot, on && { backgroundColor: '#fff' }]} /> : null}
            </Pressable>
          );
        })}
      </View>

      <View style={card.box}>
        <Text style={card.heading}>{selected === today ? 'Today' : day.short}</Text>
        <Text style={styles.dayHeading}>{day.title === 'Rest' ? 'Rest day' : `${day.title} day`}</Text>
        <Text style={styles.muted}>{day.focus}</Text>
        {selected === today && day.exercises.length > 0 ? <TodayStats day={{ exercises }} log={log} bests={bests} /> : null}

        {day.exercises.length > 0 ? (
          <Text style={styles.hint}>
            Tap an exercise to log your weight and reps. Sets are saved to today.
          </Text>
        ) : null}

        {exercises.map((e, i) => (
          <ExerciseRow
            key={e.name}
            first={i === 0}
            exercise={e}
            canLog
            open={open === e.name}
            onToggle={() => setOpen((o) => (o === e.name ? null : e.name))}
            sets={log[e.name]}
            last={lastTimes[e.name]}
            onChange={(sets) => updateSets(e.name, sets, restSeconds(plan.rest))}
            best={bests[e.name]}
            locked={lockedToday.has(e.name)}
            onLock={(sets) => lock(day.title, e.name, sets)}
            onSwap={(alt) => swap(e.planned ?? e.name, alt)}
          />
        ))}

        {day.title === 'Rest' ? (
          <Text style={[styles.body, { marginTop: 12 }]}>No lifting or cardio today. A 20–30 minute walk is a nice extra.</Text>
        ) : null}
      </View>

      {day.cardio ? (
        <View style={[card.box, styles.cardio]}>
          <Text style={card.heading}>Cardio after</Text>
          <View style={styles.cardioRow}>
            <Text style={styles.cardioMin}>{day.cardio.minutes}</Text>
            <Text style={styles.cardioUnit}>min</Text>
            <Text style={styles.cardioWhat}>{day.cardio.what}</Text>
          </View>
          <Text style={styles.cardioSetting}>{day.cardio.setting}</Text>
          <Text style={styles.muted}>{day.cardio.how}</Text>
        </View>
      ) : null}

      {unlocked.length ? (
        <View style={[card.box, styles.cardio]}>
          <Text style={card.heading}>Not in your progress yet</Text>
          {unlocked.map((u) => (
            <Text key={u.date + u.exercise} style={styles.note}>
              {u.date === date ? 'Today' : shortDate(u.date)} · {u.exercise}: {summary(u.sets)}
            </Text>
          ))}
          <Pressable onPress={() => lockAll(plan)} style={styles.button} accessibilityRole="button">
            <Text style={styles.buttonText}>Set {unlocked.length === 1 ? 'it' : 'all'} in stone</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={card.box}>
        <Text style={card.heading}>Progress</Text>
        <Text style={styles.body}>
          {history.length
            ? `${history.length} exercise${history.length === 1 ? '' : 's'} set in stone over ${new Set(history.map((h) => h.date)).size} day${new Set(history.map((h) => h.date)).size === 1 ? '' : 's'}.`
            : 'Log an exercise and tap "Set in stone" to start your progress spreadsheet.'}
        </Text>
        <Pressable onPress={() => router.push('/progress')} style={styles.button} accessibilityRole="button">
          <Text style={styles.buttonText}>Open progress spreadsheet</Text>
        </Pressable>
      </View>

      <BodyCard entries={body} today={date} />

      <Pressable onPress={() => router.navigate('/calories')}>
        <Text style={styles.link}>Change my weight or goal ›</Text>
      </Pressable>
    </Screen>
  );
}

/** Sets done, total volume and PRs for today's workout, like a gym logbook's header. */
function TodayStats({ day, log, bests }: { day: { exercises: Exercise[] }; log: Record<string, LoggedSet[]>; bests: Record<string, number> }) {
  const total = day.exercises.reduce((n, e) => n + setCount(e.sets), 0);
  let done = 0;
  let vol = 0;
  let prs = 0;
  for (const e of day.exercises) {
    const sets = (log[e.name] ?? []).filter(isFilled);
    done += sets.length;
    vol += volume(sets);
    const b = bests[e.name];
    if (b && sets.some((s) => s.reps.trim() !== '' && (parseFloat(s.weight) || 0) > b)) prs++;
  }
  return (
    <View style={styles.statsRow}>
      <View style={styles.statBox}>
        <Text style={styles.statLabel}>Sets</Text>
        <Text style={styles.statVal}>
          {done} / {total}
        </Text>
      </View>
      <View style={styles.statBox}>
        <Text style={styles.statLabel}>Volume</Text>
        <Text style={styles.statVal}>
          {Math.round(showW(vol)).toLocaleString()} {wUnit()}
        </Text>
      </View>
      <View style={styles.statBox}>
        <Text style={styles.statLabel}>PRs</Text>
        <Text style={styles.statVal}>{prs ? `🏆 ${prs}` : '0'}</Text>
      </View>
    </View>
  );
}

function BodyCard({ entries, today }: { entries: BodyEntry[]; today: string }) {
  const weights = series(entries, 'weight');
  const latest = weights[weights.length - 1];
  const change = weights.length > 1 ? latest.value - weights[0].value : null;
  const since = daysSinceLast(entries, today);
  const r = (n: number) => Math.round(n * 10) / 10;
  return (
    <View style={card.box}>
      <Text style={card.heading}>Body progress</Text>
      {latest ? (
        <View style={styles.cardioRow}>
          <Text style={styles.cardioMin}>{showW(latest.value)}</Text>
          <Text style={styles.cardioUnit}>{wUnit()}</Text>
          {change !== null ? (
            <Text style={[styles.cardioWhat, { color: colors.muted, fontSize: 15 }]}>
              {change === 0 ? 'no change' : `${change > 0 ? '+' : '−'}${showW(Math.abs(change))} ${wUnit()}`} since {shortDate(weights[0].date)}
            </Text>
          ) : null}
        </View>
      ) : null}
      <Text style={[styles.body, latest && { marginTop: 4, fontSize: 14, color: colors.muted }]}>
        {since === null
          ? 'Log your weight, measurements and a photo once a week to see how your body changes.'
          : since === 0
            ? 'Checked in today.'
            : since >= 7
              ? `Last check-in ${since} days ago. Time for this week's.`
              : `Last check-in ${since} day${since === 1 ? '' : 's'} ago.`}
      </Text>
      <Pressable onPress={() => router.push('/body')} style={styles.button} accessibilityRole="button">
        <Text style={styles.buttonText}>{since === null || since >= 7 ? 'Log this week' : 'Open body progress'}</Text>
      </Pressable>
    </View>
  );
}

/** Shows a weight saved in pounds in your units, and saves what you type back in pounds. */
function WeightInput({ lbText, onChangeLb, ...rest }: { lbText: string; onChangeLb: (lb: string) => void } & Omit<TextInputProps, 'value' | 'onChangeText'>) {
  // Keep what you typed (like "22.") as is while typing; only the saved value is converted.
  const [typed, setTyped] = useState(() => showWText(lbText));
  const shown = toLbText(typed) === lbText ? typed : showWText(lbText);
  return (
    <TextInput
      {...rest}
      value={shown}
      onChangeText={(t) => {
        const clean = decimalText(t);
        setTyped(clean);
        onChangeLb(toLbText(clean));
      }}
    />
  );
}

function summary(sets: LoggedSet[]): string {
  return sets
    .filter(isFilled)
    .map((s) => `${showWText(s.weight) || '–'}×${s.reps || '–'}`)
    .join(', ');
}

function shortDate(d: string): string {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

function ExerciseRow({
  exercise,
  first,
  canLog,
  open,
  onToggle,
  sets,
  last,
  onChange,
  locked,
  onLock,
  onSwap,
  best,
}: {
  onSwap: (alt: string | null) => void;
  best?: number;
  exercise: Exercise;
  first: boolean;
  canLog: boolean;
  open: boolean;
  onToggle: () => void;
  sets: LoggedSet[] | undefined;
  last: { date: string; sets: LoggedSet[] } | undefined;
  onChange: (sets: LoggedSet[]) => void;
  locked: boolean;
  onLock: (sets: LoggedSet[]) => void;
}) {
  // Beat your heaviest weight from any earlier day (with reps done)? That's a personal record.
  const isPr = (r: LoggedSet) => !!best && r.reps.trim() !== '' && (parseFloat(r.weight) || 0) > best;
  const count = setCount(exercise.sets);
  const rows: LoggedSet[] = sets && sets.length ? sets : Array.from({ length: count }, () => ({ weight: '', reps: '' }));
  const shownRows = locked ? rows.filter(isFilled) : rows;
  const doneCount = rows.filter(isFilled).length;
  const [picking, setPicking] = useState(false);
  useEffect(() => {
    if (!open) setPicking(false);
  }, [open]);

  const edit = (i: number, field: keyof LoggedSet, value: string) => {
    // Weight can have a decimal (22.5 lb) and arrives already cleaned and in pounds; reps are whole numbers.
    const clean = field === 'reps' ? digitsText(value) : value;
    const next = rows.map((r, j) => (j === i ? { ...r, [field]: clean } : r));
    onChange(next);
  };

  return (
    <View style={[styles.exBlock, first && { borderTopWidth: 0 }]}>
      <Pressable
        onPress={canLog ? onToggle : undefined}
        accessibilityRole={canLog ? 'button' : undefined}
        accessibilityLabel={canLog ? `Log ${exercise.name}` : exercise.name}
        style={styles.row}
      >
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.exName}>{exercise.name}</Text>
          {exercise.planned ? <Text style={styles.note}>Instead of {exercise.planned}</Text> : null}
          {exercise.hits ? <Text style={styles.hits}>Hits: {exercise.hits}</Text> : null}
          {exercise.note ? <Text style={styles.note}>{exercise.note}</Text> : null}
          {locked && !open ? (
            <Text style={styles.logged}>Set in stone: {summary(rows)}</Text>
          ) : canLog && doneCount > 0 && !open ? (
            <Text style={styles.loggedDraft}>Logged: {summary(rows)}</Text>
          ) : last ? (
            <Text style={styles.note}>
              Last time: {summary(last.sets)} ({shortDate(last.date)})
            </Text>
          ) : null}
          {rows.some(isPr) ? (
            <Text style={styles.pr}>
              🏆 New personal record: {showWText(String(Math.max(...rows.filter(isPr).map((r) => parseFloat(r.weight) || 0))))} {wUnit()} (was {showWText(String(best))} {wUnit()})
            </Text>
          ) : null}
        </View>
        <Text style={styles.sets}>{exercise.sets}</Text>
        {locked ? <Text style={styles.chev}>✓</Text> : canLog ? <Text style={styles.chev}>{open ? '▾' : '▸'}</Text> : null}
      </Pressable>

      {open ? (
        <View style={styles.logBox}>
          <View style={styles.logHead}>
            <Text style={[styles.logLabel, { width: 34 }]}>Set</Text>
            {last ? <Text style={[styles.logLabel, styles.prevCol]}>Previous</Text> : null}
            <Text style={[styles.logLabel, { flex: 1 }]}>{wUnit()}</Text>
            <Text style={[styles.logLabel, { flex: 1 }]}>Reps</Text>
            <View style={{ width: 18 }} />
          </View>
          {shownRows.map((r, i) => (
            <View key={i} style={[styles.logRow, isFilled(r) && styles.logRowDone]}>
              <Text style={styles.setNum}>{isPr(r) ? '🏆' : i + 1}</Text>
              {last ? (
                <Text style={[styles.prevCol, styles.prevText]} numberOfLines={1}>
                  {last.sets[i] && isFilled(last.sets[i]) ? `${showWText(last.sets[i].weight)}×${last.sets[i].reps}` : '–'}
                </Text>
              ) : null}
              <WeightInput
                lbText={r.weight}
                onChangeLb={(t) => edit(i, 'weight', t)}
                editable={!locked}
                placeholder={last?.sets[i]?.weight ? showWText(last?.sets[i]?.weight ?? '') : wUnit()}
                placeholderTextColor="#5B6680"
                keyboardType="decimal-pad"
                accessibilityLabel={`Set ${i + 1} weight`}
                style={[styles.logInput, locked && styles.logInputLocked]}
              />
              <TextInput
                value={r.reps}
                onChangeText={(t) => edit(i, 'reps', t)}
                editable={!locked}
                placeholder={last?.sets[i]?.reps || 'reps'}
                placeholderTextColor="#5B6680"
                keyboardType="number-pad"
                accessibilityLabel={`Set ${i + 1} reps`}
                style={[styles.logInput, locked && styles.logInputLocked]}
              />
              <Text style={styles.check} accessibilityLabel={isFilled(r) ? 'Done' : undefined}>{isFilled(r) ? '✓' : ''}</Text>
            </View>
          ))}
          {locked ? (
            <View style={styles.logActions}>
              <Text style={[styles.logged, { flex: 1, alignSelf: 'center' }]}>Set in stone. Saved to your progress.</Text>
              <Pressable onPress={onToggle} style={styles.smallBtn}>
                <Text style={styles.smallBtnText}>Close</Text>
              </Pressable>
            </View>
          ) : (
          <View style={styles.logActions}>
            <Pressable onPress={() => onChange([...rows, { weight: rows[rows.length - 1]?.weight ?? '', reps: '' }])} style={styles.smallBtn}>
              <Text style={styles.smallBtnText}>+ Add set</Text>
            </Pressable>
            {rows.length > 1 ? (
              <Pressable onPress={() => onChange(rows.slice(0, -1))} style={styles.smallBtn}>
                <Text style={styles.smallBtnText}>Remove set</Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => openDemo(exercise.name)}
              accessibilityRole="link"
              accessibilityLabel={`Watch a demo of ${exercise.name}`}
              style={[styles.smallBtn, styles.formBtn]}
            >
              <Text style={[styles.smallBtnText, { color: colors.link }]}>▶ Watch demo</Text>
            </Pressable>
            {exercise.alts.length ? (
              <Pressable
                onPress={() => setPicking((p) => !p)}
                accessibilityRole="button"
                accessibilityState={{ expanded: picking }}
                accessibilityLabel={`Diff workout for ${exercise.name}`}
                style={[styles.smallBtn, styles.formBtn, picking && styles.diffOn]}
              >
                <Text style={[styles.smallBtnText, { color: colors.link }]}>Diff workout {picking ? '▴' : '▾'}</Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => router.push({ pathname: '/check-form', params: { exercise: exercise.name } })}
              accessibilityLabel={`Check form for ${exercise.name}`}
              style={[styles.smallBtn, styles.formBtn]}
            >
              <Text style={[styles.smallBtnText, { color: colors.link }]}>Check Form</Text>
            </Pressable>
            <Pressable
              onPress={() => onLock(rows)}
              disabled={doneCount === 0}
              accessibilityLabel={`Set ${exercise.name} in stone`}
              style={[styles.smallBtn, styles.doneBtn, doneCount === 0 && { opacity: 0.4 }]}
            >
              <Text style={[styles.smallBtnText, { color: '#fff' }]}>Set in stone</Text>
            </Pressable>
          </View>
          )}
          {picking && !locked ? (
            <View style={styles.altBox}>
              <Text style={styles.altHead}>Other moves for: {exercise.hits}</Text>
              {exercise.planned ? (
                <View style={styles.altRow}>
                  <Pressable onPress={() => onSwap(null)} accessibilityRole="button" style={styles.altMain}>
                    <Text style={styles.altName}>{exercise.planned}</Text>
                    <Text style={styles.altTag}>Plan's pick</Text>
                  </Pressable>
                  <Pressable onPress={() => openDemo(exercise.planned!)} accessibilityRole="link" accessibilityLabel={`Watch a demo of ${exercise.planned}`} hitSlop={8} style={styles.altDemo}>
                    <Text style={styles.altTag}>▶</Text>
                  </Pressable>
                </View>
              ) : null}
              {exercise.alts
                .filter((a) => a !== exercise.planned)
                .map((a) => (
                  <View key={a} style={styles.altRow}>
                    <Pressable onPress={() => onSwap(a)} accessibilityRole="button" accessibilityLabel={`Do ${a} instead`} style={styles.altMain}>
                      <Text style={styles.altName}>{a}</Text>
                      <Text style={styles.altTag}>Swap ›</Text>
                    </Pressable>
                    <Pressable onPress={() => openDemo(a)} accessibilityRole="link" accessibilityLabel={`Watch a demo of ${a}`} hitSlop={8} style={styles.altDemo}>
                      <Text style={styles.altTag}>▶</Text>
                    </Pressable>
                  </View>
                ))}
              {doneCount > 0 ? <Text style={styles.note}>Sets you already logged stay with {exercise.name}.</Text> : null}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  body: { fontSize: 16, color: colors.ink, lineHeight: 22 },
  muted: { fontSize: 14, color: colors.muted, marginTop: 4 },
  small: { fontSize: 13, color: colors.muted, marginTop: 10, lineHeight: 18 },
  link: { color: colors.link, fontWeight: '700', fontSize: 14, marginBottom: 12 },
  button: { marginTop: 14, backgroundColor: colors.accent, borderRadius: 14, padding: 14, alignItems: 'center' },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  week: { flexDirection: 'row', gap: 6, marginBottom: 14 },
  dayChip: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
  },
  dayChipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  dayShort: { fontSize: 12, fontWeight: '600', color: colors.muted },
  dayTitle: { fontSize: 13, fontWeight: '700', color: colors.ink, marginTop: 2 },
  onText: { color: '#fff' },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.accent, marginTop: 4 },
  dayHeading: { fontSize: 22, fontWeight: '800', color: colors.ink },
  hint: { fontSize: 13, color: colors.muted, marginTop: 8, marginBottom: 2 },
  exBlock: { borderTopWidth: 1, borderTopColor: colors.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  chev: { fontSize: 14, color: colors.muted, width: 14 },
  loggedDraft: { fontSize: 13, color: colors.muted, fontWeight: '600', marginTop: 3 },
  logInputLocked: { backgroundColor: colors.line, color: colors.ink },
  logged: { fontSize: 13, color: '#34D399', fontWeight: '600', marginTop: 3 },
  logBox: { backgroundColor: colors.bg, borderRadius: 14, padding: 12, marginBottom: 12 },
  logHead: { flexDirection: 'row', gap: 8, marginBottom: 6 },
  logLabel: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase' },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  logRowDone: { backgroundColor: 'rgba(24,195,126,0.08)', borderRadius: 10 },
  prevCol: { width: 64 },
  prevText: { fontSize: 13, color: colors.muted, fontWeight: '600' },
  check: { width: 18, fontSize: 16, fontWeight: '800', color: '#18C37E', textAlign: 'center' },
  setNum: { width: 34, paddingLeft: 4, fontSize: 16, fontWeight: '700', color: colors.ink },
  logInput: {
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.field,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 10,
    paddingHorizontal: 12,
    fontSize: 16,
    color: colors.ink,
  },
  logActions: { flexDirection: 'row', gap: 8, marginTop: 4, flexWrap: 'wrap' },
  smallBtn: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10, backgroundColor: colors.field, borderWidth: 1, borderColor: colors.line },
  formBtn: { borderColor: colors.link },
  diffOn: { backgroundColor: colors.highlight },
  altBox: { marginTop: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.field, overflow: 'hidden' },
  altHead: { fontSize: 12, fontWeight: '700', color: colors.muted, paddingHorizontal: 12, paddingTop: 10, paddingBottom: 6 },
  altRow: { flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.line },
  altMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingLeft: 12, paddingRight: 8 },
  altDemo: { paddingVertical: 12, paddingHorizontal: 14, borderLeftWidth: 1, borderLeftColor: colors.line },
  altName: { flex: 1, fontSize: 15, fontWeight: '600', color: colors.ink },
  altTag: { fontSize: 13, fontWeight: '700', color: colors.link },
  doneBtn: { backgroundColor: colors.accent, borderColor: colors.accent, marginLeft: 'auto' },
  smallBtnText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  exName: { fontSize: 16, fontWeight: '700', color: colors.link },
  note: { fontSize: 13, color: colors.muted, marginTop: 2 },
  hits: { fontSize: 13, fontWeight: '600', color: colors.ink, marginTop: 2 },
  sets: { fontSize: 15, fontWeight: '700', color: colors.ink },
  cardio: { backgroundColor: colors.highlight },
  cardioRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  cardioMin: { fontSize: 30, fontWeight: '800', color: colors.ink },
  cardioUnit: { fontSize: 15, fontWeight: '700', color: colors.muted },
  cardioSetting: { fontSize: 15, fontWeight: '700', color: colors.link, marginTop: 2 },
  cardioWhat: { fontSize: 17, fontWeight: '700', color: colors.ink, marginLeft: 8, flexShrink: 1 },
  pr: { fontSize: 13, fontWeight: '800', color: '#FBBF24', marginTop: 4 },
  statsRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  statBox: { flex: 1, backgroundColor: colors.field, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12 },
  statLabel: { fontSize: 11, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.5 },
  statVal: { fontSize: 17, fontWeight: '800', color: colors.ink, marginTop: 2 },
}));
