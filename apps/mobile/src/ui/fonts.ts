// One import per weight: the packages' index pulls in all nine weights of each
// typeface (~4 MB) when the app uses two.
import { NotoSansSinhala_400Regular } from '@expo-google-fonts/noto-sans-sinhala/400Regular';
import { NotoSansSinhala_700Bold } from '@expo-google-fonts/noto-sans-sinhala/700Bold';
import { NotoSansTamil_400Regular } from '@expo-google-fonts/noto-sans-tamil/400Regular';
import { NotoSansTamil_700Bold } from '@expo-google-fonts/noto-sans-tamil/700Bold';
import { AtkinsonHyperlegibleNext_400Regular } from '@expo-google-fonts/atkinson-hyperlegible-next/400Regular';
import { AtkinsonHyperlegibleNext_700Bold } from '@expo-google-fonts/atkinson-hyperlegible-next/700Bold';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { SourceSans3_400Regular } from '@expo-google-fonts/source-sans-3/400Regular';
import { SourceSans3_700Bold } from '@expo-google-fonts/source-sans-3/700Bold';
import { DEFAULT_BRAND_FONT, type BrandFont } from '@care-platform/shared';
import type { Locale } from '@care-platform/shared/i18n';

/**
 * Sinhala and Tamil in the same typeface on every phone. Phones do ship system
 * fonts for both, but they vary by maker and Android version - some render
 * conjuncts badly or not at all - so the app bundles Noto, as the website does.
 * English uses the typeface chosen in Settings > Branding (shared BRAND_FONTS),
 * also bundled: every choice ships in the app, two weights each, so a change
 * of typeface needs no new build.
 */
export const FONT_ASSETS = {
  AtkinsonHyperlegibleNext_400Regular,
  AtkinsonHyperlegibleNext_700Bold,
  Inter_400Regular,
  Inter_700Bold,
  SourceSans3_400Regular,
  SourceSans3_700Bold,
  NotoSansSinhala_400Regular,
  NotoSansSinhala_700Bold,
  NotoSansTamil_400Regular,
  NotoSansTamil_700Bold,
};

/** The Latin typefaces, by Settings > Branding id. */
const LATIN: Record<BrandFont, { regular: string; bold: string }> = {
  atkinson: { regular: 'AtkinsonHyperlegibleNext_400Regular', bold: 'AtkinsonHyperlegibleNext_700Bold' },
  inter: { regular: 'Inter_400Regular', bold: 'Inter_700Bold' },
  'source-sans': { regular: 'SourceSans3_400Regular', bold: 'SourceSans3_700Bold' },
};

/**
 * The deployment's Latin typeface. Set by BrandingProvider as the branding
 * loads, so the calls below that have no branding at hand (tab labels, text
 * inputs) still follow it; Text reads the branding itself and passes it in.
 */
let brandFont: BrandFont = DEFAULT_BRAND_FONT;
export function setBrandFont(font: BrandFont) {
  brandFont = LATIN[font] ? font : DEFAULT_BRAND_FONT;
}

const FAMILIES: Record<Exclude<Locale, 'en'>, { regular: string; bold: string }> = {
  si: { regular: 'NotoSansSinhala_400Regular', bold: 'NotoSansSinhala_700Bold' },
  ta: { regular: 'NotoSansTamil_400Regular', bold: 'NotoSansTamil_700Bold' },
};

/**
 * The font family for this locale and weight. A custom font has one family per
 * weight, so a bold heading needs the bold file rather than fontWeight alone.
 */
export function fontFamilyFor(locale: Locale, bold: boolean, font: BrandFont = brandFont): string | undefined {
  const family = locale === 'en' ? (LATIN[font] ?? LATIN[DEFAULT_BRAND_FONT]) : FAMILIES[locale];
  return bold ? family.bold : family.regular;
}
