'use client';

import type { ReactNode } from 'react';
import { CalendarCheck, ClipboardCheck, HandHeart, Heart, House, Wallet, type LucideIcon } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/**
 * The split-screen shell of the public sign-in pages: a coloured panel that says
 * whose sign-in this is, beside the form.
 *
 * Each sign-in only accepts its own kind of account, so the page has to make it
 * obvious - before anyone types - which one they are on. Three signals carry it,
 * so none depends on colour alone: a role badge, a picture of that role's work,
 * and a role heading. The colours also differ in lightness, not just hue:
 *
 *   caregiver - the brand colour (dark), with the accent
 *   family    - the light accent tint
 *   staff     - a dark slate (in apps/web, see StaffLoginPanel)
 *
 * The caregiver and family colours come from Settings > Branding, so a
 * white-label customer's palette carries through. On a phone the picture is
 * dropped and the panel becomes a band above the form.
 */
export type LoginRole = 'caregiver' | 'client';

interface RoleLook {
  panel: string;
  badge: string;
  body: string;
  disc: string;
  discIcon: string;
  Icon: LucideIcon;
  cards: { Icon: LucideIcon; key: string; place: string }[];
}

const LOOK: Record<LoginRole, RoleLook> = {
  caregiver: {
    panel: 'bg-brand text-white',
    badge: 'bg-accent text-on-accent',
    body: 'text-brand-light',
    disc: 'bg-accent',
    discIcon: 'text-on-accent',
    Icon: HandHeart,
    cards: [
      { Icon: CalendarCheck, key: 'shifts', place: 'left-0 top-8' },
      { Icon: Wallet, key: 'payouts', place: 'right-0 bottom-2' },
    ],
  },
  client: {
    panel: 'bg-accent-light text-ink',
    badge: 'bg-ink text-white',
    body: 'text-muted',
    disc: 'bg-white ring-4 ring-accent',
    discIcon: 'text-accent-dark',
    Icon: House,
    cards: [
      { Icon: Heart, key: 'saved', place: 'right-0 top-6' },
      { Icon: ClipboardCheck, key: 'carePlan', place: 'left-0 bottom-2' },
    ],
  },
};

export function LoginRolePanel({ role }: { role: LoginRole }) {
  const { t } = useTranslation();
  const look = LOOK[role];
  const { Icon } = look;

  return (
    <section
      aria-labelledby={`login-role-${role}`}
      className={cn('flex flex-col px-6 py-6 sm:px-8 md:w-[44%] md:justify-center md:shrink-0 md:px-10 md:py-10', look.panel)}
    >
      <span className={cn('self-start rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider', look.badge)}>{t(`loginPanel.${role}.badge`)}</span>

      {/* Decorative: the heading and text below say the same thing in words. */}
      <div aria-hidden="true" className="relative mx-auto mt-8 hidden h-60 w-full max-w-sm md:block">
        <div className={cn('absolute left-1/2 top-1/2 flex h-48 w-48 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full', look.disc)}>
          <Icon className={cn('h-24 w-24', look.discIcon)} strokeWidth={1.25} />
        </div>
        {look.cards.map(({ Icon: CardIcon, key, place }) => (
          <div key={key} className={cn('absolute flex items-center gap-2.5 rounded-lg bg-white px-3.5 py-2.5 text-ink shadow-lg', place)}>
            <CardIcon className="h-5 w-5 text-brand" />
            <span className="text-sm font-semibold">{t(`loginPanel.${role}.${key}`)}</span>
          </div>
        ))}
      </div>

      <h2 id={`login-role-${role}`} className="mt-4 text-xl font-bold leading-tight md:mt-8 md:text-3xl">
        {t(`loginPanel.${role}.title`)}
      </h2>
      <p className={cn('mt-2 text-sm leading-relaxed', look.body)}>{t(`loginPanel.${role}.body`)}</p>
    </section>
  );
}

/** The panel and the form side by side (stacked on a phone). */
export function LoginSplit({ role, children }: { role: LoginRole; children: ReactNode }) {
  return (
    <div className="flex flex-1 items-center justify-center px-4 py-6 md:py-10">
      <div className="flex w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-border bg-white md:min-h-[36rem] md:flex-row">
        <LoginRolePanel role={role} />
        <div className="flex flex-1 items-center justify-center px-6 py-8 sm:px-8 md:px-12 md:py-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </div>
    </div>
  );
}
