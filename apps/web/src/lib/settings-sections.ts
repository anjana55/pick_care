/**
 * The Settings sections, in groups, and who sees each. Admin-only sections
 * mirror ADMIN-only API routes; the reference-data sections are readable by
 * every staff role (the API lets them read; only admins add to skills and
 * languages).
 *
 * Grouped so the menu reads as a short list of topics rather than one long
 * strip of tabs (which ran past the window). Languages share a page with
 * skills and analytics with ads; their old addresses redirect.
 *
 * /settings itself is an overview: every section a role can open, as buttons
 * with an icon and a line on what it holds, under their group.
 */
import {
  BadgeCheck,
  Bell,
  Bot,
  ClipboardList,
  Database,
  FileSpreadsheet,
  HardDrive,
  HeartHandshake,
  KeyRound,
  LockKeyhole,
  Mail,
  MapPin,
  MapPinCheck,
  Megaphone,
  MessageCircle,
  Paintbrush,
  Palette,
  Receipt,
  ScrollText,
  Server,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Star,
  Tags,
  Users,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';

export interface SettingsSection {
  href: string;
  key: string;
  /** One line under the name on the Settings overview: what is set there. */
  desc: string;
  icon: LucideIcon;
  roles: readonly string[];
}

export interface SettingsGroup {
  key: string;
  icon: LucideIcon;
  sections: readonly SettingsSection[];
}

const ADMIN = ['ADMIN'] as const;
const ALL_STAFF = ['ADMIN', 'STAFF', 'VERIFIER'] as const;
const OFFICE = ['ADMIN', 'STAFF'] as const;

export const SETTINGS_GROUPS: readonly SettingsGroup[] = [
  {
    key: 'settings.groups.brand',
    icon: Paintbrush,
    sections: [
      { href: '/settings/branding', key: 'settings.branding', desc: 'settings.desc.branding', icon: Palette, roles: ADMIN },
      { href: '/settings/mobile-app', key: 'settings.mobileApp', desc: 'settings.desc.mobileApp', icon: Smartphone, roles: ADMIN },
    ],
  },
  {
    key: 'settings.groups.signInMessaging',
    icon: LockKeyhole,
    sections: [
      { href: '/settings/social-auth', key: 'settings.socialAuth', desc: 'settings.desc.socialAuth', icon: KeyRound, roles: ADMIN },
      { href: '/settings/whatsapp', key: 'settings.whatsapp', desc: 'settings.desc.whatsapp', icon: MessageCircle, roles: ADMIN },
      { href: '/settings/email', key: 'settings.email', desc: 'settings.desc.email', icon: Mail, roles: ADMIN },
    ],
  },
  {
    key: 'settings.groups.services',
    icon: SlidersHorizontal,
    sections: [
      { href: '/settings/billing', key: 'settings.billing', desc: 'settings.desc.billing', icon: Receipt, roles: ADMIN },
      { href: '/settings/pricing', key: 'settings.pricing', desc: 'settings.desc.pricing', icon: Tags, roles: ADMIN },
      { href: '/settings/ai', key: 'settings.ai', desc: 'settings.desc.ai', icon: Sparkles, roles: ADMIN },
      { href: '/settings/automation', key: 'settings.automation', desc: 'settings.desc.automation', icon: Bot, roles: ADMIN },
      { href: '/settings/reviews', key: 'settings.reviews', desc: 'settings.desc.reviews', icon: Star, roles: ADMIN },
      { href: '/settings/check-in', key: 'settings.checkIn', desc: 'settings.desc.checkIn', icon: MapPinCheck, roles: ADMIN },
      { href: '/settings/notifications', key: 'settings.notifications', desc: 'settings.desc.notifications', icon: Bell, roles: ADMIN },
      { href: '/settings/ads', key: 'settings.adsAnalytics', desc: 'settings.desc.ads', icon: Megaphone, roles: ADMIN },
    ],
  },
  {
    // The routines staff apply to bookings. Staff create and edit them; only admins archive.
    key: 'settings.groups.care',
    icon: HeartHandshake,
    sections: [{ href: '/settings/care-plans', key: 'carePlans.templates.title', desc: 'settings.desc.carePlans', icon: ClipboardList, roles: OFFICE }],
  },
  {
    key: 'settings.groups.referenceData',
    icon: Database,
    sections: [
      { href: '/settings/skills', key: 'settings.skillsLanguages', desc: 'settings.desc.skills', icon: BadgeCheck, roles: ALL_STAFF },
      { href: '/settings/locations', key: 'nav.locations', desc: 'settings.desc.locations', icon: MapPin, roles: ALL_STAFF },
    ],
  },
  {
    // Staff, verifier and admin accounts: it had its own menu item until the menu was grouped.
    key: 'settings.groups.team',
    icon: UsersRound,
    sections: [{ href: '/settings/users', key: 'nav.users', desc: 'settings.desc.users', icon: Users, roles: ADMIN }],
  },
  {
    key: 'settings.groups.data',
    icon: HardDrive,
    sections: [
      // Spreadsheet import/export: exports hold every NIC and phone number, so admins only.
      { href: '/settings/import-export', key: 'nav.dataTransfer', desc: 'settings.desc.importExport', icon: FileSpreadsheet, roles: ADMIN },
      { href: '/settings/audit-log', key: 'nav.auditLog', desc: 'settings.desc.auditLog', icon: ScrollText, roles: ADMIN },
      // The server's public address (for Brevo's Authorized IPs and the like), software and resources.
      { href: '/settings/server', key: 'settings.server', desc: 'settings.desc.server', icon: Server, roles: ADMIN },
    ],
  },
];

export const SETTINGS_SECTIONS: readonly SettingsSection[] = SETTINGS_GROUPS.flatMap((g) => g.sections);

/** Addresses that moved into another section's page, so the right menu item is still highlighted. */
const MERGED: Record<string, string> = {
  '/settings/languages': '/settings/skills',
  '/settings/analytics': '/settings/ads',
};

export function sectionHrefFor(pathname: string | null | undefined): string | null {
  if (!pathname) return null;
  for (const [from, to] of Object.entries(MERGED)) if (pathname.startsWith(from)) return to;
  return SETTINGS_SECTIONS.find((s) => pathname.startsWith(s.href))?.href ?? null;
}

export function settingsGroupsFor(role: string | undefined): SettingsGroup[] {
  if (!role) return [];
  return SETTINGS_GROUPS.map((g) => ({ ...g, sections: g.sections.filter((s) => s.roles.includes(role)) })).filter((g) => g.sections.length > 0);
}
