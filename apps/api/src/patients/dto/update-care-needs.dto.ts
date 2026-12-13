import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, MaxLength, Min, ValidateIf } from 'class-validator';
import {
  caregiverGenderPreferenceEnum,
  careScheduleEnum,
  careStartEnum,
  type CaregiverGenderPreference,
  type CareSchedule,
  type CareStart,
} from '../../database/schema';

/**
 * An edit of a client's "Care needed" and "Where care is needed" details -
 * the same fields registration asks for (PatientProfileDto), with the same
 * messages, all optional so either section can be saved on its own.
 *
 * Used by both the client (PATCH /me/care-needs) and staff
 * (PATCH /patients/:id/care-needs), so the two can never accept different
 * things. A field left out is not touched; careNeeds and careAddress can be
 * cleared with null or an empty string. The schedule, start and gender
 * preference are picked from a list and cannot be cleared - registration
 * requires them.
 *
 * districtId/cityId are resolved and checked by resolveLocationRefs (a city
 * must belong to its district); a new district without a city clears the
 * old city rather than leaving one from another district behind.
 */
export class UpdateCareNeedsDto {
  @ApiPropertyOptional({ nullable: true, description: 'Short description of the care needed' })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString({ message: 'Care needs must be text' })
  @MaxLength(1000, { message: 'Keep the description of the care needed under 1000 characters' })
  careNeeds?: string | null;

  @ApiPropertyOptional({ enum: careScheduleEnum })
  @IsOptional()
  @IsIn(careScheduleEnum, { message: 'Choose when care is needed' })
  careSchedule?: CareSchedule;

  @ApiPropertyOptional({ enum: careStartEnum })
  @IsOptional()
  @IsIn(careStartEnum, { message: 'Choose when care should start' })
  careStart?: CareStart;

  @ApiPropertyOptional({ enum: caregiverGenderPreferenceEnum })
  @IsOptional()
  @IsIn(caregiverGenderPreferenceEnum, { message: 'Choose a valid caregiver gender preference' })
  preferredCaregiverGender?: CaregiverGenderPreference;

  @ApiPropertyOptional({ description: 'District where care is needed (districts.id)' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Choose the district where care is needed' })
  @Min(1, { message: 'Choose the district where care is needed' })
  districtId?: number;

  @ApiPropertyOptional({ description: 'City where care is needed (cities.id); must belong to districtId' })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Choose the city where care is needed' })
  @Min(1, { message: 'Choose the city where care is needed' })
  cityId?: number;

  @ApiPropertyOptional({ nullable: true, description: 'Street address where care is needed' })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString({ message: 'Address must be text' })
  @MaxLength(500, { message: 'Keep the address under 500 characters' })
  careAddress?: string | null;
}
