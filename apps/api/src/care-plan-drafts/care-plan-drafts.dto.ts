import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  careSlotValues,
  careTypeValues,
  draftActivityOriginValues,
  draftQuestionKindValues,
  DRAFT_KEYWORD_MAX,
  DRAFT_MAX_ACTIVITIES,
  DRAFT_NOTES_MAX,
  shiftRequirementValues,
  type CareSlot,
  type CareType,
  type DraftActivityOrigin,
  type DraftQuestionKind,
  type ShiftRequirement,
} from '@care-platform/shared';
import { CareActivityDto } from '../care-plans/dto/care-plan.dto';

/** What the search (or staff on the phone) told us: what the rules match on. */
export class DraftContextDto {
  @ApiPropertyOptional({ enum: careTypeValues, nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsIn(careTypeValues, { message: 'Choose the type of care you need' })
  careType?: CareType | null;

  @ApiPropertyOptional({ enum: shiftRequirementValues, nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsIn(shiftRequirementValues, { message: 'Choose when care is needed' })
  shift?: ShiftRequirement | null;

  @ApiProperty({ type: [String], description: 'skills.id of the help asked for' })
  @IsArray()
  @ArrayMaxSize(30)
  @IsUUID('all', { each: true })
  skillIds: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @IsString({ each: true })
  @MaxLength(120, { each: true })
  skillNames?: string[];

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  conditions: string[];

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(DRAFT_NOTES_MAX, { message: 'Please keep the description under 2000 characters' })
  freeText?: string | null;
}

export class DraftQuestionsDto {
  @ApiProperty({ type: DraftContextDto })
  @IsObject()
  @ValidateNested()
  @Type(() => DraftContextDto)
  context: DraftContextDto;
}

export class DraftAnswerDto {
  @ApiProperty()
  @IsBoolean()
  include: boolean;

  @ApiPropertyOptional({ type: [String], example: ['08:00', '20:00'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(24)
  @IsString({ each: true })
  @MaxLength(5, { each: true })
  times?: string[];

  @ApiPropertyOptional({ enum: careSlotValues, nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsIn(careSlotValues, { message: 'Choose a part of the day' })
  slot?: CareSlot | null;
}

export class DraftAnswersDto {
  @ApiProperty({ description: 'By rule id', type: 'object', additionalProperties: { $ref: '#/components/schemas/DraftAnswerDto' } })
  @IsObject()
  rules: Record<string, DraftAnswerDto>;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(DRAFT_NOTES_MAX, { message: 'Please keep your notes under 2000 characters' })
  notes?: string | null;
}

export class GenerateDraftDto {
  @ApiProperty({ type: DraftContextDto })
  @IsObject()
  @ValidateNested()
  @Type(() => DraftContextDto)
  context: DraftContextDto;

  @ApiProperty({ type: DraftAnswersDto })
  @IsObject()
  @ValidateNested()
  @Type(() => DraftAnswersDto)
  answers: DraftAnswersDto;
}

export class DraftActivityDto extends CareActivityDto {
  @ApiPropertyOptional({ enum: draftActivityOriginValues })
  @IsOptional()
  @IsIn(draftActivityOriginValues)
  origin?: DraftActivityOrigin;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID('all')
  ruleId?: string | null;
}

export class UpdateDraftDto {
  @ApiProperty({ type: [DraftActivityDto] })
  @IsArray()
  @ArrayMaxSize(DRAFT_MAX_ACTIVITIES, { message: 'A draft can hold up to 40 activities' })
  @ValidateNested({ each: true })
  @Type(() => DraftActivityDto)
  activities: DraftActivityDto[];

  @ApiPropertyOptional({ nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(DRAFT_NOTES_MAX, { message: 'Please keep the notes under 2000 characters' })
  notes?: string | null;
}

/** A drafting rule, as admins edit it. */
export class CarePlanRuleDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(30)
  @IsUUID('all', { each: true })
  triggerSkillIds: string[];

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(DRAFT_KEYWORD_MAX, { each: true, message: 'Keep each keyword under 40 characters' })
  triggerKeywords: string[];

  @ApiProperty({ enum: careTypeValues, isArray: true })
  @IsArray()
  @IsIn(careTypeValues, { each: true })
  careTypes: CareType[];

  @ApiProperty({ enum: draftQuestionKindValues })
  @IsIn(draftQuestionKindValues, { message: 'Choose what to ask the client' })
  ask: DraftQuestionKind;

  @ApiProperty({ type: CareActivityDto })
  @IsObject()
  @ValidateNested()
  @Type(() => CareActivityDto)
  activity: CareActivityDto;

  @ApiProperty()
  @IsBoolean()
  active: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  sortOrder?: number;
}
