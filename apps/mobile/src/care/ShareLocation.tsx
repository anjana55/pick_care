import { Switch, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { ClientBooking } from '@care-platform/shared';
import { ApiError } from '@/api';
import { useTranslation } from '@/i18n';
import { useColors } from '@/theme';
import { Button } from '@/ui/controls';
import { Text, SIZE } from '@/ui/Text';
import { useShareLocation } from './bookings-api';

/**
 * "Share my location with my caregiver" on one confirmed booking - the same
 * switch as the website's. On: the caregivers on the booking see the care
 * address and the place on the map, with directions, until it ends.
 */
export function ShareLocation({ booking }: { booking: ClientBooking }) {
  const { t } = useTranslation();
  const colors = useColors();
  const router = useRouter();
  const share = useShareLocation();
  if (booking.status !== 'CONFIRMED') return null;
  const on = booking.locationShared;
  const error = share.error ? (share.error instanceof ApiError && share.error.message ? share.error.message : t('shareLocation.failed')) : null;

  return (
    <View style={[styles.box, { borderColor: colors.border }]}>
      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: SIZE.body, fontWeight: '600', color: colors.ink }}>{on ? t('shareLocation.onTitle') : t('shareLocation.offTitle')}</Text>
          <Text style={{ fontSize: SIZE.caption, color: colors.muted }}>{on ? t('shareLocation.onBody') : t('shareLocation.offBody')}</Text>
        </View>
        <Switch
          accessibilityLabel={t('shareLocation.toggle')}
          value={on}
          disabled={share.isPending}
          onValueChange={(value) => share.mutate({ bookingId: booking.id, share: value })}
          trackColor={{ true: colors.brand, false: colors.border }}
        />
      </View>
      <Button variant="link" label={t('shareLocation.places')} onPress={() => router.push('/care-places')} />
      {error ? <Text style={{ fontSize: SIZE.caption, color: colors.danger }}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { marginTop: 8, borderWidth: 1, borderRadius: 8, padding: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
