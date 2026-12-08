import { fontFamilyFor, setBrandFont } from '@/ui/fonts';

/** English follows the typeface chosen in Settings > Branding; Sinhala and Tamil always use Noto. */
describe('fontFamilyFor', () => {
  afterEach(() => setBrandFont('atkinson'));

  it('uses the branding typeface for English, regular and bold files', () => {
    expect(fontFamilyFor('en', false, 'inter')).toBe('Inter_400Regular');
    expect(fontFamilyFor('en', true, 'source-sans')).toBe('SourceSans3_700Bold');
  });

  it('follows the typeface set from the branding where none is passed', () => {
    setBrandFont('inter');
    expect(fontFamilyFor('en', false)).toBe('Inter_400Regular');
  });

  it('keeps Noto for Sinhala and Tamil whatever the typeface', () => {
    expect(fontFamilyFor('si', false, 'inter')).toBe('NotoSansSinhala_400Regular');
    expect(fontFamilyFor('ta', true, 'source-sans')).toBe('NotoSansTamil_700Bold');
  });
});
