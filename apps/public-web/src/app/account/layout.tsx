'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '@/lib/api/auth-context';
import { useTranslation } from '@/lib/i18n';
import { rememberReturnTo } from '@/lib/return-to';
import { SiteHeader } from '@/components/layout/site-header';
import { SiteFooter } from '@/components/layout/site-footer';
import { ScrollTabs } from '@/components/ui/scroll-tabs';

// Notifications have no tab: they open from the bell in the header.
const SECTIONS: { href: string; key: string; exact?: boolean; also?: string[] }[] = [
  // Home first: what is waiting, and a card for everything else.
  { href: '/account', key: 'nav.home', exact: true },
  { href: '/account/requests', key: 'account.nav.requests' },
  { href: '/account/bookings', key: 'account.nav.bookings' },
  { href: '/account/invoices', key: 'account.nav.invoices' },
  { href: '/account/saved', key: 'account.nav.saved' },
  // Contact preferences, Where care happens and Sign-in methods live under Settings.
  { href: '/account/settings', key: 'account.nav.settings', also: ['/account/places', '/account/sign-in'] },
];

/**
 * The signed-in client's area: a home page, then their requests, saved caregivers, bookings and invoices.
 *
 * Guarded here for every page under it. A visitor who is signed out is sent to
 * sign in and brought back; a caregiver session goes to the caregiver's own
 * area. The API scopes every call to the caller as well - this is about not
 * rendering a page that can only fail, not about protecting data.
 */
export default function AccountLayout({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (loading) return;
    if (!user) {
      if (pathname) rememberReturnTo(pathname);
      router.replace('/login');
    } else if (user.role !== 'PATIENT_GUARDIAN') {
      router.replace('/caregiver/dashboard');
    }
  }, [loading, user, router, pathname]);

  const ready = !loading && user?.role === 'PATIENT_GUARDIAN';

  return (
    <div className="flex min-h-screen flex-col bg-paper print:bg-white">
      {/* Printing an invoice prints the invoice only. */}
      <div className="print:hidden">
        <SiteHeader maxWidth="5xl" backHref="/find" backLabel={t('account.findCaregivers')} />
      </div>
      {ready ? (
        <>
          <div className="border-b border-border bg-white print:hidden">
            <ScrollTabs label={t('account.navLabel')} className="mx-auto max-w-5xl">
              {SECTIONS.map((section) => {
                const active =
                  pathname === section.href ||
                  (!section.exact && Boolean(pathname?.startsWith(`${section.href}/`))) ||
                  Boolean(section.also?.some((p) => pathname === p || pathname?.startsWith(`${p}/`)));
                return (
                  <Link
                    key={section.href}
                    href={section.href}
                    aria-current={active ? 'page' : undefined}
                    className={`-mb-px whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition-colors ${
                      active ? 'border-brand text-brand-dark' : 'border-transparent text-muted hover:text-ink'
                    }`}
                  >
                    {t(section.key)}
                  </Link>
                );
              })}
            </ScrollTabs>
          </div>
          <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 print:max-w-none print:p-0">
            {children}
            {/* At the foot of every page rather than above its title, where it read as a heading. */}
            {pathname !== '/account/talk' && (
              <p className="mt-10 border-t border-border pt-4 text-sm print:hidden">
                <Link href="/account/talk" className="font-medium text-brand-dark hover:underline">
                  {t('talk.link')}
                </Link>
              </p>
            )}
          </main>
        </>
      ) : (
        <div className="flex flex-1 items-center justify-center">
          <p className="text-sm text-muted">{t('common.loading')}</p>
        </div>
      )}
      <div className="print:hidden">
        <SiteFooter />
      </div>
    </div>
  );
}
