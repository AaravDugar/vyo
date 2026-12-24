import { useColorScheme } from 'react-native';

export interface ThemeColors {
  isDark: boolean;
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  border: string;
  borderSubtle: string;
  text: string;
  textSecondary: string;
  textTertiary: string;
  accent: string;
  accentPressed: string;
  accentSoft: string;
  accentText: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  tabBar: string;
  tabBarBorder: string;
  overlay: string;
}

export const lightTheme: ThemeColors = {
  isDark: false,
  background: '#F5F5FA',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceMuted: '#ECECF4',
  border: '#DCDCE8',
  borderSubtle: '#E8E8F2',
  text: '#14141F',
  textSecondary: '#5A5A72',
  textTertiary: '#8E8EA6',
  accent: '#5B5BD6',
  accentPressed: '#4949BE',
  accentSoft: 'rgba(91, 91, 214, 0.11)',
  accentText: '#FFFFFF',
  success: '#1F9D68',
  successSoft: 'rgba(31, 157, 104, 0.12)',
  warning: '#C97A10',
  warningSoft: 'rgba(201, 122, 16, 0.12)',
  danger: '#D13B4B',
  dangerSoft: 'rgba(209, 59, 75, 0.11)',
  tabBar: 'rgba(255, 255, 255, 0.88)',
  tabBarBorder: '#E4E4EE',
  overlay: 'rgba(20, 20, 31, 0.36)',
};

export const darkTheme: ThemeColors = {
  isDark: true,
  background: '#0D0D14',
  surface: '#161622',
  surfaceElevated: '#1D1D2C',
  surfaceMuted: '#222233',
  border: '#2E2E44',
  borderSubtle: '#242436',
  text: '#F4F4FA',
  textSecondary: '#A2A2BC',
  textTertiary: '#6E6E8A',
  accent: '#7C7CFF',
  accentPressed: '#6767EB',
  accentSoft: 'rgba(124, 124, 255, 0.18)',
  accentText: '#0D0D14',
  success: '#34C78A',
  successSoft: 'rgba(52, 199, 138, 0.16)',
  warning: '#F0A43B',
  warningSoft: 'rgba(240, 164, 59, 0.16)',
  danger: '#F26270',
  dangerSoft: 'rgba(242, 98, 112, 0.16)',
  tabBar: 'rgba(22, 22, 34, 0.90)',
  tabBarBorder: '#26263A',
  overlay: 'rgba(0, 0, 0, 0.62)',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radius = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 22,
  pill: 999,
} as const;

export function useTheme(): ThemeColors {
  const scheme = useColorScheme();
  return scheme === 'dark' ? darkTheme : lightTheme;
}

export const GOAL_COLORS = [
  '#5B5BD6', // Indigo
  '#0EA5A4', // Teal
  '#E06D53', // Coral
  '#7C5CFA', // Violet
  '#2E9E6B', // Emerald
  '#D98A1C', // Amber
  '#3B82F6', // Blue
  '#D44D7A', // Rose
];
