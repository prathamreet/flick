export interface ContactSheetPalette {
  mode: 'dark' | 'light';
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceTonal: string;
  outline: string;
  ink: string;
  inkMuted: string;
  inkSubtle: string;
  accent: string;
  onAccent: string;
  toss: string;
  tossFilled: string;
  tossContainer: string;
  onToss: string;
  keep: string;
  keepFilled: string;
  keepContainer: string;
  onKeep: string;
  frameBadgeBg: string;
  frameBadgeInk: string;
  scrim: string;
}

export const DARK_PALETTE: ContactSheetPalette = {
  mode: 'dark',
  background: '#141413',
  surface: '#1C1B19',
  surfaceElevated: '#21201E',
  surfaceTonal: '#2A2825',
  outline: '#363430',
  ink: '#F7F4EC',
  inkMuted: '#B4AFA4',
  inkSubtle: '#7F7B72',
  accent: '#F7F4EC',
  onAccent: '#141413',
  toss: '#E5482E',
  tossFilled: '#C43118',
  tossContainer: '#361C18',
  onToss: '#FF8A75',
  keep: '#2E9E6B',
  keepFilled: '#1C7C50',
  keepContainer: '#183024',
  onKeep: '#66DDA3',
  frameBadgeBg: 'rgba(20, 20, 19, 0.84)',
  frameBadgeInk: '#F7F4EC',
  scrim: 'rgba(12, 12, 11, 0.72)',
};

export const LIGHT_PALETTE: ContactSheetPalette = {
  mode: 'light',
  background: '#F2EFE9',
  surface: '#FAF8F3',
  surfaceElevated: '#FFFFFF',
  surfaceTonal: '#E6E2D8',
  outline: '#D1CCC0',
  ink: '#181816',
  inkMuted: '#57544D',
  inkSubtle: '#78746B',
  accent: '#181816',
  onAccent: '#FAF8F3',
  toss: '#D1361D',
  tossFilled: '#BD2E17',
  tossContainer: '#FCE7E3',
  onToss: '#A82612',
  keep: '#1F8054',
  keepFilled: '#1A734B',
  keepContainer: '#E2F4EA',
  onKeep: '#155D3C',
  frameBadgeBg: 'rgba(24, 24, 22, 0.84)',
  frameBadgeInk: '#FAF8F3',
  scrim: 'rgba(24, 24, 22, 0.56)',
};

export type ThemePreference = 'dark' | 'light' | 'system';

export function getPalette(
  systemScheme: 'light' | 'dark' | null | undefined,
  preference: ThemePreference = 'system',
): ContactSheetPalette {
  const resolved =
    preference === 'system' ? (systemScheme === 'light' ? 'light' : 'dark') : preference;
  return resolved === 'light' ? LIGHT_PALETTE : DARK_PALETTE;
}

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
} as const;

export const RADII = {
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
} as const;

export const TOUCH_MIN = 48;
