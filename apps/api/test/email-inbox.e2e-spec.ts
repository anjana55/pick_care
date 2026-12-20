import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ThrottlerStorage } from '@nestjs/throttler';
import { eq, like } from 'drizzle-orm';
import request from 'supertest';
import type { InboxMessage, InboxPage, InboxSummary } from '@care-platform/shared';
import { AppModule } from '../src/app.module';
import { DRIZZLE, type Database } from '../src/database/database.module';
import { emailMessages, emailSettings } from '../src/database/schema';
import { EmailService } from '../src/email/email.service';
import { IMAP_CLIENT_FACTORY, type ImapClient } from '../src/email/inbox/inbox-sync.service';
import type { ImapAccount } from '../src/email/email-settings.service';
import { SEED_PASSWORD } from './seed-password';

/**
 * The staff Email inbox: mail read from the registered mailbox (a stand-in
 * IMAP server here) and mail sent from it (the SMTP send stubbed).
 */

const unlimitedThrottle = {
  increment: async () => ({ totalHits: 1, timeToExpire: 0, isBlocked: false, timeToBlockExpire: 0 }),
};

interface FakeMessage {
  uid: number;
  raw: string;
  seen?: boolean;
}

/** A mailbox in memory that answers like ImapFlow does. */
class FakeMailbox {
  uidValidity = BigInt(Date.now());
  messages: FakeMessage[] = [];
  password = 'app-password-1234';
  signIns: ImapAccount[] = [];
  readOnly: boolean[] = [];

  client = (account: ImapAccount): ImapClient => {
    const box: FakeMailbox = this; // eslint-disable-line @typescript-eslint/no-this-alias -- the fake client's methods read the box
    return {
      async connect() {
        box.signIns.push(account);
        if (account.password !== box.password) throw Object.assign(new Error('Invalid credentials'), { authenticationFailed: true });
      },
      async mailboxOpen(_path, options) {
        box.readOnly.push(options.readOnly);
        const highest = box.messages.reduce((m, x) => Math.max(m, x.uid), 0);
        return { uidValidity: box.uidValidity, uidNext: highest + 1, exists: box.messages.length };
      },
      async search(query) {
        if (query.uid) {
          const from = Number(query.uid.split(':')[0]);
          const uids = box.messages.map((m) => m.uid).filter((u) => u >= from);
          // Like a real server: "n:*" always includes the newest message.
          const newest = Math.max(...box.messages.map((m) => m.uid));
          return [...new Set([...uids, newest])];
        }
        return box.messages.map((m) => m.uid);
      },
      async fetchOne(uid, query) {
        const m = box.messages.find((x) => x.uid === Number(uid));
        if (!m) return false;
        return {
          uid: m.uid,
          size: Buffer.byteLength(m.raw),
          flags: new Set(m.seen ? ['\\Seen'] : []),
          internalDate: new Date(),
          ...(query.source ? { source: Buffer.from(m.raw) } : {}),
          envelope: {},
        };
      },
      async logout() {},
      close() {},
    };
  };
}

const raw = (o: { id: string; from: string; subject: string; body: string; attachment?: boolean }) =>
  [
    `From: ${o.from}`,
    'To: Pick Care <office@pickcare.test>',
    `Subject: ${o.subject}`,
    `Message-ID: <${o.id}@sender.test>`,
    `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0',
    ...(o.attachment
      ? [
          'Content-Type: multipart/mixed; boundary="b1"',
          '',
          '--b1',
          'Content-Type: text/plain; charset=utf-8',
          '',
          o.body,
          '--b1',
          'Content-Type: application/pdf; name="nic copy.pdf"',
          'Content-Disposition: attachment; filename="nic copy.pdf"',
          'Content-Transfer-Encoding: base64',
          '',
          Buffer.from('%PDF-1.4 fake').toString('base64'),
          '--b1--',
        ]
      : ['Content-Type: text/plain; charset=utf-8', '', o.body]),
    '',
  ].join('\r\n');

describe('Email inbox (e2e)', () => {
  let app: INestApplication;
  let db: Database;
  let adminToken: string;
  let staffToken: string;
  let verifierToken: string;
  let before: typeof emailSettings.$inferSelect | undefined;
  const box = new FakeMailbox();
  const run = Date.now().toString(36);
  const api = () => request(app.getHttpServer());
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  const login = async (email: string) => (await api().post('/auth/login').send({ email, password: SEED_PASSWORD })).body.accessToken as string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ThrottlerStorage)
      .useValue(unlimitedThrottle)
      .overrideProvider(IMAP_CLIENT_FACTORY)
      .useValue(box.client)
      .compile();
    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
    db = app.get<Database>(DRIZZLE);
    adminToken = await login('admin@care-platform.local');
    staffToken = await login('staff@care-platform.local');
    verifierToken = await login('verifier@care-platform.local');
    // Start from a known state: no inbox messages from earlier runs, settings reset.
    await db.delete(emailMessages);
    await api().get('/settings/email').set(bearer(adminToken)).expect(200);
    [before] = await db.select().from(emailSettings).where(eq(emailSettings.id, 'default'));
    await db
      .update(emailSettings)
      .set({
        enabled: false,
        host: null,
        username: null,
        passwordEncrypted: null,
        fromAddress: null,
        inboxEnabled: false,
        imapHost: null,
        imapPort: 993,
        imapSecure: true,
        imapUsername: null,
        imapPasswordEncrypted: null,
        inboxUidValidity: null,
        inboxLastUid: 0,
        inboxLastError: null,
      })
      .where(eq(emailSettings.id, 'default'));
  });
  afterAll(async () => {
    // Leave mail as the other suites found it (switched off, unless the database had it on).
    if (before) await db.update(emailSettings).set(before).where(eq(emailSettings.id, 'default'));
    await db.delete(emailMessages);
    await app.close();
  });

  it('an admin cannot switch the inbox on half set up, and the passwords never come back', async () => {
    const half = await api().patch('/settings/email').set(bearer(adminToken)).send({ inboxEnabled: true, imapHost: 'imap.gmail.com' }).expect(400);
    expect(half.body.message).toMatch(/username and password/);

    const saved = await api()
      .patch('/settings/email')
      .set(bearer(adminToken))
      .send({
        enabled: true,
        host: 'smtp.gmail.com',
        port: 587,
        username: 'office@pickcare.test',
        password: box.password,
        fromAddress: 'office@pickcare.test',
        inboxEnabled: true,
        imapHost: 'imap.gmail.com',
      })
      .expect(200);
    expect(saved.body).toMatchObject({
      inboxEnabled: true,
      imapHost: 'imap.gmail.com',
      imapPort: 993,
      imapSecure: true,
      inboxUsable: true,
      imapPasswordSet: false,
    });
    expect(JSON.stringify(saved.body)).not.toContain(box.password);
    expect(saved.body.inboxLastUid).toBeUndefined();

    // Staff can't change mail settings.
    await api().patch('/settings/email').set(bearer(staffToken)).send({ inboxEnabled: false }).expect(403);
  });

  it('tests the connection with the SMTP sign-in when the inbox has none of its own', async () => {
    const ok = await api().post('/settings/email/test-inbox').set(bearer(adminToken)).expect(200);
    expect(ok.body.success).toBe(true);
    expect(box.signIns.at(-1)).toEqual({ host: 'imap.gmail.com', port: 993, secure: true, user: 'office@pickcare.test', password: box.password });

    box.password = 'changed';
    const bad = await api().post('/settings/email/test-inbox').set(bearer(adminToken)).expect(503);
    expect(bad.body.message).toMatch(/app password/);
    box.password = 'app-password-1234';
  });

  it('the first check brings in recent mail read-only, attachments included, keeping what was already read', async () => {
    box.messages.push(
      {
        uid: 11,
        raw: raw({
          id: `a-${run}`,
          from: 'Nimal Perera <nimal@example.com>',
          subject: 'Caregiver for my mother',
          body: 'Hello,\nWe need help from next week.',
        }),
        seen: true,
      },
      {
        uid: 12,
        raw: raw({ id: `b-${run}`, from: 'sita@example.com', subject: 'My documents', body: 'Attached is my NIC.', attachment: true }),
      },
    );
    const first = await api().post('/inbox/sync').set(bearer(staffToken)).expect(200);
    expect(first.body).toEqual({ imported: 2 });
    expect(box.readOnly.every(Boolean)).toBe(true);

    const summary = (await api().get('/inbox/summary').set(bearer(staffToken)).expect(200)).body as InboxSummary;
    expect(summary).toMatchObject({ address: 'office@pickcare.test', canSend: true, receiving: true, unread: 1, lastError: null });

    const page = (await api().get('/inbox/messages').set(bearer(staffToken)).expect(200)).body as InboxPage;
    expect(page.items.map((m) => m.subject)).toEqual(expect.arrayContaining(['Caregiver for my mother', 'My documents']));
    const docs = page.items.find((m) => m.subject === 'My documents')!;
    expect(docs).toMatchObject({ isRead: false, hasAttachments: true, from: { name: null, address: 'sita@example.com' } });

    // Checking again copies nothing twice.
    expect((await api().post('/inbox/sync').set(bearer(staffToken)).expect(200)).body).toEqual({ imported: 0 });
  });

  it('opening a message marks it read; its attachment downloads, never opens', async () => {
    const page = (await api().get('/inbox/messages?q=documents').set(bearer(staffToken)).expect(200)).body as InboxPage;
    expect(page.items).toHaveLength(1);
    const message = (await api().get(`/inbox/messages/${page.items[0].id}`).set(bearer(staffToken)).expect(200)).body as InboxMessage;
    expect(message.isRead).toBe(true);
    expect(message.text).toContain('Attached is my NIC.');
    expect(message.attachments).toEqual([expect.objectContaining({ filename: 'nic copy.pdf', contentType: 'application/pdf', available: true })]);

    const file = await api()
      .get(`/inbox/messages/${message.id}/attachments/${message.attachments[0].id}`)
      .set(bearer(staffToken))
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(file.headers['content-disposition']).toMatch(/^attachment; filename="nic copy.pdf"/);
    expect(file.headers['content-type']).toBe('application/octet-stream');
    expect((file.body as Buffer).toString()).toBe('%PDF-1.4 fake');

    expect((await api().get('/inbox/summary').set(bearer(staffToken)).expect(200)).body.unread).toBe(0);
  });

  it('a later check brings in only what is new', async () => {
    box.messages.push({ uid: 13, raw: raw({ id: `c-${run}`, from: 'kamal@example.com', subject: 'Invoice question', body: 'Hi' }) });
    expect((await api().post('/inbox/sync').set(bearer(staffToken)).expect(200)).body).toEqual({ imported: 1 });
    expect((await api().get('/inbox/summary').set(bearer(staffToken)).expect(200)).body.unread).toBe(1);
  });

  it('a reply goes from the registered address, threads, shows under Sent and marks the original replied', async () => {
    const send = jest.spyOn(app.get(EmailService), 'sendInboxMessage').mockResolvedValue({
      messageId: `<reply-${run}@pickcare.test>`,
      from: { name: 'Pick Care', address: 'office@pickcare.test' },
    });
    try {
      const [original] = await db
        .select()
        .from(emailMessages)
        .where(like(emailMessages.messageId, `<a-${run}@%`));
      const sent = await api()
        .post('/inbox/send')
        .set(bearer(staffToken))
        .field('to', 'Nimal Perera <nimal@example.com>')
        .field('cc', 'nimal@example.com, family@example.com')
        .field('subject', 'Re: Caregiver for my mother')
        .field('body', 'Thank you, we will call you today.')
        .field('replyToId', original.id)
        .attach('files', Buffer.from('rates'), 'rates.txt')
        .expect(201);
      expect(sent.body).toMatchObject({ direction: 'OUT', subject: 'Re: Caregiver for my mother', hasAttachments: true });
      expect(send).toHaveBeenCalledWith(
        expect.objectContaining({
          to: ['nimal@example.com'],
          cc: ['family@example.com'], // the To address is not copied in again
          inReplyTo: `<a-${run}@sender.test>`,
          references: `<a-${run}@sender.test>`,
          attachments: [expect.objectContaining({ filename: 'rates.txt' })],
        }),
      );

      const sentFolder = (await api().get('/inbox/messages?folder=SENT').set(bearer(staffToken)).expect(200)).body as InboxPage;
      expect(sentFolder.items[0].id).toBe(sent.body.id);
      const full = (await api().get(`/inbox/messages/${sent.body.id}`).set(bearer(staffToken)).expect(200)).body as InboxMessage;
      expect(full.sentByName).toBeTruthy();
      const replied = (await api().get(`/inbox/messages/${original.id}`).set(bearer(staffToken)).expect(200)).body as InboxMessage;
      expect(replied.replied).toBe(true);
    } finally {
      send.mockRestore();
    }
  });

  it('refuses a recipient that is not an address, and says why a send failed', async () => {
    const bad = await api().post('/inbox/send').set(bearer(staffToken)).field('to', 'nimal, x@y.com').field('subject', 'Hi').field('body', 'Hi').expect(400);
    expect(bad.body.message).toMatch(/"nimal"/);

    const failing = jest.spyOn(app.get(EmailService), 'sendInboxMessage').mockRejectedValue(new Error('535 Authentication failed'));
    try {
      const res = await api().post('/inbox/send').set(bearer(staffToken)).field('to', 'x@y.com').field('subject', 'Hi').field('body', 'Hi').expect(503);
      expect(res.body.message).toMatch(/not sent: 535/);
    } finally {
      failing.mockRestore();
    }
  });

  it('archive and delete stay here; the mailbox is not touched, and a deleted message does not come back', async () => {
    const page = (await api().get('/inbox/messages?q=invoice').set(bearer(staffToken)).expect(200)).body as InboxPage;
    const id = page.items[0].id;
    await api().patch(`/inbox/messages/${id}`).set(bearer(staffToken)).send({ archived: true }).expect(200);
    expect(((await api().get('/inbox/messages?q=invoice').set(bearer(staffToken)).expect(200)).body as InboxPage).total).toBe(0);
    expect(((await api().get('/inbox/messages?folder=ARCHIVE').set(bearer(staffToken)).expect(200)).body as InboxPage).items.map((m) => m.id)).toContain(id);

    await api().delete(`/inbox/messages/${id}`).set(bearer(staffToken)).expect(204);
    await api().get(`/inbox/messages/${id}`).set(bearer(staffToken)).expect(404);
    expect((await api().post('/inbox/sync').set(bearer(staffToken)).expect(200)).body).toEqual({ imported: 0 });
    expect(box.messages).toHaveLength(3);
  });

  it('a wrong password shows on the inbox, and verifiers cannot open it', async () => {
    box.password = 'rotated';
    await api().post('/inbox/sync').set(bearer(staffToken)).expect(503);
    expect((await api().get('/inbox/summary').set(bearer(staffToken)).expect(200)).body.lastError).toMatch(/refused the username or password/);
    box.password = 'app-password-1234';

    await api().get('/inbox/messages').set(bearer(verifierToken)).expect(403);
  });
});
