import { LOCALES, DEFAULT_LOCALE, type Locale } from './locale';

/**
 * White-label branding: the name, logo, colours and languages an operator
 * configures in Settings > Branding. One definition shared by the API (which
 * validates and stores it) and both frontends (which paint themselves with it),
 * so "what counts as a readable colour" cannot differ between the form that
 * accepts it and the page that renders it.
 */

export const DEFAULT_COMPANY_NAME = 'Pick Care';
export const DEFAULT_SHORT_NAME = 'PC';
export const DEFAULT_PRIMARY_COLOR = '#0F5C5C';
/**
 * Turmeric. The accent is used as a fill (badges, highlights, the verified
 * strip) with whichever text reads best on it - white or ink - and, for words
 * in the accent colour, a darker shade of it (`accentDark`). So it may be light.
 */
export const DEFAULT_ACCENT_COLOR = '#E8B03A';
/** The accent Pick Care shipped with before turmeric; deployments still on it are moved over by migration 0062. */
export const PREVIOUS_DEFAULT_ACCENT_COLOR = '#BA5942';

/** WCAG AA for normal text. Primary buttons put white text on the primary colour; the accent needs it with white or ink. */
export const MIN_BRAND_CONTRAST = 4.5;

/** The dark text used on light accent fills - the shared NEUTRALS ink. */
export const ON_LIGHT_TEXT = '#374046';

/**
 * The typefaces a deployment can choose for Latin script (English). Each is
 * bundled with the website, the staff app and the mobile app, so none is
 * fetched from a font service. Sinhala and Tamil always use Noto Sans Sinhala
 * and Noto Sans Tamil, which are drawn to sit beside any of these.
 */
export const BRAND_FONTS = ['atkinson', 'inter', 'source-sans'] as const;
export type BrandFont = (typeof BRAND_FONTS)[number];
export const DEFAULT_BRAND_FONT: BrandFont = 'atkinson';
/** Display name and CSS family (the @fontsource-variable family) of each typeface. */
export const BRAND_FONT_INFO: Record<BrandFont, { label: string; cssFamily: string }> = {
  atkinson: { label: 'Atkinson Hyperlegible Next', cssFamily: 'Atkinson Hyperlegible Next Variable' },
  inter: { label: 'Inter', cssFamily: 'Inter Variable' },
  'source-sans': { label: 'Source Sans 3', cssFamily: 'Source Sans 3 Variable' },
};

/**
 * The page background behind cards: `cool` is a whisper of the primary colour
 * (what Pick Care used before December 2026), `warm` a neutral near-white that
 * suits a light accent.
 */
export const SURFACE_TONES = ['warm', 'cool'] as const;
export type SurfaceTone = (typeof SURFACE_TONES)[number];
export const DEFAULT_SURFACE_TONE: SurfaceTone = 'warm';

export const LOGO_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'] as const;
export const LOGO_MAX_BYTES = 1024 * 1024;

/**
 * The brand's artwork, each uploaded in Settings > Branding. All optional:
 * whatever is missing falls back (see each), down to the company name.
 *
 * - `logo`: the horizontal logo in full colour, for light backgrounds - the
 *   website header, emails, invoices, the app's sign-in screen.
 * - `logoReverse`: the same logo in white or light colours, for the brand
 *   colour and dark backgrounds - the app's welcome band. Falls back to the
 *   symbol on a white tile with the company name.
 * - `symbol`: the mark alone, square - small places (the app's headers, the
 *   browser tab) and the app's splash screen. Falls back to the logo.
 * - `appIcon`: the phone's home-screen icon, square and full-bleed (no
 *   rounded corners or transparency: the phone adds its own mask). Used when
 *   the app is built. Falls back to the symbol on white.
 */
export const BRAND_ASSETS = ['logo', 'logoReverse', 'symbol', 'appIcon'] as const;
export type BrandAsset = (typeof BRAND_ASSETS)[number];

/** Each asset's address segment: /branding/<path>, /settings/branding/<path>. */
export const BRAND_ASSET_PATH: Record<BrandAsset, string> = {
  logo: 'logo',
  logoReverse: 'logo-reverse',
  symbol: 'symbol',
  appIcon: 'app-icon',
};

export const brandAssetFromPath = (path: string): BrandAsset | null =>
  (Object.keys(BRAND_ASSET_PATH) as BrandAsset[]).find((a) => BRAND_ASSET_PATH[a] === path) ?? null;

/** Assets that must be square (within a few percent). */
export const SQUARE_BRAND_ASSETS: readonly BrandAsset[] = ['symbol', 'appIcon'];
/** The stores want a 1024 px icon: a smaller picture would be blurry. */
export const APP_ICON_MIN_PX = 1024;

/** PNG sizes the API renders on request (?size=), for the app - which can't draw SVG - and the stores. */
export const BRAND_PNG_SIZES = [32, 48, 64, 96, 128, 192, 256, 384, 512, 1024] as const;

/** What every visitor - signed in or not - is told about the brand. GET /branding. */
export interface PublicBranding {
  companyName: string;
  /** 1-4 characters shown in the badge when there is no logo. */
  shortName: string;
  tagline: string | null;
  /**
   * The office's phone number, shown wherever someone may rather talk to a
   * person - "Call the office to register" first of all. Null hides those
   * buttons.
   */
  officePhone: string | null;
  primaryColor: string;
  /** Any colour readable with white or with ink text; see accentTextOn. */
  accentColor: string;
  /** The typeface for Latin script. */
  fontFamily: BrandFont;
  /** The page background: tinted with the primary colour, or a neutral near-white. */
  surfaceTone: SurfaceTone;
  /** Changes whenever the logo does; null when there is no logo. Append as ?v= to bust caches. Same as assets.logo. */
  logoVersion: string | null;
  /** Each asset's version, null when it isn't uploaded. */
  assets: Record<BrandAsset, string | null>;
  defaultLocale: Locale;
  /** Always contains defaultLocale; in LOCALES order. */
  enabledLocales: Locale[];
  /**
   * Text size per language, in percent of the normal size (TEXT_SCALE_MIN to
   * TEXT_SCALE_MAX). Sinhala and Tamil letters are taller and wider than
   * English at the same size, so a label that fits in English can overflow its
   * button; a smaller size for those languages keeps screens tidy. Set in
   * Settings > Branding next to the languages; used by the app and the website.
   */
  textScale: Record<Locale, number>;
}

export const TEXT_SCALE_MIN = 80;
export const TEXT_SCALE_MAX = 110;
/** Sinhala and Tamil start a little smaller: their script needs more room. */
export const DEFAULT_TEXT_SCALE: Record<Locale, number> = { en: 100, si: 90, ta: 90 };

/** One language's size, made safe: a whole percent within the allowed range, or the default. */
export function clampTextScale(value: unknown, locale: Locale): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  if (!Number.isFinite(n)) return DEFAULT_TEXT_SCALE[locale];
  return Math.min(TEXT_SCALE_MAX, Math.max(TEXT_SCALE_MIN, Math.round(n)));
}

/** Every language's size from whatever was stored or sent (missing ones take their default). */
export function normalizeTextScale(raw: unknown): Record<Locale, number> {
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return Object.fromEntries(LOCALES.map((l) => [l, clampTextScale(r[l], l)])) as Record<Locale, number>;
}

/** The multiplier for text in a language, e.g. 0.9. */
export function textScaleFor(branding: Pick<PublicBranding, 'textScale'> | null | undefined, locale: Locale): number {
  return (branding?.textScale?.[locale] ?? DEFAULT_TEXT_SCALE[locale] ?? 100) / 100;
}

export const DEFAULT_BRANDING: PublicBranding = {
  companyName: DEFAULT_COMPANY_NAME,
  shortName: DEFAULT_SHORT_NAME,
  tagline: null,
  officePhone: null,
  primaryColor: DEFAULT_PRIMARY_COLOR,
  accentColor: DEFAULT_ACCENT_COLOR,
  fontFamily: DEFAULT_BRAND_FONT,
  surfaceTone: DEFAULT_SURFACE_TONE,
  logoVersion: null,
  assets: { logo: null, logoReverse: null, symbol: null, appIcon: null },
  defaultLocale: DEFAULT_LOCALE,
  enabledLocales: [...LOCALES],
  textScale: { ...DEFAULT_TEXT_SCALE },
};

/** The logo's address under an API base such as '/api'. */
export function brandingLogoUrl(apiBase: string, branding: Pick<PublicBranding, 'logoVersion'>): string | null {
  if (!branding.logoVersion) return null;
  return `${apiBase.replace(/\/+$/, '')}/branding/logo?v=${encodeURIComponent(branding.logoVersion)}`;
}

/**
 * An asset's address under an API base such as '/api', or null when it isn't
 * uploaded. `png` asks for a PNG that size on its longer side (one of
 * BRAND_PNG_SIZES): the mobile app can't draw SVG.
 */
export function brandingAssetUrl(
  apiBase: string,
  branding: Pick<PublicBranding, 'assets'>,
  asset: BrandAsset,
  opts: { png?: (typeof BRAND_PNG_SIZES)[number] } = {},
): string | null {
  const version = branding.assets?.[asset];
  if (!version) return null;
  const png = opts.png ? `&size=${opts.png}` : '';
  return `${apiBase.replace(/\/+$/, '')}/branding/${BRAND_ASSET_PATH[asset]}?v=${encodeURIComponent(version)}${png}`;
}

/**
 * "Golden Years Care" -> "GY", "Pick Care" -> "PC", "Nurse" -> "NU". Used when
 * an operator leaves the short name blank.
 */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length > 1)
    return words
      .slice(0, 2)
      .map((w) => [...w][0])
      .join('')
      .toUpperCase();
  const word = words[0] ?? '';
  const capitals = [...word].filter((c) => c !== c.toLowerCase());
  const letters = capitals.length >= 2 ? capitals.slice(0, 2) : [...word].slice(0, 2);
  return letters.join('').toUpperCase() || DEFAULT_SHORT_NAME;
}

/** Narrows a stored or submitted language set: known locales only, in LOCALES order, default always included. */
export function normalizeLocales(enabled: readonly string[] | null | undefined, defaultLocale: Locale): Locale[] {
  const set = new Set<string>(enabled ?? LOCALES);
  set.add(defaultLocale);
  return LOCALES.filter((l) => set.has(l));
}

// --- colour -------------------------------------------------------------------

type Rgb = [number, number, number];

const HEX = /^#[0-9a-fA-F]{6}$/;

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX.test(value);
}

function toRgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b]
    .map((c) =>
      Math.round(Math.min(255, Math.max(0, c)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase()}`;
}

/** Blends `hex` toward `toward` - weight 0 keeps `hex`, 1 gives `toward`. */
function mix(hex: string, toward: string, weight: number): string {
  const a = toRgb(hex);
  const b = toRgb(toward);
  return toHex([0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * weight) as Rgb);
}

function luminance(hex: string): number {
  const [r, g, b] = toRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio, 1-21. */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export function meetsBrandContrast(hex: string): boolean {
  return isHexColor(hex) && contrastRatio(hex, '#FFFFFF') >= MIN_BRAND_CONTRAST;
}

/** White or ink, whichever reads better on `hex` - the text colour for an accent fill. */
export function accentTextOn(hex: string): string {
  if (!isHexColor(hex)) return '#FFFFFF';
  return contrastRatio(hex, '#FFFFFF') >= contrastRatio(hex, ON_LIGHT_TEXT) ? '#FFFFFF' : ON_LIGHT_TEXT;
}

/**
 * An accent is usable when white or ink text is readable on it. That allows a
 * dark accent (white text, as terracotta was) and a light one (ink text, as
 * turmeric is), and refuses only mid-tones neither reads on.
 */
export function meetsAccentContrast(hex: string): boolean {
  return isHexColor(hex) && contrastRatio(hex, accentTextOn(hex)) >= MIN_BRAND_CONTRAST;
}

/**
 * The nearest darker shade of `hex` that is readable with white text: the
 * same hue, mixed toward black in small steps until it passes. Returns the
 * colour unchanged when it already does.
 */
export function makeAccessible(hex: string): string {
  if (!isHexColor(hex)) return DEFAULT_PRIMARY_COLOR;
  let out = hex.toUpperCase();
  for (let w = 0.02; !meetsBrandContrast(out) && w <= 1; w += 0.02) out = mix(hex, '#000000', w);
  return out;
}

/**
 * An accent that fails, moved to the nearer usable shade: lighter when it is
 * light enough for ink text to get there, else darker for white text.
 */
export function makeAccentAccessible(hex: string): string {
  if (!isHexColor(hex)) return DEFAULT_ACCENT_COLOR;
  if (meetsAccentContrast(hex)) return hex.toUpperCase();
  let lighter = hex.toUpperCase();
  for (let w = 0.02; contrastRatio(lighter, ON_LIGHT_TEXT) < MIN_BRAND_CONTRAST && w <= 1; w += 0.02) lighter = mix(hex, '#FFFFFF', w);
  const darker = makeAccessible(hex);
  const dist = (a: string, b: string) => toRgb(a).reduce((sum, c, i) => sum + Math.abs(c - toRgb(b)[i]), 0);
  return dist(hex, lighter) <= dist(hex, darker) ? lighter : darker;
}

/** A shade of `hex` readable as text (4.5:1) on both white and `paper`: mixed toward black until it is. */
function readableTextShade(hex: string, paper: string): string {
  let out = hex.toUpperCase();
  for (let w = 0.04; (contrastRatio(out, '#FFFFFF') < MIN_BRAND_CONTRAST || contrastRatio(out, paper) < MIN_BRAND_CONTRAST) && w <= 1; w += 0.04) {
    out = mix(hex, '#000000', w);
  }
  return out;
}

export interface BrandPalette {
  brand: string;
  brandDark: string;
  brandLight: string;
  /** The accent as a fill. */
  accent: string;
  /** Text on an accent fill: white or ink. */
  onAccent: string;
  /** Words in the accent colour: a shade readable on white, paper and accentLight. Also the hover of accent links. */
  accentDark: string;
  /** A pale tint behind accent content. */
  accentLight: string;
  /** Page background: a whisper of the brand colour (cool) or a neutral near-white (warm). */
  paper: string;
  /** Hairlines. */
  border: string;
}

/** Every shade the UI uses, derived from the colours and the background tone an operator picks. */
export function derivePalette(primary: string, accent: string, tone: SurfaceTone = 'cool'): BrandPalette {
  const p = isHexColor(primary) ? primary.toUpperCase() : DEFAULT_PRIMARY_COLOR;
  const a = isHexColor(accent) ? accent.toUpperCase() : DEFAULT_ACCENT_COLOR;
  const warm = tone === 'warm';
  const paper = warm ? '#F7F8F5' : mix(p, '#FFFFFF', 0.945);
  const accentLight = mix(a, '#FFFFFF', 0.82);
  return {
    brand: p,
    brandDark: mix(p, '#000000', 0.17),
    brandLight: mix(p, '#FFFFFF', 0.83),
    paper,
    border: warm ? mix(p, '#F2F2EE', 0.88) : mix(p, '#FFFFFF', 0.78),
    accent: a,
    onAccent: accentTextOn(a),
    // Readable on paper and on the pale tint too, since badges put it there.
    accentDark: readableTextShade(a, contrastRatio(accentLight, '#000000') < contrastRatio(paper, '#000000') ? accentLight : paper),
    accentLight,
  };
}

const CSS_VAR: Record<keyof BrandPalette, string> = {
  brand: '--color-brand',
  brandDark: '--color-brand-dark',
  brandLight: '--color-brand-light',
  accent: '--color-accent',
  onAccent: '--color-on-accent',
  accentDark: '--color-accent-dark',
  accentLight: '--color-accent-light',
  paper: '--color-paper',
  border: '--color-border',
};

/**
 * The palette as CSS custom properties holding bare "R G B" channels, the form
 * the tailwind configs read through `rgb(var(--x) / <alpha-value>)` so opacity
 * modifiers such as `border-brand/30` keep working.
 */
export function paletteCssVars(palette: BrandPalette): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of Object.keys(CSS_VAR) as (keyof BrandPalette)[]) out[CSS_VAR[key]] = toRgb(palette[key]).join(' ');
  return out;
}

/** `:root { --color-brand: 15 92 92; ... }` for a server-rendered <style>. */
export function paletteCss(palette: BrandPalette): string {
  const body = Object.entries(paletteCssVars(palette))
    .map(([k, v]) => `${k}:${v}`)
    .join(';');
  return `:root{${body}}`;
}

/** The chosen typeface's CSS family, quoted, for `--font-brand`. */
export function brandFontCssFamily(font: BrandFont | string | null | undefined): string {
  const info = BRAND_FONT_INFO[(BRAND_FONTS as readonly string[]).includes(font as string) ? (font as BrandFont) : DEFAULT_BRAND_FONT];
  return `'${info.cssFamily}'`;
}

/** The palette for a whole branding record. */
export function brandingPalette(b: Pick<PublicBranding, 'primaryColor' | 'accentColor' | 'surfaceTone'>): BrandPalette {
  return derivePalette(b.primaryColor, b.accentColor, b.surfaceTone);
}

/** Every CSS variable a branding record sets: the palette plus `--font-brand`. */
export function brandingCssVars(b: Pick<PublicBranding, 'primaryColor' | 'accentColor' | 'surfaceTone' | 'fontFamily'>): Record<string, string> {
  return { ...paletteCssVars(brandingPalette(b)), '--font-brand': brandFontCssFamily(b.fontFamily) };
}

/** `:root { ... }` for the server-rendered <style id="brand-theme">. */
export function brandingCss(b: Pick<PublicBranding, 'primaryColor' | 'accentColor' | 'surfaceTone' | 'fontFamily'>): string {
  const body = Object.entries(brandingCssVars(b))
    .map(([k, v]) => `${k}:${v}`)
    .join(';');
  return `:root{${body}}`;
}

/**
 * Anything claimed to be branding -> a usable PublicBranding. The frontends
 * read it from the network on every page load; a missing or malformed field
 * falls back to the default rather than painting an unreadable page.
 */
export function normalizeBranding(raw: unknown): PublicBranding {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof PublicBranding, unknown>>;
  const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);
  const companyName = str(r.companyName, 120) ?? DEFAULT_COMPANY_NAME;
  const defaultLocale = LOCALES.includes(r.defaultLocale as Locale) ? (r.defaultLocale as Locale) : DEFAULT_LOCALE;
  const version = (v: unknown) => (typeof v === 'string' && /^[0-9a-zA-Z_-]{1,40}$/.test(v) ? v : null);
  // An API from before the other assets sends only logoVersion.
  const assets = (r.assets && typeof r.assets === 'object' ? r.assets : {}) as Partial<Record<BrandAsset, unknown>>;
  return {
    companyName,
    shortName: str(r.shortName, 4) ?? initialsOf(companyName),
    tagline: str(r.tagline, 160),
    officePhone: str(r.officePhone, 32),
    primaryColor: meetsBrandContrast(r.primaryColor as string) ? (r.primaryColor as string).toUpperCase() : DEFAULT_PRIMARY_COLOR,
    accentColor: meetsAccentContrast(r.accentColor as string) ? (r.accentColor as string).toUpperCase() : DEFAULT_ACCENT_COLOR,
    fontFamily: (BRAND_FONTS as readonly string[]).includes(r.fontFamily as string) ? (r.fontFamily as BrandFont) : DEFAULT_BRAND_FONT,
    surfaceTone: (SURFACE_TONES as readonly string[]).includes(r.surfaceTone as string) ? (r.surfaceTone as SurfaceTone) : DEFAULT_SURFACE_TONE,
    logoVersion: version(assets.logo) ?? version(r.logoVersion),
    assets: {
      logo: version(assets.logo) ?? version(r.logoVersion),
      logoReverse: version(assets.logoReverse),
      symbol: version(assets.symbol),
      appIcon: version(assets.appIcon),
    },
    defaultLocale,
    enabledLocales: normalizeLocales(Array.isArray(r.enabledLocales) ? (r.enabledLocales as string[]) : null, defaultLocale),
    textScale: normalizeTextScale(r.textScale),
  };
}

/** The shipped heart mark, in the brand colour, as a favicon for deployments without a logo. */
export function defaultFaviconDataUrl(primaryColor: string): string {
  const fill = isHexColor(primaryColor) ? primaryColor : DEFAULT_PRIMARY_COLOR;
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="${fill}"/>` +
    '<path fill="#FFFFFF" d="M16 25.2c-.4 0-.8-.15-1.1-.44-2.2-2.1-7.2-6.6-8.6-9.4-1.2-2.4-.2-5.5 2.3-6.7 2-1 4.5-.6 6.1.9l1.3 1.4 1.3-1.4c1.6-1.5 4.1-1.9 6.1-.9 2.5 1.2 3.5 4.3 2.3 6.7-1.4 2.8-6.4 7.3-8.6 9.4-.3.29-.7.44-1.1.44z"/></svg>';
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
