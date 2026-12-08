'use client';

import Link from 'next/link';
import { useTranslation } from '@/lib/i18n';

/**
 * The footer carries the search-result disclaimer plus the destinations each
 * kind of visitor needs, grouped by who they are, so no page in the app is a
 * dead end. Developer links (the API docs) stay off it: visitors are families,
 * caregivers and employers.
 */
export function SiteFooter() {
  const { t } = useTranslation();

  const groups = [
    {
      title: t('footer.families'),
      links: [
        { href: '/find', label: t('footer.finder') },
        { href: '/register', label: t('nav.signUp') },
        { href: '/login', label: t('nav.signIn') },
      ],
    },
    {
      title: t('footer.caregivers'),
      links: [
        { href: '/caregiver/join', label: t('footer.joinCaregiver') },
        { href: '/caregiver/login', label: t('footer.caregiverSignIn') },
        { href: '/work-abroad', label: t('footer.workAbroad') },
      ],
    },
    {
      title: t('footer.employers'),
      links: [
        { href: '/international', label: t('nav.hireAbroad') },
        { href: '/employer/login', label: t('footer.employerSignIn') },
      ],
    },
    {
      title: t('footer.help'),
      links: [{ href: '/delete-account', label: t('footer.deleteAccount') }],
    },
  ];

  return (
    <footer className="border-t border-border bg-white print:hidden">
      <div className="mx-auto max-w-5xl px-4 py-10">
        <nav className="grid grid-cols-2 gap-8 sm:grid-cols-4" aria-label={t('footer.navLabel')}>
          {groups.map((g) => (
            <div key={g.title}>
              <h2 className="text-sm font-semibold text-ink">{g.title}</h2>
              <ul className="mt-3 space-y-2 text-sm">
                {g.links.map((l) => (
                  <li key={l.href}>
                    <Link href={l.href} className="text-muted transition-colors hover:text-brand-dark">
                      {l.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <p className="mt-8 max-w-2xl border-t border-border pt-6 text-xs text-muted">{t('footer.disclaimer')}</p>
      </div>
    </footer>
  );
}
