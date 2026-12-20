import { simpleParser } from 'mailparser';
import { addressesOf, htmlToPlain, safeFilename, snippetOf, toStoredMessage } from './inbox-message';
import { imapAccount } from '../email-settings.service';
import { parseRecipients } from './inbox.service';

describe('inbox messages', () => {
  it('reads addresses, groups included, in lower case', async () => {
    const parsed = await simpleParser(
      'From: "Nimal P" <Nimal@Example.com>\r\nTo: undisclosed-recipients:;, a@b.test\r\nCc: Team: x@y.test, z@y.test;\r\n\r\nhi',
    );
    expect(addressesOf(parsed.from)).toEqual([{ name: 'Nimal P', address: 'nimal@example.com' }]);
    expect(addressesOf(parsed.to)).toEqual([{ name: null, address: 'a@b.test' }]);
    expect(addressesOf(parsed.cc).map((a) => a.address)).toEqual(['x@y.test', 'z@y.test']);
  });

  it('previews what is new: no quoted lines, no tags', () => {
    expect(snippetOf('Thanks, see you then.\n\n> On Monday you wrote:\n> old text')).toBe('Thanks, see you then.');
    expect(snippetOf(null, '<style>p{}</style><p>Hello&nbsp;<b>there</b></p>')).toBe('Hello there');
    expect(htmlToPlain('a<br>b')).toBe('a\nb');
    expect(snippetOf('x'.repeat(500))).toHaveLength(200);
  });

  it('keeps attachments but not images embedded in the HTML, and threads by Message-ID', async () => {
    const raw = [
      'From: a@b.test',
      'Subject: Re: Shift\r\n  tomorrow',
      'Message-ID: <m2@b.test>',
      'In-Reply-To: <m1@pickcare.test>',
      'References: <m0@b.test> <m1@pickcare.test>',
      'Content-Type: multipart/mixed; boundary="b"',
      '',
      '--b',
      'Content-Type: multipart/related; boundary="r"',
      '',
      '--r',
      'Content-Type: text/html',
      '',
      '<p>Yes</p><img src="cid:logo">',
      '--r',
      'Content-Type: image/png',
      'Content-ID: <logo>',
      'Content-Disposition: inline',
      '',
      'png',
      '--r--',
      '--b',
      'Content-Type: text/csv; name="hours.csv"',
      'Content-Disposition: attachment; filename="hours.csv"',
      '',
      'a,b',
      '--b--',
      '',
    ].join('\r\n');
    const m = toStoredMessage(await simpleParser(raw), new Date('2026-12-20T00:00:00Z'));
    expect(m).toMatchObject({
      messageId: '<m2@b.test>',
      inReplyTo: '<m1@pickcare.test>',
      references: '<m0@b.test> <m1@pickcare.test>',
      subject: 'Re: Shift tomorrow',
    });
    expect(m.date.toISOString()).toBe('2026-12-20T00:00:00.000Z'); // no Date header
    expect(m.attachments.map((a) => a.filename)).toEqual(['hours.csv']);
  });

  it('makes file names safe for a header and a disk', () => {
    expect(safeFilename('../../etc/passwd')).toBe('etcpasswd');
    expect(safeFilename('a\r\nb.pdf')).toBe('ab.pdf');
    expect(safeFilename('   ')).toBe('attachment');
  });
});

describe('inbox sign-in', () => {
  const base = {
    imapHost: 'imap.gmail.com',
    imapPort: 993,
    imapSecure: true,
    imapUsername: null,
    imapPassword: null,
    username: 'office@x.test',
    password: 'smtp-pass',
  };

  it('uses the SMTP sign-in when the inbox has no username of its own', () => {
    expect(imapAccount(base)).toEqual({ host: 'imap.gmail.com', port: 993, secure: true, user: 'office@x.test', password: 'smtp-pass' });
  });

  it('never pairs a different inbox username with the SMTP password', () => {
    expect(imapAccount({ ...base, imapUsername: 'other@x.test' })).toBeNull();
    expect(imapAccount({ ...base, imapUsername: 'other@x.test', imapPassword: 'own' })?.password).toBe('own');
  });

  it('is incomplete without a host', () => {
    expect(imapAccount({ ...base, imapHost: null })).toBeNull();
  });
});

describe('recipients', () => {
  it('accepts names, separators and duplicates', () => {
    expect(parseRecipients('Nimal <Nimal@x.test>; b@y.test,\nb@y.test', 'To')).toEqual(['nimal@x.test', 'b@y.test']);
    expect(parseRecipients('', 'Cc')).toEqual([]);
  });

  it('names the entry that is not an address', () => {
    expect(() => parseRecipients('a@b.test, nimal', '"To"')).toThrow('"nimal" in "To" is not an email address');
  });
});
