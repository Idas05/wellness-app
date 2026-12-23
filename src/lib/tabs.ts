import type Ionicons from '@expo/vector-icons/Ionicons';

export type IconName = keyof typeof Ionicons.glyphMap;

/** Name and icons of each tab, by route name. */
export const TABS: Record<string, { label: string; icon: IconName; iconActive: IconName }> = {
  index: { label: 'Today', icon: 'home-outline', iconActive: 'home' },
  reminders: { label: 'Reminders', icon: 'notifications-outline', iconActive: 'notifications' },
  sleep: { label: 'Sleep', icon: 'moon-outline', iconActive: 'moon' },
  calories: { label: 'Cal Counter', icon: 'restaurant-outline', iconActive: 'restaurant' },
  workout: { label: 'Workout', icon: 'barbell-outline', iconActive: 'barbell' },
  'meal-prep': { label: 'Meal Prep', icon: 'nutrition-outline', iconActive: 'nutrition' },
  'fitness-track': { label: 'Fitness Track', icon: 'pulse-outline', iconActive: 'pulse' },
  looks: { label: 'Looks', icon: 'sparkles-outline', iconActive: 'sparkles' },
};

/** Each tab's own color, used for the glow at the top of the page and its headline pieces. */
export const TAB_COLORS = {
  today: '#6E7BF2',
  sleep: '#9B8CFF',
  calories: '#3B82F6',
  fitness: '#18C77A',
  workout: '#4EA1FF',
} as const;
