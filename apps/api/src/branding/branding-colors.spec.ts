import {
  DEFAULT_BRANDING,
  brandingCss,
  contrastRatio,
  derivePalette,
  makeAccentAccessible,
  makeAccessible,
  meetsAccentContrast,
  meetsBrandContrast,
  normalizeBranding,
  paletteCss,
} from '@care-platform/shared';

/**
 * The colour rules shared by Settings > Branding, the API and both web apps
 * (packages/shared branding.ts).
 */
describe('branding colours', () => {
  it('gives an untouched deployment the Pick Care palette: teal, turmeric with ink text, warm background', () => {
    const p = derivePalette(DEFAULT_BRANDING.primaryColor, DEFAULT_BRANDING.accentColor, DEFAULT_BRANDING.surfaceTone);
    expect(p).toMatchObject({ brand: '#0F5C5C', brandDark: '#0C4C4C', brandLight: '#D6E3E3', accent: '#E8B03A', onAccent: '#374046', paper: '#F7F8F5' });
    // Words in the accent colour stay readable on the page and on the pale accent tint.
    expect(contrastRatio(p.accentDark, p.paper)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(p.accentDark, p.accentLight)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(p.accent, p.onAccent)).toBeGreaterThanOrEqual(4.5);
  });

  it('keeps the earlier look for a cool background and a dark accent', () => {
    const p = derivePalette('#0F5C5C', '#BA5942', 'cool');
    expect(p).toMatchObject({ accent: '#BA5942', onAccent: '#FFFFFF', paper: '#F2F6F6', border: '#CADBDB' });
    expect(contrastRatio(p.accentDark, '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
  });

  it('accepts an accent that white or ink reads on, and moves one neither reads on to the nearest that works', () => {
    expect(meetsAccentContrast('#E8B03A')).toBe(true);
    expect(meetsAccentContrast('#BA5942')).toBe(true);
    expect(meetsAccentContrast('#808080')).toBe(false);
    expect(meetsAccentContrast(makeAccentAccessible('#808080'))).toBe(true);
  });

  it('writes the typeface with the palette', () => {
    const css = brandingCss({ primaryColor: '#0F5C5C', accentColor: '#E8B03A', surfaceTone: 'warm', fontFamily: 'inter' });
    expect(css).toContain("--font-brand:'Inter Variable'");
    expect(css).toContain('--color-on-accent:55 64 70');
  });

  it('derives darker and lighter shades of a custom colour', () => {
    const p = derivePalette('#1A5FB4', '#8F3B76');
    expect(contrastRatio(p.brandDark, '#FFFFFF')).toBeGreaterThan(contrastRatio(p.brand, '#FFFFFF'));
    expect(contrastRatio(p.brandLight, '#FFFFFF')).toBeLessThan(1.5);
    expect(contrastRatio(p.paper, '#FFFFFF')).toBeLessThan(contrastRatio(p.border, '#FFFFFF'));
  });

  it('turns a too-light colour into the nearest readable shade of the same hue', () => {
    expect(meetsBrandContrast('#4FA3F7')).toBe(false);
    const fixed = makeAccessible('#4FA3F7');
    expect(meetsBrandContrast(fixed)).toBe(true);
    // Barely past the line, not black.
    expect(contrastRatio(fixed, '#FFFFFF')).toBeLessThan(5.2);
    expect(makeAccessible('#0F5C5C')).toBe('#0F5C5C');
  });

  it('writes the palette as bare channels for tailwind', () => {
    expect(paletteCss(derivePalette('#0F5C5C', '#BA5942'))).toContain('--color-brand:15 92 92');
  });

  it('treats malformed or unreadable branding from the network as the default', () => {
    expect(normalizeBranding(null)).toEqual(DEFAULT_BRANDING);
    const b = normalizeBranding({
      companyName: '  Acme  ',
      primaryColor: '#FFFF00',
      accentColor: 'red',
      fontFamily: 'comic-sans',
      surfaceTone: 'purple',
      defaultLocale: 'xx',
      enabledLocales: ['ta'],
      logoVersion: '../x',
    });
    expect(b).toMatchObject({
      companyName: 'Acme',
      shortName: 'AC',
      primaryColor: '#0F5C5C',
      accentColor: '#E8B03A',
      fontFamily: 'atkinson',
      surfaceTone: 'warm',
      defaultLocale: 'en',
      enabledLocales: ['en', 'ta'],
      logoVersion: null,
    });
  });
});
