import React from 'react';
import { View, Platform } from 'react-native';

interface BrandMarkProps {
  size?: number;
}

/**
 * Two-bubbles brand mark (concept E) — coral and teal speech bubbles on deep navy.
 * Decorative only: hidden from VoiceOver and screen readers.
 */
export default function BrandMark({ size = 28 }: BrandMarkProps) {
  const u = size / 28;

  const webA11y = Platform.OS === 'web' ? { 'aria-hidden': true } : {};

  // Bubble geometry: mirrors the 1024×1024 icon canvas (circles at x=380 and x=644, r=256).
  // At 28 px: radius ≈ 7 u, left-centre ≈ 10.4 u, right-centre ≈ 17.6 u.
  const r = 7 * u;
  const topOffset = 7 * u;

  return (
    <View
      style={{ width: size, height: size, position: 'relative' }}
      accessible={false}
      accessibilityElementsHidden={true}
      importantForAccessibility="no-hide-descendants"
      {...webA11y}
    >
      {/* Background square */}
      <View
        style={{
          position: 'absolute',
          top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: '#0D1B2A',
          borderRadius: 5 * u,
        }}
      />

      {/* Coral bubble (left / behind) */}
      <View
        style={{
          position: 'absolute',
          width: r * 2,
          height: r * 2,
          borderRadius: r,
          backgroundColor: '#FF6B6B',
          left: 10.4 * u - r,
          top: topOffset,
        }}
      />

      {/* Teal bubble (right / in front — drawn after coral so it renders on top) */}
      <View
        style={{
          position: 'absolute',
          width: r * 2,
          height: r * 2,
          borderRadius: r,
          backgroundColor: '#4ECDC4',
          left: 17.6 * u - r,
          top: topOffset,
        }}
      />
    </View>
  );
}
