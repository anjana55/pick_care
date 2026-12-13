import { DEFAULT_COMPANY_NAME, DEFAULT_PRIMARY_COLOR, derivePalette } from '@care-platform/shared';

/**
 * Who an email is from, as painted in its header and button: the company name,
 * brand colours and logo from Settings > Branding.
 *
 * Email clients block remote images, so the logo travels inside the message as
 * an inline (cid:) PNG attachment rather than a link - that shows in Gmail,
 * Outlook and Apple Mail without "load images". Without a logo the header is
 * the name in the brand colour, as before.
 */
export interface EmailBrand {
  name: string;
  color: string;
  colorDark: string;
  colorLight: string;
  /**
   * The logo, when one is uploaded. `onBrand`: it is the reverse logo, made for
   * the brand-coloured header; otherwise the normal logo sits on a white band.
   */
  logo?: { cid: string; width: number; height: number; onBrand: boolean } | null;
}

/** The cid the logo attachment is sent under (see EmailService). */
export const EMAIL_LOGO_CID = 'brand-logo@pickcare';

export function emailBrand(name: string = DEFAULT_COMPANY_NAME, primaryColor: string = DEFAULT_PRIMARY_COLOR, logo: EmailBrand['logo'] = null): EmailBrand {
  const p = derivePalette(primaryColor, primaryColor);
  return { name, color: p.brand, colorDark: p.brandDark, colorLight: p.brandLight, logo };
}

/** Logo height in the header, in CSS px; the PNG is drawn at about twice that for sharp screens. */
const LOGO_HEIGHT = 40;

/**
 * The header row every email opens with: the logo when there is one (with the
 * company name as its alt text, for clients that still hide it), otherwise
 * the company name in white on the brand colour.
 */
export function emailHeaderRow(brand: EmailBrand): string {
  const name = escapeHtml(brand.name);
  const logo = brand.logo;
  if (!logo) {
    return `<tr><td style="background:${brand.color};padding:20px 28px;">
          <span style="color:#ffffff;font-size:18px;font-weight:700;letter-spacing:-0.01em;">${name}</span>
        </td></tr>`;
  }
  const width = Math.max(1, Math.round((logo.width / logo.height) * LOGO_HEIGHT));
  const img = `<img src="cid:${logo.cid}" alt="${name}" height="${LOGO_HEIGHT}" width="${width}" style="display:block;height:${LOGO_HEIGHT}px;width:${width}px;max-width:100%;border:0;outline:none;text-decoration:none;${logo.onBrand ? 'color:#ffffff;' : `color:${brand.color};`}font-size:18px;font-weight:700;">`;
  return logo.onBrand
    ? `<tr><td style="background:${brand.color};padding:16px 28px;">${img}</td></tr>`
    : `<tr><td style="background:#ffffff;padding:18px 28px 14px;border-bottom:4px solid ${brand.color};">${img}</td></tr>`;
}

export const DEFAULT_EMAIL_BRAND: EmailBrand = emailBrand();

export const escapeHtml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
