import { checkMailDns, firstAddress, senderDomain, ServerInfoService, ADDRESS_CACHE_MS, type DnsLookups } from './server-info.service';

const notFound = () => Promise.reject(Object.assign(new Error('queryTxt ENODATA'), { code: 'ENODATA' }));

describe('server info', () => {
  it('takes the first lookup that answers with an address of the right kind', async () => {
    const answers: Record<string, string | Error> = { a: new Error('timeout'), b: '<html>blocked</html>', c: '203.0.113.7\n' };
    const fetcher = async (url: string) => {
      const v = answers[url];
      if (v instanceof Error) throw v;
      return v;
    };
    expect(await firstAddress(['a', 'b', 'c'], 4, fetcher)).toBe('203.0.113.7');
    expect(await firstAddress(['c'], 6, fetcher)).toBeNull(); // an IPv4 answer is not an IPv6 address
    expect(await firstAddress(['a'], 4, fetcher)).toBeNull();
  });

  it('reads the sender domain', () => {
    expect(senderDomain('Office@PickCare.lk')).toBe('pickcare.lk');
    expect(senderDomain('no-domain')).toBeNull();
    expect(senderDomain(null)).toBeNull();
  });

  it('checks each mail record on its own', async () => {
    const lookups: DnsLookups = {
      resolveTxt: (name) =>
        name === 'pickcare.lk'
          ? Promise.resolve([['v=spf1 include:spf.brevo.com ', 'include:_spf.google.com ~all'], ['brevo-code:abc123'], ['google-site-verification=x']])
          : notFound(),
      resolveMx: () =>
        Promise.resolve([
          { exchange: 'alt1.aspmx.l.google.com', priority: 5 },
          { exchange: 'aspmx.l.google.com', priority: 1 },
        ]),
      resolveCname: (name) => (name.startsWith('brevo1.') ? Promise.resolve(['b1.pickcare-lk.dkim.brevo.com']) : notFound()),
    };
    const result = await checkMailDns('pickcare.lk', lookups);
    expect(result.error).toBeNull();
    const rows = Object.fromEntries(result.checks.map((r) => [r.key, r]));
    expect(rows.mx.value).toBe('1 aspmx.l.google.com | 5 alt1.aspmx.l.google.com');
    expect(rows.spf).toMatchObject({ found: true, value: 'v=spf1 include:spf.brevo.com include:_spf.google.com ~all' });
    expect(rows.brevoCode).toMatchObject({ found: true, value: 'brevo-code:abc123' });
    expect(rows.dkim).toMatchObject({ found: true, name: 'brevo1._domainkey.pickcare.lk', value: 'b1.pickcare-lk.dkim.brevo.com' });
    expect(rows.dmarc).toMatchObject({ found: false, name: '_dmarc.pickcare.lk', value: null });
  });

  it('says DNS could not be asked rather than calling every record missing', async () => {
    const down = () => Promise.reject(Object.assign(new Error('timeout'), { code: 'ETIMEOUT' }));
    const result = await checkMailDns('pickcare.lk', { resolveTxt: down, resolveMx: down, resolveCname: down });
    expect(result).toEqual({ checks: [], error: 'Could not look up DNS records from this server (ETIMEOUT).' });
    const gone = () => Promise.reject(Object.assign(new Error('nope'), { code: 'ENOTFOUND' }));
    expect((await checkMailDns('pickcare.lk', { resolveTxt: gone, resolveMx: gone, resolveCname: gone })).error).toMatch(/could not be found in DNS/);
  });

  it('keeps the public address for ten minutes unless asked to look again', async () => {
    let calls = 0;
    const fetcher = async (url: string) => {
      calls++;
      return url.includes('6') ? '2001:db8::1' : '198.51.100.4';
    };
    const service = new ServerInfoService({} as never, {} as never, {} as never, fetcher, {} as never);
    const first = await service.publicAddress(false, 1_000);
    expect(first).toMatchObject({ ipv4: '198.51.100.4', ipv6: '2001:db8::1', error: null });
    const used = calls;
    await service.publicAddress(false, 1_000 + ADDRESS_CACHE_MS - 1);
    expect(calls).toBe(used);
    await service.publicAddress(true, 2_000);
    expect(calls).toBeGreaterThan(used);
  });

  it('says why when no address could be found', async () => {
    const service = new ServerInfoService({} as never, {} as never, {} as never, () => Promise.reject(new Error('offline')), {} as never);
    expect((await service.publicAddress()).error).toMatch(/internet access/);
  });
});
