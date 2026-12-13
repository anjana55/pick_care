'use client';

import Link from 'next/link';
import { ChevronRight, KeyRound, MapPin } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { CommunicationPreferencesSection } from '@/components/notifications/communication-preferences';
import { MyCareNeedsSection } from '@/components/care/my-care-needs';

/**
 * A client's settings in one place: the care they need and where, how we contact them, then the two pages that
 * used to be tabs of their own (where care happens, sign-in methods). Seven tabs
 * did not fit the strip, and these are set once and rarely revisited.
 */
export default function AccountSettingsPage() {
  const { t } = useTranslation();
  const links = [
    { href: '/account/places', icon: MapPin, title: t('account.nav.places'), body: t('account.settings.placesBody') },
    { href: '/account/sign-in', icon: KeyRound, title: t('account.nav.signIn'), body: t('account.settings.signInBody') },
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold text-ink">{t('account.nav.settings')}</h1>
      <MyCareNeedsSection />
      <CommunicationPreferencesSection />
      <ul className="divide-y divide-border rounded-lg border border-border bg-white">
        {links.map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="flex items-center gap-3 px-5 py-4 hover:bg-paper">
              <l.icon className="h-5 w-5 shrink-0 text-brand" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block text-base font-medium text-ink">{l.title}</span>
                <span className="block text-sm text-muted">{l.body}</span>
              </span>
              <ChevronRight className="h-4 w-4 text-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
