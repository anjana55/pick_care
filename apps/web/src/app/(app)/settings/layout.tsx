'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronRight, LayoutGrid } from 'lucide-react';
import { useAuth } from '@/lib/api/auth-context';
import { useTranslation } from '@/lib/i18n/provider';
import { cn } from '@/lib/utils';
import { sectionHrefFor, settingsGroupsFor, type SettingsGroup } from '@/lib/settings-sections';
import { Select } from '@/components/ui/input';

/**
 * The Settings area: the white-label branding, AI, how people sign in, how
 * they are reached and billed - and the reference data (skills, languages,
 * locations) and the audit log.
 *
 * /settings is an overview: every section the role can open, as buttons with
 * an icon, under their group. Inside a section the same groups run down the
 * side as icon buttons (a drop-down on narrow screens), with a way back to
 * the overview.
 *
 * Which sections a role sees comes from settingsGroupsFor(): admins see
 * everything; staff and verifiers see the reference data (and staff the care
 * plan templates). A section a role cannot open sends them back to the
 * overview (the pages keep their own guards as well - a section added later
 * should not be one forgotten check away from being visible to the wrong role).
 */
export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation();
  const { user, loading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const groups = settingsGroupsFor(user?.role);
  const sections = groups.flatMap((g) => g.sections);
  const overview = pathname === '/settings';
  const active = sectionHrefFor(pathname);
  const allowed = overview ? sections.length > 0 : sections.some((s) => s.href === active);

  useEffect(() => {
    if (loading || !user) return;
    if (!sections.length) router.replace('/dashboard');
    else if (!allowed) router.replace('/settings');
  }, [loading, user, sections.length, allowed, router]);

  if (loading || !user || !allowed) {
    return <div className="flex min-h-[40vh] items-center justify-center text-sm text-ink/50">{t('common.loading')}</div>;
  }

  const subtitle = user.role === 'ADMIN' ? t('settings.subtitle') : t('settings.subtitleStaff');

  if (overview) {
    return (
      <div>
        <h1 className="mb-1 text-2xl font-semibold text-ink">{t('settings.title')}</h1>
        <p className="mb-8 max-w-3xl text-sm text-ink/60">{subtitle}</p>
        <SettingsOverview groups={groups} />
      </div>
    );
  }

  return (
    <div>
      <h1 className="mb-1 text-2xl font-semibold text-ink">{t('settings.title')}</h1>
      <p className="mb-6 text-sm text-ink/60">{subtitle}</p>

      <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
        {/* Narrow screens: back to the overview, or straight to another section from one grouped drop-down. */}
        <div className="mb-6 flex items-center gap-2 lg:hidden">
          <Link
            href="/settings"
            aria-label={t('settings.allSettings')}
            title={t('settings.allSettings')}
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-border bg-white text-ink/70 hover:bg-paper hover:text-ink"
          >
            <LayoutGrid size={18} aria-hidden />
          </Link>
          <label htmlFor="settings-section" className="sr-only">
            {t('settings.title')}
          </label>
          <Select id="settings-section" value={active ?? ''} onChange={(e) => router.push(e.target.value)}>
            {groups.map((g) => (
              <optgroup key={g.key} label={t(g.key)}>
                {g.sections.map((s) => (
                  <option key={s.href} value={s.href}>
                    {t(s.key)}
                  </option>
                ))}
              </optgroup>
            ))}
          </Select>
        </div>

        {/* Wide screens: the sections down the side as icon buttons, in groups. */}
        <nav aria-label={t('settings.title')} className="hidden lg:block">
          <div className="sticky top-6 max-h-[calc(100vh-3rem)] space-y-2.5 overflow-y-auto pb-2 pr-1">
            <Link
              href="/settings"
              className="flex h-10 items-center gap-2.5 rounded-md border border-border bg-white px-3 text-sm font-medium text-ink/80 shadow-sm transition-colors hover:border-brand/50 hover:text-brand-dark"
            >
              <LayoutGrid size={17} aria-hidden />
              {t('settings.allSettings')}
            </Link>
            {groups.map((g) => (
              <div key={g.key} className="rounded-lg border border-border bg-white p-1.5 shadow-sm">
                <p className="mb-1 flex items-center gap-1.5 px-2 pt-0.5 text-[11px] font-semibold uppercase tracking-wide text-ink/45">
                  <g.icon size={13} aria-hidden />
                  {t(g.key)}
                </p>
                <ul className="space-y-0.5">
                  {g.sections.map((s) => {
                    const current = s.href === active;
                    return (
                      <li key={s.href}>
                        <Link
                          href={s.href}
                          aria-current={current ? 'page' : undefined}
                          className={cn(
                            'flex h-8 items-center gap-2.5 rounded-md px-2 text-sm transition-colors',
                            current ? 'bg-brand font-medium text-white shadow-sm' : 'text-ink/75 hover:bg-brand-light hover:text-brand-dark',
                          )}
                        >
                          <s.icon size={17} aria-hidden className={current ? 'text-white' : 'text-ink/50'} />
                          <span className="truncate">{t(s.key)}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </nav>

        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}

/** Every section the role can open, as large buttons under their group. */
function SettingsOverview({ groups }: { groups: SettingsGroup[] }) {
  const { t } = useTranslation();
  return (
    <div className="space-y-8">
      {groups.map((g) => (
        <section key={g.key} aria-labelledby={`settings-group-${g.key}`}>
          <h2 id={`settings-group-${g.key}`} className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-ink/55">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-paper text-ink/60">
              <g.icon size={15} aria-hidden />
            </span>
            {t(g.key)}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {g.sections.map((s) => (
              <li key={s.href}>
                <Link
                  href={s.href}
                  className="group flex h-full items-center gap-3 rounded-lg border border-border bg-white p-4 shadow-sm transition hover:-translate-y-px hover:border-brand/60 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-brand-light text-brand-dark transition-colors group-hover:bg-brand group-hover:text-white">
                    <s.icon size={22} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium text-ink">{t(s.key)}</span>
                    <span className="mt-0.5 block text-sm leading-snug text-ink/60">{t(s.desc)}</span>
                  </span>
                  <ChevronRight size={18} aria-hidden className="shrink-0 text-ink/30 transition-colors group-hover:text-brand-dark" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
