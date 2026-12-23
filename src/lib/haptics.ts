import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/** Small taps you feel on iPhone when something is saved. Does nothing on the website. */
const on = Platform.OS !== 'web';

export const tap = () => {
  if (on) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
};
export const select = () => {
  if (on) Haptics.selectionAsync().catch(() => {});
};
export const success = () => {
  if (on) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
};
