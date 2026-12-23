import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { cancelReminder, checkPermission, requestPermission, rescheduleAll, scheduleReminder, startWebChecker } from './notify';
import { loadReminders, saveReminders, type Reminder } from './reminders';
import { openedFromReset, supabase } from './supabase';
import { fetchNights, type SleepNight } from './sleep';
import { deleteRemote, fetchRemote, mergeAfterSignIn, pushRemote } from './sync';
import { flushUploads, unsyncedKeys } from './cloudKv';
import { noteSynced } from './lastSync';
import { loadDay, todayKey, unsyncedFoodCount } from './nutrition';

// What each stored key is, in words, for the sign-out warning.
const KEY_NAMES: [RegExp, string][] = [
  [/calorieProfile/, 'your calorie goal'],
  [/workoutLog/, 'workout sets'],
  [/workoutHistory/, 'workout progress'],
  [/recipes/, 'your recipes'],
  [/recentFoods/, 'recent foods'],
  [/dietPrefs/, 'diet answers'],
  [/body/, 'body progress'],
  [/habit/, 'looks habits'],
];

type AppState_ = {
  reminders: Reminder[];
  userEmail: string | null;
  permission: boolean | null;
  syncError: string | null;
  upsertReminder: (r: Reminder) => Promise<void>;
  removeReminder: (r: Reminder) => Promise<void>;
  authOpen: boolean;
  /** Opened from a password reset email; the sign-in sheet asks for a new password. */
  recovering: boolean;
  setRecovering: (on: boolean) => void;
  setAuthOpen: (open: boolean) => void;
  sleep: SleepNight[];
  sleepError: string | null;
  refreshSleep: () => Promise<void>;
  signOut: () => Promise<void>;
  /** Uploads anything waiting, then names what still isn't in your account (signing out would delete it). */
  unsyncedBeforeSignOut: () => Promise<string[]>;
  askPermission: () => Promise<void>;
  /** Tells every tab to reload its data, e.g. after Settings changed your profile. */
  refreshAll: () => void;
  /** Deletes your account and everything in it, then clears this device. */
  deleteAccount: () => Promise<void>;
  /** Schedules every reminder's notifications again, after the notification settings change. */
  rescheduleNotifications: () => Promise<void>;

  /** Goes up whenever the other device may have changed something; tabs reload their data when it does. */
  syncTick: number;
};

const Ctx = createContext<AppState_ | null>(null);

export function useApp() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp must be used inside AppProvider');
  return v;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Holds reminders, sign-in and syncing for every tab. */
export function AppProvider({ children }: { children: ReactNode }) {
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [permission, setPermission] = useState<boolean | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(openedFromReset);
  const [recovering, setRecovering] = useState(openedFromReset);
  const [sleep, setSleep] = useState<SleepNight[]>([]);
  const [sleepError, setSleepError] = useState<string | null>(null);
  const [syncTick, setSyncTick] = useState(0);
  const latest = useRef<Reminder[]>([]);
  latest.current = reminders;

  const persist = useCallback(async (next: Reminder[]) => {
    setReminders(next);
    latest.current = next;
    await saveReminders(next);
  }, []);

  // Replace the list on this device with the synced one and reschedule phone notifications.
  const applySynced = useCallback(
    async (list: Reminder[]) => {
      await persist(await rescheduleAll(list));
      setSyncError(null);
    },
    [persist],
  );

  const refresh = useCallback(async () => {
    try {
      const remote = await fetchRemote();
      if (remote) {
        await applySynced(remote);
        noteSynced();
      }
    } catch (e) {
      setSyncError(message(e));
    }
  }, [applySynced]);

  const refreshSleep = useCallback(async () => {
    try {
      setSleep(await fetchNights(14));
      setSleepError(null);
    } catch (e) {
      setSleepError(message(e));
    }
  }, []);

  useEffect(() => {
    let signedIn = false;
    const ready = loadReminders().then(persist);
    // Browsers only show the permission prompt after a tap, so the website checks here and asks from a button.
    (Platform.OS === 'web' ? checkPermission() : requestPermission()).then(setPermission).catch(() => setPermission(false));
    const stopWeb = startWebChecker(() => latest.current);

    const sub = supabase?.auth.onAuthStateChange((event, session) => {
      setUserEmail(session?.user.email ?? null);
      if (event === 'PASSWORD_RECOVERY') {
        setRecovering(true);
        setAuthOpen(true);
      }
      signedIn = !!session;
      // Outside the auth callback, like the other Supabase calls here.
      setTimeout(() => (signedIn ? startLive() : stopLive()), 0);
      if (!session) setSleep([]);
      else setTimeout(refreshSleep, 0);
      if (event === 'SIGNED_IN' || event === 'INITIAL_SESSION') {
        if (!session) return;
        // Run outside the auth callback, after local reminders have loaded.
        setTimeout(() => {
          ready
            .then(() => mergeAfterSignIn(latest.current))
            .then(applySynced)
            .catch((e) => setSyncError(message(e)));
        }, 0);
      }
    });

    // Pull everything again: reminders and sleep here, and every open tab reloads its own data.
    let lastPull = 0;
    const pull = () => {
      if (!signedIn) return;
      lastPull = Date.now();
      refresh();
      refreshSleep();
      setSyncTick((t) => t + 1);
    };
    let soon: ReturnType<typeof setTimeout> | undefined;
    const pullSoon = () => {
      clearTimeout(soon);
      soon = setTimeout(pull, 400);
    };
    const visible = () => (Platform.OS === 'web' ? typeof document === 'undefined' || document.visibilityState === 'visible' : AppState.currentState === 'active');

    // Coming back to the app or the browser tab.
    const appState = AppState.addEventListener('change', (state) => state === 'active' && pull());
    const onVisible = () => visible() && pull();
    if (Platform.OS === 'web' && typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisible);

    // Live: the account tells us the moment a row changes on the other device (after supabase/live-sync.sql).
    // Only while signed in, so a signed-out website doesn't keep retrying the connection.
    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    const startLive = () => {
      if (!supabase || channel) return;
      channel = supabase
        .channel('wellness-live')
        .on('postgres_changes', { event: '*', schema: 'public' }, () => visible() && pullSoon())
        .subscribe();
    };
    const stopLive = () => {
      if (channel) supabase?.removeChannel(channel);
      channel = null;
    };

    // Backup for when live updates aren't on: check every 15 seconds while you're looking at it.
    const poll = setInterval(() => visible() && Date.now() - lastPull > 14_000 && pull(), 15_000);

    return () => {
      stopWeb();
      sub?.data.subscription.unsubscribe();
      appState.remove();
      if (Platform.OS === 'web' && typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisible);
      stopLive();
      clearTimeout(soon);
      clearInterval(poll);
    };
  }, [persist, applySynced, refresh, refreshSleep]);

  const upsertReminder = async (r: Reminder) => {
    const notificationIds = await scheduleReminder(r).catch(() => []);
    const saved = { ...r, notificationIds };
    const list = latest.current;
    const exists = list.some((x) => x.id === r.id);
    await persist(exists ? list.map((x) => (x.id === r.id ? saved : x)) : [...list, saved]);
    if (!userEmail) return;
    try {
      await pushRemote(saved);
      await persist(latest.current.map((x) => (x.id === saved.id ? { ...x, synced: true } : x)));
    } catch (e) {
      setSyncError(message(e));
    }
  };

  const unsyncedBeforeSignOut = async () => {
    await flushUploads();
    // Try today's food once more; anything still unsent is reported below.
    await loadDay(todayKey()).catch(() => []);
    const out = new Set<string>();
    if (latest.current.some((r) => !r.synced)) out.add('reminders');
    if ((await unsyncedFoodCount()) > 0) out.add('food log');
    for (const key of await unsyncedKeys()) {
      const name = KEY_NAMES.find(([re]) => re.test(key))?.[1];
      if (name) out.add(name);
    }
    return [...out];
  };

  /** Signs out and clears this device, so the next person to sign in here doesn't get (or upload) your data. */
  const signOut = async () => {
    await rescheduleAll([]).catch(() => []);
    await supabase?.auth.signOut();
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith('wellness.'));
    await AsyncStorage.multiRemove(keys);
    setReminders([]);
    latest.current = [];
    setSyncError(null);
  };

  const deleteAccount = async () => {
    if (!supabase) throw new Error('The app isn’t connected to an account server.');
    const { error } = await supabase.rpc('delete_my_account');
    if (error) {
      throw new Error(
        /delete_my_account|schema cache|function/i.test(error.message)
          ? 'Deleting accounts isn’t turned on yet. Run supabase/delete-account.sql in Supabase once, then try again.'
          : error.message,
      );
    }
    // The account is gone; clear this device like a sign-out.
    await signOut().catch(() => {});
  };

  const askPermission = async () => {
    setPermission(await requestPermission().catch(() => false));
  };

  const removeReminder = async (r: Reminder) => {
    await cancelReminder(r).catch(() => {});
    await persist(latest.current.filter((x) => x.id !== r.id));
    if (userEmail) deleteRemote(r.id).catch((e) => setSyncError(message(e)));
  };

  return (
    <Ctx.Provider
      value={{
        reminders,
        userEmail,
        permission,
        syncError,
        upsertReminder,
        removeReminder,
        authOpen,
        recovering,
        setRecovering,
        setAuthOpen,
        sleep,
        sleepError,
        refreshSleep,
        signOut,
        unsyncedBeforeSignOut,
        askPermission,
        rescheduleNotifications: () => applySynced(latest.current),
        deleteAccount,
        refreshAll: () => setSyncTick((t) => t + 1),
        syncTick,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}
