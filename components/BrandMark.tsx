import React from 'react';
import { View, Platform } from 'react-native';

interface BrandMarkProps {
  size?: number;
}

/**
 * Two-bubbles brand mark (concept E) — coral and teal speech bubbles on deep navy.
 * Each bubble pairs a circle with an outward-pointing tail, mirroring the
 * 1024×1024 SVG geometry in BubbleCoral.svg / BubbleTeal.svg.
 * Decorative only: hidden from VoiceOver and screen readers.
 */
export default function BrandMark({ size = 28 }: BrandMarkProps) {
  const u = size / 28;
  // scale maps 1024-canvas SVG coordinates to the size×size viewport
  const scale = size / 1024;

  const webA11y = Platform.OS === 'web' ? { 'aria-hidden': true } : {};

  // Bubble geometry from SVG: circles r=256, centres at (380,490) and (644,490).
  const r = 256 * scale;
  const topOffset = 234 * scale; // cy - r = 490 - 256

  // Tail geometry from SVG polygons.
  // Coral tail: 380,730  300,870  460,760 — right-triangle approx: left=300, top=730, w=160, h=140
  // Teal tail:  644,730  564,760  724,870 — right-triangle approx: left=564, top=730, w=160, h=140
  // Render each tail BEFORE its circle so the circle overlaps the tail at the join.
  const tailH = 140 * scale;
  const tailW = 160 * scale;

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

      {/* Coral tail (lower-left) — behind coral circle */}
      <View
        style={{
          position: 'absolute',
          width: 0, height: 0, borderStyle: 'solid',
          borderTopWidth: tailH,
          borderRightWidth: tailW,
          borderTopColor: '#FF6B6B',
          borderRightColor: 'transparent',
          left: 300 * scale,
          top: 730 * scale,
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
          left: (380 - 256) * scale,
          top: topOffset,
        }}
      />

      {/* Teal tail (lower-right) — behind teal circle */}
      <View
        style={{
          position: 'absolute',
          width: 0, height: 0, borderStyle: 'solid',
          borderTopWidth: tailH,
          borderLeftWidth: tailW,
          borderTopColor: '#4ECDC4',
          borderLeftColor: 'transparent',
          left: 564 * scale,
          top: 730 * scale,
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
          left: (644 - 256) * scale,
          top: topOffset,
        }}
      />
    </View>
  );
}
