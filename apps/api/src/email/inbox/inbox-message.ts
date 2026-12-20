import type { AddressObject, Attachment, ParsedMail } from 'mailparser';

/** Bodies longer than these are cut: the full message stays in the mailbox. */
export const TEXT_MAX_CHARS = 1_000_000;
export const HTML_MAX_CHARS = 2_000_000;
/** An attachment larger than this is listed but not kept (open it in the mailbox). */
export const ATTACHMENT_KEEP_MAX_BYTES = 15 * 1024 * 1024;

export interface Address {
  name: string | null;
  address: string;
}

/** What a received message becomes, before it is stored. */
export interface StoredMessage {
  messageId: string | null;
  inReplyTo: string | null;
  references: string | null;
  from: Address | null;
  replyTo: string | null;
  to: Address[];
  cc: Address[];
  subject: string;
  text: string | null;
  html: string | null;
  snippet: string;
  date: Date;
  attachments: Attachment[];
}

export function addressesOf(field: AddressObject | AddressObject[] | undefined): Address[] {
  const groups = Array.isArray(field) ? field : field ? [field] : [];
  const out: Address[] = [];
  for (const group of groups) {
    for (const entry of group.value) {
      // A group ("undisclosed-recipients:;") nests its members.
      for (const a of entry.group ?? [entry]) {
        if (a.address) out.push({ name: a.name?.trim() || null, address: a.address.trim().toLowerCase() });
      }
    }
  }
  return out;
}

/** Tags and entities out of an HTML body, for the list's one-line preview. */
export function htmlToPlain(html: string): string {
  return html
    .replace(/<(style|script|head)[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

export function snippetOf(text: string | null | undefined, html?: string | null): string {
  const source = text?.trim() ? text : html ? htmlToPlain(html) : '';
  return (
    source
      // Leave out what the reply quotes, so the preview shows what is new.
      .split('\n')
      .filter((line) => !line.trimStart().startsWith('>'))
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200)
  );
}

const cut = (value: string | null | undefined, max: number) => (value ? value.slice(0, max) : null);

/**
 * A parsed email as the inbox keeps it. Images embedded in the HTML body
 * (multipart/related: signature logos and the like) are left out, since the
 * HTML view loads no images; everything else attached is kept.
 */
export function toStoredMessage(parsed: ParsedMail, fallbackDate: Date): StoredMessage {
  const from = addressesOf(parsed.from)[0] ?? null;
  const html = typeof parsed.html === 'string' ? parsed.html : null;
  const references = Array.isArray(parsed.references) ? parsed.references.join(' ') : (parsed.references ?? null);
  return {
    messageId: cut(parsed.messageId?.trim(), 500),
    inReplyTo: cut(parsed.inReplyTo?.trim(), 500),
    references: cut(references, 10_000),
    from,
    replyTo: addressesOf(parsed.replyTo)[0]?.address ?? null,
    to: addressesOf(parsed.to),
    cc: addressesOf(parsed.cc),
    subject: (parsed.subject ?? '')
      .replace(/[\r\n]+/g, ' ')
      .trim()
      .slice(0, 1000),
    text: cut(parsed.text, TEXT_MAX_CHARS),
    html: cut(html, HTML_MAX_CHARS),
    snippet: snippetOf(parsed.text, html),
    date: parsed.date && !Number.isNaN(parsed.date.getTime()) ? parsed.date : fallbackDate,
    attachments: parsed.attachments.filter((a) => !a.related),
  };
}

/** A name safe to give back in a Content-Disposition header and to save to disk. */
export function safeFilename(name: string | undefined | null, fallback = 'attachment'): string {
  const cleaned = (name ?? '')
    .replace(/[/\\]/g, '')
    // eslint-disable-next-line no-control-regex -- control characters are exactly what a header must not get
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/^\.+/, '')
    .trim()
    .slice(0, 200);
  return cleaned || fallback;
}
