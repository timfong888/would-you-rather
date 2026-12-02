import React from 'react';
import { View, Platform } from 'react-native';

interface BrandMarkProps {
  size?: number;
}

/**
 * Split-path brand mark — a miniature version of the app icon (Y-fork on indigo).
 * Decorative only: hidden from VoiceOver and screen readers.
 */
export default function BrandMark({ size = 28 }: BrandMarkProps) {
  const u = size / 28;

  const webA11y = Platform.OS === 'web' ? { 'aria-hidden': true } : {};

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
          backgroundColor: '#1A237E',
          borderRadius: 5 * u,
        }}
      />

      {/* Stem: vertical bar from bottom-centre up to fork point */}
      <View
        style={{
          position: 'absolute',
          width: 2.5 * u,
          height: 8 * u,
          backgroundColor: '#FFFFFF',
          borderRadius: 1.5 * u,
          bottom: 3 * u,
          left: (size / 2) - (1.25 * u),
        }}
      />

      {/* Left arm: angled from fork point toward upper-left */}
      <View
        style={{
          position: 'absolute',
          width: 2.5 * u,
          height: 9 * u,
          backgroundColor: '#FFFFFF',
          borderRadius: 1.5 * u,
          bottom: 9 * u,
          left: (size / 2) - (8 * u),
          transform: [{ rotate: '-35deg' }],
        }}
      />

      {/* Right arm: angled from fork point toward upper-right */}
      <View
        style={{
          position: 'absolute',
          width: 2.5 * u,
          height: 9 * u,
          backgroundColor: '#FFFFFF',
          borderRadius: 1.5 * u,
          bottom: 9 * u,
          right: (size / 2) - (8 * u),
          transform: [{ rotate: '35deg' }],
        }}
      />

      {/* Left dot: coral */}
      <View
        style={{
          position: 'absolute',
          width: 5.5 * u,
          height: 5.5 * u,
          backgroundColor: '#FF6B6B',
          borderRadius: (5.5 * u) / 2,
          top: 1.5 * u,
          left: 1.5 * u,
        }}
      />

      {/* Right dot: teal */}
      <View
        style={{
          position: 'absolute',
          width: 5.5 * u,
          height: 5.5 * u,
          backgroundColor: '#4ECDC4',
          borderRadius: (5.5 * u) / 2,
          top: 1.5 * u,
          right: 1.5 * u,
        }}
      />
    </View>
  );
}
