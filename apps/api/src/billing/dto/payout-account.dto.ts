import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** A caregiver's own bank account (PUT /caregivers/:id/payout-account). */
export class PayoutAccountDto {
  @ApiProperty({ example: 'Bank of Ceylon' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the bank' })
  @MaxLength(120)
  bankName: string;

  @ApiPropertyOptional({ example: 'Nugegoda' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(120)
  branch?: string | null;

  @ApiProperty({ description: 'The name on the account, as the bank has it' })
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'Enter the name on the account' })
  @MaxLength(200)
  accountName: string;

  @ApiProperty({ example: '0012 3456 7890' })
  @Transform(trim)
  @Matches(/^[0-9][0-9 -]{3,38}[0-9]$/, { message: 'Enter the account number (digits; spaces and dashes are fine)' })
  accountNumber: string;
}
