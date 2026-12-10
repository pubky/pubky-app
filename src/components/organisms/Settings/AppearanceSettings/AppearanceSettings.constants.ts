import type { TagLightPalette, ThemeOption } from '@/config/theme';

/** Display order of the light-mode tag palettes. */
export const TAG_LIGHT_PALETTE_CHOICES: readonly TagLightPalette[] = ['saturated', 'pastel'];

/** Sample chips under Tag colors in Light mode: one bright-band hue and two deep ones. */
export const TAG_LIGHT_PALETTE_PREVIEW_TAGS = [
  { name: 'pubky', count: 21 },
  { name: 'art', count: 8 },
  { name: 'music', count: 3 },
];

/** Display order of the interface themes. */
export const THEME_CHOICES: readonly ThemeOption[] = ['dark', 'light', 'system'];
