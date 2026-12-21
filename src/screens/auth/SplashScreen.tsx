import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { VideoView, useVideoPlayer } from 'expo-video';
import { ZestivaWordmark } from '../../components/ZestivaWordmark';
import { baumansFontAssets } from '../../design/fonts';
import { RootStackParamList } from '../../navigation/types';
import { useAppContext } from '../../state/AppContext';
import { clearOnboardingRuntimeProgress, getOnboardingRuntimeProgress } from '../../services/onboardingRuntimeProgress';
import { traceSessionLifecycle } from '../../services/sessionLifecycleTrace';

type Props = NativeStackScreenProps<RootStackParamList, 'Splash'>;

export const SPLASH_MAX_DURATION_MS = 10_000;
export const SPLASH_MIN_DURATION_MS = 3_500;
const EXIT_FADE_DURATION = 320;
const LOGO_ANIMATION_DURATION = 640;
const SPLASH_BACKGROUND_VIDEO = 'https://zestiva.life/Splash.mp4';

export const SplashScreen = ({ navigation }: Props) => {
  const { isAuthenticated, bootstrapped, onboardingStatus, onboardingResumeStep, authSession, wearableSetupCompleted } = useAppContext();
  const [baumansLoaded] = useFonts(baumansFontAssets);
  const { width, height } = useWindowDimensions();
  const [exitRequested, setExitRequested] = useState(false);
  const [forceExit, setForceExit] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [motionPreferenceResolved, setMotionPreferenceResolved] = useState(false);
  const [minimumDurationElapsed, setMinimumDurationElapsed] = useState(false);
  const navigated = useRef(false);
  const screenOpacity = useRef(new Animated.Value(1)).current;
  const logoOpacity = useRef(new Animated.Value(0)).current;
  const player = useVideoPlayer(SPLASH_BACKGROUND_VIDEO, (videoPlayer) => {
    videoPlayer.loop = true;
    videoPlayer.muted = true;
  });

  const requestExit = useCallback((forced = false) => {
    if (forced) setForceExit(true);
    setExitRequested(true);
  }, []);

  const transitionTo = useCallback((navigate: () => void) => {
    Animated.timing(screenOpacity, {
      toValue: 0,
      duration: EXIT_FADE_DURATION,
      easing: Easing.inOut(Easing.quad),
      useNativeDriver: true
    }).start(({ finished }) => {
      if (finished) navigate();
    });
  }, [screenOpacity]);

  const resolveAndNavigate = useCallback(async () => {
    if (!isAuthenticated) {
      traceSessionLifecycle('NAVIGATION_LOGIN');
      transitionTo(() => navigation.replace('SignIn'));
      return;
    }

    if (authSession?.requiresPinSetup) {
      transitionTo(() => navigation.replace('ChangePin', { mode: 'setup', force: true }));
      return;
    }

    if (wearableSetupCompleted) {
      traceSessionLifecycle('NAVIGATION_HOME', { onboardingState: 'ESTABLISHED_APP_SHELL' });
      void clearOnboardingRuntimeProgress(authSession?.client.fiteatsyClientId);
      transitionTo(() => navigation.replace('Main'));
      return;
    }

    // A returning user's remotely unresolved onboarding state must never reopen
    // onboarding or block the authenticated shell. UNKNOWN is not INCOMPLETE.
    if (onboardingStatus === 'UNKNOWN') {
      traceSessionLifecycle('NAVIGATION_HOME', { onboardingState: 'UNKNOWN_LOCAL_SESSION' });
      transitionTo(() => navigation.replace('Main'));
      return;
    }

    if (onboardingStatus === 'COMPLETED') {
      transitionTo(() => navigation.replace('Main'));
      return;
    }
    const progress = await getOnboardingRuntimeProgress(authSession?.client.fiteatsyClientId);
    if (progress?.phase === 'food') {
      transitionTo(() => navigation.replace('FoodPreferences', { mode: 'onboarding', lifestyle: progress.lifestyle }));
      return;
    }
    if (progress?.phase === 'recovery') {
      transitionTo(() => navigation.replace('OnboardingAssessment', { startPhase: 'recovery', lifestyle: progress.lifestyle }));
      return;
    }
    if (progress?.phase === 'connect') {
      // Health sync is a background Home concern, never a cold-launch gate.
      // A persisted legacy "connect" checkpoint must not keep reopening the
      // Health Data screen after the client has already reached the app shell.
      traceSessionLifecycle('NAVIGATION_HOME', { onboardingState: 'LEGACY_CONNECT_CHECKPOINT' });
      transitionTo(() => navigation.replace('Main'));
      return;
    }
    if (progress?.phase === 'ready') {
      transitionTo(() => navigation.replace('OnboardingReady'));
      return;
    }
    if (onboardingStatus === 'NOT_STARTED' || onboardingResumeStep === 'basics') {
      transitionTo(() => navigation.replace('OnboardingBasics'));
      return;
    }
    if (onboardingStatus === 'IN_PROGRESS' && onboardingResumeStep === 'assessment') {
      transitionTo(() => navigation.replace('OnboardingAssessment', { startPhase: 'lifestyle' }));
      return;
    }
    traceSessionLifecycle('NAVIGATION_HOME', { onboardingState: onboardingStatus });
    transitionTo(() => navigation.replace('Main'));
  }, [
    authSession?.client.fiteatsyClientId,
    authSession?.requiresPinSetup,
    isAuthenticated,
    navigation,
    onboardingResumeStep,
    onboardingStatus,
    transitionTo,
    wearableSetupCompleted
  ]);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled().then((reduceMotion) => {
      if (!mounted) return;
      setReducedMotion(reduceMotion);
      setMotionPreferenceResolved(true);
    });

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const subscription = player.addListener('statusChange', ({ status }) => {
      if (status === 'error') setVideoFailed(true);
    });

    return () => subscription.remove();
  }, [player]);

  useEffect(() => {
    if (!motionPreferenceResolved || reducedMotion || videoFailed) {
      player.pause();
      return undefined;
    }

    player.play();

    // useVideoPlayer releases its native SharedObject automatically on unmount.
    // Calling pause from this effect's cleanup can therefore target an already
    // released native player during the Splash-to-app transition.
    return undefined;
  }, [motionPreferenceResolved, player, reducedMotion, videoFailed]);

  const wordmarkReady = baumansLoaded && motionPreferenceResolved;

  useEffect(() => {
    if (!wordmarkReady) return undefined;

    const animation = Animated.timing(logoOpacity, {
      toValue: 1,
      duration: reducedMotion ? 320 : LOGO_ANIMATION_DURATION,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true
    });
    animation.start();

    return () => {
      animation.stop();
      logoOpacity.stopAnimation();
    };
  }, [logoOpacity, reducedMotion, wordmarkReady]);

  useEffect(() => {
    if (!wordmarkReady) return undefined;
    const minimumDurationTimer = setTimeout(() => {
      setMinimumDurationElapsed(true);
      requestExit(false);
    }, SPLASH_MIN_DURATION_MS);

    return () => {
      clearTimeout(minimumDurationTimer);
    };
  }, [requestExit, wordmarkReady]);

  useEffect(() => {
    const maximumDurationTimer = setTimeout(() => requestExit(true), SPLASH_MAX_DURATION_MS);

    return () => clearTimeout(maximumDurationTimer);
  }, [requestExit]);

  useEffect(() => () => screenOpacity.stopAnimation(), [screenOpacity]);

  useEffect(() => {
    if (
      !exitRequested ||
      navigated.current ||
      (!bootstrapped && !forceExit) ||
      (wordmarkReady && !minimumDurationElapsed)
    ) return;
    navigated.current = true;
    void resolveAndNavigate();
  }, [
    bootstrapped,
    exitRequested,
    forceExit,
    isAuthenticated,
    minimumDurationElapsed,
    onboardingStatus,
    resolveAndNavigate,
    wordmarkReady
  ]);

  const logoWidth = Math.min(width * 0.72, 480);
  const logoHeight = logoWidth * (108 / 360);
  const logoTop = Math.max(0, (height - logoHeight) / 2);

  return (
    <Animated.View style={[styles.screen, { opacity: screenOpacity }]}>
      <StatusBar style="light" translucent backgroundColor="transparent" />
      {!reducedMotion && !videoFailed ? (
        <VideoView
          style={styles.video}
          player={player}
          contentFit="cover"
          nativeControls={false}
          surfaceType="textureView"
        />
      ) : null}
      <Animated.View pointerEvents="none" style={styles.videoOverlay} />
      <Animated.View
        pointerEvents="none"
        style={[
          styles.logo,
          {
            top: logoTop,
            width: logoWidth,
            opacity: logoOpacity
          }
        ]}
      >
        {wordmarkReady ? <ZestivaWordmark width={logoWidth} reducedMotion={reducedMotion} /> : null}
      </Animated.View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#000000',
    overflow: 'hidden'
  },
  video: {
    ...StyleSheet.absoluteFillObject
  },
  videoOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.7)'
  },
  logo: {
    position: 'absolute',
    alignSelf: 'center',
    aspectRatio: 360 / 108,
    zIndex: 1
  }
});
