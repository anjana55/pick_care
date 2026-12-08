import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/atkinson-hyperlegible-next';
import '@fontsource-variable/inter';
import '@fontsource-variable/source-sans-3';
import '@fontsource-variable/noto-sans-sinhala';
import '@fontsource-variable/noto-sans-tamil';
import './globals.css';
import { brandingAssetUrl, brandingLogoUrl, defaultFaviconDataUrl, brandingCss, brandingPalette } from '@care-platform/shared';
import { QueryProvider } from '@/lib/query-provider';
import { AuthProvider } from '@/lib/api/auth-context';
import { DeviceShortlistSync } from '@/components/care/device-shortlist-sync';
import { BrandingProvider } from '@/lib/branding/provider';
import { getBranding } from '@/lib/branding/server';
import { AdsProvider } from '@/components/ads/adsense';
import { getAdsConfig } from '@/lib/ads/server';
import { GoogleAnalytics } from '@/components/analytics/google-analytics';
import { getAnalyticsConfig } from '@/lib/analytics/server';

// Same as the client's API_URL: the browser loads the logo, so it must be the public address.
const PUBLIC_API_URL = process.env.NEXT_PUBLIC_API_URL ?? '/api';

export async function generateMetadata(): Promise<Metadata> {
  const b = await getBranding();
  // The browser tab: the square symbol when there is one, else the logo, else the shipped mark in the brand colour.
  const icon = brandingAssetUrl(PUBLIC_API_URL, b, 'symbol', { png: 64 }) ?? brandingLogoUrl(PUBLIC_API_URL, b) ?? defaultFaviconDataUrl(b.primaryColor);
  return {
    // The landing page ("/") and /find both declare their own titles; this is the
    // fallback for any page that does not.
    title: {
      default: `${b.companyName} — ${b.tagline ?? 'Find trusted caregivers'}`,
      template: `%s · ${b.companyName}`,
    },
    description: `${b.companyName} connects families with verified caregivers and gives care teams one place to manage them.`,
    icons: { icon },
  };
}

export async function generateViewport(): Promise<Viewport> {
  const b = await getBranding();
  return {
    width: 'device-width',
    initialScale: 1,
    // Matches the `paper` token, so the browser chrome blends into the page
    // instead of drawing a hard white band above a pale background.
    themeColor: brandingPalette(b).paper,
  };
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const [branding, ads, analytics] = await Promise.all([getBranding(), getAdsConfig(), getAnalyticsConfig()]);
  return (
    <html lang={branding.defaultLocale}>
      <head>
        {/* The white-label palette and typeface (Settings > Branding), in place before the first paint. */}
        <style id="brand-theme" dangerouslySetInnerHTML={{ __html: brandingCss(branding) }} />
      </head>
      <body className="min-h-screen bg-paper text-ink antialiased">
        {/* Google Analytics (Settings > Analytics) - public signed-out pages only, no query strings. */}
        <GoogleAnalytics config={analytics} />
        <QueryProvider>
          <BrandingProvider initial={branding}>
            <AuthProvider>
              <DeviceShortlistSync />
              {/* Google AdSense (Settings > Ads) - public marketing and search pages only. */}
              <AdsProvider config={ads}>{children}</AdsProvider>
            </AuthProvider>
          </BrandingProvider>
        </QueryProvider>
      </body>
    </html>
  );
}
