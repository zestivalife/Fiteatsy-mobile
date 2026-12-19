import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleProp, ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Stop, Text as SvgText } from 'react-native-svg';
import { baumansFontFamilies } from '../design/fonts';

type Props = {
  width: number;
  reducedMotion: boolean;
  style?: StyleProp<ViewStyle>;
};

export const ZESTIVA_GRADIENT_LOOP_MS = 5_000;

const WORDMARK_WIDTH = 360;
const WORDMARK_HEIGHT = 108;
const MAIN_WORDMARK_SIZE = 66;
const MAIN_WORDMARK_LETTER_SPACING = -1;
const LIFE_WORDMARK_SIZE = 12;
const LIFE_WORDMARK_LETTER_SPACING = 6;
const WORDMARK_VERTICAL_SPACING = 5;
const MAIN_WORDMARK_CENTER_Y = 38;
const LIFE_WORDMARK_CENTER_Y =
  MAIN_WORDMARK_CENTER_Y + MAIN_WORDMARK_SIZE / 2 + WORDMARK_VERTICAL_SPACING + LIFE_WORDMARK_SIZE / 2;
const AnimatedLinearGradient = Animated.createAnimatedComponent(LinearGradient);

/**
 * A stationary, type-rendered brand mark. Both words share one animated SVG
 * gradient so only colour moves across the approved Zestiva LIFE composition.
 */
export const ZestivaWordmark = ({ width, reducedMotion, style }: Props) => {
  const progress = useRef(new Animated.Value(0)).current;
  const gradientX = progress.interpolate({
    inputRange: [0, 1 / 3, 2 / 3, 1],
    outputRange: [WORDMARK_WIDTH / 2, WORDMARK_WIDTH, 0, WORDMARK_WIDTH / 2]
  });
  const gradientY = progress.interpolate({
    inputRange: [0, 1 / 3, 2 / 3, 1],
    outputRange: [0, WORDMARK_HEIGHT, WORDMARK_HEIGHT, 0]
  });
  const gradientEndX = progress.interpolate({
    inputRange: [0, 1 / 3, 2 / 3, 1],
    outputRange: [WORDMARK_WIDTH / 2, 0, WORDMARK_WIDTH, WORDMARK_WIDTH / 2]
  });
  const gradientEndY = progress.interpolate({
    inputRange: [0, 1 / 3, 2 / 3, 1],
    outputRange: [WORDMARK_HEIGHT, 0, 0, WORDMARK_HEIGHT]
  });

  useEffect(() => {
    progress.stopAnimation();
    progress.setValue(0);
    if (reducedMotion) return undefined;

    const animation = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: ZESTIVA_GRADIENT_LOOP_MS,
        easing: Easing.linear,
        useNativeDriver: false
      })
    );
    animation.start();

    return () => {
      animation.stop();
      progress.stopAnimation();
    };
  }, [progress, reducedMotion]);

  return (
    <Svg
      accessible
      accessibilityLabel="Zestiva LIFE"
      accessibilityRole="image"
      width={width}
      height={width * (WORDMARK_HEIGHT / WORDMARK_WIDTH)}
      viewBox={`0 0 ${WORDMARK_WIDTH} ${WORDMARK_HEIGHT}`}
      style={style}
    >
      <Defs>
        <AnimatedLinearGradient
          id="zestivaLifePastelGradient"
          gradientUnits="userSpaceOnUse"
          x1={gradientX}
          y1={gradientY}
          x2={gradientEndX}
          y2={gradientEndY}
        >
          <Stop offset="0" stopColor="#FFB5C5" />
          <Stop offset="0.17" stopColor="#FFD0B0" />
          <Stop offset="0.33" stopColor="#FFF0B5" />
          <Stop offset="0.5" stopColor="#B9EFD0" />
          <Stop offset="0.67" stopColor="#B8E5FA" />
          <Stop offset="0.83" stopColor="#C5C4FA" />
          <Stop offset="1" stopColor="#E6C2F5" />
        </AnimatedLinearGradient>
      </Defs>
      <SvgText
        fill="url(#zestivaLifePastelGradient)"
        fontFamily={baumansFontFamilies.regular}
        fontSize={MAIN_WORDMARK_SIZE}
        letterSpacing={MAIN_WORDMARK_LETTER_SPACING}
        alignmentBaseline="middle"
        textAnchor="middle"
        x={WORDMARK_WIDTH / 2}
        y={MAIN_WORDMARK_CENTER_Y}
      >
        Zestiva
      </SvgText>
      <SvgText
        fill="url(#zestivaLifePastelGradient)"
        fontFamily={baumansFontFamilies.regular}
        fontSize={LIFE_WORDMARK_SIZE}
        letterSpacing={LIFE_WORDMARK_LETTER_SPACING}
        alignmentBaseline="middle"
        textAnchor="middle"
        x={WORDMARK_WIDTH / 2}
        y={LIFE_WORDMARK_CENTER_Y}
      >
        LIFE
      </SvgText>
    </Svg>
  );
};
