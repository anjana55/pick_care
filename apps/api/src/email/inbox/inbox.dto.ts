import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';
import { INBOX_BODY_MAX, INBOX_FOLDERS, INBOX_SUBJECT_MAX, type InboxFolder } from '@care-platform/shared';

export class ListInboxQueryDto {
  @ApiPropertyOptional({ enum: INBOX_FOLDERS })
  @IsOptional()
  @IsIn(INBOX_FOLDERS)
  folder?: InboxFolder;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^\d{1,5}$/)
  page?: string;
}

export class UpdateInboxMessageDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  isRead?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  archived?: boolean;
}

/** Sent as multipart form fields (with up to five `files`), so every field is a string. */
export class SendInboxMessageDto {
  @ApiPropertyOptional({ example: 'someone@example.com, other@example.com' })
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  to: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  cc?: string;

  @ApiPropertyOptional()
  @IsString()
  @MinLength(1, { message: 'Add a subject' })
  @MaxLength(INBOX_SUBJECT_MAX)
  @Matches(/^[^\r\n]*$/, { message: 'The subject cannot contain line breaks' })
  subject: string;

  @ApiPropertyOptional()
  @IsString()
  @MinLength(1, { message: 'Write a message' })
  @MaxLength(INBOX_BODY_MAX)
  body: string;

  @ApiPropertyOptional({ description: 'The message this answers' })
  @IsOptional()
  @IsUUID()
  replyToId?: string;
}
