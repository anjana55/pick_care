import { Module } from '@nestjs/common';
import { EmailService } from './email.service';
import { EmailSettingsService } from './email-settings.service';
import { EmailSettingsController } from './email-settings.controller';
import { StaffAlertsService } from './staff-alerts.service';
import { InboxController } from './inbox/inbox.controller';
import { InboxService } from './inbox/inbox.service';
import { IMAP_CLIENT_FACTORY, InboxSyncService, imapFlowFactory } from './inbox/inbox-sync.service';

@Module({
  controllers: [EmailSettingsController, InboxController],
  providers: [
    EmailService,
    EmailSettingsService,
    StaffAlertsService,
    InboxService,
    InboxSyncService,
    { provide: IMAP_CLIENT_FACTORY, useValue: imapFlowFactory },
  ],
  exports: [EmailService, EmailSettingsService, StaffAlertsService],
})
export class EmailModule {}
