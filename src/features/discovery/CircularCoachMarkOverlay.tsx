import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, Mask, Rect } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getThemeColors, spacing, typography } from '../../design/tokens';
import type { ThemeMode } from '../../types';
import { calculateCoachMarkGeometry } from './geometry';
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
  const entrance = useRef(new Animated.Value(0)).current;
  const ripple = useRef(new Animated.Value(0)).current;
  const [mounted, setMounted] = useState(visible);
  const [snapshot, setSnapshot] = useState<{ target: AnchorRect; step: DiscoveryStep } | null>(
    target && step ? { target, step } : null
  );
  const renderTarget = target ?? snapshot?.target ?? null;
  const renderStep = step ?? snapshot?.step ?? null;
  const geometry = useMemo(
    () => renderTarget ? calculateCoachMarkGeometry(renderTarget, viewport, insets) : null,
    [insets, renderTarget, viewport]
  );

  useEffect(() => {
    if (!visible || !target || !step || !geometry) {
      if (!mounted) return;
      ripple.stopAnimation();
      const exitAnimation = Animated.timing(entrance, {
        toValue: 0,
        duration: reduceMotion ? 0 : 180,
        useNativeDriver: true
      });
      exitAnimation.start(({ finished }) => {
        if (finished) setMounted(false);
      });
      return () => exitAnimation.stop();
    }
    setSnapshot({ target, step });
    setMounted(true);
    entrance.setValue(reduceMotion ? 1 : 0);
    ripple.setValue(0);
    const entranceAnimation = Animated.timing(entrance, {
      toValue: 1,
      duration: reduceMotion ? 0 : 280,
      useNativeDriver: true
    });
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
  }, [entrance, geometry, mounted, reduceMotion, ripple, step, target, visible]);

  if ((!mounted && !visible) || !renderTarget || !renderStep || !geometry) return null;

  const rippleRadius = ripple.interpolate({
    inputRange: [0, 1],
    outputRange: [geometry.spotlightRadius + 8, geometry.spotlightRadius + 30]
  });
  const rippleOpacity = ripple.interpolate({ inputRange: [0, 0.72, 1], outputRange: [0.7, 0.18, 0] });

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill} accessibilityViewIsModal={false}>
      <Animated.View
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { opacity: entrance, transform: [{ scale: entrance.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }] }]}
      >
        <Svg width={viewport.width} height={viewport.height}>
          <Defs>
            <Mask id="discovery-cutout">
              <Rect x={0} y={0} width={viewport.width} height={viewport.height} fill="white" />
              <Circle cx={geometry.targetCenterX} cy={geometry.targetCenterY} r={geometry.spotlightRadius} fill="black" />
            </Mask>
          </Defs>
          <Rect x={0} y={0} width={viewport.width} height={viewport.height} fill={palette.overlay} mask="url(#discovery-cutout)" />
          <Circle
            cx={geometry.outerCenterX}
            cy={geometry.outerCenterY}
            r={geometry.outerRadius}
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
            opacity: entrance
          }
        ]}
      >
        <Text accessibilityRole="header" style={[styles.title, { color: palette.white }]}>{renderStep.title}</Text>
        <Text style={[styles.body, { color: palette.white }]}>{renderStep.body}</Text>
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
