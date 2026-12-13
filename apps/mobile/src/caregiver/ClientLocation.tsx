import { Linking, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { directionsUrl, type SharedClientLocation } from '@care-platform/shared';
import { useTranslation } from '@/i18n';
import { useColors } from '@/theme';
import { Button } from '@/ui/controls';
import { Text, SIZE } from '@/ui/Text';

/** The care address the client shared, and Directions (opens the phone's map app). */
export function ClientLocation({ location }: { location: SharedClientLocation }) {
  const { t } = useTranslation();
  const colors = useColors();
  const url = directionsUrl(location);
  return (
    <View style={styles.row}>
      <Ionicons name="location-outline" size={16} color={colors.brand} style={{ marginTop: 2 }} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: SIZE.body, color: colors.ink }}>{location.address ?? location.label ?? t('portal.shifts.clientLocation.pinOnly')}</Text>
        {url ? (
          <Button variant="link" label={t('portal.shifts.clientLocation.directions')} onPress={() => Linking.openURL(url).catch(() => undefined)} />
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 4 },
});
