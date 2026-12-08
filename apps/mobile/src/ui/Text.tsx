import { StyleSheet, Text as RNText, type TextProps } from 'react-native';
import { useTranslation } from '@/i18n';
import { useTextScale } from '@/branding/BrandingProvider';
import { fontFamilyFor } from './fonts';

/** React Native's size for text that sets none. */
const DEFAULT_FONT_SIZE = 14;

/** A style's sizes multiplied for the language (Settings > Branding > text size). */
export function scaleTextStyle(flat: { fontSize?: number; lineHeight?: number }, scale: number) {
  if (scale === 1) return null;
  return {
    fontSize: Math.round((flat.fontSize ?? DEFAULT_FONT_SIZE) * scale * 10) / 10,
    ...(flat.lineHeight ? { lineHeight: Math.round(flat.lineHeight * scale * 10) / 10 } : {}),
  };
}

/**
 * The app's type scale. Use these steps instead of a new fontSize: the app had
 * fifteen different sizes set inline, so a size change meant hunting through
 * every screen. Shared building blocks (controls, PageHeader) use them now;
 * screens move over as they are next edited.
 */
export const TYPE = {
  caption: { fontSize: 13, lineHeight: 18 },
  body: { fontSize: 15, lineHeight: 22 },
  bodyLarge: { fontSize: 17, lineHeight: 24 },
  label: { fontSize: 16, lineHeight: 22 },
  button: { fontSize: 18, lineHeight: 24 },
  title: { fontSize: 22, lineHeight: 28 },
  display: { fontSize: 28, lineHeight: 36 },
} as const;

const BOLD = new Set(['bold', '600', '700', '800', '900']);

/**
 * Text in the reader's language and its font. Use this instead of React
 * Native's Text, so Sinhala and Tamil always get the bundled Noto fonts at the
 * right weight, at the size set for that language (Sinhala and Tamil
 * letters need more room than English). `lang` overrides the reading
 * language - for a language's own name in the language picker.
 */
export function Text({ style, lang, ...props }: TextProps & { lang?: 'en' | 'si' | 'ta' }) {
  const { locale } = useTranslation();
  const flat = StyleSheet.flatten(style) ?? {};
  const bold = BOLD.has(String(flat.fontWeight ?? ''));
  const fontFamily = fontFamilyFor(lang ?? locale, bold);
  const scaled = scaleTextStyle(flat, useTextScale(lang ?? locale));
  // With a per-weight font file the weight is in the family: drop fontWeight so
  // Android doesn't synthesise a second, smudged bold on top of it.
  return <RNText {...props} style={[style, fontFamily ? { fontFamily, fontWeight: 'normal' } : null, scaled]} />;
}
