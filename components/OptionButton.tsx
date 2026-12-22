import React from 'react';
import {
  Pressable,
  Text,
  StyleSheet,
  View,
  Platform,
} from 'react-native';
import { FONTS, SPACING, RADIUS, type ThemeColors } from '@/constants/theme';
import { useThemedStyles, useTheme } from '@/contexts/ThemeContext';
import { optionPaletteForTheme } from '@/lib/ctaContrast';

interface OptionButtonProps {
  label: 'A' | 'B';
  text: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  /** Real share of voters who chose this option (0-100). Omit to show no result. */
  percentage?: number;
  /** Override the unselected border colour (use palette.border for ≥3:1 contrast). */
  borderColorOverride?: string;
}

export default function OptionButton({
  label,
  text,
  selected,
  onPress,
  disabled,
  percentage,
  borderColorOverride,
}: OptionButtonProps) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const { isDark } = useTheme();
  const optPal = optionPaletteForTheme(isDark);

  const isA = label === 'A';
  const fillColor = isA ? optPal.solidFillA : optPal.solidFillB;
  const textColor = isA ? optPal.textA : optPal.textB;
  const selectedText = isA ? optPal.selectedTextA : optPal.selectedTextB;
  const badgeLabel = isA ? optPal.badgeLabelA : optPal.badgeLabelB;
  const borderColor = isA ? optPal.borderA : optPal.borderB;
  const onFill = isA ? optPal.onFillA : optPal.onFillB;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.container,
        {
          borderColor: selected ? borderColor : (borderColorOverride ?? colors.border),
          backgroundColor: selected ? `${fillColor}15` : colors.surface,
          transform: [{ scale: pressed && !disabled ? 0.98 : 1 }],
        },
      ]}
    >
      <View style={styles.topRow}>
        <View style={[styles.labelBadge, { backgroundColor: selected ? fillColor : `${fillColor}20`, borderWidth: selected ? 0 : 1.5, borderColor: borderColor }]}>
          <Text style={[styles.labelText, { color: selected ? onFill : badgeLabel }]}>
            {label}
          </Text>
        </View>
        <Text style={[styles.optionText, selected && { color: selectedText }]}>
          {text}
        </Text>
      </View>

      {percentage !== undefined && (
        <View style={styles.consensusRow}>
          <View style={styles.consensusBarTrack}>
            <View
              style={[
                styles.consensusBarFill,
                { backgroundColor: `${fillColor}60`, width: `${percentage}%` as any },
              ]}
            />
          </View>
          <Text style={[styles.consensusPct, { color: selected ? selectedText : colors.textSecondary }]}>
            {percentage}%
          </Text>
          <Text style={styles.consensusLabel}>VOTER CONSENSUS</Text>
        </View>
      )}

      {selected && (
        <View style={[styles.selectedBar, { backgroundColor: fillColor }]} />
      )}
    </Pressable>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: {
      borderWidth: 2,
      borderRadius: RADIUS.lg,
      padding: SPACING.md,
      gap: SPACING.sm,
      overflow: 'hidden',
      ...Platform.select({
        web: {
          cursor: 'pointer' as const,
          transition: 'all 0.2s ease',
        },
      }),
    },
    topRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.md,
    },
    labelBadge: {
      width: 36,
      height: 36,
      borderRadius: RADIUS.full,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    labelText: {
      fontSize: FONTS.sizes.md,
      fontWeight: FONTS.weights.extrabold,
    },
    optionText: {
      flex: 1,
      color: colors.text,
      fontSize: FONTS.sizes.md,
      fontWeight: FONTS.weights.medium,
      lineHeight: 22,
    },
    consensusRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      marginTop: 2,
    },
    consensusBarTrack: {
      flex: 1,
      height: 6,
      backgroundColor: colors.surfaceLight,
      borderRadius: RADIUS.full,
      overflow: 'hidden',
    },
    consensusBarFill: {
      height: '100%',
      borderRadius: RADIUS.full,
    },
    consensusPct: {
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.extrabold,
      minWidth: 32,
      textAlign: 'right',
    },
    consensusLabel: {
      color: colors.textSecondary,
      fontSize: 9,
      fontWeight: FONTS.weights.semibold,
      letterSpacing: 0.8,
    },
    selectedBar: {
      position: 'absolute',
      left: 0,
      top: 0,
      bottom: 0,
      width: 4,
      borderTopLeftRadius: RADIUS.lg,
      borderBottomLeftRadius: RADIUS.lg,
    },
  });
}
