'use client';

import { useState } from 'react';
import Link from 'next/link';
import { MapPin } from 'lucide-react';
import type { ClientBooking } from '@care-platform/shared';
import { useTranslation } from '@/lib/i18n';
import { ApiError } from '@/lib/api/client';
import { useShareLocation } from '@/lib/hooks/use-client-care';

/**
 * "Share my location with my caregiver" on one confirmed booking: the booked
 * caregiver (and anyone covering a shift) then sees the care address and the
 * place on the map, with a Directions link, until the booking ends. Off by
 * default - without it caregivers see the area only. The client can stop
 * sharing at any time.
 */
export function ShareLocation({ booking }: { booking: ClientBooking }) {
  const { t } = useTranslation();
  const share = useShareLocation();
  const [error, setError] = useState<string | null>(null);
  if (booking.status !== 'CONFIRMED') return null;
  const on = booking.locationShared;

  function toggle() {
    setError(null);
    share.mutate(
      { bookingId: booking.id, share: !on },
      { onError: (err) => setError(err instanceof ApiError && err.message ? err.message : t('shareLocation.failed')) },
    );
  }

  return (
    <div className="mt-3 rounded border border-border bg-paper px-3 py-2.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2">
          <MapPin className={`mt-0.5 h-4 w-4 shrink-0 ${on ? 'text-brand' : 'text-muted'}`} aria-hidden />
          <div className="min-w-0">
            <p className="text-sm font-medium text-ink">{on ? t('shareLocation.onTitle') : t('shareLocation.offTitle')}</p>
            <p className="text-xs text-muted">
              {on ? t('shareLocation.onBody') : t('shareLocation.offBody')}{' '}
              <Link href="/account/places" className="font-medium text-brand hover:underline">
                {t('shareLocation.places')}
              </Link>
            </p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={t('shareLocation.toggle')}
          disabled={share.isPending}
          onClick={toggle}
          className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-60 ${on ? 'bg-brand' : 'bg-border'}`}
        >
          <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : 'translate-x-0.5'}`} />
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
