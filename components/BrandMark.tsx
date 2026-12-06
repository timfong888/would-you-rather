import React, { useId } from 'react';
import { Platform } from 'react-native';
import Svg, {
  Defs,
  LinearGradient,
  RadialGradient,
  Stop,
  Rect,
  Circle,
  Polygon,
  Ellipse,
} from 'react-native-svg';

interface BrandMarkProps {
  size?: number;
  /** Show the navy rounded-rect background. False by default (in-app use). Set true only for icon renders. */
  background?: boolean;
}

/**
 * Two-bubbles brand mark (concept E) — coral and teal speech bubbles with tails.
 * By default renders on a transparent background (in-app use).
 * Pass background={true} for icon renders that need the navy tile.
 *
 * SVG geometry mirrors the layer SVGs in design/icon/two-bubbles/two-bubbles.icon/:
 *   coral  → circle cx=380 cy=490 r=256, tail polygon {380,730 300,870 460,760}
 *   teal   → circle cx=644 cy=490 r=256, tail polygon {644,730 564,760 724,870}
 * on a 1024×1024 canvas.
 */
export default function BrandMark({ size = 28, background = false }: BrandMarkProps) {
  const webA11y = Platform.OS === 'web' ? { 'aria-hidden': true } : {};
  // Unique per-instance IDs prevent gradient collisions when multiple marks appear on one page (issue 455).
  const uid = useId();
  const bgId = `${uid}-bg`;
  const coralGlossId = `${uid}-coralGloss`;
  const tealGlossId = `${uid}-tealGloss`;

  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 1024 1024"
      accessible={false}
      accessibilityElementsHidden={true}
      importantForAccessibility="no-hide-descendants"
      {...(webA11y as object)}
    >
      <Defs>
        {background && (
          <LinearGradient id={bgId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#293EBC" />
            <Stop offset="1" stopColor="#141D65" />
          </LinearGradient>
        )}

        {/* Glass gloss for coral bubble: white radial in upper-left quadrant */}
        <RadialGradient
          id={coralGlossId}
          cx="0.38"
          cy="0.3"
          r="0.55"
          fx="0.38"
          fy="0.3"
          gradientUnits="objectBoundingBox"
        >
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.45" />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </RadialGradient>

        {/* Glass gloss for teal bubble: white radial in upper-right quadrant */}
        <RadialGradient
          id={tealGlossId}
          cx="0.62"
          cy="0.3"
          r="0.55"
          fx="0.62"
          fy="0.3"
          gradientUnits="objectBoundingBox"
        >
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity="0.45" />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </RadialGradient>
      </Defs>

      {/* Background: rounded square, blue→indigo gradient — only for icon renders */}
      {background && (
        <Rect width="1024" height="1024" rx="90" ry="90" fill={`url(#${bgId})`} testID="brandmark-background" />
      )}

      {/* Coral speech bubble (left / behind) */}
      <Circle cx="380" cy="490" r="256" fill="#FF6B6B" />
      <Polygon points="380,730 300,870 460,760" fill="#FF6B6B" />
      {/* Coral gloss overlay */}
      <Ellipse cx="330" cy="390" rx="145" ry="95" fill={`url(#${coralGlossId})`} />

      {/* Teal speech bubble (right / in front — drawn after coral so it renders on top) */}
      <Circle cx="644" cy="490" r="256" fill="#4ECDC4" />
      <Polygon points="644,730 564,760 724,870" fill="#4ECDC4" />
      {/* Teal gloss overlay */}
      <Ellipse cx="694" cy="390" rx="145" ry="95" fill={`url(#${tealGlossId})`} />
    </Svg>
  );
}
