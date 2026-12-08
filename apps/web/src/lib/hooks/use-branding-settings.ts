'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BRAND_ASSET_PATH, type BrandAsset, type BrandFont, type Locale, type PublicBranding, type SurfaceTone } from '@care-platform/shared';
import { api } from '../api/client';
import { BRANDING_QUERY_KEY } from '../branding/provider';

/** Settings > Branding as the admin sees it: the public branding plus the logo's type. */
export interface BrandingSettings extends PublicBranding {
  logoMimeType: string | null;
  assetMimeTypes: Record<BrandAsset, string | null>;
  updatedAt: string;
}

export interface BrandingSettingsInput {
  companyName?: string;
  shortName?: string;
  tagline?: string;
  /** Empty hides the "Call the office" buttons. */
  officePhone?: string;
  primaryColor?: string;
  accentColor?: string;
  fontFamily?: BrandFont;
  surfaceTone?: SurfaceTone;
  defaultLocale?: Locale;
  enabledLocales?: Locale[];
  /** Text size per language, in percent. */
  textScale?: Partial<Record<Locale, number>>;
}

const KEY = ['branding-settings'] as const;

/** Admin-only. */
export function useBrandingSettings() {
  return useQuery({ queryKey: KEY, queryFn: () => api.get<BrandingSettings>('/settings/branding') });
}

/**
 * Every change also refreshes the app-wide branding, so the staff app repaints
 * itself - name, colours, logo, languages - the moment a save lands.
 */
function useBrandingMutation<V>(fn: (v: V) => Promise<BrandingSettings>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (data) => {
      queryClient.setQueryData(KEY, data);
      void queryClient.invalidateQueries({ queryKey: BRANDING_QUERY_KEY });
    },
  });
}

export function useUpdateBrandingSettings() {
  return useBrandingMutation((v: BrandingSettingsInput) => api.patch<BrandingSettings>('/settings/branding', v));
}

/** Upload the logo, reverse logo, symbol or app icon. */
export function useUploadBrandAsset(asset: BrandAsset) {
  return useBrandingMutation((file: File) => {
    const form = new FormData();
    form.append('file', file);
    return api.upload<BrandingSettings>(`/settings/branding/${BRAND_ASSET_PATH[asset]}`, form);
  });
}

export function useRemoveBrandAsset(asset: BrandAsset) {
  return useBrandingMutation(() => api.delete<BrandingSettings>(`/settings/branding/${BRAND_ASSET_PATH[asset]}`));
}
