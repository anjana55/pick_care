/**
 * The staff Email inbox: mail received at the address registered under
 * Settings > Email (read from its mailbox over IMAP) and mail staff send
 * from it.
 */
export const INBOX_FOLDERS = ['INBOX', 'SENT', 'ARCHIVE'] as const;
export type InboxFolder = (typeof INBOX_FOLDERS)[number];

export const INBOX_SUBJECT_MAX = 300;
export const INBOX_BODY_MAX = 50_000;
export const INBOX_RECIPIENTS_MAX = 20;
/** Files staff can attach to one message, and their total size. */
export const INBOX_ATTACHMENTS_MAX = 5;
export const INBOX_ATTACHMENTS_MAX_BYTES = 10 * 1024 * 1024;

export interface InboxAddress {
  name: string | null;
  address: string;
}

export interface InboxAttachment {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  /** False when it was too large to keep: open it in the mailbox itself. */
  available: boolean;
}

/** One row of the list. */
export interface InboxMessageSummary {
  id: string;
  direction: 'IN' | 'OUT';
  from: InboxAddress | null;
  to: InboxAddress[];
  subject: string;
  snippet: string;
  date: string;
  isRead: boolean;
  archived: boolean;
  hasAttachments: boolean;
  replied: boolean;
}

/** GET /inbox/messages/:id */
export interface InboxMessage extends InboxMessageSummary {
  cc: InboxAddress[];
  replyTo: string | null;
  messageId: string | null;
  text: string | null;
  /** Shown only in a sandboxed frame that loads nothing from the internet. */
  html: string | null;
  attachments: InboxAttachment[];
  sentByName: string | null;
}

/** GET /inbox/messages */
export interface InboxPage {
  items: InboxMessageSummary[];
  total: number;
  page: number;
  pageSize: number;
}

/** GET /inbox/summary - drives the menu badge and the page's status line. */
export interface InboxSummary {
  /** The registered address mail is sent from and read at. */
  address: string | null;
  /** Sending works (Settings > Email delivery is on and complete). */
  canSend: boolean;
  /** Receiving is on and complete. */
  receiving: boolean;
  unread: number;
  lastCheckedAt: string | null;
  lastError: string | null;
}

/** POST /inbox/send (multipart: these fields plus up to INBOX_ATTACHMENTS_MAX `files`). */
export interface InboxSendInput {
  /** Comma-separated addresses. */
  to: string;
  cc?: string;
  subject: string;
  body: string;
  /** Answering this message: threads the reply and marks the message replied. */
  replyToId?: string;
}
