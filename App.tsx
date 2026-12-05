import React, { useEffect } from 'react';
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
import { latoFontAssets, latoFontFamilies } from './src/design/fonts';
import { AppNavigation } from './src/navigation/AppNavigation';
import { AppProvider, useAppContext } from './src/state/AppContext';
import { getThemeColors } from './src/design/tokens';
import './src/services/wearableBackgroundSync';
import { CanonicalHealthSyncProvider } from './src/services/canonicalHealthSyncCoordinator';

let hasConfiguredGlobalFont = false;

const Root = () => {
  const { themeMode } = useAppContext();
  const palette = getThemeColors(themeMode);

  useEffect(() => {
    const GlobalText = Text as typeof Text & { defaultProps?: { style?: unknown } };
    GlobalText.defaultProps = GlobalText.defaultProps ?? {};
    GlobalText.defaultProps.style = [{ fontFamily: latoFontFamilies.regular, color: palette.textPrimary }, GlobalText.defaultProps.style];
  }, [palette.textPrimary]);

  return (
    <>
      <StatusBar style={themeMode === 'light' ? 'dark' : 'light'} />
      <AppNavigation />
    </>
  );
};

export default function App() {
  const [fontsLoaded] = useFonts({
    Exo_400Regular,
    Exo_500Medium,
    Exo_600SemiBold,
    Exo_700Bold,
    ...latoFontAssets,
    ...Ionicons.font,
    ...MaterialCommunityIcons.font
  });

  // The branded video splash must mount immediately on a cold launch. Font
  // loading is allowed to finish behind it instead of extending the native
  // black bridge with an otherwise blank React tree.
  if (fontsLoaded && !hasConfiguredGlobalFont) {
    const GlobalText = Text as typeof Text & { defaultProps?: { style?: unknown } };
    GlobalText.defaultProps = GlobalText.defaultProps ?? {};
    GlobalText.defaultProps.style = [{ fontFamily: latoFontFamilies.regular }, GlobalText.defaultProps.style];

    const GlobalTextInput = TextInput as typeof TextInput & { defaultProps?: { style?: unknown } };
    GlobalTextInput.defaultProps = GlobalTextInput.defaultProps ?? {};
    GlobalTextInput.defaultProps.style = [{ fontFamily: latoFontFamilies.regular }, GlobalTextInput.defaultProps.style];
    hasConfiguredGlobalFont = true;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppProvider>
        <CanonicalHealthSyncProvider>
          <Root />
        </CanonicalHealthSyncProvider>
      </AppProvider>
    </GestureHandlerRootView>
  );
}
