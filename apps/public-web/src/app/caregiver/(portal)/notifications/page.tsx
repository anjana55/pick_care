'use client';

import { NotificationsPage } from '@/components/notifications/notifications-page';

/** A caregiver's notifications and To do list. */
export default function CaregiverNotifications() {
  return <NotificationsPage settingsHref="/caregiver/profile#contact" />;
}
