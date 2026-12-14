import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';
import { bookingStatusEnum, caregiverStatusEnum, clientStatusEnum, invoiceStatusEnum, payoutStatusEnum } from '../../database/schema';

/** The filters an export can take - the ones the caregivers and clients lists already offer. */
export class TransferFilterDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  districtId?: number;
}

export class CaregiverExportDto extends TransferFilterDto {
  @ApiPropertyOptional({ enum: caregiverStatusEnum })
  @IsOptional()
  @IsIn(caregiverStatusEnum)
  status?: (typeof caregiverStatusEnum)[number];
}

export class ClientExportDto extends TransferFilterDto {
  @ApiPropertyOptional({ enum: clientStatusEnum })
  @IsOptional()
  @IsIn(clientStatusEnum)
  status?: (typeof clientStatusEnum)[number];
}

/** Bookings: status, search, and the dates they run on (any overlap with from..to). */
export class BookingExportDto {
  @ApiPropertyOptional({ enum: bookingStatusEnum })
  @IsOptional()
  @IsIn(bookingStatusEnum)
  status?: (typeof bookingStatusEnum)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ example: '2027-01-01' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Enter the from date' })
  from?: string;

  @ApiPropertyOptional({ example: '2027-01-31' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Enter the to date' })
  to?: string;
}

export class ImportOptionsDto {
  /** true (the default): check the file and report, change nothing. */
  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  dryRun?: boolean;
}

/** Payments: also whether clients get the "paid" receipt when an invoice is settled (default yes, as on the invoice page). */
export class PaymentImportOptionsDto extends ImportOptionsDto {
  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @Transform(({ value }) => !(value === false || value === 'false' || value === '0'))
  @IsBoolean()
  notify?: boolean;
}

/** Invoices and payments: status and search; from/to are the issue date (invoices) or the day paid (payments). */
export class BillingExportDto {
  @ApiPropertyOptional({ enum: invoiceStatusEnum })
  @IsOptional()
  @IsIn(invoiceStatusEnum)
  status?: (typeof invoiceStatusEnum)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Enter the from date' })
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Enter the to date' })
  to?: string;
}

/** Pay statements: status (APPROVED = waiting to be paid), search, and the pay period ending from..to. */
export class PayoutExportDto {
  @ApiPropertyOptional({ enum: payoutStatusEnum })
  @IsOptional()
  @IsIn(payoutStatusEnum)
  status?: (typeof payoutStatusEnum)[number];

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Enter the from date' })
  from?: string;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Enter the to date' })
  to?: string;
}
