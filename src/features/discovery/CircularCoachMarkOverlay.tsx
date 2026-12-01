import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, Mask, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getThemeColors, spacing, typography } from '../../design/tokens';
import type { ThemeMode } from '../../types';
import { calculateCoachMarkGeometry, canResolveCoachMarkGeometry } from './geometry';
import type { AnchorRect, DiscoveryStep } from './types';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

type Props = {
  visible: boolean;
  target: AnchorRect | null;
  step: DiscoveryStep | null;
  themeMode: ThemeMode;
  reduceMotion?: boolean;
  onSkip: () => void;
};

export const CircularCoachMarkOverlay = ({ visible, target, step, themeMode, reduceMotion = false, onSkip }: Props) => {
  const viewport = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const palette = getThemeColors(themeMode);
  const copyOpacity = useRef(new Animated.Value(0)).current;
  const reveal = useRef(new Animated.Value(0)).current;
  const ripple = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(visible);
  const [snapshot, setSnapshot] = useState<{ target: AnchorRect; step: DiscoveryStep } | null>(
    target && step ? { target, step } : null
  );
  const renderTarget = target ?? snapshot?.target ?? null;
  const renderStep = step ?? snapshot?.step ?? null;
  const geometry = useMemo(
    () => renderTarget && canResolveCoachMarkGeometry(renderTarget, viewport, insets)
      ? calculateCoachMarkGeometry(renderTarget, viewport, insets)
      : null,
    [insets, renderTarget, viewport]
  );

  useEffect(() => {
    if (!visible || !target || !step || !geometry) {
      if (!mounted) return;
      ripple.stopAnimation();
      reveal.stopAnimation();
      const exitAnimation = Animated.parallel([
        Animated.timing(copyOpacity, {
          toValue: 0,
          duration: reduceMotion ? 0 : 120,
          useNativeDriver: true
        }),
        Animated.timing(reveal, {
          toValue: 0,
          duration: reduceMotion ? 0 : 180,
          useNativeDriver: false
        })
      ]);
      exitAnimation.start(({ finished }) => {
        if (finished) setMounted(false);
      });
      return () => exitAnimation.stop();
    }
    setSnapshot({ target, step });
    setMounted(true);
    copyOpacity.setValue(reduceMotion ? 1 : 0);
    reveal.setValue(reduceMotion ? 1 : 0);
    ripple.setValue(0);
    const entranceAnimation = Animated.parallel([
      Animated.timing(reveal, {
        toValue: 1,
        duration: reduceMotion ? 0 : 420,
        useNativeDriver: false
      }),
      Animated.timing(copyOpacity, {
        toValue: 1,
        delay: reduceMotion ? 0 : 140,
        duration: reduceMotion ? 0 : 220,
        useNativeDriver: true
      })
    ]);
    const rippleAnimation = Animated.loop(Animated.timing(ripple, {
      toValue: 1,
      duration: reduceMotion ? 1 : 1500,
      useNativeDriver: false
    }));
    entranceAnimation.start();
    if (!reduceMotion) rippleAnimation.start();
    AccessibilityInfo.announceForAccessibility(`${step.title}. ${step.body}`);
    return () => {
      entranceAnimation.stop();
      rippleAnimation.stop();
    };
  }, [copyOpacity, geometry, mounted, reduceMotion, reveal, ripple, step, target, visible]);

  if ((!mounted && !visible) || !renderTarget || !renderStep || !geometry) return null;

  const rippleRadius = ripple.interpolate({
    inputRange: [0, 1],
    outputRange: [geometry.spotlightRadius + 8, geometry.spotlightRadius + 30]
  });
  const rippleOpacity = ripple.interpolate({ inputRange: [0, 0.72, 1], outputRange: [0.7, 0.18, 0] });
  const outerCenterX = reveal.interpolate({
    inputRange: [0, 1],
    outputRange: [geometry.targetCenterX, geometry.outerCenterX]
  });
  const outerCenterY = reveal.interpolate({
    inputRange: [0, 1],
    outputRange: [geometry.targetCenterY, geometry.outerCenterY]
  });
  const outerRadius = reveal.interpolate({
    inputRange: [0, 1],
    outputRange: [geometry.spotlightRadius, geometry.outerRadius]
  });

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill} accessibilityViewIsModal={false}>
      <Animated.View
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
      >
        <Svg width={viewport.width} height={viewport.height}>
          <Defs>
            <Mask id="discovery-cutout">
              <Rect x={0} y={0} width={viewport.width} height={viewport.height} fill="white" />
              <Circle cx={geometry.targetCenterX} cy={geometry.targetCenterY} r={geometry.spotlightRadius} fill="black" />
            </Mask>
          </Defs>
          <Rect x={0} y={0} width={viewport.width} height={viewport.height} fill={palette.overlay} mask="url(#discovery-cutout)" />
          <AnimatedCircle
            cx={outerCenterX}
            cy={outerCenterY}
            r={outerRadius}
            fill={palette.blue}
            fillOpacity={themeMode === 'light' ? 0.94 : 0.88}
            mask="url(#discovery-cutout)"
          />
          <Circle
            cx={geometry.targetCenterX}
            cy={geometry.targetCenterY}
            r={geometry.spotlightRadius + 3}
            fill="transparent"
            stroke={palette.white}
            strokeWidth={2}
            strokeOpacity={0.9}
          />
          <AnimatedCircle
            cx={geometry.targetCenterX}
            cy={geometry.targetCenterY}
            r={rippleRadius}
            fill="transparent"
            stroke={palette.white}
            strokeWidth={2}
            strokeOpacity={rippleOpacity}
          />
        </Svg>
      </Animated.View>

      <Animated.View
        pointerEvents="none"
        style={[
          styles.copy,
          {
            top: geometry.textTop,
            left: geometry.outerCenterX - geometry.textWidth / 2,
            width: geometry.textWidth,
            opacity: copyOpacity
          }
        ]}
      >
        <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} style={[styles.title, { color: palette.white }]}>{renderStep.title}</Text>
        <Text maxFontSizeMultiplier={1.3} style={[styles.body, { color: palette.white }]}>{renderStep.body}</Text>
      </Animated.View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Skip feature guidance for today"
        hitSlop={12}
        onPress={onSkip}
        style={[styles.skip, { top: insets.top + spacing.md, right: spacing.lg }]}
      >
        <Text style={[styles.skipText, { color: palette.white }]}>Skip for today</Text>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  copy: { position: 'absolute', alignItems: 'center', paddingHorizontal: spacing.md },
  title: { ...typography.title, textAlign: 'center' },
  body: { ...typography.bodyMedium, textAlign: 'center', marginTop: spacing.xs },
  skip: { position: 'absolute', minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.sm },
  skipText: { ...typography.bodyStrong, textDecorationLine: 'underline' }
});
