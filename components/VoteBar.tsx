import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, Animated } from 'react-native';
import { FONTS, SPACING, RADIUS, type ThemeColors } from '@/constants/theme';
import { useThemedStyles, useTheme } from '@/contexts/ThemeContext';
import { optionPaletteForTheme } from '@/lib/ctaContrast';

interface VoteBarProps {
  label: 'A' | 'B';
  text: string;
  /** Real share of voters (0-100). Omit while there is no result to show (#65). */
  percent?: number;
  /** Real number of votes behind `percent`. */
  total?: number;
  userVoted: boolean;
  animate?: boolean;
}

export default function VoteBar({
  label,
  text,
  percent,
  total,
  userVoted,
  animate = true,
}: VoteBarProps) {
  const { styles, colors } = useThemedStyles(makeStyles);
  const { isDark } = useTheme();
  const optPal = optionPaletteForTheme(isDark);

  const isA = label === 'A';
  const fillColor = isA ? optPal.solidFillA : optPal.solidFillB;
  const textColor = isA ? optPal.textA : optPal.textB;
  const borderColor = isA ? optPal.borderA : optPal.borderB;
  const onFill = isA ? optPal.onFillA : optPal.onFillB;
  const hasResult = percent !== undefined;
  const percentage = percent ?? 0;
  const widthAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (animate) {
      Animated.timing(widthAnim, {
        toValue: percentage,
        duration: 800,
        delay: isA ? 0 : 100,
        useNativeDriver: false,
      }).start();
    } else {
      widthAnim.setValue(percentage);
    }
  }, [percentage, animate]);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.labelRow}>
          <View style={[styles.badge, { backgroundColor: fillColor }]}>
            <Text style={[styles.badgeText, { color: onFill }]}>{label}</Text>
          </View>
          <Text style={styles.optionText} numberOfLines={2}>
            {text}
          </Text>
        </View>
        <View style={styles.rightCol}>
          {hasResult && <Text style={[styles.percentage, { color: textColor }]}>{percentage}%</Text>}
          {userVoted && (
            <View style={[styles.yourChoicePill, { borderColor: borderColor }]}>
              <Text style={[styles.yourChoiceText, { color: textColor }]}>YOUR CHOICE</Text>
            </View>
          )}
        </View>
      </View>

      {hasResult && (
      <View style={styles.barTrack}>
        <Animated.View
          style={[
            styles.barFill,
            {
              backgroundColor: fillColor,
              width: widthAnim.interpolate({
                inputRange: [0, 100],
                outputRange: ['0%', '100%'],
              }),
            },
          ]}
        />
      </View>
      )}

      {hasResult && total !== undefined && (
        <Text style={styles.voteCount}>
          GLOBAL VOTE · {total.toLocaleString()} players
        </Text>
      )}
    </View>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: {
      gap: SPACING.sm,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      justifyContent: 'space-between',
      gap: SPACING.sm,
    },
    labelRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      flex: 1,
    },
    badge: {
      width: 28,
      height: 28,
      borderRadius: RADIUS.full,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    badgeText: {
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.bold,
    },
    optionText: {
      color: colors.text,
      fontSize: FONTS.sizes.md,
      fontWeight: FONTS.weights.medium,
      flex: 1,
      lineHeight: 20,
    },
    rightCol: {
      alignItems: 'flex-end',
      gap: 4,
      flexShrink: 0,
    },
    percentage: {
      fontSize: FONTS.sizes.xl,
      fontWeight: FONTS.weights.extrabold,
    },
    yourChoicePill: {
      borderWidth: 1,
      borderRadius: RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 2,
    },
    yourChoiceText: {
      fontSize: 9,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 1,
    },
    barTrack: {
      height: 10,
      backgroundColor: colors.surfaceLight,
      borderRadius: RADIUS.full,
      overflow: 'hidden',
    },
    barFill: {
      height: '100%',
      borderRadius: RADIUS.full,
    },
    voteCount: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.sm,
    },
  });
}
