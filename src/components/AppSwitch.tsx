import { Switch, type SwitchProps } from 'react-native';
import { colors } from '../lib/theme';

/**
 * An on/off switch in the app's accent color. On the website a plain Switch draws a teal knob when it's on,
 * because react-native-web reads `activeThumbColor` (not `thumbColor`) for that, so this sets both.
 */
export function AppSwitch(props: SwitchProps) {
  const webOnly = { activeThumbColor: '#fff' } as object;
  return <Switch trackColor={{ true: colors.accent, false: colors.border }} thumbColor="#fff" {...webOnly} {...props} />;
}
