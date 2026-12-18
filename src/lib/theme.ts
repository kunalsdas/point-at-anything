import { createTheme } from '@openuidev/react-ui';

const SANS = '"Inter Tight Variable", "Inter Tight", system-ui, sans-serif';

/** OpenUI theme for an object's app: Point's type and surfaces, tinted with the object's own colour. */
export const makeTheme = (accent: string) => createTheme({
  fontBody: SANS, fontHeading: SANS, fontLabel: SANS, fontNumbers: SANS,
  interactiveAccentDefault: accent,
  interactiveAccentHover: `color-mix(in srgb, ${accent} 85%, #000)`,
  interactiveAccentPressed: `color-mix(in srgb, ${accent} 75%, #000)`,
  interactiveAccentDisabled: `color-mix(in srgb, ${accent} 35%, #fff)`,
  textAccentPrimary: '#ffffff',
  borderAccent: accent, borderAccentEmphasis: accent, borderInteractiveSelected: accent,
  textNeutralPrimary: '#15140f', textNeutralSecondary: '#5d594f', textNeutralTertiary: '#8f8a7e',
  background: '#ffffff', foreground: '#ffffff', popoverBackground: '#ffffff',
  sunkLight: '#faf8f4', sunk: '#f4f1ea', sunkDeep: '#ebe7dd',
  highlightSubtle: 'rgba(21,20,15,.03)', highlight: 'rgba(21,20,15,.05)', highlightStrong: 'rgba(21,20,15,.08)',
  borderDefault: 'rgba(21,20,15,.08)', borderInteractive: 'rgba(21,20,15,.14)', borderInteractiveEmphasis: 'rgba(21,20,15,.28)',
  radiusXs: '6px', radiusS: '10px', radiusM: '12px', radiusL: '14px', radiusXl: '16px', radius2xl: '18px', radius3xl: '20px',
} as never);
