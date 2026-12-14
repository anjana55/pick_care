import { Module } from '@nestjs/common';
import { WhatsappModule } from '../whatsapp/whatsapp.module';
import { AuditModule } from '../audit/audit.module';
import { BookingsModule } from '../bookings/bookings.module';
import { BillingModule } from '../billing/billing.module';
import { BillingTransferService } from './billing-transfer.service';
import { PayoutTransferService } from './payout-transfer.service';
import { BookingTransferService } from './booking-transfer.service';
import { DataTransferController } from './data-transfer.controller';
import { CaregiverTransferService } from './caregiver-transfer.service';
import { ClientTransferService } from './client-transfer.service';

@Module({
  imports: [WhatsappModule, AuditModule, BookingsModule, BillingModule],
  providers: [CaregiverTransferService, ClientTransferService, BookingTransferService, BillingTransferService, PayoutTransferService],
  controllers: [DataTransferController],
})
export class DataTransferModule {}
