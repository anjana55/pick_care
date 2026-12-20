import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  ServiceUnavailableException,
  StreamableFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Response } from 'express';
import { INBOX_ATTACHMENTS_MAX, INBOX_ATTACHMENTS_MAX_BYTES } from '@care-platform/shared';
import { Roles } from '../../common/decorators/roles.decorator';
import { Audit } from '../../common/decorators/audit.decorator';
import { CurrentUser, type AuthenticatedUser } from '../../common/decorators/current-user.decorator';
import { InboxService, type UploadedAttachment } from './inbox.service';
import { InboxSyncService } from './inbox-sync.service';
import { ListInboxQueryDto, SendInboxMessageDto, UpdateInboxMessageDto } from './inbox.dto';

/** The staff Email inbox: the registered address's mail, in the office. */
@ApiTags('inbox')
@ApiBearerAuth()
@Roles('ADMIN', 'STAFF')
@Controller('inbox')
export class InboxController {
  constructor(
    private readonly inbox: InboxService,
    private readonly sync: InboxSyncService,
  ) {}

  @Get('summary')
  summary() {
    return this.inbox.summary();
  }

  @Get('messages')
  list(@Query() query: ListInboxQueryDto) {
    return this.inbox.list(query.folder ?? 'INBOX', query.q, Number(query.page ?? 1));
  }

  @Get('messages/:id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.inbox.get(id);
  }

  @Patch('messages/:id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateInboxMessageDto) {
    return this.inbox.update(id, dto);
  }

  @Delete('messages/:id')
  @HttpCode(204)
  @Audit({ action: 'DELETE_INBOX_MESSAGE', entityType: 'EmailMessage' })
  async remove(@Param('id', ParseUUIDPipe) id: string) {
    await this.inbox.remove(id);
  }

  /** Always a download: a received file is never opened on the API's own address. */
  @Get('messages/:id/attachments/:attachmentId')
  async attachment(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const file = await this.inbox.attachment(id, attachmentId);
    const ascii = file.filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
    res.set({
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox",
      'Cache-Control': 'private, no-store',
    });
    return new StreamableFile(file.buffer);
  }

  @Post('send')
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @Audit({ action: 'SEND_INBOX_MESSAGE', entityType: 'EmailMessage' })
  @UseInterceptors(FilesInterceptor('files', INBOX_ATTACHMENTS_MAX, { limits: { fileSize: INBOX_ATTACHMENTS_MAX_BYTES } }))
  send(@Body() dto: SendInboxMessageDto, @UploadedFiles() files: UploadedAttachment[] | undefined, @CurrentUser() user: AuthenticatedUser) {
    return this.inbox.send(dto, files ?? [], user.userId);
  }

  /** "Check for mail": a check now, rather than at the next two-minute mark. */
  @Post('sync')
  @HttpCode(200)
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  async check() {
    try {
      return await this.sync.sync();
    } catch (err) {
      throw new ServiceUnavailableException((err as Error).message);
    }
  }
}
