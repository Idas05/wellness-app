import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';

/** When this device last swapped data with your account, for Settings › Account. */
const KEY = 'settings.lastSynced';
let last: string | null = null;
let loaded = false;
const listeners = new Set<() => void>();

export function noteSynced() {
  last = new Date().toISOString();
  AsyncStorage.setItem(KEY, last).catch(() => {});
  listeners.forEach((l) => l());
}

export function useLastSynced(): string | null {
  useEffect(() => {
    if (loaded) return;
    loaded = true;
    AsyncStorage.getItem(KEY)
      .then((v) => {
        if (v && (!last || v > last)) {
          last = v;
          listeners.forEach((l) => l());
        }
      })
      .catch(() => {});
  }, []);
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
    () => last,
    () => last,
  );
}

/** "just now", "5 minutes ago", "Dec 21, 3:04 PM". */
export function agoText(iso: string, now = Date.now()) {
  const s = Math.max(0, (now - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} minute${Math.floor(s / 60) === 1 ? '' : 's'} ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} hour${Math.floor(s / 3600) === 1 ? '' : 's'} ago`;
  return new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}
