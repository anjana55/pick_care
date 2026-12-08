/**
 * The neutral colours every Pick Care surface shares - the website, the staff app
 * and the mobile app - so a family who uses two of them sees one product. The
 * brand and accent come from Settings > Branding; these do not change with it.
 *
 * apps/web and apps/public-web set the same values in tailwind.config.js (which is
 * plain JavaScript and cannot import this file); change them together.
 */
export const NEUTRALS = {
  /** Body text and headings. 10.6:1 on white. */
  ink: '#374046',
  /** Helper text, captions, meta lines. 5.9:1 on white, 5.4:1 on paper. */
  muted: '#5B666D',
  /** Placeholders and disabled text. 4.9:1 on white. */
  subtle: '#66727A',
  /** Decorative hairlines and control borders. */
  border: '#CADBDB',
  /** The page background behind cards. */
  paper: '#F2F6F6',
  /** Cards and sheets. */
  surface: '#FFFFFF',
  /** Errors and destructive actions. 6.2:1 with white text. */
  danger: '#A6402F',
} as const;
