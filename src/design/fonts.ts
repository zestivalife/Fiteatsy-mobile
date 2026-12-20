/**
 * Locally bundled application typography. Keeping the assets in the repository
 * prevents a runtime network dependency and makes iOS and Android resolve the
 * same four approved Roboto weights.
 */
export const robotoFontAssets = {
  Roboto_400Regular: require('../assets/fonts/Roboto-Regular.ttf'),
  Roboto_500Medium: require('../assets/fonts/Roboto-Medium.ttf'),
  Roboto_600SemiBold: require('../assets/fonts/Roboto-SemiBold.ttf'),
  Roboto_700Bold: require('../assets/fonts/Roboto-Bold.ttf')
} as const;

export const robotoFontFamilies = {
  regular: 'Roboto_400Regular',
  medium: 'Roboto_500Medium',
  semiBold: 'Roboto_600SemiBold',
  bold: 'Roboto_700Bold'
} as const;

/**
 * Brand-only typography. Baumans is intentionally not part of the application
 * default text stack: Roboto remains the shared UI typeface.
 */
export const baumansFontAssets = {
  Baumans_400Regular: require('../assets/fonts/Baumans-Regular.ttf')
} as const;

export const baumansFontFamilies = {
  regular: 'Baumans_400Regular'
} as const;
