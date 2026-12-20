import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEmail, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';

/**
 * Partial update - the admin form sends back what it has. An empty string for
 * an optional text field (username, reply-to) means "clear it". Validation of
 * the *resulting* configuration (delivery switched on must be complete) lives
 * in the service, where the stored values are known.
 */
export class UpdateEmailSettingsDto {
  @ApiPropertyOptional({ description: 'Deliver email through this server. Off = emails are only written to the API log.' })
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({ example: 'email-smtp.ap-south-1.amazonaws.com' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Matches(/^$|^[A-Za-z0-9.-]+$/, { message: 'Enter a host name such as smtp.example.com, without http:// or a port' })
  host?: string;

  @ApiPropertyOptional({ example: 587 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(65535)
  port?: number;

  @ApiPropertyOptional({ description: 'true = TLS from the first byte (usually port 465); false = STARTTLS (usually 587)' })
  @IsOptional()
  @IsBoolean()
  secure?: boolean;

  @ApiPropertyOptional({ description: 'Leave blank for a relay that accepts mail without signing in' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  username?: string;

  @ApiPropertyOptional({ description: 'Write-only. Omit to keep the stored password.' })
  @IsOptional()
  @IsString()
  @MaxLength(1024)
  password?: string;
  @ApiPropertyOptional({ description: 'Remove the stored password' })
  @IsOptional()
  @IsBoolean()
  clearPassword?: boolean;

  @ApiPropertyOptional({ example: 'Pick Care' })
  @IsOptional()
  @IsString()
  @MaxLength(128)
  @Matches(/^[^<>"\r\n]*$/, { message: 'The sender name cannot contain < > " or line breaks' })
  fromName?: string;

  @ApiPropertyOptional({ example: 'no-reply@example.com' })
  @IsOptional()
  @ValidateIf((_, v) => v !== '')
  @IsEmail({}, { message: 'Enter a valid sender address' })
  @MaxLength(255)
  fromAddress?: string;

  @ApiPropertyOptional({ example: 'support@example.com' })
  @IsOptional()
  @ValidateIf((_, v) => v !== '')
  @IsEmail({}, { message: 'Enter a valid reply-to address' })
  @MaxLength(255)
  replyTo?: string;

  @ApiPropertyOptional({
    example: 'bookings@example.com, ops@example.com',
    description: 'Where new care request alerts go. Empty = every active admin and staff account with an email.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  @Matches(/^\s*$|^\s*[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+(\s*[,;\s]\s*[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+)*\s*$/, {
    message: 'Enter one or more email addresses, separated by commas',
  })
  requestAlertsTo?: string;

  // --- Inbox (incoming mail over IMAP) ---

  @ApiPropertyOptional({ description: 'Read incoming mail into the staff Email inbox' })
  @IsOptional()
  @IsBoolean()
  inboxEnabled?: boolean;

  @ApiPropertyOptional({ example: 'imap.gmail.com' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  @Matches(/^$|^[A-Za-z0-9.-]+$/, { message: 'Enter a host name such as imap.example.com, without http:// or a port' })
  imapHost?: string;

  @ApiPropertyOptional({ example: 993 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(65535)
  imapPort?: number;

  @ApiPropertyOptional({ description: 'true = TLS from the first byte (usually 993); false = STARTTLS (usually 143)' })
  @IsOptional()
  @IsBoolean()
  imapSecure?: boolean;

  @ApiPropertyOptional({ description: 'Leave blank to sign in with the SMTP username and password' })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  imapUsername?: string;

  @ApiPropertyOptional({ description: 'Write-only. Omit to keep the stored password.' })
  @IsOptional()
  @IsString()
  @MaxLength(1024)
  imapPassword?: string;

  @ApiPropertyOptional({ description: 'Remove the stored inbox password' })
  @IsOptional()
  @IsBoolean()
  clearImapPassword?: boolean;
}

export class SendTestEmailDto {
  @ApiPropertyOptional({ example: 'me@example.com' })
  @IsEmail({}, { message: 'Enter a valid email address' })
  @MaxLength(255)
  to: string;
}
