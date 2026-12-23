import { useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { ReminderEditor } from '../../components/ReminderEditor';
import { CATEGORIES, type CategoryId } from '../../lib/categories';
import { NOTIFICATION_LIMIT } from '../../lib/notify';
import { formatDays, formatTime, notificationsNeeded, type Reminder } from '../../lib/reminders';
import { Screen } from '../../components/Screen';
import { useApp } from '../../lib/store';
import { colors, themed } from '../../lib/theme';
import { AppSwitch } from '../../components/AppSwitch';

type Filter = CategoryId | 'all';

export default function RemindersScreen() {
  const { reminders, permission, syncError, upsertReminder, removeReminder, userEmail, setAuthOpen, signOut, askPermission, unsyncedBeforeSignOut } = useApp();
  const [filter, setFilter] = useState<Filter>('all');
  const [editing, setEditing] = useState<Reminder | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);

  const upsert = async (r: Reminder) => {
    setEditorOpen(false);
    await upsertReminder(r);
  };

  const remove = (r: Reminder) => {
    const what = `${formatTime(r.hour, r.minute)}${r.title ? ` · ${r.title}` : ''}`;
    const go = async () => {
      setEditorOpen(false);
      await removeReminder(r);
    };
    if (Platform.OS === 'web') {
      if (window.confirm(`Delete this reminder?\n\n${what}`)) go();
    } else {
      Alert.alert('Delete this reminder?', what, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: go },
      ]);
    }
  };

  const confirmSignOut = async () => {
    const left = await unsyncedBeforeSignOut().catch(() => [] as string[]);
    const msg = left.length
      ? `Some changes haven't reached your account yet (${left.join(', ')}), so signing out now would delete them. Check your connection and try again in a minute, or sign out anyway.`
      : 'Your data stays in your account and comes back when you sign in again. It will be removed from this device.';
    const action = left.length ? 'Sign out anyway' : 'Sign out';
    if (Platform.OS === 'web') {
      if (window.confirm(`Sign out?\n\n${msg}`)) signOut();
    } else {
      Alert.alert('Sign out?', msg, [
        { text: 'Cancel', style: 'cancel' },
        { text: action, style: 'destructive', onPress: () => signOut() },
      ]);
    }
  };
  const needed = notificationsNeeded(reminders);

  const toggle = (r: Reminder) => upsert({ ...r, enabled: !r.enabled });

  const visible = reminders
    .filter((r) => filter === 'all' || r.category === filter)
    .sort((a, b) => a.hour * 60 + a.minute - (b.hour * 60 + b.minute));

  const groups = CATEGORIES.map((c) => ({ cat: c, items: visible.filter((r) => r.category === c.id) })).filter(
    (g) => g.items.length > 0,
  );

  return (
    <Screen
      title="Reminders"
      subtitle="Your daily routine"
      overlay={
        <>
          <Pressable
            style={styles.fab}
            accessibilityRole="button"
            onPress={() => {
              setEditing(null);
              setEditorOpen(true);
            }}
          >
            <Text style={styles.fabText}>+ Add reminder</Text>
          </Pressable>
          <ReminderEditor
            visible={editorOpen}
            initial={editing}
            defaultCategory={filter === 'all' ? 'wakeup' : filter}
            onSave={upsert}
            onDelete={remove}
            onClose={() => setEditorOpen(false)}
          />
        </>
      }
    >
        <View style={styles.account}>
          <Text style={styles.accountText} numberOfLines={1}>
            {userEmail ? `Signed in as ${userEmail}` : 'Sign in to sync your phone and the website'}
          </Text>
          <Pressable onPress={() => (userEmail ? confirmSignOut() : setAuthOpen(true))}>
            <Text style={styles.accountLink}>{userEmail ? 'Sign out' : 'Sign in'}</Text>
          </Pressable>
        </View>
        {permission === false && (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>
              Notifications are off.{' '}
              {Platform.OS === 'web'
                ? 'Allow notifications for this site in your browser to get reminders.'
                : 'Turn them on in Settings › Notifications to get reminders.'}
            </Text>
          </View>
        )}
        {permission === null && (
          <Pressable onPress={askPermission} style={styles.permButton} accessibilityRole="button">
            <Text style={styles.permText}>🔔 Turn on notifications for reminders</Text>
          </Pressable>
        )}
        {needed > NOTIFICATION_LIMIT && (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>
              iPhone only allows {NOTIFICATION_LIMIT} scheduled notifications per app, and these reminders need {needed}. Some won't go off. Reminders set
              for every day count as one, so switch some to "Every day" or turn a few off.
            </Text>
          </View>
        )}
        {syncError && (
          <View style={styles.banner}>
            <Text style={styles.bannerText}>Couldn't sync: {syncError}</Text>
          </View>
        )}
        {Platform.OS === 'web' && permission && (
          <Text style={styles.hint}>Keep this tab open to get desktop notifications.</Text>
        )}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
          <FilterChip label="All" active={filter === 'all'} onPress={() => setFilter('all')} />
          {CATEGORIES.map((c) => (
            <FilterChip
              key={c.id}
              label={`${c.emoji} ${c.label}`}
              color={c.color}
              active={filter === c.id}
              onPress={() => setFilter(c.id)}
            />
          ))}
        </ScrollView>

        {groups.length === 0 && (
          <View style={styles.empty}>
            <Text style={styles.emptyTitle}>No reminders yet</Text>
            <Text style={styles.emptyText}>Tap “+ Add reminder” to set one for waking up, hygiene, meals, gym and more.</Text>
          </View>
        )}

        {groups.map(({ cat, items }) => (
          <View key={cat.id} style={{ marginTop: 18 }}>
            <Text style={styles.groupTitle}>
              {cat.emoji} {cat.label}
            </Text>
            {items.map((r) => (
              <Pressable
                key={r.id}
                onPress={() => {
                  setEditing(r);
                  setEditorOpen(true);
                }}
                style={[styles.card, { borderLeftColor: cat.color }, !r.enabled && { opacity: 0.5 }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTime}>{formatTime(r.hour, r.minute)}</Text>
                  <Text style={styles.cardSub}>
                    {r.title ? `${r.title} · ` : ''}
                    {formatDays(r.days)}
                  </Text>
                </View>
                <AppSwitch value={r.enabled} onValueChange={() => toggle(r)} />
              </Pressable>
            ))}
          </View>
        ))}
        <View style={{ height: 50 }} />
    </Screen>
  );
}

function FilterChip({ label, active, color, onPress }: { label: string; active: boolean; color?: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, active && { backgroundColor: color ?? colors.accent, borderColor: color ?? colors.accent }]}
    >
      <Text style={[styles.chipText, active && { color: color ? '#05070D' : '#fff' }]}>{label}</Text>
    </Pressable>
  );
}

const styles = themed(() => StyleSheet.create({
  account: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.card,
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  accountText: { flex: 1, color: colors.ink, fontSize: 14 },
  accountLink: { color: colors.link, fontSize: 14, fontWeight: '700' },
  permButton: { backgroundColor: colors.accent, borderRadius: 12, padding: 12, marginBottom: 12, alignItems: 'center' },
  permText: { color: '#fff', fontSize: 15, fontWeight: '700' },
  banner: { backgroundColor: colors.dangerBg, borderRadius: 12, padding: 12, marginBottom: 12 },
  bannerText: { color: colors.dangerText, fontSize: 14 },
  hint: { color: colors.muted, fontSize: 13, marginBottom: 8 },
  filters: { gap: 8, paddingVertical: 4 },
  chip: { paddingVertical: 8, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.field },
  chipText: { fontSize: 14, color: colors.ink },
  // Kept near the top so the floating Add button never covers it on short phones.
  empty: { alignItems: 'center', marginTop: 24, paddingHorizontal: 24 },
  emptyTitle: { fontSize: 18, fontWeight: '700', color: colors.ink },
  emptyText: { fontSize: 15, color: colors.muted, textAlign: 'center', marginTop: 6 },
  groupTitle: { fontSize: 15, fontWeight: '700', color: colors.muted, marginBottom: 8 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 14,
    marginBottom: 8,
    borderLeftWidth: 5,
  },
  cardTime: { fontSize: 22, fontWeight: '700', color: colors.ink },
  cardSub: { fontSize: 14, color: colors.muted, marginTop: 2 },
  fab: {
    position: 'absolute',
    bottom: 112,
    alignSelf: 'center',
    backgroundColor: colors.accent,
    paddingVertical: 16,
    paddingHorizontal: 28,
    borderRadius: 999,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  fabText: { color: '#fff', fontSize: 16, fontWeight: '700' },
}));
