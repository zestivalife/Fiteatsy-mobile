import React, { useEffect, useReducer, useRef } from 'react';
import { Text, TextInput } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StatusBar } from 'expo-status-bar';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useFonts } from 'expo-font';
import {
  Exo_400Regular,
  Exo_500Medium,
  Exo_600SemiBold,
  Exo_700Bold
} from '@expo-google-fonts/exo';
import { baumansFontAssets, robotoFontAssets, robotoFontFamilies } from './src/design/fonts';
import { AppNavigation } from './src/navigation/AppNavigation';
import { AppProvider, useAppContext } from './src/state/AppContext';
import { getThemeColors } from './src/design/tokens';
import './src/services/wearableBackgroundSync';
import { CanonicalHealthSyncProvider } from './src/services/canonicalHealthSyncCoordinator';

type TypographyDefaultProps = { style?: unknown };

let hasCapturedTypographyDefaults = false;
let originalTextDefaultStyle: unknown;
let originalTextInputDefaultStyle: unknown;
let appliedTextColor: string | null = null;

const configureGlobalTypography = (textColor: string) => {
  const GlobalText = Text as typeof Text & { defaultProps?: TypographyDefaultProps };
  const GlobalTextInput = TextInput as typeof TextInput & { defaultProps?: TypographyDefaultProps };

  if (!hasCapturedTypographyDefaults) {
    originalTextDefaultStyle = GlobalText.defaultProps?.style;
    originalTextInputDefaultStyle = GlobalTextInput.defaultProps?.style;
    hasCapturedTypographyDefaults = true;
  }

  if (appliedTextColor === textColor) return false;

  GlobalText.defaultProps = {
    ...GlobalText.defaultProps,
    style: [originalTextDefaultStyle, { fontFamily: robotoFontFamilies.regular, color: textColor }]
  };
  GlobalTextInput.defaultProps = {
    ...GlobalTextInput.defaultProps,
    style: [originalTextInputDefaultStyle, { fontFamily: robotoFontFamilies.regular }]
  };
  appliedTextColor = textColor;
  return true;
};

const Root = ({ fontsLoaded, fontError }: { fontsLoaded: boolean; fontError: Error | null }) => {
  const { themeMode } = useAppContext();
  const palette = getThemeColors(themeMode);
  const [, requestTypographyRender] = useReducer((generation: number) => generation + 1, 0);
  const reportedFontError = useRef<Error | null>(null);

  useEffect(() => {
    if (fontError) {
      if (reportedFontError.current !== fontError) {
        console.warn('[Typography] Roboto font registration failed; continuing with the existing system-compatible text rendering.', fontError.message);
        reportedFontError.current = fontError;
      }
      return;
    }

    if (!fontsLoaded) return;
    if (configureGlobalTypography(palette.textPrimary)) requestTypographyRender();
  }, [fontError, fontsLoaded, palette.textPrimary]);

  return (
    <>
      <StatusBar style={themeMode === 'light' ? 'dark' : 'light'} />
      <AppNavigation />
    </>
  );
};

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Exo_400Regular,
    Exo_500Medium,
    Exo_600SemiBold,
    Exo_700Bold,
    ...baumansFontAssets,
    ...robotoFontAssets,
    ...Ionicons.font,
    ...MaterialCommunityIcons.font
  });

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppProvider>
        <CanonicalHealthSyncProvider>
          <Root fontsLoaded={fontsLoaded} fontError={fontError} />
        </CanonicalHealthSyncProvider>
      </AppProvider>
    </GestureHandlerRootView>
  );
}
