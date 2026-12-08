'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { ScrollTabs } from '@/components/ui/scroll-tabs';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/api/auth-context';
import { useTranslation } from '@/lib/i18n';
import { Button } from '@/components/ui/button';
import { BrandMark } from '@/components/layout/brand-mark';
import { LanguageSwitcher } from '@/components/common/language-switcher';
import { NotificationBell } from '@/components/notifications/notification-bell';
import { hardNavigate } from '@/lib/navigation';
import { useCareOfferCount, useOwnCaregiver } from '@/lib/hooks/use-caregiver-portal';

// Six tabs. Three pages have no tab: documents and ratings open from the profile
// (which stays lit on them), and notifications from the bell in the header.
const SECTIONS: { href: string; key: string; also?: string[] }[] = [
  { href: '/caregiver/dashboard', key: 'nav.home' },
  // Documents and ratings open from the profile, which stays lit on them.
  { href: '/caregiver/profile', key: 'portal.nav.profile', also: ['/caregiver/ratings', '/caregiver/documents'] },
  { href: '/caregiver/care-offers', key: 'portal.offers.nav' },
  { href: '/caregiver/shifts', key: 'portal.nav.shifts' },
  { href: '/caregiver/payments', key: 'portal.nav.payments' },
  { href: '/caregiver/work-abroad', key: 'portal.nav.workAbroad' },
];

/**
 * The signed-in caregiver's area: overview, profile, documents, shifts, payments.
 *
 * It lives in this app rather than /staff because of the token-key split: the
 * two apps are served from one origin but keep their JWT pair under different
 * localStorage keys, so a hand-off into /staff would arrive signed out.
 *
 * Guarded once, here, for every page under it. Anyone who is not a signed-in
 * caregiver is sent away before a page renders - the API checks ownership on
 * every call as well, so this is about not showing a broken page, not about
 * protecting data.
 */
export default function PortalLayout({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const { user, loading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const { data: offerCount } = useCareOfferCount();
  const waitingOffers = offerCount?.waiting ?? 0;

  useEffect(() => {
    if (loading) return;
    if (!user) router.replace('/caregiver/login');
    else if (user.role !== 'CAREGIVER') router.replace('/');
  }, [loading, user, router]);

  if (loading || !user || user.role !== 'CAREGIVER') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper">
        <p className="text-sm text-muted">{t('common.loading')}</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-paper print:bg-white">
      <header className="border-b border-border bg-white print:hidden">
        <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="min-w-0 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
            <BrandMark />
          </Link>
          <div className="flex items-center gap-3">
            <NotificationBell />
            <LanguageSwitcher />
            <PortalAccountName fallback={user.email ?? user.phone ?? ''} />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                logout();
                hardNavigate('/caregiver/login');
              }}
            >
              {t('caregiverDashboard.signOut')}
            </Button>
          </div>
        </div>
        <ScrollTabs label={t('portal.nav.label')} className="mx-auto max-w-4xl">
          {SECTIONS.map((section) => {
            const active = pathname === section.href || Boolean(pathname && section.also?.includes(pathname));
            return (
              <Link
                key={section.href}
                href={section.href}
                aria-current={active ? 'page' : undefined}
                className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                  active ? 'border-brand text-brand-dark' : 'border-transparent text-muted hover:text-ink'
                }`}
              >
                {t(section.key)}
                {section.href === '/caregiver/care-offers' && waitingOffers > 0 && (
                  <span
                    className="ml-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-xs font-semibold text-on-accent"
                    aria-hidden
                  >
                    {waitingOffers}
                  </span>
                )}
              </Link>
            );
          })}
        </ScrollTabs>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-6 print:max-w-none print:p-0">
        {children}
        {/* At the foot of every page rather than above its title, where it read as a heading. */}
        {pathname !== '/caregiver/talk' && (
          <p className="mt-10 border-t border-border pt-4 text-sm print:hidden">
            <Link href="/caregiver/talk" className="font-medium text-brand-dark hover:underline">
              {t('talk.link')}
            </Link>
          </p>
        )}
      </main>
    </div>
  );
}

/**
 * Who is signed in, by name with an initial, rather than the login email in small
 * grey type. Rendered only once the guard has passed, so the profile request is
 * never made for a visitor who is not a caregiver.
 */
function PortalAccountName({ fallback }: { fallback: string }) {
  const { data: caregiver } = useOwnCaregiver();
  const name = caregiver?.fullName || fallback;
  if (!name) return null;
  return (
    <span className="hidden items-center gap-2 lg:flex">
      <span aria-hidden className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-light text-sm font-semibold text-brand-dark">
        {name.trim().charAt(0).toUpperCase()}
      </span>
      <span className="max-w-[12rem] truncate text-sm font-medium text-ink">{name}</span>
    </span>
  );
}
