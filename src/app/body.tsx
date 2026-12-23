import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { BodyChart, goalFits } from '../components/BodyChart';
import { card, colors, Screen } from '../components/Screen';
import { SyncNotice } from '../components/SyncNotice';
import {
  addPhoto,
  daysSinceLast,
  deleteEntry,
  deletePhoto,
  loadEntries,
  loadPhotoData,
  loadPhotos,
  METRICS,
  saveEntry,
  series,
  type BodyEntry,
  type Metric,
  type PhotoMeta,
} from '../lib/body';
import { decimalText } from '../lib/numbers';
import { loadProfile, saveProfile, todayKey, type CalorieProfile } from '../lib/nutrition';
import { useApp } from '../lib/store';
import { MAX_WEEKS, weightTrend, type WeightTrend } from '../lib/weightTrend';
import { themed } from '../lib/theme';
import { fmtW, isMetric, lenUnit, showLen, showW, toIn, toLb, wUnit } from '../lib/units';

function shortDate(d: string): string {
  const [y, m, day] = d.split('-').map(Number);
  return new Date(y, m - 1, day).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

function confirm(title: string, msg: string, action: string, go: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${msg}`)) go();
  } else {
    Alert.alert(title, msg, [
      { text: 'Cancel', style: 'cancel' },
      { text: action, style: 'destructive', onPress: go },
    ]);
  }
}

type Draft = Record<Metric, string>;
/** Sensible limits, in pounds and inches. */
const RANGE = { lb: [50, 800], in: [5, 100] } as const;

/** Saved values are pounds and inches; these show and read them in your units. */
const shown = (unit: 'lb' | 'in', v: number) => (unit === 'lb' ? showW(v) : showLen(v));
const stored = (unit: 'lb' | 'in', typed: number) => Math.round((unit === 'lb' ? toLb(typed) : toIn(typed)) * 100) / 100;
const unitName = (unit: 'lb' | 'in') => (unit === 'lb' ? wUnit() : lenUnit());
const unitWords = (unit: 'lb' | 'in') => (unit === 'lb' ? (isMetric() ? 'kilograms' : 'pounds') : isMetric() ? 'centimeters' : 'inches');
const scalePoints = <P extends { value: number }>(unit: 'lb' | 'in', ps: P[]): P[] => ps.map((p) => ({ ...p, value: shown(unit, p.value) }));

const emptyDraft = (): Draft => ({ weight: '', waist: '', chest: '', arms: '', hips: '', thighs: '' });

export default function BodyProgressScreen() {
  const [entries, setEntries] = useState<BodyEntry[] | null>(null);
  const [photos, setPhotos] = useState<PhotoMeta[]>([]);
  const [draft, setDraft] = useState<Draft>(emptyDraft());
  const [metric, setMetric] = useState<Metric>('weight');
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewing, setViewing] = useState<PhotoMeta | null>(null);
  const [planNote, setPlanNote] = useState<string | null>(null);
  const [profile, setProfile] = useState<CalorieProfile | null>(null);
  const today = todayKey();
  const lastEdit = useRef(0);

  const fillDraft = (list: BodyEntry[]) => {
    const mine = list.find((e) => e.date === today);
    const d = emptyDraft();
    for (const m of METRICS) if (mine?.values[m.key] !== undefined) d[m.key] = String(shown(m.unit, mine.values[m.key]!));
    setDraft(d);
  };

  const reload = useCallback(() => {
    loadEntries().then((list) => {
      setEntries(list);
      fillDraft(list);
    });
    loadPhotos().then(setPhotos);
    loadProfile().then(setProfile);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [today]);

  useFocusEffect(reload);

  // A change on the other device. Skipped while you're typing, so a reload can't eat a keystroke.
  const { syncTick } = useApp();
  useEffect(() => {
    if (!syncTick || Date.now() - lastEdit.current < 8000) return;
    reload();
  }, [syncTick, reload]);

  const back = () => (router.canGoBack() ? router.back() : router.navigate('/workout'));

  const list = entries ?? [];
  const todays = list.find((e) => e.date === today);
  const before = list.filter((e) => e.date !== today);
  const lastValue = (m: Metric) => {
    for (let i = before.length - 1; i >= 0; i--) if (before[i].values[m] !== undefined) return before[i].values[m];
    return undefined;
  };
  const hasInput = METRICS.some((m) => parseFloat(draft[m.key]) > 0);
  // Catch typos like 1400 lb or 3 in before they land in the chart.
  const outOfRange = METRICS.filter((m) => {
    const typed = parseFloat(draft[m.key]);
    if (!(typed > 0)) return false;
    const n = stored(m.unit, typed);
    const [lo, hi] = RANGE[m.unit];
    return n < lo || n > hi;
  });

  const save = async () => {
    if (outOfRange.length) return;
    const values: Partial<Record<Metric, number>> = {};
    for (const m of METRICS) {
      const n = parseFloat(draft[m.key]);
      if (n > 0) values[m.key] = stored(m.unit, n);
    }
    if (!Object.keys(values).length) return;
    lastEdit.current = 0;
    const next = await saveEntry(today, values);
    setEntries(next);
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
    // Today's weigh-in becomes your current weight, so Cal Counter and Workout plan from it.
    if (values.weight !== undefined && next[next.length - 1]?.date === today) {
      const current = await loadProfile();
      const lb = isMetric() ? Math.round(values.weight * 10) / 10 : Math.round(values.weight);
      if (current && current.weightLb !== lb) {
        const updated = { ...current, weightLb: lb };
        await saveProfile(updated);
        setProfile(updated);
        setPlanNote(`Your calorie and workout plan now uses ${fmtW(lb)}.`);
      }
    }
  };

  const remove = (e: BodyEntry) =>
    confirm('Delete this entry?', `${shortDate(e.date)} will be removed from your body progress.`, 'Delete', async () => {
      const next = await deleteEntry(e.date);
      setEntries(next);
      if (e.date === today) setDraft(emptyDraft());
    });

  const pickPhoto = async (camera: boolean) => {
    setError(null);
    try {
      if (camera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          setError('Camera access is off. Turn it on for Expo Go in iPhone Settings to take photos here.');
          return;
        }
      }
      const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 1 };
      const res = camera ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
      if (res.canceled || !res.assets?.length) return;
      setBusy(true);
      const asset = res.assets[0];
      // Shrink to a small JPEG so it syncs quickly and doesn't fill up storage.
      const ctx = ImageManipulator.manipulate(asset.uri);
      if ((asset.width || 0) > 600) ctx.resize({ width: 600 });
      const img = await ctx.renderAsync();
      const out = await img.saveAsync({ compress: 0.55, format: SaveFormat.JPEG, base64: true });
      if (!out.base64) throw new Error('Could not read that photo.');
      const next = await addPhoto(today, `data:image/jpeg;base64,${out.base64}`);
      setPhotos(next.sort((a, b) => a.date.localeCompare(b.date) || a.addedAt.localeCompare(b.addedAt)));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add that photo.');
    } finally {
      setBusy(false);
    }
  };

  const removePhoto = (p: PhotoMeta) =>
    confirm('Delete this photo?', `The photo from ${shortDate(p.date)} will be removed from your phone and the website.`, 'Delete', async () => {
      setViewing(null);
      setPhotos(await deletePhoto(p.id));
    });

  const points = series(list, metric);
  const info = METRICS.find((m) => m.key === metric)!;
  const change = points.length > 1 ? points[points.length - 1].value - points[0].value : null;
  const since = daysSinceLast(list, today);
  const goalLb = profile?.goalWeightLb ?? null;
  const trend = metric === 'weight' ? weightTrend(points, goalLb) : null;

  return (
    <Screen title="Body progress" subtitle="Weekly weigh-in, measurements and photos">
      <Pressable onPress={back} style={styles.back} accessibilityRole="link" hitSlop={12}>
        <Text style={styles.backText}>‹ Back to Workout</Text>
      </Pressable>
      <SyncNotice />

      {entries ? (
        <View style={[card.box, styles.nudge]}>
          <Text style={styles.nudgeText}>
            {todays
              ? 'Checked in today. Next one in a week.'
              : since === null
                ? 'Start with today: weigh yourself in the morning, before eating, and take a quick photo.'
                : since >= 7
                  ? `It's been ${since} days since your last check-in. Time for this week's.`
                  : `Last check-in ${since} day${since === 1 ? '' : 's'} ago. Next one in ${7 - since} day${7 - since === 1 ? '' : 's'}.`}
          </Text>
        </View>
      ) : null}

      <View style={card.box}>
        <Text style={card.heading}>{todays ? "Today's check-in" : 'Log today'}</Text>
        <View style={styles.grid}>
          {METRICS.map((m) => {
            const last = lastValue(m.key);
            return (
              <View key={m.key} style={styles.field}>
                <Text style={styles.fieldLabel}>
                  {m.label} <Text style={styles.fieldUnit}>({unitName(m.unit)})</Text>
                </Text>
                <TextInput
                  value={draft[m.key]}
                  onChangeText={(t) => {
                    lastEdit.current = Date.now();
                    setDraft((d) => ({ ...d, [m.key]: decimalText(t) }));
                  }}
                  placeholder={last !== undefined ? `Last: ${fmt(shown(m.unit, last))}` : unitName(m.unit)}
                  placeholderTextColor="#5B6680"
                  keyboardType="decimal-pad"
                  accessibilityLabel={`${m.label} in ${unitWords(m.unit)}`}
                  style={styles.input}
                />
              </View>
            );
          })}
        </View>
        <Text style={styles.hint}>Fill in whatever you measured. Measure around the widest part, tape snug but not tight.</Text>
        {outOfRange.length ? (
          <Text style={styles.error}>
            Check {outOfRange.map((m) => m.label.toLowerCase()).join(' and ')}: that looks like a typo ({showW(RANGE.lb[0])}–{showW(RANGE.lb[1])} {wUnit()}, {showLen(RANGE.in[0])}–{showLen(RANGE.in[1])} {lenUnit()}).
          </Text>
        ) : null}
        <Pressable
          onPress={save}
          disabled={!hasInput || outOfRange.length > 0}
          style={[styles.button, (!hasInput || outOfRange.length > 0) && { opacity: 0.4 }]}
          accessibilityRole="button"
        >
          <Text style={styles.buttonText}>{saved ? 'Saved ✓' : todays ? "Update today's check-in" : 'Save check-in'}</Text>
        </Pressable>
        {planNote ? <Text style={styles.hint}>{planNote}</Text> : null}
      </View>

      <View style={card.box}>
        <Text style={card.heading}>Trend</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {METRICS.map((m) => {
            const on = metric === m.key;
            return (
              <Pressable
                key={m.key}
                onPress={() => setMetric(m.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                style={[styles.chip, on && styles.chipOn]}
              >
                <Text style={[styles.chipText, on && { color: '#fff' }]}>{m.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <BodyChart
          key={metric}
          points={scalePoints(info.unit, points)}
          unit={unitName(info.unit)}
          label={info.label}
          trend={trend && trend.status !== 'need-more' ? { from: scalePoints('lb', [trend.line.from])[0], to: scalePoints('lb', [trend.line.to])[0] } : undefined}
          goal={metric === 'weight' && goalLb ? showW(goalLb) : null}
        />
        {change !== null ? (
          <Text style={styles.change}>
            {change === 0 ? 'No change' : `${change > 0 ? '+' : '−'}${fmt(shown(info.unit, Math.abs(change)))} ${unitName(info.unit)}`} since {shortDate(points[0].date)}
          </Text>
        ) : null}
        {trend ? (
          <GoalForecast
            trend={trend}
            profile={profile}
            goalOnChart={goalFits(points, goalLb)}
            onGoal={async (lb) => {
              if (!profile) return;
              const updated = { ...profile, goalWeightLb: lb };
              await saveProfile(updated);
              setProfile(updated);
            }}
          />
        ) : null}
      </View>

      <View style={card.box}>
        <Text style={card.heading}>Progress photos</Text>
        <View style={styles.photoBtns}>
          {Platform.OS !== 'web' ? (
            <Pressable onPress={() => pickPhoto(true)} disabled={busy} style={[styles.smallBtn, styles.primaryBtn]} accessibilityRole="button">
              <Text style={[styles.smallBtnText, { color: '#fff' }]}>Take photo</Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => pickPhoto(false)}
            disabled={busy}
            style={[styles.smallBtn, Platform.OS === 'web' && styles.primaryBtn]}
            accessibilityRole="button"
          >
            <Text style={[styles.smallBtnText, Platform.OS === 'web' && { color: '#fff' }]}>
              {Platform.OS === 'web' ? 'Add photo' : 'Choose from library'}
            </Text>
          </Pressable>
          {busy ? <ActivityIndicator color={colors.link} /> : null}
        </View>
        {error ? <Text style={styles.error}>{error}</Text> : null}
        <Text style={styles.hint}>Same spot, same light, same pose each week makes the change easier to see. Photos stay private to your account.</Text>

        {photos.length >= 2 ? (
          <>
            <Text style={styles.sub}>First vs latest</Text>
            <View style={styles.compare}>
              {[photos[0], photos[photos.length - 1]].map((p) => (
                <Pressable key={p.id} onPress={() => setViewing(p)} style={{ flex: 1 }}>
                  <PhotoThumb id={p.id} style={styles.compareImg} />
                  <Text style={styles.photoDate}>{shortDate(p.date)}</Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}

        {photos.length ? (
          <>
            <Text style={styles.sub}>All photos</Text>
            <View style={styles.photoGrid}>
              {[...photos].reverse().map((p) => (
                <Pressable key={p.id} onPress={() => setViewing(p)} style={styles.gridCell} accessibilityLabel={`Photo from ${shortDate(p.date)}`}>
                  <PhotoThumb id={p.id} style={styles.gridImg} />
                  <Text style={styles.photoDate}>{shortDate(p.date)}</Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : (
          <Text style={[styles.hint, { marginTop: 10 }]}>No photos yet.</Text>
        )}
      </View>

      {list.length ? (
        <View style={card.box}>
          <Text style={card.heading}>History</Text>
          {[...list].reverse().map((e, i) => (
            <View key={e.date} style={[styles.histRow, i === 0 && { borderTopWidth: 0 }]}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.histDate}>{shortDate(e.date)}</Text>
                <Text style={styles.histVals}>
                  {METRICS.filter((m) => e.values[m.key] !== undefined)
                    .map((m) => `${m.label} ${fmt(shown(m.unit, e.values[m.key]!))} ${unitName(m.unit)}`)
                    .join('  ·  ')}
                </Text>
              </View>
              <Pressable onPress={() => remove(e)} accessibilityLabel={`Delete ${shortDate(e.date)}`} hitSlop={10}>
                <Text style={styles.del}>Delete</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}

      <Modal visible={!!viewing} transparent animationType="fade" onRequestClose={() => setViewing(null)}>
        <View style={styles.modalBg}>
          {viewing ? (
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>{shortDate(viewing.date)}</Text>
              <PhotoThumb id={viewing.id} style={styles.bigImg} contain />
              <View style={styles.photoBtns}>
                <Pressable onPress={() => removePhoto(viewing)} style={[styles.smallBtn, { borderColor: '#F87171' }]}>
                  <Text style={[styles.smallBtnText, { color: '#F87171' }]}>Delete photo</Text>
                </Pressable>
                <Pressable onPress={() => setViewing(null)} style={[styles.smallBtn, styles.primaryBtn, { marginLeft: 'auto' }]}>
                  <Text style={[styles.smallBtnText, { color: '#fff' }]}>Close</Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>
      </Modal>
    </Screen>
  );
}

function longDate(d: string): string {
  const [y, m, day] = d.split('-').map(Number);
  const date = new Date(y, m - 1, day);
  const sameYear = y === new Date().getFullYear();
  return date.toLocaleDateString([], { month: 'long', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
}

function weeksText(w: number): string {
  if (w < 1.5) return 'about a week';
  if (w < 9) return `about ${Math.round(w)} weeks`;
  const months = Math.round(w / 4.345);
  return `about ${months} month${months === 1 ? '' : 's'}`;
}

/** ", about 6 weeks away", counted from today rather than your last weigh-in. Empty once the date is close or past. */
function awayFromToday(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const [ty, tm, td] = todayKey().split('-').map(Number);
  const weeks = (Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / (7 * 86_400_000);
  return weeks >= 0.5 ? `, ${weeksText(weeks)} away` : '';
}

/** Under the weight chart: your goal, your weekly pace, and when you'll get there at that pace. */
function GoalForecast({
  trend,
  profile,
  goalOnChart,
  onGoal,
}: {
  trend: WeightTrend;
  profile: CalorieProfile | null;
  goalOnChart: boolean;
  onGoal: (lb: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const goal = profile?.goalWeightLb;
  const n = toLb(parseFloat(text));
  const valid = n >= RANGE.lb[0] && n <= RANGE.lb[1];

  let headline: string;
  let detail: string | null = null;
  if (trend.status === 'need-more') {
    headline =
      trend.weighIns === 0
        ? 'Log your weight to start your trend.'
        : 'Keep weighing in. Your trend and goal date show up once you have two weigh-ins at least a week apart.';
  } else {
    const pace = Math.abs(trend.perWeek) < 0.1 ? 'Holding steady' : `${trend.perWeek > 0 ? '+' : '−'}${fmt(showW(Math.abs(trend.perWeek)))} ${wUnit()} a week`;
    detail = `Trend: ${pace}, from your weigh-ins since ${shortDate(trend.line.from.date)}.`;
    if (!goal) headline = 'Set a goal weight to see when you’ll reach it.';
    else if (trend.status === 'reached') headline = `You’re at your goal of ${fmtW(goal)}. Nice work!`;
    else if (trend.status === 'toward' && trend.weeksToGoal! <= MAX_WEEKS)
      headline = `At this pace you’ll reach ${fmtW(goal)} around ${longDate(trend.goalDate!)}${awayFromToday(trend.goalDate!)}.`;
    else if (trend.status === 'toward') headline = `At this pace ${fmtW(goal)} is more than 2 years away. A slightly bigger change would speed it up.`;
    else if (trend.status === 'flat') headline = `Your weight is holding steady, so there’s no date for ${fmtW(goal)} yet.`;
    else headline = `Your weight is moving away from ${fmtW(goal)} right now, so there’s no goal date yet.`;
  }

  return (
    <View style={styles.forecast}>
      <View style={styles.forecastTop}>
        <Text style={styles.forecastLabel}>Goal{goal ? `: ${fmtW(goal)}` : ''}</Text>
        {profile && !editing ? (
          <Pressable
            onPress={() => {
              setText(goal ? String(showW(goal)) : '');
              setEditing(true);
            }}
            hitSlop={10}
            accessibilityRole="button"
          >
            <Text style={styles.forecastLink}>{goal ? 'Change' : 'Set goal'}</Text>
          </Pressable>
        ) : null}
      </View>
      {editing ? (
        <View style={styles.goalRow}>
          <TextInput
            value={text}
            onChangeText={(t) => setText(decimalText(t))}
            placeholder={`Goal weight (${wUnit()})`}
            placeholderTextColor="#5B6680"
            keyboardType="decimal-pad"
            accessibilityLabel={`Goal weight in ${unitWords('lb')}`}
            autoFocus
            style={[styles.input, { flex: 1 }]}
          />
          <Pressable
            onPress={() => {
              if (!valid) return;
              onGoal(isMetric() ? Math.round(n * 10) / 10 : Math.round(n));
              setEditing(false);
            }}
            disabled={!valid}
            style={[styles.smallBtn, styles.primaryBtn, !valid && { opacity: 0.4 }]}
            accessibilityRole="button"
          >
            <Text style={[styles.smallBtnText, { color: '#fff' }]}>Save</Text>
          </Pressable>
          <Pressable onPress={() => setEditing(false)} style={styles.smallBtn} accessibilityRole="button">
            <Text style={styles.smallBtnText}>Cancel</Text>
          </Pressable>
        </View>
      ) : null}
      <Text style={styles.forecastHead}>{headline}</Text>
      {detail ? <Text style={styles.hint}>{detail}</Text> : null}
      {!profile ? (
        <Pressable onPress={() => router.navigate('/calories')} accessibilityRole="link" style={{ marginTop: 8 }}>
          <Text style={styles.forecastLink}>Set your goal weight in Cal Counter ›</Text>
        </Pressable>
      ) : editing ? (
        <Text style={styles.hint}>Your calorie and workout plan will use this goal too.</Text>
      ) : null}
      {trend.status !== 'need-more' ? (
        <View style={styles.legend}>
          <View style={[styles.swatch, { backgroundColor: '#FBBF24' }]} />
          <Text style={styles.legendText}>Trend</Text>
          {goalOnChart ? (
            <>
              <View style={[styles.swatch, { backgroundColor: '#34D399', marginLeft: 12 }]} />
              <Text style={styles.legendText}>Goal</Text>
            </>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

/** Loads a photo from storage (or the account) and shows it. */
function PhotoThumb({ id, style, contain }: { id: string; style: object; contain?: boolean }) {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    loadPhotoData(id).then((d) => live && setUri(d || ''));
    return () => {
      live = false;
    };
  }, [id]);
  if (!uri) {
    return (
      <View style={[style, styles.thumbEmpty]}>
        {uri === null ? <ActivityIndicator color={colors.muted} /> : <Text style={styles.hint}>Not synced yet</Text>}
      </View>
    );
  }
  return <Image source={{ uri }} style={style} resizeMode={contain ? 'contain' : 'cover'} />;
}

const styles = themed(() => StyleSheet.create({
  back: { marginBottom: 12, alignSelf: 'flex-start' },
  backText: { color: colors.link, fontWeight: '700', fontSize: 15 },
  nudge: { backgroundColor: colors.highlight },
  nudgeText: { fontSize: 15, color: colors.ink, lineHeight: 21, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  field: { width: '48%', flexGrow: 1 },
  fieldLabel: { fontSize: 13, fontWeight: '700', color: colors.ink, marginBottom: 6 },
  fieldUnit: { color: colors.muted, fontWeight: '600' },
  input: {
    backgroundColor: colors.field,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    paddingVertical: 10,
    paddingHorizontal: 12,
    fontSize: 16,
    color: colors.ink,
  },
  hint: { fontSize: 13, color: colors.muted, marginTop: 10, lineHeight: 18 },
  error: { fontSize: 14, color: '#F87171', marginTop: 10 },
  button: { marginTop: 14, backgroundColor: colors.accent, borderRadius: 14, padding: 14, alignItems: 'center' },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  chips: { gap: 8, paddingBottom: 12 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg },
  chipOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.ink },
  forecast: { marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.line },
  forecastTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  forecastLabel: { fontSize: 13, fontWeight: '700', color: '#34D399', textTransform: 'uppercase', letterSpacing: 0.5 },
  forecastLink: { fontSize: 14, fontWeight: '700', color: colors.link },
  forecastHead: { fontSize: 16, fontWeight: '700', color: colors.ink, lineHeight: 22 },
  goalRow: { flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 10 },
  legend: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  swatch: { width: 14, height: 3, borderRadius: 2, marginRight: 6 },
  legendText: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  change: { fontSize: 14, color: colors.muted, fontWeight: '600', marginTop: 6 },
  photoBtns: { flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' },
  smallBtn: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 10, backgroundColor: colors.field, borderWidth: 1, borderColor: colors.line },
  primaryBtn: { backgroundColor: colors.accent, borderColor: colors.accent },
  smallBtnText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  sub: { fontSize: 13, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', marginTop: 16, marginBottom: 8 },
  compare: { flexDirection: 'row', gap: 10 },
  compareImg: { width: '100%', aspectRatio: 3 / 4, borderRadius: 12, backgroundColor: colors.bg },
  photoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  gridCell: { width: '31%' },
  gridImg: { width: '100%', aspectRatio: 3 / 4, borderRadius: 10, backgroundColor: colors.bg },
  photoDate: { fontSize: 12, color: colors.muted, fontWeight: '600', marginTop: 4, textAlign: 'center' },
  thumbEmpty: { alignItems: 'center', justifyContent: 'center' },
  histRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.line },
  histDate: { fontSize: 15, fontWeight: '700', color: colors.ink },
  histVals: { fontSize: 13, color: colors.muted, marginTop: 2, lineHeight: 18 },
  del: { fontSize: 13, fontWeight: '700', color: '#F87171' },
  modalBg: { flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', padding: 16 },
  modalCard: { backgroundColor: colors.card, borderRadius: 18, padding: 14, borderWidth: 1, borderColor: colors.line, width: '100%', maxWidth: 560, alignSelf: 'center' },
  modalTitle: { fontSize: 17, fontWeight: '800', color: colors.ink, marginBottom: 10 },
  bigImg: { width: '100%', aspectRatio: 3 / 4, borderRadius: 12, backgroundColor: colors.bg, marginBottom: 12 },
}));
