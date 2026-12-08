import { mysqlTable, varchar, datetime, mysqlEnum } from 'drizzle-orm/mysql-core';
import { sql } from 'drizzle-orm';

export const brandingLocaleEnum = ['en', 'si', 'ta'] as const;
export const brandingFontEnum = ['atkinson', 'inter', 'source-sans'] as const;
export const brandingSurfaceToneEnum = ['warm', 'cool'] as const;

/**
 * Admin-managed white-label branding (Settings > Branding) - a single row,
 * id 'default', like the email, WhatsApp and billing settings. The defaults
 * are the Pick Care identity the product ships with (migration 0061 moved
 * untouched rows over from the earlier CareLink defaults).
 *
 * The logo file itself lives in the storage service under `logo_key`;
 * `logo_version` changes with every upload so browsers can cache the image
 * forever and still pick up a new one. The other artwork (BRAND_ASSETS: the
 * reverse logo, the symbol, the app icon) is kept the same way.
 */
export const brandingSettings = mysqlTable('branding_settings', {
  id: varchar('id', { length: 36 }).primaryKey(),
  companyName: varchar('company_name', { length: 120 }).notNull().default('Pick Care'),
  shortName: varchar('short_name', { length: 4 }).notNull().default('PC'),
  tagline: varchar('tagline', { length: 160 }),
  // Shown on "Call the office" buttons (registration first of all). Null hides them.
  officePhone: varchar('office_phone', { length: 32 }),
  primaryColor: varchar('primary_color', { length: 7 }).notNull().default('#0F5C5C'),
  // Turmeric since migration 0062 (shared DEFAULT_ACCENT_COLOR); light accents get ink text.
  accentColor: varchar('accent_color', { length: 7 }).notNull().default('#E8B03A'),
  // Shared BRAND_FONTS id: the typeface for Latin script.
  fontFamily: mysqlEnum('font_family', brandingFontEnum).notNull().default('atkinson'),
  // Shared SURFACE_TONES: the page background, neutral (warm) or tinted with the primary colour (cool).
  surfaceTone: mysqlEnum('surface_tone', brandingSurfaceToneEnum).notNull().default('warm'),

  logoKey: varchar('logo_key', { length: 255 }),
  logoMimeType: varchar('logo_mime_type', { length: 40 }),
  logoVersion: varchar('logo_version', { length: 40 }),
  logoReverseKey: varchar('logo_reverse_key', { length: 255 }),
  logoReverseMimeType: varchar('logo_reverse_mime_type', { length: 40 }),
  logoReverseVersion: varchar('logo_reverse_version', { length: 40 }),
  symbolKey: varchar('symbol_key', { length: 255 }),
  symbolMimeType: varchar('symbol_mime_type', { length: 40 }),
  symbolVersion: varchar('symbol_version', { length: 40 }),
  appIconKey: varchar('app_icon_key', { length: 255 }),
  appIconMimeType: varchar('app_icon_mime_type', { length: 40 }),
  appIconVersion: varchar('app_icon_version', { length: 40 }),

  defaultLocale: mysqlEnum('default_locale', brandingLocaleEnum).notNull().default('en'),
  // Comma-separated subset of brandingLocaleEnum, e.g. 'en,si,ta'.
  enabledLocales: varchar('enabled_locales', { length: 32 }).notNull().default('en,si,ta'),
  // Text size per language in percent, e.g. 'en:100,si:90,ta:90' (shared normalizeTextScale).
  textScale: varchar('text_scale', { length: 64 }).notNull().default('en:100,si:90,ta:90'),

  updatedBy: varchar('updated_by', { length: 36 }),
  createdAt: datetime('created_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime('updated_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
});
