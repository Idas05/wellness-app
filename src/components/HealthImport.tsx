import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { card, colors } from './Screen';
import { readHealthExport, saveHealthImport, type ImportProgress } from '../lib/healthImport';
import { pickHealthFile } from '../lib/pickHealthFile';
import { themed } from '../lib/theme';

type Status = { kind: 'idle' } | { kind: 'busy'; progress: ImportProgress } | { kind: 'done'; text: string } | { kind: 'error'; text: string };

/** One-time import of everything the Apple Watch has saved, from the Health app's export file. */
export function HealthImport({ signedIn, onSignIn, onImported }: { signedIn: boolean; onSignIn: () => void; onImported: () => void }) {
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const [open, setOpen] = useState(false);
  const busy = status.kind === 'busy';
  const where = Platform.OS === 'web' ? 'this browser' : 'this phone';

  const run = async () => {
    let picked: Awaited<ReturnType<typeof pickHealthFile>> = null;
    try {
      picked = await pickHealthFile();
      if (!picked) return;
      setStatus({ kind: 'busy', progress: { stage: 'reading', fraction: 0 } });
      const data = await readHealthExport(picked.source, (progress) => setStatus({ kind: 'busy', progress }));
      picked.close();
      picked = null;
      if (!data.days.length && !data.nights.length && !data.workouts.length) {
        setStatus({ kind: 'error', text: 'No Apple Watch activity, sleep or workouts were found in that file.' });
        return;
      }
      await saveHealthImport(data, (progress) => setStatus({ kind: 'busy', progress }));
      const first = data.days[0]?.day ?? data.nights[0]?.night;
      const since = first ? ` going back to ${new Date(`${first}T12:00:00`).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}` : '';
      setStatus({
        kind: 'done',
        text: `Imported ${data.days.length.toLocaleString()} days of activity, ${data.nights.length.toLocaleString()} nights of sleep and ${data.workouts.length.toLocaleString()} workouts${since}.`,
      });
      onImported();
    } catch (e: any) {
      picked?.close();
      const msg = String(e?.message ?? e);
      setStatus({
        kind: 'error',
        text: /fitness_days|sleep_nights/.test(msg) ? 'Run supabase/fitness.sql and supabase/sleep.sql in Supabase once, then try again.' : msg,
      });
    }
  };

  return (
    <View style={card.box}>
      <Text style={card.heading}>📥 Import your Apple Watch history</Text>
      {!signedIn ? (
        <>
          <Text style={styles.body}>Sign in first so your history can be saved to your account.</Text>
          <Pressable style={styles.button} onPress={onSignIn}>
            <Text style={styles.buttonText}>Sign in</Text>
          </Pressable>
        </>
      ) : (
        <>
          <Text style={styles.body}>
            Bring in every day your watch has recorded, in one go: steps, calories, exercise, heart rate, sleep and workouts.
          </Text>
          {open || status.kind === 'idle' ? (
            <View style={styles.steps}>
              <Text style={styles.step}>1. On your iPhone, open the Health app and tap your picture (top right).</Text>
              <Text style={styles.step}>2. Tap Export All Health Data, then Export. It can take a few minutes.</Text>
              <Text style={styles.step}>
                {Platform.OS === 'web'
                  ? '3. Send export.zip to this computer (AirDrop works), then tap the button below and pick it.'
                  : '3. Tap Save to Files, then tap the button below and pick export.zip.'}
              </Text>
            </View>
          ) : null}

          {busy ? (
            <View style={{ marginTop: 14 }}>
              <Text style={styles.goalLabel}>
                {status.progress.stage === 'reading' ? 'Reading your export…' : 'Saving to your account…'} {Math.round(status.progress.fraction * 100)}%
              </Text>
              <View style={styles.track}>
                <View style={[styles.fill, { width: `${status.progress.fraction * 100}%` }]} />
              </View>
              <Text style={styles.small}>Keep {Platform.OS === 'web' ? 'this tab' : 'the app'} open. Big exports take a few minutes.</Text>
            </View>
          ) : (
            <Pressable style={styles.button} onPress={run}>
              <Text style={styles.buttonText}>{status.kind === 'done' ? 'Import a newer export' : 'Choose export.zip'}</Text>
            </Pressable>
          )}

          {status.kind === 'done' ? <Text style={[styles.body, { marginTop: 12 }]}>✅ {status.text}</Text> : null}
          {status.kind === 'error' ? <Text style={[styles.body, { marginTop: 12, color: colors.dangerText }]}>{status.text}</Text> : null}
          {status.kind !== 'idle' && !busy && !open ? (
            <Pressable onPress={() => setOpen(true)}>
              <Text style={[styles.small, styles.link]}>How to export ›</Text>
            </Pressable>
          ) : null}
          <Text style={styles.small}>The file is read on {where}. Only daily totals are saved to your account, never the file itself.</Text>
        </>
      )}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  body: { fontSize: 15, color: colors.ink, lineHeight: 21 },
  steps: { marginTop: 10, gap: 6 },
  step: { fontSize: 14, color: colors.ink, lineHeight: 20 },
  goalLabel: { fontSize: 14, fontWeight: '700', color: colors.ink, marginBottom: 6 },
  track: { height: 10, borderRadius: 5, backgroundColor: colors.line, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5, backgroundColor: colors.accent },
  small: { fontSize: 13, color: colors.muted, marginTop: 10 },
  link: { color: colors.link, fontWeight: '700' },
  button: { marginTop: 14, backgroundColor: colors.accent, borderRadius: 14, padding: 14, alignItems: 'center' },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
}));
