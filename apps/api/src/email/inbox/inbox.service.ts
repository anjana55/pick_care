import { BadRequestException, Inject, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID as uuid } from 'crypto';
import { and, count, desc, eq, like, or, sql, type SQL } from 'drizzle-orm';
import { isEmail } from 'class-validator';
import {
  INBOX_ATTACHMENTS_MAX,
  INBOX_ATTACHMENTS_MAX_BYTES,
  INBOX_RECIPIENTS_MAX,
  type InboxFolder,
  type InboxMessage,
  type InboxMessageSummary,
  type InboxPage,
  type InboxSummary,
} from '@care-platform/shared';
import { DRIZZLE, type Database } from '../../database/database.module';
import { emailMessages, users } from '../../database/schema';
import { STORAGE_SERVICE, type StorageService } from '../../storage/storage.interface';
import { EmailService } from '../email.service';
import { EmailSettingsService } from '../email-settings.service';
import { safeFilename, snippetOf, type Address } from './inbox-message';
import type { SendInboxMessageDto, UpdateInboxMessageDto } from './inbox.dto';

type Row = typeof emailMessages.$inferSelect;
export const PAGE_SIZE = 30;

export interface UploadedAttachment {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

/**
 * Splits "a@x.com, Name <b@y.com>; c@z.com" into addresses. Throws with the
 * entry that is not an address, so the writer knows which one to fix.
 */
export function parseRecipients(raw: string | undefined, label: string): string[] {
  const parts = (raw ?? '')
    .split(/[,;\n]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const part of parts) {
    const address = (part.match(/<([^<>\s]+)>\s*$/)?.[1] ?? part).trim().toLowerCase();
    if (!isEmail(address)) throw new BadRequestException(`"${part}" in ${label} is not an email address`);
    if (!out.includes(address)) out.push(address);
  }
  return out;
}

/** "%" and "_" typed into the search box mean themselves. */
const likeTerm = (q: string) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

function summaryOf(row: Row): InboxMessageSummary {
  return {
    id: row.id,
    direction: row.direction,
    from: row.fromAddress ? { name: row.fromName, address: row.fromAddress } : null,
    to: row.toAddresses ?? [],
    subject: row.subject,
    snippet: row.snippet,
    date: row.date.toISOString(),
    isRead: row.isRead,
    archived: row.archived,
    hasAttachments: (row.attachments ?? []).length > 0,
    replied: Boolean(row.repliedAt),
  };
}

/**
 * The staff Email inbox (ADMIN + STAFF): what came in to the registered
 * address and what was sent from it. Read state, archive and delete are this
 * app's own; the mailbox on the mail server is never changed.
 */
@Injectable()
export class InboxService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly settings: EmailSettingsService,
    private readonly email: EmailService,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
  ) {}

  async summary(): Promise<InboxSummary> {
    const s = await this.settings.getResolved();
    const [{ unread }] = await this.db
      .select({ unread: count() })
      .from(emailMessages)
      .where(and(eq(emailMessages.direction, 'IN'), eq(emailMessages.archived, false), eq(emailMessages.isRead, false)));
    return {
      address: s.fromAddress,
      canSend: s.usable,
      receiving: s.inboxUsable,
      unread: Number(unread),
      lastCheckedAt: s.inboxLastSyncAt ? s.inboxLastSyncAt.toISOString() : null,
      lastError: s.inboxUsable ? s.inboxLastError : null,
    };
  }

  async list(folder: InboxFolder, q: string | undefined, page: number): Promise<InboxPage> {
    const where: SQL[] = [];
    if (folder === 'ARCHIVE') where.push(eq(emailMessages.archived, true));
    else where.push(eq(emailMessages.archived, false), eq(emailMessages.direction, folder === 'SENT' ? 'OUT' : 'IN'));
    const term = q?.trim();
    if (term) {
      const t = likeTerm(term.slice(0, 200));
      where.push(
        or(
          like(emailMessages.subject, t),
          like(emailMessages.fromAddress, t),
          like(emailMessages.fromName, t),
          like(emailMessages.snippet, t),
          sql`CAST(${emailMessages.toAddresses} AS CHAR) LIKE ${t}`,
        )!,
      );
    }
    const condition = and(...where);
    const p = Math.max(1, Math.floor(page) || 1);
    const [{ total }] = await this.db.select({ total: count() }).from(emailMessages).where(condition);
    const rows = await this.db
      .select()
      .from(emailMessages)
      .where(condition)
      .orderBy(desc(emailMessages.date), desc(emailMessages.createdAt))
      .limit(PAGE_SIZE)
      .offset((p - 1) * PAGE_SIZE);
    return { items: rows.map(summaryOf), total: Number(total), page: p, pageSize: PAGE_SIZE };
  }

  private async row(id: string): Promise<Row> {
    const [row] = await this.db.select().from(emailMessages).where(eq(emailMessages.id, id)).limit(1);
    if (!row) throw new NotFoundException('Message not found');
    return row;
  }

  /** The whole message. Opening an unread one marks it read. */
  async get(id: string): Promise<InboxMessage> {
    const row = await this.row(id);
    if (!row.isRead) {
      await this.db.update(emailMessages).set({ isRead: true }).where(eq(emailMessages.id, id));
      row.isRead = true;
    }
    let sentByName: string | null = null;
    if (row.sentByUserId) {
      const [u] = await this.db.select({ name: users.fullName }).from(users).where(eq(users.id, row.sentByUserId)).limit(1);
      sentByName = u?.name ?? null;
    }
    return {
      ...summaryOf(row),
      cc: row.ccAddresses ?? [],
      replyTo: row.replyTo,
      messageId: row.messageId,
      text: row.textBody,
      html: row.htmlBody,
      attachments: (row.attachments ?? []).map((a) => ({
        id: a.id,
        filename: a.filename,
        contentType: a.contentType,
        size: a.size,
        available: Boolean(a.key),
      })),
      sentByName,
    };
  }

  async update(id: string, dto: UpdateInboxMessageDto): Promise<InboxMessageSummary> {
    const row = await this.row(id);
    const patch: Partial<Row> = {};
    if (dto.isRead !== undefined) patch.isRead = dto.isRead;
    if (dto.archived !== undefined) patch.archived = dto.archived;
    if (Object.keys(patch).length) await this.db.update(emailMessages).set(patch).where(eq(emailMessages.id, id));
    return summaryOf({ ...row, ...patch });
  }

  /** Removes it from the inbox here, files included. A received message stays in the mailbox on the mail server. */
  async remove(id: string): Promise<void> {
    const row = await this.row(id);
    await this.db.delete(emailMessages).where(eq(emailMessages.id, id));
    for (const a of row.attachments ?? []) if (a.key) await this.storage.delete(a.key);
  }

  async attachment(id: string, attachmentId: string): Promise<{ filename: string; contentType: string; buffer: Buffer }> {
    const row = await this.row(id);
    const a = (row.attachments ?? []).find((x) => x.id === attachmentId);
    if (!a) throw new NotFoundException('Attachment not found');
    if (!a.key) throw new NotFoundException('This attachment was too large to keep. Open it in the mailbox itself.');
    return { filename: a.filename, contentType: a.contentType, buffer: await this.storage.download(a.key) };
  }

  async send(dto: SendInboxMessageDto, files: UploadedAttachment[], userId: string): Promise<InboxMessageSummary> {
    const to = parseRecipients(dto.to, '"To"');
    const cc = parseRecipients(dto.cc, '"Cc"').filter((a) => !to.includes(a));
    if (!to.length) throw new BadRequestException('Add at least one recipient');
    if (to.length + cc.length > INBOX_RECIPIENTS_MAX) throw new BadRequestException(`Send to at most ${INBOX_RECIPIENTS_MAX} addresses at a time`);
    if (files.length > INBOX_ATTACHMENTS_MAX) throw new BadRequestException(`Attach at most ${INBOX_ATTACHMENTS_MAX} files`);
    const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
    if (totalBytes > INBOX_ATTACHMENTS_MAX_BYTES) {
      throw new BadRequestException(`Attachments can be at most ${Math.round(INBOX_ATTACHMENTS_MAX_BYTES / 1048576)} MB together`);
    }

    const original = dto.replyToId ? await this.row(dto.replyToId) : null;
    const references = original?.messageId ? [original.references, original.messageId].filter(Boolean).join(' ').slice(-10_000) : null;
    const attachments = files.map((f, i) => ({
      filename: safeFilename(f.originalname, `attachment-${i + 1}`),
      content: f.buffer,
      contentType: f.mimetype || 'application/octet-stream',
    }));

    let sent: { messageId: string; from: { name: string; address: string } };
    try {
      sent = await this.email.sendInboxMessage({
        to,
        cc,
        subject: dto.subject.trim(),
        text: dto.body,
        inReplyTo: original?.messageId,
        references,
        attachments,
      });
    } catch (err) {
      throw new ServiceUnavailableException(`The message was not sent: ${(err as Error).message}`);
    }

    const id = uuid();
    const kept: { id: string; filename: string; contentType: string; size: number; key: string | null }[] = [];
    for (const a of attachments) {
      const attId = uuid();
      const key = `email/${id}/${attId}`;
      await this.storage.upload({ key, buffer: a.content, mimeType: a.contentType });
      kept.push({ id: attId, filename: a.filename, contentType: a.contentType, size: a.content.length, key });
    }
    const asAddresses = (list: string[]): Address[] => list.map((address) => ({ name: null, address }));
    const now = new Date();
    const row: typeof emailMessages.$inferInsert = {
      id,
      direction: 'OUT',
      messageId: sent.messageId ? sent.messageId.slice(0, 500) : null,
      inReplyTo: original?.messageId ?? null,
      references,
      fromName: sent.from.name.slice(0, 255),
      fromAddress: sent.from.address.toLowerCase(),
      toAddresses: asAddresses(to),
      ccAddresses: asAddresses(cc),
      subject: dto.subject.trim(),
      textBody: dto.body,
      htmlBody: null,
      snippet: snippetOf(dto.body),
      date: now,
      isRead: true,
      archived: false,
      attachments: kept,
      sentByUserId: userId,
    };
    await this.db.insert(emailMessages).values(row);
    if (original) await this.db.update(emailMessages).set({ repliedAt: now, isRead: true }).where(eq(emailMessages.id, original.id));
    return summaryOf({ ...(row as Row), repliedAt: null, imapUid: null, imapUidValidity: null, replyTo: null, createdAt: now });
  }
}
