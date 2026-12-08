import { useMemo } from 'react';
import { NEUTRALS, brandingPalette } from '@care-platform/shared';
import { useBranding } from '@/branding/BrandingProvider';

/**
 * Colours. The brand and accent come from the deployment's branding (the API
 * only accepts colours that keep white text readable on them - WCAG AA); the
 * neutrals are shared with the website and the staff app (NEUTRALS in
 * packages/shared), so the three read as one product.
 */
const neutrals = {
  brandText: '#FFFFFF',
  ink: NEUTRALS.ink,
  muted: NEUTRALS.muted,
  /** Deep navy: the chosen day and the panel under a calendar - strong against any brand colour. Main buttons use the brand, as on the web. */
  deep: '#12304A',
  danger: NEUTRALS.danger,
  border: NEUTRALS.border,
  surface: NEUTRALS.surface,
  background: NEUTRALS.paper,
} as const;

export type Colors = Omit<typeof neutrals, 'background' | 'border'> & {
  brand: string;
  /** The accent as a fill (badges, highlights). Put `onAccent` text on it. */
  accent: string;
  /** Text and icons on an accent fill: white or ink, whichever reads. */
  onAccent: string;
  /** Words and icons in the accent colour: a shade readable on white and the background. */
  accentText: string;
  /** The page background, from Settings > Branding's background tone. */
  background: string;
  border: string;
};

export function useColors(): Colors {
  const { branding } = useBranding();
  return useMemo(() => {
    const p = brandingPalette(branding);
    return { ...neutrals, brand: p.brand, accent: p.accent, onAccent: p.onAccent, accentText: p.accentDark, background: p.paper };
  }, [branding]);
}
