/**
 * Locally bundled application typography. Keeping the assets in the repository
 * prevents a runtime network dependency and makes iOS and Android resolve the
 * same four approved Lato weights.
 */
export const latoFontAssets = {
  Lato_400Regular: require('../assets/fonts/Lato-Regular.ttf'),
  Lato_500Medium: require('../assets/fonts/Lato-Medium.ttf'),
  Lato_600SemiBold: require('../assets/fonts/Lato-SemiBold.ttf'),
  Lato_700Bold: require('../assets/fonts/Lato-Bold.ttf')
} as const;

export const latoFontFamilies = {
  regular: 'Lato_400Regular',
  medium: 'Lato_500Medium',
  semiBold: 'Lato_600SemiBold',
  bold: 'Lato_700Bold'
} as const;

/**
 * Brand-only typography. Baumans is intentionally not part of the application
 * default text stack: Lato remains the shared UI typeface.
 */
export const baumansFontAssets = {
  Baumans_400Regular: require('../assets/fonts/Baumans-Regular.ttf')
} as const;

export const baumansFontFamilies = {
  regular: 'Baumans_400Regular'
} as const;
