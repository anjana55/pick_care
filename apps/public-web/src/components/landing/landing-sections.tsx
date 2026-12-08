'use client';

import Link from 'next/link';
import { HeartHandshake, UserRound, Plane, ShieldCheck, Languages, BadgeCheck } from 'lucide-react';
import { useTranslation } from '@/lib/i18n';

/**
 * The marketing landing page.
 *
 * This was a standalone static file (deploy/landing/index.html) served by nginx
 * at exactly "/", which meant it was a separate codebase from the apps it links
 * into: its own theme, English-only, and unable to reuse the header, footer or
 * language switcher. It is a route now, so the whole site shares one shell.
 *
 * The hero is the caregiver finder itself (map first, search floating over
 * it - see components/search/finder-page.tsx); these are the sections under it.
 *
 * Everything here is written for the people who visit: families looking for
 * care first, then caregivers and employers abroad. How the platform is built
 * (the API, staff verification tools, audit trails) is not their concern and
 * stays off this page.
 */

function SectionHeading({ title, body }: { title: string; body?: string }) {
  return (
    <div className="max-w-2xl">
      <h2 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">{title}</h2>
      {body && <p className="mt-3 max-w-xl text-muted">{body}</p>}
    </div>
  );
}

/** Three ways in, one per kind of visitor - the family path first and strongest. */
export function LandingPaths() {
  const { t } = useTranslation();

  const paths = [
    { key: 'families', href: '/register', icon: HeartHandshake, primary: true },
    { key: 'caregivers', href: '/caregiver/join', icon: UserRound, primary: false },
    { key: 'employers', href: '/international', icon: Plane, primary: false },
  ] as const;

  return (
    <section className="border-t border-border bg-white py-16">
      <div className="mx-auto max-w-5xl px-4">
        <SectionHeading title={t('landing.paths.title')} body={t('landing.paths.body')} />

        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {paths.map((p) => (
            <div key={p.key} className={`flex flex-col gap-3 rounded-lg border p-5 ${p.primary ? 'border-brand bg-brand-light/40' : 'border-border bg-white'}`}>
              <p.icon className="h-6 w-6 text-brand" aria-hidden />
              <h3 className="text-base font-semibold text-ink">{t(`landing.paths.${p.key}.title`)}</h3>
              <p className="flex-1 text-sm text-muted">{t(`landing.paths.${p.key}.body`)}</p>
              <Link
                href={p.href}
                className={
                  p.primary
                    ? 'inline-flex w-fit items-center rounded bg-brand px-4 py-2 text-sm font-semibold text-white hover:bg-brand-dark'
                    : 'w-fit text-sm font-semibold text-brand-dark underline-offset-2 hover:underline'
                }
              >
                {t(`landing.paths.${p.key}.cta`)}
              </Link>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/** What happens after a family finds someone - the real sequence, so it is numbered. */
export function LandingHowItWorks() {
  const { t } = useTranslation();

  const steps = [1, 2, 3, 4].map((n) => ({
    title: t(`landing.steps.step${n}Title`),
    body: t(`landing.steps.step${n}Body`),
  }));

  return (
    <section className="py-16">
      <div className="mx-auto max-w-5xl px-4">
        <SectionHeading title={t('landing.steps.title')} />

        <ol className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map((step, i) => (
            <li key={step.title} className="flex gap-3 sm:flex-col">
              <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-brand text-sm font-bold text-white">{i + 1}</span>
              <div>
                <h3 className="text-sm font-semibold text-ink">{step.title}</h3>
                <p className="mt-1 text-sm text-muted">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function LandingGallery() {
  const { t } = useTranslation();

  const cards = [
    { icon: BadgeCheck, title: 'landing.gallery.verifiedTitle', body: 'landing.gallery.verifiedBody' },
    { icon: Languages, title: 'landing.gallery.languageTitle', body: 'landing.gallery.languageBody' },
    { icon: ShieldCheck, title: 'landing.gallery.privacyTitle', body: 'landing.gallery.privacyBody' },
  ] as const;

  return (
    <section className="border-t border-border bg-white py-16">
      <div className="mx-auto max-w-5xl px-4">
        <SectionHeading title={t('landing.gallery.title')} body={t('landing.gallery.body')} />

        <div className="mt-10 grid gap-8 sm:grid-cols-3">
          {cards.map((card) => (
            <div key={card.title}>
              <card.icon className="h-6 w-6 text-brand" aria-hidden />
              <h3 className="mt-3 text-sm font-semibold text-ink">{t(card.title)}</h3>
              <p className="mt-1.5 text-sm text-muted">{t(card.body)}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function LandingCta() {
  const { t } = useTranslation();

  return (
    <section className="px-4 pb-16">
      <div className="mx-auto max-w-5xl rounded-lg bg-brand px-6 py-10 sm:flex sm:items-center sm:justify-between sm:gap-8 sm:px-10">
        <div>
          <h2 className="text-2xl font-bold text-white">{t('landing.cta.title')}</h2>
          <p className="mt-2 max-w-xl text-sm text-white">{t('landing.cta.body')}</p>
        </div>
        <Link
          href="/find"
          className="mt-6 inline-flex shrink-0 items-center rounded bg-white px-6 py-2.5 text-sm font-semibold text-brand-dark transition-colors hover:bg-brand-light sm:mt-0"
        >
          {t('landing.cta.button')}
        </Link>
      </div>
    </section>
  );
}
