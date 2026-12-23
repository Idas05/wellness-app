import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Alert, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { exportBody, exportFood, exportWorkouts } from '../lib/exportData';
import { agoText, useLastSynced } from '../lib/lastSync';
import { ALLERGENS, DIETS, loadPrefs as loadDietPrefs, savePrefs as saveDietPrefs, type DietPrefs } from '../lib/mealPrep';
import { getActivity, loadProfile, saveProfile, type CalorieProfile } from '../lib/nutrition';
import { formatClock, NOTIFY_GROUPS, updatePrefs, usePrefs, type TabId } from '../lib/prefs';
import { useApp } from '../lib/store';
import { supabase } from '../lib/supabase';
import { TABS } from '../lib/tabs';
import { ACCENTS, colors, setAccent, setThemeMode, themed, useAccent, useThemeMode, type ThemeMode } from '../lib/theme';
import { fmtHeight, fmtW, setUnits, useUnits, type Units } from '../lib/units';
import { ProfileForm } from './ProfileForm';

// Open/closed lives outside the screens, so the sheet stays open while every screen redraws in the new colors.
let open = false;
const listeners = new Set<() => void>();
function setOpen(next: boolean) {
  open = next;
  listeners.forEach((l) => l());
}
export const openSettings = () => setOpen(true);

function useOpen() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => open,
    () => open,
  );
}

type Page = 'main' | 'profile' | 'tabs' | 'notifications' | 'account' | 'export';
const TITLES: Record<Page, string> = {
  main: 'Settings',
  profile: 'Profile and goals',
  tabs: 'Tabs',
  notifications: 'Notifications',
  account: 'Account',
  export: 'Export your data',
};

function confirmAsk(title: string, msg: string, action: string, go: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(`${title}\n\n${msg}`)) go();
  } else {
    Alert.alert(title, msg, [
      { text: 'Cancel', style: 'cancel' },
      { text: action, style: 'destructive', onPress: go },
    ]);
  }
}

/** The gear button on the Today page. */
export function SettingsButton() {
  return (
    <Pressable onPress={openSettings} style={styles.gear} accessibilityRole="button" accessibilityLabel="Settings" hitSlop={8}>
      <Ionicons name="settings-outline" size={22} color={colors.ink} />
    </Pressable>
  );
}

/** The settings pop-up. Rendered once, in the root layout. */
export function SettingsSheet() {
  const visible = useOpen();
  // Redraw in the new colors right away when they change.
  useThemeMode();
  useAccent();
  const [page, setPage] = useState<Page>('main');
  const close = () => {
    setOpen(false);
    setPage('main');
  };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={() => (page === 'main' ? close() : setPage('main'))}>
      <Pressable style={styles.backdrop} onPress={close}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.head}>
            {page !== 'main' ? (
              <Pressable onPress={() => setPage('main')} hitSlop={10} accessibilityRole="button" accessibilityLabel="Back to settings" style={{ marginRight: 6 }}>
                <Ionicons name="chevron-back" size={26} color={colors.link} />
              </Pressable>
            ) : null}
            <Text style={[styles.heading, { flex: 1 }]}>{TITLES[page]}</Text>
            <Pressable onPress={close} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close settings">
              <Ionicons name="close" size={26} color={colors.muted} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled">
            {page === 'main' ? <MainPage go={setPage} /> : null}
            {page === 'profile' ? <ProfilePage done={() => setPage('main')} /> : null}
            {page === 'tabs' ? <TabsPage /> : null}
            {page === 'notifications' ? <NotificationsPage /> : null}
            {page === 'account' ? <AccountPage close={close} /> : null}
            {page === 'export' ? <ExportPage /> : null}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

// ---- Main page ----

const MODES: { id: ThemeMode; label: string; icon: keyof typeof Ionicons.glyphMap }[] = [
  { id: 'dark', label: 'Dark', icon: 'moon' },
  { id: 'light', label: 'Light', icon: 'sunny' },
];

const UNITS: { id: Units; label: string }[] = [
  { id: 'imperial', label: 'lb · ft/in' },
  { id: 'metric', label: 'kg · cm' },
];

function MainPage({ go }: { go: (p: Page) => void }) {
  const mode = useThemeMode();
  const accent = useAccent();
  const units = useUnits();
  const { userEmail } = useApp();
  return (
    <>
      <Text style={styles.section}>Appearance</Text>
      <Segment options={MODES} value={mode} onChange={setThemeMode} />
      <Text style={styles.hint}>{mode === 'dark' ? 'Black background, easy on the eyes at night.' : 'White background, easier to read in daylight.'}</Text>

      <Text style={[styles.label, { marginTop: 16 }]}>Accent color</Text>
      <View style={styles.swatches}>
        {ACCENTS.map((a) => {
          const on = accent === a.id;
          return (
            <Pressable
              key={a.id}
              onPress={() => setAccent(a.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={a.label}
              style={[styles.swatchRing, on && { borderColor: a.accent }]}
            >
              <View style={[styles.swatch, { backgroundColor: a.accent }]}>{on ? <Ionicons name="checkmark" size={18} color="#fff" /> : null}</View>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.section}>Units</Text>
      <Segment options={UNITS} value={units} onChange={setUnits} />
      <Text style={styles.hint}>Changes how weights and heights show everywhere. Your saved numbers stay the same.</Text>

      <Text style={styles.section}>More</Text>
      <View style={styles.list}>
        <Row icon="person-outline" label="Profile and goals" sub="Height, weight, goal, activity, diet" onPress={() => go('profile')} />
        <Row icon="apps-outline" label="Tabs" sub="Hide or reorder" onPress={() => go('tabs')} />
        <Row icon="notifications-outline" label="Notifications" sub="Sections and quiet hours" onPress={() => go('notifications')} />
        <Row icon="key-outline" label="Account" sub={userEmail ?? 'Not signed in'} onPress={() => go('account')} />
        <Row icon="download-outline" label="Export your data" sub="Food, weight and workouts" onPress={() => go('export')} last />
      </View>
    </>
  );
}

function Segment<T extends string>({ options, value, onChange }: { options: { id: T; label: string; icon?: keyof typeof Ionicons.glyphMap }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={styles.segment}>
      {options.map((m) => {
        const on = value === m.id;
        return (
          <Pressable key={m.id} onPress={() => onChange(m.id)} style={[styles.option, on && styles.optionOn]} accessibilityRole="radio" accessibilityState={{ selected: on }}>
            {m.icon ? <Ionicons name={m.icon} size={18} color={on ? '#fff' : colors.muted} /> : null}
            <Text style={[styles.optionText, on && { color: '#fff' }]}>{m.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Row({ icon, label, sub, onPress, last }: { icon: keyof typeof Ionicons.glyphMap; label: string; sub?: string; onPress: () => void; last?: boolean }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.row, !last && styles.rowLine, pressed && { opacity: 0.7 }]} accessibilityRole="button">
      <Ionicons name={icon} size={20} color={colors.link} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.rowLabel}>{label}</Text>
        {sub ? (
          <Text style={styles.rowSub} numberOfLines={1}>
            {sub}
          </Text>
        ) : null}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
  );
}

// ---- Profile and goals ----

function ProfilePage({ done }: { done: () => void }) {
  const { refreshAll } = useApp();
  const [profile, setProfile] = useState<CalorieProfile | null | undefined>(undefined);
  const [diet, setDiet] = useState<DietPrefs>({ diets: [], allergies: [] });
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    loadProfile().then(setProfile);
    loadDietPrefs().then((p) => p && setDiet(p));
  }, []);

  const toggle = <K extends keyof DietPrefs>(key: K, id: DietPrefs[K][number]) => {
    const list = diet[key] as string[];
    const next = { ...diet, [key]: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] } as DietPrefs;
    setDiet(next);
    saveDietPrefs(next).then(refreshAll);
  };

  if (profile === undefined) return <ActivityIndicator color={colors.accent} style={{ margin: 24 }} />;
  return (
    <>
      <Text style={styles.hint}>One place for your details. Cal Counter, Workout and Meal Prep all plan from these.</Text>
      {profile ? (
        <Text style={[styles.hint, { color: colors.ink }]}>
          Now: {profile.age} · {fmtHeight(profile.heightIn)} · {fmtW(profile.weightLb)} → {fmtW(profile.goalWeightLb)} · {getActivity(profile.activity).label}
        </Text>
      ) : null}
      <View style={{ marginTop: 10 }}>
        <ProfileForm
          key={JSON.stringify(profile)}
          initial={profile}
          buttonLabel={saved ? 'Saved ✓' : 'Save profile'}
          onDone={async (p) => {
            await saveProfile(p);
            setProfile(p);
            setSaved(true);
            refreshAll();
            setTimeout(done, 700);
          }}
        />
      </View>

      <Text style={styles.section}>Diet</Text>
      <View style={styles.chips}>
        {DIETS.map((d) => {
          const on = diet.diets.includes(d.id);
          return (
            <Pressable key={d.id} onPress={() => toggle('diets', d.id)} style={[styles.chip, on && styles.optionOn]} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
              <Text style={[styles.chipText, on && { color: '#fff' }]}>{d.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.section}>Allergies</Text>
      <View style={styles.chips}>
        {ALLERGENS.map((a) => {
          const on = diet.allergies.includes(a.id);
          return (
            <Pressable key={a.id} onPress={() => toggle('allergies', a.id)} style={[styles.chip, on && styles.optionOn]} accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
              <Text style={[styles.chipText, on && { color: '#fff' }]}>{a.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={styles.hint}>Diet and allergies save as you tap. Meal Prep only suggests recipes that fit.</Text>
    </>
  );
}

// ---- Tabs ----

function TabsPage() {
  const prefs = usePrefs();
  const move = (id: TabId, by: number) =>
    updatePrefs((p) => {
      const order = [...p.tabOrder];
      const i = order.indexOf(id);
      const j = i + by;
      if (j < 1 || j >= order.length) return p; // Today stays first
      [order[i], order[j]] = [order[j], order[i]];
      return { ...p, tabOrder: order };
    });
  const toggle = (id: TabId) =>
    updatePrefs((p) => ({ ...p, hiddenTabs: p.hiddenTabs.includes(id) ? p.hiddenTabs.filter((t) => t !== id) : [...p.hiddenTabs, id] }));

  return (
    <>
      <Text style={styles.hint}>Turn off tabs you don't use, and move the rest with the arrows. Today always stays first, since Settings lives there.</Text>
      <View style={[styles.list, { marginTop: 10 }]}>
        {prefs.tabOrder.map((id, i) => {
          const tab = TABS[id];
          const shown = !prefs.hiddenTabs.includes(id);
          const fixed = id === 'index';
          return (
            <View key={id} style={[styles.row, i < prefs.tabOrder.length - 1 && styles.rowLine]}>
              <Ionicons name={tab.icon} size={20} color={shown ? colors.link : colors.muted} />
              <Text style={[styles.rowLabel, { flex: 1 }, !shown && { color: colors.muted }]}>{tab.label}</Text>
              {!fixed ? (
                <>
                  <Pressable onPress={() => move(id, -1)} disabled={i <= 1} hitSlop={6} accessibilityLabel={`Move ${tab.label} up`} style={[styles.arrow, i <= 1 && { opacity: 0.3 }]}>
                    <Ionicons name="chevron-up" size={18} color={colors.ink} />
                  </Pressable>
                  <Pressable
                    onPress={() => move(id, 1)}
                    disabled={i >= prefs.tabOrder.length - 1}
                    hitSlop={6}
                    accessibilityLabel={`Move ${tab.label} down`}
                    style={[styles.arrow, i >= prefs.tabOrder.length - 1 && { opacity: 0.3 }]}
                  >
                    <Ionicons name="chevron-down" size={18} color={colors.ink} />
                  </Pressable>
                  <Switch value={shown} onValueChange={() => toggle(id)} trackColor={{ true: colors.accent, false: colors.border }}
              thumbColor="#fff" accessibilityLabel={`Show ${tab.label}`} />
                </>
              ) : (
                <Text style={styles.rowSub}>Always on</Text>
              )}
            </View>
          );
        })}
      </View>
    </>
  );
}

// ---- Notifications ----

const TIMES = Array.from({ length: 48 }, (_, i) => i * 30);

function NotificationsPage() {
  const prefs = usePrefs();
  const { rescheduleNotifications } = useApp();
  const change = (fn: Parameters<typeof updatePrefs>[0]) => {
    updatePrefs(fn);
    rescheduleNotifications().catch(() => {});
  };
  return (
    <>
      <Text style={styles.hint}>Choose which reminders can notify you. Reminders that are off here still show in the Reminders tab.</Text>
      <View style={[styles.list, { marginTop: 10 }]}>
        {NOTIFY_GROUPS.map((g, i) => (
          <View key={g.id} style={[styles.row, i < NOTIFY_GROUPS.length - 1 && styles.rowLine]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>{g.label}</Text>
              <Text style={styles.rowSub}>{g.hint}</Text>
            </View>
            <Switch
              value={prefs.notify[g.id]}
              onValueChange={(v) => change((p) => ({ ...p, notify: { ...p.notify, [g.id]: v } }))}
              trackColor={{ true: colors.accent, false: colors.border }}
              thumbColor="#fff"
              accessibilityLabel={`${g.label} notifications`}
            />
          </View>
        ))}
      </View>

      <Text style={styles.section}>Quiet hours</Text>
      <View style={styles.list}>
        <View style={[styles.row, prefs.quiet.on && styles.rowLine]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowLabel}>Quiet hours</Text>
            <Text style={styles.rowSub}>No notifications during this time</Text>
          </View>
          <Switch
            value={prefs.quiet.on}
            onValueChange={(v) => change((p) => ({ ...p, quiet: { ...p.quiet, on: v } }))}
            trackColor={{ true: colors.accent, false: colors.border }}
              thumbColor="#fff"
            accessibilityLabel="Quiet hours"
          />
        </View>
        {prefs.quiet.on ? (
          <>
            <TimeStepper label="From" value={prefs.quiet.start} onChange={(m) => change((p) => ({ ...p, quiet: { ...p.quiet, start: m } }))} line />
            <TimeStepper label="Until" value={prefs.quiet.end} onChange={(m) => change((p) => ({ ...p, quiet: { ...p.quiet, end: m } }))} />
          </>
        ) : null}
      </View>
    </>
  );
}

function TimeStepper({ label, value, onChange, line }: { label: string; value: number; onChange: (m: number) => void; line?: boolean }) {
  const step = (by: number) => {
    const i = TIMES.indexOf(value - (value % 30));
    onChange(TIMES[(i + by + TIMES.length) % TIMES.length]);
  };
  return (
    <View style={[styles.row, line && styles.rowLine]}>
      <Text style={[styles.rowLabel, { flex: 1 }]}>{label}</Text>
      <Pressable onPress={() => step(-1)} hitSlop={6} style={styles.arrow} accessibilityLabel={`${label} earlier`}>
        <Ionicons name="remove" size={18} color={colors.ink} />
      </Pressable>
      <Text style={[styles.rowLabel, { width: 84, textAlign: 'center' }]}>{formatClock(value)}</Text>
      <Pressable onPress={() => step(1)} hitSlop={6} style={styles.arrow} accessibilityLabel={`${label} later`}>
        <Ionicons name="add" size={18} color={colors.ink} />
      </Pressable>
    </View>
  );
}

// ---- Account ----

function AccountPage({ close }: { close: () => void }) {
  const { userEmail, setAuthOpen, signOut, unsyncedBeforeSignOut, deleteAccount } = useApp();
  const lastSynced = useLastSynced();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [, tick] = useState(0);
  // Keep "2 minutes ago" fresh while the page is open.
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, []);

  if (!userEmail) {
    return (
      <>
        <Text style={styles.hint}>Sign in to keep your data in your account and sync it between your iPhone and the website.</Text>
        <Pressable
          style={styles.primary}
          onPress={() => {
            close();
            setAuthOpen(true);
          }}
        >
          <Text style={styles.primaryText}>Sign in or create account</Text>
        </Pressable>
      </>
    );
  }

  const changePassword = async () => {
    if (!supabase || password.length < 6) return;
    setBusy(true);
    setNote(null);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) return setNote({ ok: false, text: error.message });
    setPassword('');
    setNote({ ok: true, text: 'Password changed. Use the new one next time you sign in.' });
  };

  const confirmSignOut = async () => {
    const left = await unsyncedBeforeSignOut().catch(() => [] as string[]);
    const msg = left.length
      ? `Some changes haven't reached your account yet (${left.join(', ')}), so signing out now would delete them. Check your connection and try again in a minute, or sign out anyway.`
      : 'Your data stays in your account and comes back when you sign in again. It will be removed from this device.';
    confirmAsk('Sign out?', msg, left.length ? 'Sign out anyway' : 'Sign out', () => {
      signOut().then(close);
    });
  };

  const confirmDelete = () =>
    confirmAsk(
      'Delete your account?',
      'This deletes your account and everything in it: food, workouts, body progress, photos, reminders and sleep. It can’t be undone. Export your data first if you want a copy.',
      'Delete forever',
      async () => {
        setBusy(true);
        setNote(null);
        try {
          await deleteAccount();
          close();
        } catch (e) {
          setNote({ ok: false, text: e instanceof Error ? e.message : String(e) });
        } finally {
          setBusy(false);
        }
      },
    );

  return (
    <>
      <View style={styles.list}>
        <View style={[styles.row, styles.rowLine]}>
          <Ionicons name="mail-outline" size={20} color={colors.link} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.rowSub}>Signed in as</Text>
            <Text style={styles.rowLabel} numberOfLines={1}>
              {userEmail}
            </Text>
          </View>
        </View>
        <View style={styles.row}>
          <Ionicons name="sync-outline" size={20} color={colors.link} />
          <View style={{ flex: 1 }}>
            <Text style={styles.rowSub}>Last synced</Text>
            <Text style={styles.rowLabel}>{lastSynced ? agoText(lastSynced) : 'Not yet on this device'}</Text>
          </View>
        </View>
      </View>

      <Text style={styles.section}>Change password</Text>
      <TextInput
        value={password}
        onChangeText={setPassword}
        placeholder="New password (6+ characters)"
        placeholderTextColor="#5B6680"
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        style={styles.input}
      />
      <Pressable onPress={changePassword} disabled={busy || password.length < 6} style={[styles.primary, (busy || password.length < 6) && { opacity: 0.4 }]}>
        <Text style={styles.primaryText}>Change password</Text>
      </Pressable>
      {note ? <Text style={[styles.hint, { color: note.ok ? '#34D399' : colors.dangerText }]}>{note.text}</Text> : null}

      <Pressable onPress={confirmSignOut} style={[styles.secondary, { marginTop: 22 }]} accessibilityRole="button">
        <Text style={styles.secondaryText}>Sign out</Text>
      </Pressable>

      <Text style={styles.section}>Danger zone</Text>
      <Pressable onPress={confirmDelete} disabled={busy} style={[styles.danger, busy && { opacity: 0.4 }]} accessibilityRole="button">
        <Text style={styles.dangerText}>Delete account and data</Text>
      </Pressable>
      <Text style={styles.hint}>Removes your account and everything saved in it, on every device.</Text>
    </>
  );
}

// ---- Export ----

function ExportPage() {
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const run = (name: string, fn: () => Promise<number>) => async () => {
    setBusy(name);
    setNote(null);
    try {
      const n = await fn();
      setNote(n ? `${name}: ${n.toLocaleString()} row${n === 1 ? '' : 's'} exported.` : `${name}: nothing logged yet.`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };
  const items: { name: string; sub: string; icon: keyof typeof Ionicons.glyphMap; fn: () => Promise<number> }[] = [
    { name: 'Food log', sub: 'Every food, by day and meal, with calories and macros', icon: 'restaurant-outline', fn: exportFood },
    { name: 'Weight and measurements', sub: 'Your body progress check-ins', icon: 'scale-outline', fn: exportBody },
    { name: 'Workouts', sub: 'Every set you set in stone', icon: 'barbell-outline', fn: exportWorkouts },
  ];
  return (
    <>
      <Text style={styles.hint}>
        {Platform.OS === 'web' ? 'Each one downloads as a spreadsheet file' : 'Each one opens the share sheet, where you can Save to Files'} that opens in Excel, Numbers or Google Sheets.
      </Text>
      <View style={[styles.list, { marginTop: 10 }]}>
        {items.map((it, i) => (
          <Pressable key={it.name} onPress={run(it.name, it.fn)} disabled={!!busy} style={[styles.row, i < items.length - 1 && styles.rowLine]} accessibilityRole="button">
            <Ionicons name={it.icon} size={20} color={colors.link} />
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>{it.name}</Text>
              <Text style={styles.rowSub}>{it.sub}</Text>
            </View>
            {busy === it.name ? <ActivityIndicator color={colors.accent} /> : <Ionicons name="download-outline" size={20} color={colors.muted} />}
          </Pressable>
        ))}
      </View>
      {note ? <Text style={styles.hint}>{note}</Text> : null}
    </>
  );
}

const styles = themed(() =>
  StyleSheet.create({
    gear: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.line },
    backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end', alignItems: 'center' },
    sheet: {
      backgroundColor: colors.card,
      borderTopWidth: 1,
      borderColor: colors.border,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      padding: 20,
      paddingBottom: 36,
      width: '100%',
      maxWidth: 560,
      maxHeight: '90%',
    },
    head: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
    heading: { fontSize: 22, fontWeight: '700', color: colors.ink },
    section: { fontSize: 12, fontWeight: '700', color: colors.link, textTransform: 'uppercase', letterSpacing: 1, marginTop: 22, marginBottom: 10 },
    label: { fontSize: 13, fontWeight: '700', color: colors.muted, marginBottom: 8 },
    segment: { flexDirection: 'row', gap: 8, backgroundColor: colors.field, borderRadius: 14, padding: 4 },
    option: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 12, borderRadius: 11 },
    optionOn: { backgroundColor: colors.accent, borderColor: colors.accent },
    optionText: { fontSize: 15, fontWeight: '700', color: colors.ink },
    hint: { fontSize: 13, color: colors.muted, marginTop: 8, lineHeight: 18 },
    swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
    swatchRing: { padding: 3, borderRadius: 999, borderWidth: 2, borderColor: 'transparent' },
    swatch: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
    list: { backgroundColor: colors.field, borderRadius: 14, paddingHorizontal: 14 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
    rowLine: { borderBottomWidth: 1, borderBottomColor: colors.line },
    rowLabel: { fontSize: 16, fontWeight: '600', color: colors.ink },
    rowSub: { fontSize: 13, color: colors.muted, marginTop: 1 },
    arrow: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
    chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.field },
    chipText: { fontSize: 14, fontWeight: '600', color: colors.ink },
    input: { backgroundColor: colors.field, borderRadius: 12, borderWidth: 1, borderColor: colors.line, padding: 12, fontSize: 16, color: colors.ink },
    primary: { marginTop: 10, backgroundColor: colors.accent, borderRadius: 14, padding: 14, alignItems: 'center' },
    primaryText: { color: '#fff', fontSize: 16, fontWeight: '700' },
    secondary: { borderRadius: 14, padding: 14, alignItems: 'center', backgroundColor: colors.field },
    secondaryText: { color: colors.ink, fontSize: 16, fontWeight: '700' },
    danger: { borderRadius: 14, padding: 14, alignItems: 'center', backgroundColor: colors.dangerBg, borderWidth: 1, borderColor: '#F87171' },
    dangerText: { color: colors.dangerText, fontSize: 16, fontWeight: '700' },
  }),
);
