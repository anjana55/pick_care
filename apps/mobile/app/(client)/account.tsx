import { ScrollView, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/auth/AuthProvider';
import { useTranslation } from '@/i18n';
import { useColors } from '@/theme';
import { Button, Screen } from '@/ui/controls';
import { LanguagePicker } from '@/ui/LanguagePicker';
import { AppLockSetting } from '@/auth/AppLock';
import { useWaitingCounts } from '@/notifications/tab-counts';
import { Text, TYPE, SIZE } from '@/ui/Text';
import { Avatar, Card, Divider, IconBadge, MenuRow } from '@/ui/visual';
import { locationTestAvailable } from '@/location/test-mode';
import { HelpMenuRow } from '@/help/HelpLinks';

/**
 * A client's account. Signed out: sign in or sign up (searching doesn't need
 * it; contacting and saving caregivers will). Signed in: who they are, their
 * saved caregivers and invoices, the app's language, and signing out.
 */
export default function Account() {
  const { t } = useTranslation();
  const waiting = useWaitingCounts();
  const said = (count: number) => t('clientHome.waiting', { count });
  const replies = waiting.unread('REQUEST');
  const toPay = waiting.todos('PAY_INVOICE');
  const colors = useColors();
  const router = useRouter();
  const { user, signOut } = useAuth();

  return (
    <Screen title={t('nav.myAccount')}>
      <ScrollView contentContainerStyle={styles.body}>
        {user ? (
          <Card style={styles.profile}>
            <Avatar name={user.email ?? user.phone} size={64} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[styles.lead, { color: colors.ink }]}>{t('home.welcome')}</Text>
              {user.phone || user.email ? <Text style={{ color: colors.muted, fontSize: SIZE.body }}>{user.phone ?? user.email}</Text> : null}
            </View>
          </Card>
        ) : (
          <Card style={{ alignItems: 'stretch', gap: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <IconBadge name="person-circle-outline" size={52} />
              <Text style={{ flex: 1, color: colors.muted, fontSize: SIZE.body, lineHeight: 22 }}>{t('account.signedOutHint')}</Text>
            </View>
            <Button label={t('signIn.client')} onPress={() => router.push({ pathname: '/sign-in', params: { role: 'client' } })} />
            <Text style={{ color: colors.muted, fontSize: SIZE.body }}>{t('signup.newHere')}</Text>
            <Button variant="secondary" label={t('signup.createAccount')} onPress={() => router.push({ pathname: '/register', params: { role: 'client' } })} />
          </Card>
        )}

        {user ? (
          <Card style={styles.menu}>
            <MenuRow
              icon="chatbubbles-outline"
              label={t('account.nav.requests')}
              count={replies}
              countLabel={said(replies)}
              onPress={() => router.navigate('/requests')}
            />
            <Divider />
            <MenuRow icon="heart-outline" tone="accent" label={t('account.nav.saved')} onPress={() => router.navigate('/saved')} />
            <Divider />
            <MenuRow
              icon="receipt-outline"
              label={t('account.nav.invoices')}
              count={toPay}
              countLabel={said(toPay)}
              onPress={() => router.navigate('/invoices')}
            />
            <Divider />
            <MenuRow icon="location-outline" label={t('places.title')} onPress={() => router.push('/care-places')} />
            <Divider />
            <MenuRow icon="notifications-outline" label={t('commsPrefs.title')} onPress={() => router.push('/communication-preferences')} />
            <Divider />
            <MenuRow icon="call-outline" label={t('talk.title')} onPress={() => router.push('/talk')} />
            <Divider />
            <HelpMenuRow />
          </Card>
        ) : null}

        <View style={styles.section}>
          <Text style={[styles.label, { color: colors.ink }]}>{t('common.language')}</Text>
          <LanguagePicker />
        </View>
        {user ? <AppLockSetting /> : null}

        {user ? (
          <Button
            variant="secondary"
            label={t('nav.signOut')}
            onPress={async () => {
              await signOut();
              router.replace('/');
            }}
          />
        ) : null}
        {/* Internal builds only (src/location/test-mode.ts): never in the store app. */}
        {locationTestAvailable() ? (
          <View style={{ gap: 4, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 12 }}>
            {/* Marked as a developer tool so a tester never mistakes it for a feature. English only. */}
            <Text style={{ ...TYPE.caption, color: colors.muted }}>Developer tools (internal builds only)</Text>
            <Button variant="link" label="Location test" onPress={() => router.push('/location-test')} />
          </View>
        ) : null}
        {user ? <Button variant="link" label={t('deleteAccount.title')} onPress={() => router.push('/delete-account')} /> : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { paddingTop: 24, paddingBottom: 32, gap: 22 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  menu: { padding: 6, gap: 0 },
  section: { gap: 12 },
  lead: { fontSize: SIZE.title, fontWeight: '600' },
  label: { fontSize: SIZE.body, fontWeight: '600' },
});
