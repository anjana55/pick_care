'use client';

import type { ReactNode } from 'react';
import { BriefcaseBusiness, CalendarCheck, ClipboardList, ReceiptText, ShieldCheck, Users } from 'lucide-react';
import { useTranslation } from '@/lib/i18n/provider';

/**
 * The staff sign-in's split screen: a dark "console" panel beside the form.
 *
 * The public site's caregiver (brand colour) and family (light accent) sign-ins
 * use the same split layout (apps/public-web components/auth/login-split.tsx),
 * so all three look like one product, yet each is recognisable before anyone
 * types: a role badge, a picture of that role's work and a role heading, in a
 * colour that differs from the others in lightness as well as hue. The staff
 * colour is a fixed neutral slate (tailwind `console`), not a Settings >
 * Branding colour, so it stays distinct from any white-label palette.
 */
export function StaffLoginPanel() {
  const { t } = useTranslation();
  const tiles = [
    { Icon: CalendarCheck, label: t('loginPanel.bookings') },
    { Icon: Users, label: t('loginPanel.caregivers') },
    { Icon: ReceiptText, label: t('loginPanel.invoices') },
  ];

  return (
    <section
      aria-labelledby="login-role-staff"
      className="flex flex-col bg-console md:justify-center bg-[linear-gradient(theme(colors.console.line)_1px,transparent_1px),linear-gradient(90deg,theme(colors.console.line)_1px,transparent_1px)] bg-[length:32px_32px] px-6 py-6 text-white sm:px-8 md:w-[44%] md:shrink-0 md:px-10 md:py-10"
    >
      <span className="inline-flex items-center gap-1.5 self-start rounded-full border-2 border-white px-3 py-1 text-xs font-bold uppercase tracking-wider">
        <BriefcaseBusiness className="h-3.5 w-3.5" aria-hidden="true" />
        {t('loginPanel.badge')}
      </span>

      {/* Decorative: a sketch of the console, no real figures. The heading says it in words. */}
      <div aria-hidden="true" className="mt-8 hidden rounded-lg bg-white p-4 text-ink shadow-2xl md:block">
        <div className="grid grid-cols-3 gap-2">
          {tiles.map(({ Icon, label }) => (
            <div key={label} className="rounded bg-paper p-2.5">
              <Icon className="h-5 w-5 text-console" />
              <div className="mt-1.5 truncate text-xs font-medium text-muted">{label}</div>
            </div>
          ))}
        </div>
        <div className="mt-3 flex h-16 items-end gap-1.5 px-1">
          {[40, 65, 50, 85, 70, 95, 60].map((h, i) => (
            <div key={i} className={i === 3 || i === 5 ? 'flex-1 rounded-sm bg-console' : 'flex-1 rounded-sm bg-border'} style={{ height: `${h}%` }} />
          ))}
        </div>
        <div className="mt-3 flex items-center gap-2">
          <ClipboardList className="h-4 w-4 text-muted" />
          <div className="h-2.5 w-3/4 rounded-full bg-paper" />
        </div>
        <div className="mt-2 flex items-center gap-2">
          <ClipboardList className="h-4 w-4 text-muted" />
          <div className="h-2.5 w-1/2 rounded-full bg-paper" />
        </div>
      </div>

      <h2 id="login-role-staff" className="mt-4 text-xl font-bold leading-tight md:mt-8 md:text-3xl">
        {t('loginPanel.title')}
      </h2>
      <p className="mt-2 text-sm leading-relaxed text-console-muted">{t('loginPanel.body')}</p>
      <p className="mt-4 flex items-center gap-2 text-xs text-console-muted">
        <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
        {t('loginPanel.internal')}
      </p>
    </section>
  );
}

/** The console panel and the form side by side (stacked on a phone). */
export function StaffLoginSplit({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-1 items-center justify-center px-4 py-6 md:py-10">
      <div className="flex w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-border bg-white md:min-h-[34rem] md:flex-row">
        <StaffLoginPanel />
        <div className="flex flex-1 items-center justify-center px-6 py-8 sm:px-8 md:px-12 md:py-10">
          <div className="w-full max-w-sm">{children}</div>
        </div>
      </div>
    </div>
  );
}
