// Folio direction (taste-skill): ink on paper, one document per screen, aligned facts.
// Green only for money received, red only for errors, amber only for "needs a check".
export const Colors = {
  light: {
    page: '#F4F4F1',
    surface: '#FFFFFF',
    sunken: '#ECECE8',
    line: '#DEDED9',
    ink: '#18191C',
    muted: '#5E6066',
    primary: '#18191C',
    onPrimary: '#FFFFFF',
    income: '#1D7348',
    danger: '#B42318',
    attention: '#7A4E00',
    attentionBg: '#FBEFD5',
  },
  dark: {
    page: '#101113',
    surface: '#1A1B1E',
    sunken: '#25262A',
    line: '#303136',
    ink: '#EDEDEA',
    muted: '#A2A4A9',
    primary: '#EDEDEA',
    onPrimary: '#101113',
    income: '#62C893',
    danger: '#FF8274',
    attention: '#F0C36E',
    attentionBg: '#2C2414',
  },
} as const;

export type Palette = { [K in keyof typeof Colors.light]: string };

// Android picks a font file per weight, so weights are separate families.
export const Font = {
  regular: 'PublicSans_400Regular',
  medium: 'PublicSans_500Medium',
  semibold: 'PublicSans_600SemiBold',
  bold: 'PublicSans_700Bold',
} as const;
