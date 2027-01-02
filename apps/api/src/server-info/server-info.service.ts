import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { promises as dns } from 'dns';
import { existsSync, promises as fs } from 'fs';
import * as os from 'os';
import { isIP } from 'net';
import { sql } from 'drizzle-orm';
import type { MailDnsCheck, ServerAddressCheck, ServerInfo, ServerNetworkAddress } from '@care-platform/shared';
import { DRIZZLE, type Database } from '../database/database.module';
import { EmailSettingsService } from '../email/email-settings.service';

/** Services that answer with the address a request came from, as plain text. Tried in order. */
export const IPV4_LOOKUPS = ['https://api.ipify.org', 'https://checkip.amazonaws.com', 'https://ipv4.icanhazip.com'];
export const IPV6_LOOKUPS = ['https://api6.ipify.org', 'https://ipv6.icanhazip.com'];
/** The public address rarely changes: look it up at most every 10 minutes unless asked. */
export const ADDRESS_CACHE_MS = 10 * 60_000;
const LOOKUP_TIMEOUT_MS = 5_000;

export const SERVER_INFO_FETCH = 'SERVER_INFO_FETCH';
export type TextFetcher = (url: string, timeoutMs: number) => Promise<string>;
export const fetchText: TextFetcher = async (url, timeoutMs) => {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), headers: { Accept: 'text/plain' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.text()).trim();
};

export const SERVER_INFO_DNS = 'SERVER_INFO_DNS';
export interface DnsLookups {
  resolveTxt(name: string): Promise<string[][]>;
  resolveMx(name: string): Promise<{ exchange: string; priority: number }[]>;
  resolveCname(name: string): Promise<string[]>;
}
export const systemDns: DnsLookups = {
  resolveTxt: (n) => dns.resolveTxt(n),
  resolveMx: (n) => dns.resolveMx(n),
  resolveCname: (n) => dns.resolveCname(n),
};

/**
 * The address the lookups agree on: all are asked at once and the first
 * answer of the right family wins, so a firewalled server waits one timeout,
 * not one per service.
 */
export async function firstAddress(urls: string[], family: 4 | 6, fetcher: TextFetcher): Promise<string | null> {
  try {
    return await Promise.any(
      urls.map(async (url) => {
        const text = (await fetcher(url, LOOKUP_TIMEOUT_MS)).split(/\s+/)[0];
        if (isIP(text) !== family) throw new Error('not an address');
        return text;
      }),
    );
  } catch {
    return null;
  }
}

/** The domain part of the sender address, lower case; null when there is none. */
export function senderDomain(address: string | null | undefined): string | null {
  const domain = address?.split('@')[1]?.trim().toLowerCase();
  return domain && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain) ? domain : null;
}

/**
 * The records mail from the sender domain depends on: MX (where replies go),
 * SPF, DMARC, and the DKIM keys and verification code Brevo asks for. Each
 * is looked up on its own, so one missing record never hides the others.
 */
export async function checkMailDns(domain: string, lookups: DnsLookups): Promise<{ checks: MailDnsCheck[]; error: string | null }> {
  // ENODATA = the name exists but has no such record: genuinely missing. Anything
  // else on every lookup means DNS itself could not be asked.
  const failures: string[] = [];
  const note = (err: unknown) => {
    const code = (err as { code?: string })?.code ?? 'UNKNOWN';
    if (code !== 'ENODATA') failures.push(code);
  };
  const txt = async (name: string) => {
    try {
      return (await lookups.resolveTxt(name)).map((parts) => parts.join(''));
    } catch (err) {
      note(err);
      return [];
    }
  };
  const cname = async (name: string) => {
    try {
      return await lookups.resolveCname(name);
    } catch (err) {
      note(err);
      return [];
    }
  };
  const [root, dmarc, mx, dkim1, dkim2, dkimTxt] = await Promise.all([
    txt(domain),
    txt(`_dmarc.${domain}`),
    lookups.resolveMx(domain).catch((err) => {
      note(err);
      return [] as { exchange: string; priority: number }[];
    }),
    cname(`brevo1._domainkey.${domain}`),
    cname(`brevo2._domainkey.${domain}`),
    txt(`mail._domainkey.${domain}`),
  ]);
  const spf = root.filter((r) => /^v=spf1\b/i.test(r));
  const code = root.filter((r) => /^brevo-code:/i.test(r));
  const dmarcRecords = dmarc.filter((r) => /^v=DMARC1\b/i.test(r));
  const dkim = [...dkim1, ...dkim2, ...dkimTxt.filter((r) => /p=/.test(r)).map((r) => (r.length > 60 ? `${r.slice(0, 57)}…` : r))];
  const row = (key: MailDnsCheck['key'], name: string, values: string[]): MailDnsCheck => ({
    key,
    name,
    found: values.length > 0,
    value: values.length ? values.join(' | ') : null,
  });
  const lookupsMade = 6;
  if (failures.length === lookupsMade) {
    const error =
      failures.every((c) => c === 'ENOTFOUND') && root.length === 0
        ? `${domain} could not be found in DNS. Check the domain is registered and spelled right, or that this server can reach a DNS server.`
        : `Could not look up DNS records from this server (${[...new Set(failures)].join(', ')}).`;
    return { checks: [], error };
  }
  const checks = [
    row(
      'mx',
      domain,
      [...mx].sort((a, b) => a.priority - b.priority).map((m) => `${m.priority} ${m.exchange}`),
    ),
    row('spf', domain, spf),
    row('dmarc', `_dmarc.${domain}`, dmarcRecords),
    row(
      'dkim',
      dkim1.length || dkim2.length ? `brevo1._domainkey.${domain}` : dkimTxt.length ? `mail._domainkey.${domain}` : `brevo1._domainkey.${domain}`,
      dkim,
    ),
    row('brevoCode', domain, code),
  ];
  return { checks, error: null };
}

/**
 * Settings > Server: what this installation runs on. The public address is
 * the one to give a service that only accepts known addresses (Brevo's
 * Authorized IPs, a payment gateway, a firewall), found by asking an outside
 * service what address this server's requests arrive from.
 */
@Injectable()
export class ServerInfoService {
  private readonly logger = new Logger(ServerInfoService.name);
  private address: { at: number; value: ServerAddressCheck } | null = null;
  private readonly startedAt = Date.now();

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    private readonly config: ConfigService,
    private readonly email: EmailSettingsService,
    @Inject(SERVER_INFO_FETCH) private readonly fetcher: TextFetcher,
    @Inject(SERVER_INFO_DNS) private readonly lookups: DnsLookups,
  ) {}

  async publicAddress(refresh = false, now = Date.now()): Promise<ServerAddressCheck> {
    if (!refresh && this.address && now - this.address.at < ADDRESS_CACHE_MS) return this.address.value;
    const [ipv4, ipv6] = await Promise.all([firstAddress(IPV4_LOOKUPS, 4, this.fetcher), firstAddress(IPV6_LOOKUPS, 6, this.fetcher)]);
    const value: ServerAddressCheck = {
      ipv4,
      ipv6,
      checkedAt: new Date(now).toISOString(),
      error: ipv4 || ipv6 ? null : 'Could not reach an address lookup service. The server may have no internet access, or a firewall blocks it.',
    };
    if (value.error) this.logger.warn(value.error);
    this.address = { at: now, value };
    return value;
  }

  private networkAddresses(): ServerNetworkAddress[] {
    const out: ServerNetworkAddress[] = [];
    for (const [name, list] of Object.entries(os.networkInterfaces())) {
      for (const a of list ?? []) {
        if (a.internal) continue;
        // Link-local IPv6 (fe80::) can't be used from anywhere else.
        if (a.family === 'IPv6' && a.address.toLowerCase().startsWith('fe80')) continue;
        out.push({ interface: name, family: a.family === 'IPv6' ? 'IPv6' : 'IPv4', address: a.address });
      }
    }
    return out;
  }

  private async disk(): Promise<ServerInfo['disk']> {
    const path = this.config.get<string>('STORAGE_LOCAL_ROOT') || process.cwd();
    try {
      const s = await fs.statfs(existsSync(path) ? path : '/');
      return { path, totalBytes: s.blocks * s.bsize, freeBytes: s.bavail * s.bsize };
    } catch {
      return null;
    }
  }

  private async database(): Promise<ServerInfo['database']> {
    try {
      const [rows] = (await this.db.execute(
        sql`SELECT VERSION() AS version, (SELECT SUM(data_length + index_length) FROM information_schema.tables WHERE table_schema = DATABASE()) AS size`,
      )) as unknown as [{ version: string; size: string | number | null }[]];
      const r = rows[0];
      return { version: r?.version ?? null, sizeBytes: r?.size == null ? null : Number(r.size), error: null };
    } catch (err) {
      return { version: null, sizeBytes: null, error: (err as Error).message };
    }
  }

  async info(refreshAddress = false): Promise<ServerInfo> {
    const mailSettings = await this.email.getResolved();
    const domain = senderDomain(mailSettings.fromAddress);
    const [publicAddress, disk, database, dnsChecks] = await Promise.all([
      this.publicAddress(refreshAddress),
      this.disk(),
      this.database(),
      domain ? checkMailDns(domain, this.lookups) : Promise.resolve({ checks: [] as MailDnsCheck[], error: null }),
    ]);
    const load = os.loadavg();
    return {
      publicAddress,
      networkAddresses: this.networkAddresses(),
      inContainer: existsSync('/.dockerenv'),
      hostname: os.hostname(),
      os: `${os.type()} ${os.release()} (${os.arch()})`,
      serverUptimeSeconds: Math.round(os.uptime()),
      appUptimeSeconds: Math.round((Date.now() - this.startedAt) / 1000),
      nodeVersion: process.version,
      release: this.config.get<string>('APP_RELEASE') || null,
      environment: this.config.get<string>('NODE_ENV') || 'development',
      siteUrl: this.config.get<string>('PUBLIC_WEB_URL') || null,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      serverTime: new Date().toISOString(),
      cpuCount: os.cpus().length,
      loadAverage: [load[0], load[1], load[2]].map((n) => Math.round(n * 100) / 100) as [number, number, number],
      memory: { totalBytes: os.totalmem(), freeBytes: os.freemem(), appBytes: process.memoryUsage().rss },
      disk,
      database,
      mail: {
        smtpHost: mailSettings.host,
        smtpPort: mailSettings.host ? mailSettings.port : null,
        senderDomain: domain,
        dns: dnsChecks.checks,
        dnsError: dnsChecks.error,
      },
    };
  }
}
