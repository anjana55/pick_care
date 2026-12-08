'use client';

import { useTranslation, type Locale } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/**
 * Each language in its own name and script. The old "EN / සිං / த" strip used
 * fragments that were hard to recognise, and the fragments rendered as boxes on
 * machines without a Sinhala or Tamil font.
 */
export const LANGUAGE_NAMES: Record<Locale, string> = { en: 'English', si: 'සිංහල', ta: 'தமிழ்' };

/**
 * Shows only the languages offered in Settings > Branding, and nothing when there
 * is just one. A row of buttons from `sm` up; a compact select on a phone, where
 * the header also holds the logo and Sign in.
 */
export function LanguageSwitcher() {
  const { t, locale, setLocale, availableLocales } = useTranslation();
  if (availableLocales.length < 2) return null;

  return (
    <>
      <div className="hidden items-center gap-1 rounded-lg border border-border bg-white p-1 sm:flex" role="group" aria-label={t('common.language')}>
        {availableLocales.map((code) => (
          <button
            key={code}
            type="button"
            lang={code}
            onClick={() => setLocale(code)}
            aria-pressed={locale === code}
            className={cn(
              'whitespace-nowrap rounded-DEFAULT px-2.5 py-1 text-sm font-medium transition-colors',
              locale === code ? 'bg-brand text-white' : 'text-muted hover:bg-brand-light hover:text-ink',
            )}
          >
            {LANGUAGE_NAMES[code]}
          </button>
        ))}
      </div>
      <select
        aria-label={t('common.language')}
        value={locale}
        onChange={(e) => setLocale(e.target.value as Locale)}
        className="h-10 rounded-lg border border-border bg-white px-2 text-sm font-medium text-ink sm:hidden"
      >
        {availableLocales.map((code) => (
          <option key={code} value={code} lang={code}>
            {LANGUAGE_NAMES[code]}
          </option>
        ))}
      </select>
    </>
  );
}
