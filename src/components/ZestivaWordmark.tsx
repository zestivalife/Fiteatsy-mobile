import React, { useEffect, useRef, useState } from 'react';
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

type GradientCoordinates = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};

const GRADIENT_PATH: readonly GradientCoordinates[] = [
  { x1: WORDMARK_WIDTH / 2, y1: 0, x2: WORDMARK_WIDTH / 2, y2: WORDMARK_HEIGHT },
  { x1: WORDMARK_WIDTH, y1: WORDMARK_HEIGHT, x2: 0, y2: 0 },
  { x1: 0, y1: WORDMARK_HEIGHT, x2: WORDMARK_WIDTH, y2: 0 },
  { x1: WORDMARK_WIDTH / 2, y1: 0, x2: WORDMARK_WIDTH / 2, y2: WORDMARK_HEIGHT }
];

const interpolateCoordinate = (from: number, to: number, progress: number) =>
  from + (to - from) * progress;

/**
 * React Native SVG reliably redraws numeric gradient props. Keeping the
 * interpolation in React state avoids relying on unsupported Animated SVG
 * property propagation on native renderers.
 */
export const getZestivaGradientCoordinates = (animationProgress: number): GradientCoordinates => {
  const normalized = Math.min(Math.max(animationProgress, 0), 1);
  const segment = Math.min(Math.floor(normalized * 3), 2);
  const segmentProgress = normalized === 1 ? 1 : normalized * 3 - segment;
  const from = GRADIENT_PATH[segment];
  const to = GRADIENT_PATH[segment + 1];

  return {
    x1: interpolateCoordinate(from.x1, to.x1, segmentProgress),
    y1: interpolateCoordinate(from.y1, to.y1, segmentProgress),
    x2: interpolateCoordinate(from.x2, to.x2, segmentProgress),
    y2: interpolateCoordinate(from.y2, to.y2, segmentProgress)
  };
};

/**
 * A stationary, type-rendered brand mark. Both words share one animated SVG
 * gradient so only colour moves across the approved Zestiva LIFE composition.
 */
export const ZestivaWordmark = ({ width, reducedMotion, style }: Props) => {
  const progress = useRef(new Animated.Value(0)).current;
  const [gradientProgress, setGradientProgress] = useState(0);
  const gradientCoordinates = getZestivaGradientCoordinates(gradientProgress);

  useEffect(() => {
    progress.stopAnimation();
    progress.setValue(0);
    setGradientProgress(0);
    if (reducedMotion) return undefined;

    const listenerId = progress.addListener(({ value }) => setGradientProgress(value));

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
      progress.removeListener(listenerId);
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
        <LinearGradient
          id="zestivaLifePastelGradient"
          gradientUnits="userSpaceOnUse"
          x1={gradientCoordinates.x1}
          y1={gradientCoordinates.y1}
          x2={gradientCoordinates.x2}
          y2={gradientCoordinates.y2}
        >
          <Stop offset="0" stopColor="#FFB5C5" />
          <Stop offset="0.17" stopColor="#FFD0B0" />
          <Stop offset="0.33" stopColor="#FFF0B5" />
          <Stop offset="0.5" stopColor="#B9EFD0" />
          <Stop offset="0.67" stopColor="#B8E5FA" />
          <Stop offset="0.83" stopColor="#C5C4FA" />
          <Stop offset="1" stopColor="#E6C2F5" />
        </LinearGradient>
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
