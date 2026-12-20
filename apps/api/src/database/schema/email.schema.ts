import { mysqlTable, varchar, datetime, boolean, int, text, mediumtext, json, mysqlEnum, index, uniqueIndex } from 'drizzle-orm/mysql-core';
import { sql } from 'drizzle-orm';

/**
 * Admin-managed outgoing mail (SMTP) settings - a single row, id 'default'.
 *
 * Same model as the WhatsApp and social sign-in settings: an admin manages
 * the mail server under Settings > Email, and every send reads this row, so a
 * change (or switching delivery off in an incident) applies immediately with
 * no restart. The SMTP_* environment variables only seed the row the first
 * time it is needed, so an existing deployment keeps sending; after that the
 * row is the source of truth and editing the environment has no effect.
 *
 * The password is encrypted at rest (secret-box.util.ts) and never returned by
 * the API - the admin UI only learns that one is stored, and its last four
 * characters.
 */
export const emailSettings = mysqlTable('email_settings', {
  id: varchar('id', { length: 36 }).primaryKey(),
  // Off = emails are written to the API log instead of being delivered, which
  // is also what happens before anyone has configured a server.
  enabled: boolean('enabled').notNull().default(false),
  host: varchar('host', { length: 255 }),
  port: int('port').notNull().default(587),
  // true = implicit TLS on connect (usually port 465); false = STARTTLS (587).
  secure: boolean('secure').notNull().default(false),
  username: varchar('username', { length: 255 }),
  passwordEncrypted: text('password_encrypted'),
  fromName: varchar('from_name', { length: 128 }).notNull().default('Pick Care'),
  fromAddress: varchar('from_address', { length: 255 }),
  replyTo: varchar('reply_to', { length: 255 }),
  // Where "new care request" alerts go: comma-separated addresses. Empty =
  // every active ADMIN and STAFF account that has an email address.
  requestAlertsTo: varchar('request_alerts_to', { length: 1000 }),
  // --- Incoming mail (the staff Email inbox) ---------------------------------
  // Read over IMAP from the same mailbox, read-only: nothing on the mail server
  // is marked, moved or deleted, so Gmail (or any mail client) still shows it all.
  inboxEnabled: boolean('inbox_enabled').notNull().default(false),
  imapHost: varchar('imap_host', { length: 255 }),
  imapPort: int('imap_port').notNull().default(993),
  // true = TLS from the first byte (993); false = STARTTLS (143).
  imapSecure: boolean('imap_secure').notNull().default(true),
  // Empty = the same sign-in as the SMTP server above (Gmail: the same account
  // and app password), in which case the SMTP password is used too.
  imapUsername: varchar('imap_username', { length: 255 }),
  imapPasswordEncrypted: text('imap_password_encrypted'),
  // Where the last check got to. UIDVALIDITY changing (a different mailbox)
  // starts again from the last INBOX_FIRST_SYNC_DAYS days.
  inboxUidValidity: varchar('inbox_uid_validity', { length: 32 }),
  inboxLastUid: int('inbox_last_uid', { unsigned: true }).notNull().default(0),
  inboxLastSyncAt: datetime('inbox_last_sync_at'),
  inboxLastError: varchar('inbox_last_error', { length: 500 }),
  updatedBy: varchar('updated_by', { length: 36 }),
  createdAt: datetime('created_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
  updatedAt: datetime('updated_at')
    .notNull()
    .default(sql`CURRENT_TIMESTAMP`),
});

export const EMAIL_DIRECTIONS = ['IN', 'OUT'] as const;

/**
 * The staff Email inbox: messages received at the registered address (copied
 * in from IMAP) and messages staff sent from it. Attachments are kept in file
 * storage under `email/<message id>/`, listed here with their storage key.
 */
export const emailMessages = mysqlTable(
  'email_messages',
  {
    id: varchar('id', { length: 36 }).primaryKey(),
    direction: mysqlEnum('direction', EMAIL_DIRECTIONS).notNull(),
    messageId: varchar('message_id', { length: 500 }),
    inReplyTo: varchar('in_reply_to', { length: 500 }),
    references: text('references_header'),
    fromName: varchar('from_name', { length: 255 }),
    fromAddress: varchar('from_address', { length: 320 }),
    replyTo: varchar('reply_to', { length: 320 }),
    // [{ name, address }]
    toAddresses: json('to_addresses').$type<{ name: string | null; address: string }[]>().notNull(),
    ccAddresses: json('cc_addresses').$type<{ name: string | null; address: string }[]>().notNull(),
    subject: varchar('subject', { length: 1000 }).notNull().default(''),
    textBody: mediumtext('text_body'),
    htmlBody: mediumtext('html_body'),
    snippet: varchar('snippet', { length: 300 }).notNull().default(''),
    // When it was sent (the Date header for incoming mail).
    date: datetime('date').notNull(),
    isRead: boolean('is_read').notNull().default(false),
    archived: boolean('archived').notNull().default(false),
    // [{ id, filename, contentType, size, key }]; key null = too large to keep.
    attachments: json('attachments').$type<{ id: string; filename: string; contentType: string; size: number; key: string | null }[]>().notNull(),
    imapUidValidity: varchar('imap_uid_validity', { length: 32 }),
    imapUid: int('imap_uid', { unsigned: true }),
    sentByUserId: varchar('sent_by_user_id', { length: 36 }),
    repliedAt: datetime('replied_at'),
    createdAt: datetime('created_at')
      .notNull()
      .default(sql`CURRENT_TIMESTAMP`),
  },
  (table) => ({
    listIdx: index('email_messages_list_idx').on(table.direction, table.archived, table.date),
    unreadIdx: index('email_messages_unread_idx').on(table.direction, table.isRead),
    messageIdIdx: index('email_messages_message_id_idx').on(table.messageId),
    imapIdx: uniqueIndex('email_messages_imap_uid').on(table.imapUidValidity, table.imapUid),
  }),
);
