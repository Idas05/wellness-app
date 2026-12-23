import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { HabitEditor } from '../../components/HabitEditor';
import { card, colors, Screen } from '../../components/Screen';
import {
  addDays,
  addSuggestions,
  dayScore,
  deleteHabit,
  doneSet,
  habitDay,
  isDue,
  loadHabits,
  saveHabits,
  setChecked,
  streak,
  SUGGESTIONS,
  TIMES,
  weekdayOf,
  type Habit,
  type HabitCheck,
  type Suggestion,
} from '../../lib/habits';
import { DAY_LABELS } from '../../lib/reminders';
import { useApp } from '../../lib/store';
import * as haptics from '../../lib/haptics';
import { accentAlpha, themed } from '../../lib/theme';

const GREEN = '#22C55E';

export default function LooksScreen() {
  const { syncTick, userEmail } = useApp();
  const [habits, setHabits] = useState<Habit[] | null>(null);
  const [checks, setChecks] = useState<HabitCheck[]>([]);
  const [fresh, setFresh] = useState(false);
  const [picking, setPicking] = useState(false);
  const [editing, setEditing] = useState<Habit | 'new' | null>(null);
  const [today, setToday] = useState(habitDay());
  const lastEdit = useRef(0);

  const reload = useCallback(() => {
    setToday(habitDay());
    loadHabits().then((d) => {
      setHabits(d.habits);
      setChecks(d.checks);
      setFresh(d.fresh);
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      reload();
    }, [reload, userEmail]),
  );

  // A change on the other device. Skipped right after a tap, so a reload can't undo it.
  useEffect(() => {
    if (!syncTick || Date.now() - lastEdit.current < 8000) return;
    reload();
  }, [syncTick, reload]);

  const done = useMemo(() => doneSet(checks), [checks]);
  const list = habits ?? [];
  const dueToday = list.filter((h) => isDue(h, today));
  const notToday = list.filter((h) => !isDue(h, today));
  const doneCount = dueToday.filter((h) => done.has(`${today}|${h.id}`)).length;

  const toggle = async (h: Habit) => {
    haptics.tap();
    lastEdit.current = Date.now();
    const on = !done.has(`${today}|${h.id}`);
    // Show the tick straight away, then save.
    setChecks((cur) => [...cur.filter((c) => !(c.day === today && c.habitId === h.id)), { day: today, habitId: h.id, done: on, at: new Date().toISOString() }]);
    setChecks(await setChecked(today, h.id, on));
  };

  const saveOne = async (h: Habit) => {
    lastEdit.current = Date.now();
    setHabits(await saveHabits([h]));
    setEditing(null);
  };

  const remove = async (h: Habit) => {
    lastEdit.current = Date.now();
    setHabits(await deleteHabit(h));
    setEditing(null);
  };

  const addPicked = async (picked: Suggestion[]) => {
    lastEdit.current = Date.now();
    if (picked.length) setHabits(await addSuggestions(picked, list));
    setFresh(false);
    setPicking(false);
  };

  const nextOrder = list.reduce((m, h) => Math.max(m, h.order), 0) + 1;
  const showPicker = picking || (fresh && list.length === 0);

  return (
    <Screen title="Looks" subtitle="Skincare, grooming and glow-up habits">
      {habits === null ? null : showPicker ? (
        <Picker existing={list} firstTime={!picking} onDone={addPicked} onCancel={() => setPicking(false)} />
      ) : (
        <>
          <TodayCard habits={list} done={done} today={today} doneCount={doneCount} dueCount={dueToday.length} />

          {TIMES.map((t) => {
            const items = dueToday.filter((h) => h.time === t.id);
            if (!items.length) return null;
            return (
              <View key={t.id} style={card.box}>
                <Text style={card.heading}>
                  {t.emoji} {t.label}
                </Text>
                {items.map((h, i) => (
                  <HabitRow key={h.id} habit={h} checked={done.has(`${today}|${h.id}`)} streak={streak(h, done, today)} first={i === 0} onToggle={() => toggle(h)} onEdit={() => setEditing(h)} />
                ))}
              </View>
            );
          })}

          {list.length === 0 ? (
            <View style={card.box}>
              <Text style={styles.emptyTitle}>No habits yet</Text>
              <Text style={styles.body}>Pick a few from the ideas list or add your own.</Text>
            </View>
          ) : null}

          {notToday.length ? (
            <View style={card.box}>
              <Text style={card.heading}>Not scheduled today</Text>
              {notToday.map((h) => (
                <Pressable key={h.id} onPress={() => setEditing(h)} style={styles.offRow} accessibilityLabel={`Edit ${h.name}`}>
                  <Text style={styles.offName}>
                    {h.emoji} {h.name}
                  </Text>
                  <Text style={styles.offDays}>{daysText(h.days)}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          <View style={styles.actions}>
            <Pressable style={styles.button} onPress={() => setEditing('new')}>
              <Text style={styles.buttonText}>+ Add habit</Text>
            </Pressable>
            <Pressable style={[styles.button, styles.buttonLight]} onPress={() => setPicking(true)}>
              <Text style={[styles.buttonText, { color: colors.ink }]}>💡 Ideas</Text>
            </Pressable>
          </View>
          <Text style={styles.hint}>Tap a habit to tick it off. Tap the pencil to change its days or delete it.</Text>
        </>
      )}

      <HabitEditor
        visible={editing !== null}
        initial={editing === 'new' ? null : editing}
        nextOrder={nextOrder}
        onSave={saveOne}
        onDelete={remove}
        onClose={() => setEditing(null)}
      />
    </Screen>
  );
}

function daysText(days: number[]): string {
  if (days.length === 7) return 'Every day';
  if (days.join() === '2,3,4,5,6') return 'Weekdays';
  if (days.join() === '1,7') return 'Weekends';
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return days.map((d) => names[d - 1]).join(', ');
}

function TodayCard({ habits, done, today, doneCount, dueCount }: { habits: Habit[]; done: Set<string>; today: string; doneCount: number; dueCount: number }) {
  const pct = dueCount ? doneCount / dueCount : 0;
  const week = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
  const perfect = week.filter((d) => dayScore(habits, done, d) === 1).length;
  return (
    <View style={card.box}>
      <Text style={card.heading}>Today</Text>
      <View style={styles.todayHead}>
        <Text style={styles.big}>
          {doneCount}
          <Text style={styles.bigOf}> / {dueCount}</Text>
        </Text>
        <Text style={[styles.status, pct === 1 && dueCount > 0 && { color: GREEN }]}>
          {dueCount === 0 ? 'Nothing due today' : pct === 1 ? 'All done. Nice work! ✨' : `${dueCount - doneCount} to go`}
        </Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: pct === 1 ? GREEN : colors.accent }]} />
      </View>

      <View style={styles.week}>
        {week.map((d) => {
          const s = dayScore(habits, done, d);
          const bg = s === null ? colors.field : s === 1 ? GREEN : s > 0 ? accentAlpha(0.35 + s * 0.5) : colors.line;
          return (
            <View key={d} style={styles.weekCol}>
              <View style={[styles.weekDot, { backgroundColor: bg }, d === today && styles.weekToday]}>
                {s === 1 ? <Text style={styles.weekTick}>✓</Text> : null}
              </View>
              <Text style={[styles.weekLabel, d === today && { color: colors.ink }]}>{DAY_LABELS[weekdayOf(d) - 1]}</Text>
            </View>
          );
        })}
      </View>
      <Text style={styles.muted}>{perfect === 0 ? 'Green days mean every habit was done.' : `${perfect} perfect day${perfect === 1 ? '' : 's'} this week.`}</Text>
    </View>
  );
}

function HabitRow({ habit, checked, streak: n, first, onToggle, onEdit }: { habit: Habit; checked: boolean; streak: number; first: boolean; onToggle: () => void; onEdit: () => void }) {
  return (
    <View style={[styles.row, !first && styles.rowLine]}>
      <Pressable
        onPress={onToggle}
        style={styles.rowMain}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={habit.name}
      >
        <View style={[styles.check, checked && styles.checkOn]}>{checked ? <Text style={styles.checkMark}>✓</Text> : null}</View>
        <Text style={styles.rowEmoji}>{habit.emoji}</Text>
        <View style={{ flex: 1 }}>
          <Text style={[styles.rowName, checked && styles.rowNameDone]} numberOfLines={1}>
            {habit.name}
          </Text>
          {n > 0 ? <Text style={styles.streak}>🔥 {n} {habit.days.length === 7 ? 'day' : 'time'}{n === 1 ? '' : 's'} in a row</Text> : null}
        </View>
      </Pressable>
      <Pressable onPress={onEdit} hitSlop={10} style={styles.edit} accessibilityLabel={`Edit ${habit.name}`}>
        <Text style={styles.editText}>✎</Text>
      </Pressable>
    </View>
  );
}

/** Ideas list. The first time, the basics come ticked; later, ones you already have are hidden. */
function Picker({ existing, firstTime, onDone, onCancel }: { existing: Habit[]; firstTime: boolean; onDone: (s: Suggestion[]) => void; onCancel: () => void }) {
  const have = new Set(existing.map((h) => `${h.time}|${h.name}`));
  const options = SUGGESTIONS.filter((s) => !have.has(`${s.time}|${s.name}`));
  const [picked, setPicked] = useState<Set<number>>(() => new Set(firstTime ? options.flatMap((s, i) => (s.starter ? [i] : [])) : []));
  const flip = (i: number) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (next.has(i)) next.delete(i);
      else next.add(i);
      return next;
    });

  return (
    <View style={card.box}>
      <Text style={styles.emptyTitle}>{firstTime ? 'Build your routine' : 'Add from ideas'}</Text>
      <Text style={styles.body}>
        {firstTime ? 'We ticked a simple starter routine. Change anything you like, you can edit it later too.' : 'Tick the ones you want to add.'}
      </Text>
      {options.length === 0 ? <Text style={[styles.muted, { marginTop: 12 }]}>You already have every idea on the list.</Text> : null}
      {TIMES.map((t) => {
        const items = options.map((s, i) => ({ s, i })).filter(({ s }) => s.time === t.id);
        if (!items.length) return null;
        return (
          <View key={t.id} style={{ marginTop: 16 }}>
            <Text style={card.heading}>
              {t.emoji} {t.label}
            </Text>
            {items.map(({ s, i }) => {
              const on = picked.has(i);
              return (
                <Pressable key={i} onPress={() => flip(i)} style={styles.pickRow} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={s.name}>
                  <View style={[styles.check, on && styles.checkOn]}>{on ? <Text style={styles.checkMark}>✓</Text> : null}</View>
                  <Text style={styles.rowEmoji}>{s.emoji}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowName}>{s.name}</Text>
                    <Text style={styles.pickNote}>{[daysText(s.days), s.note].filter(Boolean).join(' · ')}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        );
      })}
      <Pressable style={[styles.button, { marginTop: 18 }, firstTime && picked.size === 0 && { opacity: 0.4 }]} disabled={firstTime && picked.size === 0} onPress={() => onDone(options.filter((_, i) => picked.has(i)))}>
        <Text style={styles.buttonText}>{firstTime ? `Start with ${picked.size} habit${picked.size === 1 ? '' : 's'}` : picked.size ? `Add ${picked.size}` : 'Done'}</Text>
      </Pressable>
      {firstTime ? (
        <Pressable style={styles.secondary} onPress={() => onDone([])}>
          <Text style={styles.secondaryText}>Skip, I’ll add my own</Text>
        </Pressable>
      ) : (
        <Pressable style={styles.secondary} onPress={onCancel}>
          <Text style={styles.secondaryText}>Cancel</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  todayHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 10 },
  big: { fontSize: 40, fontWeight: '800', color: colors.ink },
  bigOf: { fontSize: 20, fontWeight: '700', color: colors.muted },
  status: { fontSize: 15, fontWeight: '700', color: colors.muted },
  track: { height: 10, borderRadius: 5, backgroundColor: colors.line, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5 },
  week: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 18, marginBottom: 10 },
  weekCol: { alignItems: 'center', flex: 1 },
  weekDot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  weekToday: { borderWidth: 2, borderColor: colors.link },
  weekTick: { color: '#05070D', fontWeight: '900', fontSize: 14 },
  weekLabel: { fontSize: 12, fontWeight: '700', color: colors.muted, marginTop: 6 },
  row: { flexDirection: 'row', alignItems: 'center' },
  rowLine: { borderTopWidth: 1, borderTopColor: colors.line },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 12 },
  check: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: colors.check, alignItems: 'center', justifyContent: 'center' },
  checkOn: { backgroundColor: GREEN, borderColor: GREEN },
  checkMark: { color: '#05070D', fontWeight: '900', fontSize: 15 },
  rowEmoji: { fontSize: 22 },
  rowName: { fontSize: 16, fontWeight: '700', color: colors.ink },
  rowNameDone: { color: colors.muted, textDecorationLine: 'line-through' },
  streak: { fontSize: 12, fontWeight: '700', color: '#FDBA74', marginTop: 2 },
  edit: { paddingHorizontal: 8, paddingVertical: 12 },
  editText: { fontSize: 18, color: colors.muted },
  offRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, gap: 10 },
  offName: { fontSize: 15, color: colors.ink, flexShrink: 1 },
  offDays: { fontSize: 13, color: colors.muted },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 },
  pickNote: { fontSize: 12, color: colors.muted, marginTop: 2 },
  actions: { flexDirection: 'row', gap: 10 },
  button: { flex: 1, backgroundColor: colors.accent, borderRadius: 14, padding: 14, alignItems: 'center' },
  buttonLight: { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  secondary: { marginTop: 8, padding: 12, alignItems: 'center' },
  secondaryText: { fontSize: 15, color: colors.muted, fontWeight: '600' },
  hint: { fontSize: 13, color: colors.muted, textAlign: 'center', marginTop: 12 },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: colors.ink, marginBottom: 6 },
  body: { fontSize: 15, color: colors.ink, lineHeight: 21 },
  muted: { fontSize: 13, color: colors.muted },
}));
