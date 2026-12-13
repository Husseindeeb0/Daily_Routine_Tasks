import { useColorScheme } from 'react-native';

export const Palette = {
  light: {
    background: '#F6F7FB',
    card: '#FFFFFF',
    cardAlt: '#EEF0F6',
    text: '#11131A',
    textSecondary: '#5E6475',
    textMuted: '#8D93A3',
    border: '#E2E5EE',
    accent: '#4F7CFF',
    accentSoft: '#E4EBFF',
    success: '#16A34A',
    successSoft: '#DCFCE7',
    warning: '#D97706',
    danger: '#DC2626',
    dangerSoft: '#FEE2E2',
    heat: ['#E9ECF3', '#C7D7FE', '#93B4FD', '#5B8CFA', '#2F5FE0'],
  },
  dark: {
    background: '#0E1016',
    card: '#181B24',
    cardAlt: '#222634',
    text: '#F3F5FA',
    textSecondary: '#A9AFBF',
    textMuted: '#757C8E',
    border: '#2A2F3D',
    accent: '#7397FF',
    accentSoft: '#1F2A4D',
    success: '#4ADE80',
    successSoft: '#123222',
    warning: '#FBBF24',
    danger: '#F87171',
    dangerSoft: '#3A1717',
    heat: ['#222634', '#23366E', '#2E4FA8', '#4A73E8', '#86A6FF'],
  },
};

export type Theme = (typeof Palette)['light'];

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? Palette.dark : Palette.light;
}

export const TASK_COLORS = [
  '#4F7CFF', '#38BDF8', '#14B8A6', '#22C55E', '#84CC16', '#F59E0B',
  '#F97316', '#EF4444', '#EC4899', '#A855F7', '#6366F1', '#64748B',
];

export const TASK_ICONS = [
  '✅', '💧', '🏃', '🏋️', '🧘', '🚶', '🚴', '🏊', '🥗', '🍎', '💊', '😴',
  '📚', '📖', '✍️', '📝', '💻', '🧠', '🎯', '🗣️', '🎸', '🎨', '📷', '🧹',
  '🧺', '🍳', '🛏️', '🪴', '🐶', '🙏', '🕌', '☀️', '🌙', '📞', '💰', '🦷',
];

export const Radius = { sm: 8, md: 12, lg: 18, xl: 24, pill: 999 };
export const Space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
