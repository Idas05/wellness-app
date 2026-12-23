import { useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { supabase } from '../lib/supabase';
import { colors, themed } from '../lib/theme';

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Opened from a password reset email: ask for the new password. */
  recovering?: boolean;
  onRecovered?: () => void;
};

/** Where the reset email's link opens. It has to be listed in Supabase under Authentication › URL Configuration › Redirect URLs. */
const RESET_PAGE = 'https://idas05.github.io/wellness-app/';

/** Supabase's errors in plain words. */
function friendly(message: string): string {
  if (/fetch|network|Load failed/i.test(message)) return "Couldn't reach the server. Check your internet connection and try again.";
  if (/Invalid login credentials/i.test(message)) return 'That email and password don’t match. Check them, or tap “Forgot password?”.';
  if (/already registered/i.test(message)) return 'There’s already an account with that email. Sign in instead.';
  if (/rate limit|too many/i.test(message)) return 'Too many tries. Wait a few minutes and try again.';
  return message;
}

export function AuthSheet({ visible, onClose, recovering = false, onRecovered }: Props) {
  const [mode, setMode] = useState<'signIn' | 'signUp' | 'forgot'>('signIn');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const submit = async () => {
    if (!supabase) return;
    setBusy(true);
    setMessage(null);
    try {
      if (recovering) {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) return setMessage(friendly(error.message));
        setPassword('');
        onRecovered?.();
        onClose();
        return;
      }
      if (mode === 'forgot') {
        const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: RESET_PAGE });
        if (error) return setMessage(friendly(error.message));
        setMode('signIn');
        return setMessage('Check your email for a link to set a new password. It opens the website, where you can pick one.');
      }
      const creds = { email: email.trim(), password };
      const { data, error } =
        mode === 'signIn' ? await supabase.auth.signInWithPassword(creds) : await supabase.auth.signUp(creds);
      if (error) return setMessage(friendly(error.message));
      if (!data.session) {
        setMode('signIn');
        return setMessage('Check your email and tap the confirmation link, then sign in here.');
      }
      setPassword('');
      onClose();
    } catch (e) {
      setMessage(friendly(e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  };

  const needsPassword = recovering || mode !== 'forgot';
  const canSubmit = !busy && (recovering || !!email.trim()) && (!needsPassword || password.length >= 6);
  const heading = recovering ? 'Set a new password' : mode === 'signIn' ? 'Sign in' : mode === 'signUp' ? 'Create account' : 'Reset password';
  const action = recovering ? 'Save new password' : mode === 'signIn' ? 'Sign in' : mode === 'signUp' ? 'Create account' : 'Email me a reset link';

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.sheet}>
          <Text style={styles.heading}>{heading}</Text>
          <Text style={styles.sub}>
            {recovering
              ? 'Pick a new password for your account.'
              : mode === 'forgot'
                ? "Enter your account's email and we'll send you a link to set a new password."
                : 'Sign in on your phone and the website to keep everything in sync.'}
          </Text>
          {!recovering ? (
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="Email"
              placeholderTextColor="#5B6680"
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              style={styles.input}
            />
          ) : null}
          {needsPassword ? (
            <TextInput
              value={password}
              onChangeText={setPassword}
              placeholder={recovering ? 'New password (6+ characters)' : 'Password (6+ characters)'}
              placeholderTextColor="#5B6680"
              secureTextEntry
              autoComplete={mode === 'signIn' && !recovering ? 'current-password' : 'new-password'}
              style={styles.input}
            />
          ) : null}
          {message && <Text style={styles.message}>{message}</Text>}
          <Pressable onPress={submit} disabled={!canSubmit} style={[styles.primary, !canSubmit && { opacity: 0.4 }]}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryText}>{action}</Text>}
          </Pressable>
          {!recovering && mode === 'signIn' ? (
            <Pressable
              onPress={() => {
                setMode('forgot');
                setMessage(null);
              }}
              style={styles.secondary}
            >
              <Text style={styles.secondaryText}>Forgot password?</Text>
            </Pressable>
          ) : null}
          {!recovering ? (
            <Pressable
              onPress={() => {
                setMode(mode === 'signIn' ? 'signUp' : 'signIn');
                setMessage(null);
              }}
              style={styles.secondary}
            >
              <Text style={styles.secondaryText}>{mode === 'signIn' ? 'New here? Create an account' : 'Have an account? Sign in'}</Text>
            </Pressable>
          ) : null}
          <Pressable onPress={onClose} style={styles.secondary}>
            <Text style={styles.secondaryText}>{recovering ? 'Later' : 'Not now'}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = themed(() => StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.65)', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    backgroundColor: colors.card, borderTopWidth: 1, borderColor: colors.border,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    paddingBottom: 36,
    width: '100%',
    maxWidth: 560,
  },
  heading: { fontSize: 22, fontWeight: '700', color: colors.ink },
  sub: { fontSize: 14, color: colors.muted, marginTop: 4, marginBottom: 16 },
  input: {
    backgroundColor: colors.field,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
    fontSize: 16,
    color: colors.ink,
    marginBottom: 10,
  },
  message: { color: colors.dangerText, fontSize: 14, marginBottom: 6 },
  primary: { marginTop: 8, backgroundColor: colors.accent, borderRadius: 14, padding: 16, alignItems: 'center' },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  secondary: { marginTop: 8, padding: 10, alignItems: 'center' },
  secondaryText: { fontSize: 15, color: colors.muted, fontWeight: '600' },
}));
