import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Matches, MaxLength, Min } from 'class-validator';
import { bookingStatusEnum, caregiverStatusEnum, clientStatusEnum } from '../../database/schema';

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
