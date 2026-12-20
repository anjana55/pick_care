import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID as uuid } from 'crypto';
import { and, eq } from 'drizzle-orm';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import { DRIZZLE, type Database } from '../../database/database.module';
import { emailMessages } from '../../database/schema';
import { STORAGE_SERVICE, type StorageService } from '../../storage/storage.interface';
import { EmailSettingsService, type ImapAccount } from '../email-settings.service';
import { ATTACHMENT_KEEP_MAX_BYTES, safeFilename, snippetOf, toStoredMessage, type StoredMessage } from './inbox-message';

/** How often the mailbox is checked for new mail. */
export const CHECK_EVERY_MS = 2 * 60_000;
/** A mailbox seen for the first time brings in this many days of mail... */
export const FIRST_SYNC_DAYS = 14;
/** ...and no check brings in more than this many messages (the next one carries on). */
export const MAX_PER_CHECK = 100;
/** Larger messages are listed from their headers only. */
export const MESSAGE_MAX_BYTES = 30 * 1024 * 1024;

/** The parts of an IMAP client this uses, so tests can stand in a fake mailbox. */
export interface ImapClient {
  connect(): Promise<void>;
  mailboxOpen(path: string, options: { readOnly: boolean }): Promise<{ uidValidity: bigint; uidNext: number; exists: number }>;
  search(query: { since?: Date; uid?: string }, options: { uid: true }): Promise<number[] | false | undefined>;
  fetchOne(
    uid: string,
    query: { uid: true; size?: boolean; flags?: boolean; source?: boolean; envelope?: boolean; internalDate?: boolean },
    options: { uid: true },
  ): Promise<
    | false
    | {
        uid: number;
        size?: number;
        flags?: Set<string>;
        source?: Buffer;
        internalDate?: Date | string;
        envelope?: { subject?: string; messageId?: string; date?: Date; from?: { name?: string; address?: string }[] };
      }
  >;
  logout(): Promise<void>;
  close(): void;
}

export const IMAP_CLIENT_FACTORY = 'IMAP_CLIENT_FACTORY';
export type ImapClientFactory = (account: ImapAccount) => ImapClient;

/** The real client: ImapFlow, quiet, with bounded waits so a firewalled port fails fast. */
export const imapFlowFactory: ImapClientFactory = (a) =>
  new ImapFlow({
    host: a.host,
    port: a.port,
    secure: a.secure,
    auth: { user: a.user, pass: a.password },
    logger: false,
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 60_000,
    disableAutoIdle: true,
  }) as unknown as ImapClient;

export interface SyncResult {
  imported: number;
  /** Another check was already running. */
  busy?: boolean;
  /** The inbox is off or not set up. */
  skipped?: boolean;
}

const isDuplicate = (err: unknown) => {
  const e = err as { code?: string; errno?: number; cause?: { code?: string; errno?: number } };
  return e?.code === 'ER_DUP_ENTRY' || e?.errno === 1062 || e?.cause?.code === 'ER_DUP_ENTRY' || e?.cause?.errno === 1062;
};

/** An IMAP error, in words an admin can act on. */
export function describeImapError(err: unknown): string {
  const e = err as { message?: string; responseText?: string; authenticationFailed?: boolean; code?: string };
  if (e?.authenticationFailed) {
    return 'The mail server refused the username or password. For Gmail, use an app password and make sure IMAP is on.';
  }
  if (e?.code === 'ENOTFOUND') return 'The IMAP server host could not be found.';
  if (e?.code === 'ECONNREFUSED' || e?.code === 'ETIMEDOUT' || /timeout/i.test(e?.message ?? '')) {
    return 'Could not reach the IMAP server. Check the host, port and connection security.';
  }
  return e?.responseText || e?.message || 'Unknown error';
}

/**
 * Copies new mail from the registered mailbox's INBOX into the staff Email
 * inbox, every two minutes and when staff press "Check for mail".
 *
 * The mailbox is opened read-only: nothing on the server is marked read,
 * moved or deleted, so the same mail still shows in Gmail or any mail client.
 * Progress is the last IMAP UID copied (Settings > Email's row); a message is
 * stored once, by UID and by Message-ID, so a check that is repeated or runs
 * on two API instances at once copies nothing twice.
 *
 * INBOX_SYNC_ENABLED=false stops this instance from checking on a timer.
 */
@Injectable()
export class InboxSyncService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(InboxSyncService.name);
  private timers: NodeJS.Timeout[] = [];
  private running: Promise<SyncResult> | null = null;

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly config: ConfigService,
    private readonly settings: EmailSettingsService,
    @Inject(STORAGE_SERVICE) private readonly storage: StorageService,
    @Inject(IMAP_CLIENT_FACTORY) private readonly createClient: ImapClientFactory,
  ) {}

  onApplicationBootstrap() {
    if (this.config.get<string>('NODE_ENV') === 'test' || this.config.get<string>('INBOX_SYNC_ENABLED') === 'false') return;
    const tick = () => void this.sync().catch(() => undefined);
    const first = setTimeout(tick, 30_000);
    const every = setInterval(tick, CHECK_EVERY_MS);
    first.unref();
    every.unref();
    this.timers = [first, every];
  }

  onModuleDestroy() {
    this.timers.forEach((t) => clearTimeout(t));
  }

  /**
   * One check. Never runs twice at once in this process: a second call while
   * one runs gets `busy`. Errors are recorded on the settings row (shown on
   * the inbox and Settings > Email) and thrown to the caller.
   */
  async sync(now = new Date()): Promise<SyncResult> {
    if (this.running) {
      await this.running.catch(() => undefined);
      return { imported: 0, busy: true };
    }
    this.running = this.run(now);
    try {
      return await this.running;
    } finally {
      this.running = null;
    }
  }

  private async run(now: Date): Promise<SyncResult> {
    const s = await this.settings.getResolved();
    if (!s.inboxUsable || !s.imap) return { imported: 0, skipped: true };

    const client = this.createClient(s.imap);
    let lastUid = s.inboxLastUid;
    let validity: string | undefined;
    let imported = 0;
    try {
      await client.connect();
      const mailbox = await client.mailboxOpen('INBOX', { readOnly: true });
      validity = String(mailbox.uidValidity);
      const highest = Math.max(0, mailbox.uidNext - 1);

      let uids: number[];
      if (s.inboxUidValidity !== validity) {
        // First look at this mailbox: the recent days, newest kept if there are many.
        const since = new Date(now.getTime() - FIRST_SYNC_DAYS * 86_400_000);
        const found = (await client.search({ since }, { uid: true })) || [];
        uids = [...found].sort((a, b) => a - b).slice(-MAX_PER_CHECK);
        lastUid = highest;
      } else if (highest <= lastUid) {
        uids = [];
      } else {
        const found = (await client.search({ uid: `${lastUid + 1}:*` }, { uid: true })) || [];
        // "n:*" always includes the newest message, even when it is older than n.
        uids = [...found].filter((u) => u > lastUid).sort((a, b) => a - b);
        // Oldest first; whatever is left over comes in on the next check.
        if (uids.length > MAX_PER_CHECK) uids = uids.slice(0, MAX_PER_CHECK);
        lastUid = uids.length ? uids[uids.length - 1] : highest;
      }

      for (const uid of uids) {
        if (await this.importOne(client, validity, uid)) imported++;
      }
      await this.settings.recordInboxSync({ uidValidity: validity, lastUid, error: null, at: now });
      if (imported) this.logger.log(`Inbox: ${imported} new message(s)`);
      return { imported };
    } catch (err) {
      const message = describeImapError(err);
      this.logger.warn(`Inbox check failed: ${message}`);
      // Whatever was copied stays copied; the next check carries on from the stored point.
      await this.settings.recordInboxSync({ error: message, at: now }).catch(() => undefined);
      throw new Error(message, { cause: err });
    } finally {
      await client.logout().catch(() => client.close());
    }
  }

  /** Copies one message in. False when it was already there. */
  private async importOne(client: ImapClient, validity: string, uid: number): Promise<boolean> {
    const [already] = await this.db
      .select({ id: emailMessages.id })
      .from(emailMessages)
      .where(and(eq(emailMessages.imapUidValidity, validity), eq(emailMessages.imapUid, uid)))
      .limit(1);
    if (already) return false;

    const head = await client.fetchOne(String(uid), { uid: true, size: true, flags: true, envelope: true, internalDate: true }, { uid: true });
    if (!head) return false;
    const received = head.internalDate ? new Date(head.internalDate) : new Date();
    const seen = head.flags?.has('\\Seen') ?? false;

    let message: StoredMessage;
    if ((head.size ?? 0) > MESSAGE_MAX_BYTES) {
      message = this.fromEnvelope(
        head,
        received,
        `This message is too large to show here (${Math.round((head.size ?? 0) / 1048576)} MB). Open it in the mailbox itself.`,
      );
    } else {
      const full = await client.fetchOne(String(uid), { uid: true, source: true }, { uid: true });
      try {
        if (!full || !full.source) throw new Error('no content');
        message = toStoredMessage(await simpleParser(full.source), received);
      } catch {
        message = this.fromEnvelope(head, received, 'This message could not be read here. Open it in the mailbox itself.');
      }
    }

    // The same message seen before under another UID (the mailbox was re-indexed).
    if (message.messageId) {
      const [same] = await this.db
        .select({ id: emailMessages.id })
        .from(emailMessages)
        .where(and(eq(emailMessages.direction, 'IN'), eq(emailMessages.messageId, message.messageId)))
        .limit(1);
      if (same) return false;
    }

    const id = uuid();
    try {
      await this.db.insert(emailMessages).values({
        id,
        direction: 'IN',
        messageId: message.messageId,
        inReplyTo: message.inReplyTo,
        references: message.references,
        fromName: message.from?.name?.slice(0, 255) ?? null,
        fromAddress: message.from?.address.slice(0, 320) ?? null,
        replyTo: message.replyTo?.slice(0, 320) ?? null,
        toAddresses: message.to,
        ccAddresses: message.cc,
        subject: message.subject,
        textBody: message.text,
        htmlBody: message.html,
        snippet: message.snippet.slice(0, 300),
        date: message.date,
        isRead: seen,
        archived: false,
        attachments: [],
        imapUidValidity: validity,
        imapUid: uid,
      });
    } catch (err) {
      if (isDuplicate(err)) return false; // another instance got there first
      throw err;
    }

    // Files are kept only once the row is ours, so a race never stores them twice.
    if (message.attachments.length) {
      const kept: { id: string; filename: string; contentType: string; size: number; key: string | null }[] = [];
      for (const a of message.attachments) {
        const attId = uuid();
        const filename = safeFilename(a.filename, `attachment-${kept.length + 1}`);
        let key: string | null = null;
        if (a.size <= ATTACHMENT_KEEP_MAX_BYTES) {
          key = `email/${id}/${attId}`;
          await this.storage.upload({ key, buffer: a.content, mimeType: a.contentType });
        }
        kept.push({ id: attId, filename, contentType: a.contentType || 'application/octet-stream', size: a.size, key });
      }
      await this.db.update(emailMessages).set({ attachments: kept }).where(eq(emailMessages.id, id));
    }
    return true;
  }

  private fromEnvelope(
    head: { envelope?: { subject?: string; messageId?: string; date?: Date; from?: { name?: string; address?: string }[] } },
    received: Date,
    note: string,
  ): StoredMessage {
    const from = head.envelope?.from?.[0];
    return {
      messageId: head.envelope?.messageId?.slice(0, 500) ?? null,
      inReplyTo: null,
      references: null,
      from: from?.address ? { name: from.name || null, address: from.address.toLowerCase() } : null,
      replyTo: null,
      to: [],
      cc: [],
      subject: (head.envelope?.subject ?? '').slice(0, 1000),
      text: note,
      html: null,
      snippet: snippetOf(note),
      date: head.envelope?.date ?? received,
      attachments: [],
    };
  }

  /**
   * Settings > Email's "Test inbox connection": signs in with the saved
   * settings (even while the inbox is switched off) and opens INBOX.
   */
  async testConnection(): Promise<{ messages: number }> {
    const s = await this.settings.getResolved();
    if (!s.imap) throw new Error('Save an IMAP server host and a username and password first.');
    const client = this.createClient(s.imap);
    try {
      await client.connect();
      const mailbox = await client.mailboxOpen('INBOX', { readOnly: true });
      return { messages: mailbox.exists };
    } catch (err) {
      throw new Error(describeImapError(err), { cause: err });
    } finally {
      await client.logout().catch(() => client.close());
    }
  }
}
