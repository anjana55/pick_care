/** Settings > Server (admin): what this installation runs on, for setting up mail and other services. */

export interface ServerAddressCheck {
  /** null when this server has no address of that kind on the internet, or the lookup failed. */
  ipv4: string | null;
  ipv6: string | null;
  checkedAt: string;
  /** Why no address could be found, when neither was. */
  error: string | null;
}

export interface ServerNetworkAddress {
  interface: string;
  family: 'IPv4' | 'IPv6';
  address: string;
}

/** One DNS record that mail delivery for the sender domain depends on. */
export interface MailDnsCheck {
  key: 'mx' | 'spf' | 'dmarc' | 'dkim' | 'brevoCode';
  /** The name looked up, e.g. "_dmarc.pickcare.lk". */
  name: string;
  found: boolean;
  /** What was found (records joined), or null. */
  value: string | null;
}

export interface ServerInfo {
  /** The address other services (Brevo, a payment gateway) see this server connect from. */
  publicAddress: ServerAddressCheck;
  /** Addresses on this machine; inside Docker these are the container's own. */
  networkAddresses: ServerNetworkAddress[];
  inContainer: boolean;
  hostname: string;
  os: string;
  serverUptimeSeconds: number;
  appUptimeSeconds: number;
  nodeVersion: string;
  /** The deployed commit (image tag), when the deploy scripts set it. */
  release: string | null;
  environment: string;
  siteUrl: string | null;
  timezone: string;
  serverTime: string;
  cpuCount: number;
  /** 1, 5 and 15 minute load averages. */
  loadAverage: [number, number, number];
  memory: { totalBytes: number; freeBytes: number; appBytes: number };
  /** Space where uploaded files are kept; null when it can't be read. */
  disk: { path: string; totalBytes: number; freeBytes: number } | null;
  database: { version: string | null; sizeBytes: number | null; error: string | null };
  /** Settings > Email: the SMTP server in use, and the sender domain's mail DNS. */
  mail: {
    smtpHost: string | null;
    smtpPort: number | null;
    senderDomain: string | null;
    dns: MailDnsCheck[];
    /** DNS could not be asked at all (no rows then), in words. */
    dnsError: string | null;
  };
}
