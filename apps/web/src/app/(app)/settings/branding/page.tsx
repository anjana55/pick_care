'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, RotateCcw, TriangleAlert } from 'lucide-react';
import {
  DEFAULT_ACCENT_COLOR,
  DEFAULT_BRAND_FONT,
  DEFAULT_PRIMARY_COLOR,
  DEFAULT_SURFACE_TONE,
  BRAND_FONTS,
  BRAND_FONT_INFO,
  SURFACE_TONES,
  accentTextOn,
  brandFontCssFamily,
  makeAccentAccessible,
  meetsAccentContrast,
  type BrandFont,
  type SurfaceTone,
  LOCALES,
  BRAND_ASSETS,
  MIN_BRAND_CONTRAST,
  brandingLogoUrl,
  contrastRatio,
  derivePalette,
  initialsOf,
  isHexColor,
  makeAccessible,
  normalizeTextScale,
  TEXT_SCALE_MAX,
  TEXT_SCALE_MIN,
  type Locale,
} from '@care-platform/shared';
import { useAuth } from '@/lib/api/auth-context';
import { useTranslation } from '@/lib/i18n/provider';
import { API_URL, ApiError } from '@/lib/api/client';
import { useBrandingSettings, useUpdateBrandingSettings, type BrandingSettings } from '@/lib/hooks/use-branding-settings';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, Select } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { BrandAssetSlot } from '@/components/settings/brand-asset-slot';
import { HelpHint } from '@/components/help/help-button';

type Draft = {
  companyName: string;
  shortName: string;
  tagline: string;
  officePhone: string;
  primaryColor: string;
  accentColor: string;
  fontFamily: BrandFont;
  surfaceTone: SurfaceTone;
  defaultLocale: Locale;
  enabledLocales: Locale[];
  textScale: Record<Locale, number>;
};

function toDraft(s: BrandingSettings): Draft {
  return {
    companyName: s.companyName,
    shortName: s.shortName,
    tagline: s.tagline ?? '',
    officePhone: s.officePhone ?? '',
    primaryColor: s.primaryColor,
    accentColor: s.accentColor,
    fontFamily: s.fontFamily ?? DEFAULT_BRAND_FONT,
    surfaceTone: s.surfaceTone ?? DEFAULT_SURFACE_TONE,
    defaultLocale: s.defaultLocale,
    enabledLocales: s.enabledLocales,
    textScale: normalizeTextScale(s.textScale),
  };
}

/** The sizes offered for a language's text, in percent. */
const TEXT_SIZES = Array.from({ length: (TEXT_SCALE_MAX - TEXT_SCALE_MIN) / 5 + 1 }, (_, i) => TEXT_SCALE_MIN + i * 5);
/** A line in each language, to see the size before saving. */
const TEXT_SAMPLES: Record<Locale, string> = { en: 'Sign in as a caregiver', si: 'සාත්තු සේවකයෙකු ලෙස ඇතුල් වන්න', ta: 'பராமரிப்பாளராக உள்நுழைக' };

/** Each language named in itself, as a speaker would look for it. */
const LANGUAGE_NAMES: Record<Locale, string> = { en: 'English', si: 'සිංහල', ta: 'தமிழ்' };

const errorText = (err: unknown, fallback: string) => (err instanceof ApiError && err.message ? err.message : fallback);

/**
 * Settings > Branding (admin): the white-label identity - company name, logo,
 * colour theme and the languages offered. Both apps, every email and every
 * WhatsApp notice read it, so a saved change repaints this page at once and
 * reaches everyone else on their next page load.
 *
 * Colours are checked here with the same rules the API enforces (the primary
 * colour must be readable with white text, the accent with white or ink text,
 * whichever its fills get), so an operator cannot save a theme that makes the
 * product unreadable.
 */
export default function BrandingSettingsPage() {
  const { t } = useTranslation();
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const { data: settings, isLoading } = useBrandingSettings();
  const save = useUpdateBrandingSettings();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (authLoading) return;
    if (user && user.role !== 'ADMIN') router.replace('/dashboard');
  }, [authLoading, user, router]);

  // Seeded once: a logo upload refreshes `settings` too, and must not wipe unsaved edits.
  useEffect(() => {
    if (settings && !draft) setDraft(toDraft(settings));
  }, [settings, draft]);

  if (authLoading || !user || user.role !== 'ADMIN' || isLoading || !draft || !settings) {
    return <div className="flex min-h-[40vh] items-center justify-center text-sm text-muted">{t('common.loading')}</div>;
  }

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setSaved(false);
    setDraft({ ...draft, [key]: value });
  };
  const dirty = JSON.stringify(draft) !== JSON.stringify(toDraft(settings));
  const colorsOk =
    isHexColor(draft.primaryColor) && contrastRatio(draft.primaryColor, '#FFFFFF') >= MIN_BRAND_CONTRAST && meetsAccentContrast(draft.accentColor);
  const valid = draft.companyName.trim().length > 0 && colorsOk && draft.enabledLocales.length > 0;

  const submit = () => {
    save.mutate(
      {
        ...draft,
        companyName: draft.companyName.trim(),
        shortName: draft.shortName.trim(),
        tagline: draft.tagline.trim(),
        officePhone: draft.officePhone.trim(),
      },
      {
        onSuccess: (data) => {
          setDraft(toDraft(data));
          setSaved(true);
          setTimeout(() => setSaved(false), 3000);
        },
      },
    );
  };

  const toggleLocale = (code: Locale, on: boolean) => {
    const next = LOCALES.filter((l) => (l === code ? on : draft.enabledLocales.includes(l)));
    if (!next.length) return; // at least one language stays on
    setSaved(false);
    setDraft({ ...draft, enabledLocales: next, defaultLocale: next.includes(draft.defaultLocale) ? draft.defaultLocale : next[0] });
  };

  const logoUrl = brandingLogoUrl(API_URL, settings);
  const brandColor = isHexColor(draft.primaryColor) ? draft.primaryColor : DEFAULT_PRIMARY_COLOR;
  const shortNamePreview = draft.shortName.trim() || initialsOf(draft.companyName);

  return (
    <div className="grid max-w-5xl gap-4 lg:grid-cols-[minmax(0,1fr)_320px] lg:items-start">
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5">
              {t('brandingAdmin.companyTitle')}
              <HelpHint topic="set-up-branding" />
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
            <p className="text-sm text-muted sm:col-span-2">{t('brandingAdmin.companyHint')}</p>
            <div>
              <Label htmlFor="companyName" required>
                {t('brandingAdmin.companyName')}
              </Label>
              <Input id="companyName" maxLength={120} value={draft.companyName} onChange={(e) => set('companyName', e.target.value)} />
            </div>
            <div>
              <Label htmlFor="shortName">{t('brandingAdmin.shortName')}</Label>
              <Input
                id="shortName"
                maxLength={4}
                value={draft.shortName}
                onChange={(e) => set('shortName', e.target.value.replace(/\s/g, '').toUpperCase())}
                placeholder={initialsOf(draft.companyName)}
              />
            </div>
            <p className="-mt-1 text-xs text-muted sm:col-span-2">{t('brandingAdmin.shortNameHint')}</p>
            <div className="sm:col-span-2">
              <Label htmlFor="tagline">{t('brandingAdmin.tagline')}</Label>
              <Input
                id="tagline"
                maxLength={160}
                value={draft.tagline}
                onChange={(e) => set('tagline', e.target.value)}
                placeholder={t('brandingAdmin.taglinePlaceholder')}
              />
              <p className="mt-1 text-xs text-muted">{t('brandingAdmin.taglineHint')}</p>
            </div>
            <div className="sm:col-span-2">
              <Label htmlFor="officePhone">{t('brandingAdmin.officePhone')}</Label>
              <Input
                id="officePhone"
                type="tel"
                inputMode="tel"
                maxLength={32}
                value={draft.officePhone}
                onChange={(e) => set('officePhone', e.target.value)}
                placeholder="011 234 5678"
              />
              <p className="mt-1 text-xs text-muted">{t('brandingAdmin.officePhoneHint')}</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('brandingAdmin.artworkTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted">{t('brandingAdmin.artworkHint')}</p>
            {BRAND_ASSETS.map((asset) => (
              <BrandAssetSlot
                key={asset}
                asset={asset}
                settings={settings}
                apiUrl={API_URL}
                primaryColor={brandColor}
                fallback={
                  asset === 'logoReverse' ? (
                    <span className="px-2 text-center text-sm font-semibold text-white">{draft.companyName}</span>
                  ) : (
                    <span
                      className="flex h-11 min-w-11 items-center justify-center rounded px-1 text-base font-bold text-white"
                      style={{ backgroundColor: brandColor }}
                    >
                      {shortNamePreview}
                    </span>
                  )
                }
              />
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>{t('brandingAdmin.colorsTitle')}</CardTitle>
            {(draft.primaryColor !== DEFAULT_PRIMARY_COLOR || draft.accentColor !== DEFAULT_ACCENT_COLOR) && (
              <button
                type="button"
                className="inline-flex items-center gap-1 text-xs font-medium text-muted hover:text-brand"
                onClick={() => {
                  setSaved(false);
                  setDraft({ ...draft, primaryColor: DEFAULT_PRIMARY_COLOR, accentColor: DEFAULT_ACCENT_COLOR });
                }}
              >
                <RotateCcw size={12} />
                {t('brandingAdmin.resetColors')}
              </button>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted">{t('brandingAdmin.colorsHint')}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <ColorField
                id="primaryColor"
                label={t('brandingAdmin.primaryColor')}
                hint={t('brandingAdmin.primaryHint')}
                value={draft.primaryColor}
                onChange={(v) => set('primaryColor', v)}
              />
              <ColorField
                kind="accent"
                id="accentColor"
                label={t('brandingAdmin.accentColor')}
                hint={t('brandingAdmin.accentHint')}
                value={draft.accentColor}
                onChange={(v) => set('accentColor', v)}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('brandingAdmin.typeTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            <p className="text-sm text-muted">{t('brandingAdmin.typeHint')}</p>
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-ink">{t('brandingAdmin.fontLabel')}</legend>
              <div className="grid gap-2">
                {BRAND_FONTS.map((font) => {
                  const on = draft.fontFamily === font;
                  return (
                    <label
                      key={font}
                      className={cn(
                        'flex cursor-pointer items-start gap-3 rounded border-2 px-3 py-2.5 transition-colors',
                        on ? 'border-brand bg-brand-light/40' : 'border-border bg-white hover:border-brand/50',
                      )}
                    >
                      <input type="radio" name="fontFamily" className="mt-1 h-4 w-4 accent-brand" checked={on} onChange={() => set('fontFamily', font)} />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-ink">
                          {BRAND_FONT_INFO[font].label}
                          {font === DEFAULT_BRAND_FONT && <span className="ml-2 text-xs font-normal text-muted">{t('brandingAdmin.fontDefault')}</span>}
                        </span>
                        {/* The sample is drawn in the font itself: every option is bundled with the apps. */}
                        <span className="mt-0.5 block text-lg text-ink" style={{ fontFamily: brandFontCssFamily(font) }}>
                          {t('brandingAdmin.fontSample')} CG-2026-121564 Il1 O0
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-muted">{t('brandingAdmin.fontNote')}</p>
            </fieldset>
            <fieldset>
              <legend className="mb-2 text-sm font-medium text-ink">{t('brandingAdmin.toneLabel')}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {SURFACE_TONES.map((tone) => {
                  const on = draft.surfaceTone === tone;
                  const swatch = derivePalette(isHexColor(draft.primaryColor) ? draft.primaryColor : DEFAULT_PRIMARY_COLOR, DEFAULT_ACCENT_COLOR, tone).paper;
                  return (
                    <label
                      key={tone}
                      className={cn(
                        'flex cursor-pointer items-start gap-3 rounded border-2 px-3 py-2.5 transition-colors',
                        on ? 'border-brand bg-brand-light/40' : 'border-border bg-white hover:border-brand/50',
                      )}
                    >
                      <input type="radio" name="surfaceTone" className="mt-1 h-4 w-4 accent-brand" checked={on} onChange={() => set('surfaceTone', tone)} />
                      <span aria-hidden className="mt-0.5 h-8 w-8 shrink-0 rounded border border-border" style={{ backgroundColor: swatch }} />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-ink">{t(`brandingAdmin.tone.${tone}`)}</span>
                        <span className="block text-xs text-muted">{t(`brandingAdmin.tone.${tone}Hint`)}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t('brandingAdmin.languagesTitle')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted">{t('brandingAdmin.languagesHint')}</p>
            <fieldset className="flex flex-wrap gap-2">
              <legend className="sr-only">{t('brandingAdmin.languagesOffered')}</legend>
              {LOCALES.map((code) => {
                const on = draft.enabledLocales.includes(code);
                const last = on && draft.enabledLocales.length === 1;
                return (
                  <label
                    key={code}
                    className={cn(
                      'flex cursor-pointer items-center gap-2 rounded border px-3 py-2 text-sm transition-colors',
                      on ? 'border-brand bg-brand-light/40 text-ink' : 'border-border bg-white text-muted',
                      last && 'cursor-not-allowed',
                    )}
                    title={last ? t('brandingAdmin.lastLanguage') : undefined}
                  >
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-brand"
                      checked={on}
                      disabled={last}
                      onChange={(e) => toggleLocale(code, e.target.checked)}
                    />
                    <span lang={code}>{LANGUAGE_NAMES[code]}</span>
                  </label>
                );
              })}
            </fieldset>
            <div className="max-w-xs">
              <Label htmlFor="defaultLocale">{t('brandingAdmin.defaultLanguage')}</Label>
              <Select id="defaultLocale" value={draft.defaultLocale} onChange={(e) => set('defaultLocale', e.target.value as Locale)}>
                {draft.enabledLocales.map((code) => (
                  <option key={code} value={code}>
                    {LANGUAGE_NAMES[code]}
                  </option>
                ))}
              </Select>
              <p className="mt-1 text-xs text-muted">{t('brandingAdmin.defaultLanguageHint')}</p>
            </div>
            {/* Sinhala and Tamil need more room than English at the same size. */}
            <div className="space-y-2">
              <p className="text-sm font-medium text-ink">{t('brandingAdmin.textSize')}</p>
              <p className="text-xs text-muted">{t('brandingAdmin.textSizeHint')}</p>
              <div className="grid gap-2">
                {draft.enabledLocales.map((code) => (
                  <div key={code} className="grid items-center gap-3 sm:grid-cols-[7rem_7rem_minmax(0,1fr)]">
                    <Label htmlFor={`textScale-${code}`} className="mb-0">
                      <span lang={code}>{LANGUAGE_NAMES[code]}</span>
                    </Label>
                    <Select
                      id={`textScale-${code}`}
                      value={String(draft.textScale[code])}
                      onChange={(e) => {
                        setSaved(false);
                        setDraft({ ...draft, textScale: { ...draft.textScale, [code]: Number(e.target.value) } });
                      }}
                    >
                      {TEXT_SIZES.map((pct) => (
                        <option key={pct} value={pct}>
                          {pct}%
                        </option>
                      ))}
                    </Select>
                    <span lang={code} className="truncate text-ink" style={{ fontSize: `${(16 * draft.textScale[code]) / 100}px` }}>
                      {TEXT_SAMPLES[code]}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <p className="text-xs text-muted">{t('brandingAdmin.regionalNote')}</p>
          </CardContent>
        </Card>

        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={!dirty || !valid || save.isPending} onClick={submit}>
            {save.isPending ? t('common.loading') : t('common.save')}
          </Button>
          {dirty && (
            <Button variant="ghost" onClick={() => setDraft(toDraft(settings))}>
              {t('common.cancel')}
            </Button>
          )}
          {saved && <span className="text-sm text-brand-dark">{t('brandingAdmin.saved')}</span>}
          {save.isError && (
            <p role="alert" className="text-sm text-danger">
              {errorText(save.error, t('brandingAdmin.saveError'))}
            </p>
          )}
        </div>
      </div>

      <BrandPreview draft={draft} shortName={shortNamePreview} logoUrl={logoUrl} />
    </div>
  );
}

/**
 * A colour picker, its hex value, and whether its text is readable: white text
 * for the primary colour; for the accent, white or ink, whichever its fills get.
 */
function ColorField({
  id,
  label,
  hint,
  value,
  onChange,
  kind = 'primary',
}: {
  id: string;
  label: string;
  hint: string;
  value: string;
  onChange: (v: string) => void;
  kind?: 'primary' | 'accent';
}) {
  const { t } = useTranslation();
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const valid = isHexColor(value);
  const onColour = kind === 'accent' && valid ? accentTextOn(value) : '#FFFFFF';
  const ratio = valid ? contrastRatio(value, onColour) : 0;
  const passes = ratio >= MIN_BRAND_CONTRAST;
  const okKey = kind === 'primary' ? 'brandingAdmin.contrastOk' : onColour === '#FFFFFF' ? 'brandingAdmin.accentWithWhite' : 'brandingAdmin.accentWithDark';
  const lowKey = kind === 'primary' ? 'brandingAdmin.contrastLow' : 'brandingAdmin.accentLow';
  const fix = () => onChange(kind === 'primary' ? makeAccessible(value) : makeAccentAccessible(value));

  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={label}
          value={valid ? value.toLowerCase() : '#000000'}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          className="h-10 w-12 shrink-0 cursor-pointer rounded border border-border bg-white p-1"
        />
        <Input
          id={id}
          value={text}
          maxLength={7}
          spellCheck={false}
          className="font-mono uppercase"
          onChange={(e) => {
            const raw = e.target.value.trim();
            const next = raw.startsWith('#') ? raw : `#${raw}`;
            setText(next.toUpperCase());
            if (isHexColor(next)) onChange(next.toUpperCase());
          }}
          aria-invalid={!isHexColor(text)}
        />
      </div>
      <p className="mt-1 text-xs text-muted">{hint}</p>
      {valid && (
        <div className={cn('mt-2 flex flex-wrap items-center gap-2 text-xs', passes ? 'text-brand-dark' : 'text-danger')} aria-live="polite">
          {passes ? <Check size={13} aria-hidden /> : <TriangleAlert size={13} aria-hidden />}
          <span>{t(passes ? okKey : lowKey, { ratio: ratio.toFixed(1), min: MIN_BRAND_CONTRAST })}</span>
          {!passes && (
            <button type="button" className="font-semibold underline underline-offset-2 hover:text-ink" onClick={fix}>
              {t(kind === 'primary' ? 'brandingAdmin.makeAccessible' : 'brandingAdmin.makeAccentAccessible')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * A miniature of the public site and staff app in the draft colours - drawn
 * with inline styles, so it shows the unsaved theme without repainting the
 * page around it.
 */
function BrandPreview({ draft, shortName, logoUrl }: { draft: Draft; shortName: string; logoUrl: string | null }) {
  const { t } = useTranslation();
  const p = derivePalette(
    isHexColor(draft.primaryColor) ? draft.primaryColor : DEFAULT_PRIMARY_COLOR,
    meetsAccentContrast(draft.accentColor) ? draft.accentColor : DEFAULT_ACCENT_COLOR,
    draft.surfaceTone,
  );
  const name = draft.companyName.trim() || '—';

  return (
    <aside className="lg:sticky lg:top-20" aria-label={t('brandingAdmin.previewTitle')}>
      <p className="mb-2 text-xs font-semibold text-muted">{t('brandingAdmin.previewTitle')}</p>
      <div
        className="overflow-hidden rounded-lg border shadow-sm"
        style={{ borderColor: p.border, backgroundColor: p.paper, fontFamily: `${brandFontCssFamily(draft.fontFamily)}, sans-serif` }}
      >
        <div className="flex items-center gap-2 border-b bg-white px-3 py-2.5" style={{ borderColor: p.border }}>
          {logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={logoUrl} alt="" className="h-7 w-auto max-w-[7rem] object-contain" />
          ) : (
            <span className="flex h-7 min-w-7 items-center justify-center rounded px-1 text-xs font-bold text-white" style={{ backgroundColor: p.brand }}>
              {shortName}
            </span>
          )}
          <span className="truncate text-sm font-semibold text-ink">{name}</span>
        </div>
        <div className="space-y-3 p-4">
          <div>
            <p className="text-base font-semibold leading-snug text-ink">{draft.tagline.trim() || t('brandingAdmin.previewHeadline')}</p>
            <p className="mt-1 text-xs text-muted">{t('brandingAdmin.previewBody', { brand: name })}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded px-3 py-1.5 text-xs font-semibold text-white" style={{ backgroundColor: p.brand }}>
              {t('brandingAdmin.previewPrimary')}
            </span>
            <span className="rounded border bg-white px-3 py-1.5 text-xs font-semibold" style={{ borderColor: p.border, color: p.brandDark }}>
              {t('brandingAdmin.previewSecondary')}
            </span>
          </div>
          <div className="rounded-lg border bg-white p-3" style={{ borderColor: p.border }}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-ink">{t('brandingAdmin.previewCard')}</span>
              <span className="rounded px-2 py-0.5 text-xs font-semibold" style={{ backgroundColor: p.accent, color: p.onAccent }}>
                {t('brandingAdmin.previewBadge')}
              </span>
            </div>
            <div className="mt-2 rounded px-2 py-1.5 text-xs" style={{ backgroundColor: p.brandLight, color: p.brandDark }}>
              {t('brandingAdmin.previewTint')}
            </div>
            <div className="mt-2 rounded px-2 py-1.5 text-xs font-medium" style={{ backgroundColor: p.accentLight, color: p.accentDark }}>
              {t('brandingAdmin.previewAccentTint')}
            </div>
            <p className="mt-2 text-xs font-medium underline underline-offset-2" style={{ color: p.accentDark }}>
              {t('brandingAdmin.previewLink')}
            </p>
          </div>
        </div>
      </div>
      <p className="mt-2 text-xs text-muted">{t('brandingAdmin.previewNote')}</p>
    </aside>
  );
}
