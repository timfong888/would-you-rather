import React, { useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Platform,
} from 'react-native';
import { useRouter, useFocusEffect } from 'expo-router';
import { FONTS, SPACING, RADIUS, type ThemeColors } from '@/constants/theme';
import { CATEGORIES, FREE_QUESTION_COUNT, getCategoryQuestions } from '@/constants/questions';
import { useAnsweredQuestions } from '@/hooks/useAnsweredQuestions';
import { COPY } from '@/constants/copy';
import { SEO, SITE_URL } from '@/constants/config';
import PageHead from '@/components/PageHead';
import JsonLd from '@/components/JsonLd';
import { categoriesIndexJsonLd } from '@/lib/seo';
import { useThemedStyles } from '@/contexts/ThemeContext';
import ModeSwitch from '@/components/ModeSwitch';
import { categoriesForMode } from '@/lib/browse';
import { categoryUnlockSummary } from '@/lib/categoryAccess';
import { useUnlocked } from '@/contexts/UnlockedContext';

// Grown-ups mode: adult categories only. Kids and teen categories live under With kids (/kids).
const GROWNUP = categoriesForMode('grownups', CATEGORIES);
const FEATURED = GROWNUP.filter((c) => c.featured);
const ALL = GROWNUP;

export default function CategoriesScreen() {
  const router = useRouter();
  const { styles } = useThemedStyles(makeStyles);
  const { answered, refresh } = useAnsweredQuestions();
  const { openTranches } = useUnlocked();
  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  // Real per-category progress (this screen previously showed mock numbers).
  const progressFor = (catId: (typeof CATEGORIES)[number]['id']) => {
    const qs = getCategoryQuestions(catId);
    const answeredCount = qs.filter((q) => answered[q.id] !== undefined).length;
    return { total: qs.length, unanswered: qs.length - answeredCount };
  };

  const pageTitle = 'Browse Categories — Would You Rather?';
  const pageDescription = `Choose from ${GROWNUP.length} categories of Would You Rather dilemmas — from Moral Compass to Tech Dystopia. ${FREE_QUESTION_COUNT} free questions in every category.`;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <PageHead
        title={pageTitle}
        description={pageDescription}
        canonicalUrl={`${SITE_URL}/categories`}
      />
      <JsonLd data={categoriesIndexJsonLd(CATEGORIES)} />
      <ModeSwitch mode="grownups" />
      {/* App Header */}
      <View style={styles.header}>
        <Text style={styles.appTitle}>WOULD YOU RATHER</Text>
        <Text style={styles.screenTitle}>· SELECT YOUR CATEGORY ·</Text>
      </View>

      {/* Trial Banner */}
      <View style={styles.trialBanner}>
        <Text style={styles.trialBannerText}>{COPY.freeBanner(FREE_QUESTION_COUNT)}</Text>
      </View>

      {/* Featured Section */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>FEATURED</Text>

        <View style={styles.featuredRow}>
          {FEATURED.map((cat) => {
            const { total, unanswered } = progressFor(cat.id);
            const unlock = categoryUnlockSummary(openTranches(cat), cat);
            return (
              <Pressable
                key={cat.id}
                onPress={() => router.push(`/categories/${cat.id}`)}
                style={({ pressed }) => [
                  styles.featuredCard,
                  { borderColor: `${cat.color}40` },
                  pressed && { opacity: 0.8, transform: [{ scale: 0.97 }] },
                ]}
              >
                <View style={[styles.featuredIconBox, { backgroundColor: cat.color }]}>
                  <Text style={styles.featuredEmoji}>{cat.emoji}</Text>
                </View>
                <Text style={[styles.featuredName, { color: cat.color }]}>
                  {cat.label.toUpperCase()}
                </Text>
                <Text style={styles.featuredCount}>{unanswered} of {total} unanswered</Text>
                <View style={[styles.unlockPill, unlock.kind === 'freeOnly' ? styles.freePill : styles.unlockedPill]}>
                  <Text style={[styles.unlockPillText, unlock.kind === 'freeOnly' ? styles.freePillText : styles.unlockedPillText]}>
                    {unlock.kind === 'freeOnly' ? 'FREE ONLY' : unlock.kind === 'fullyUnlocked' ? 'FULLY UNLOCKED' : 'UNLOCKED'}
                  </Text>
                </View>
                <Text style={styles.featuredFreeHint}>
                  {unlock.kind === 'freeOnly'
                    ? `${unlock.openCount} free · ${unlock.moreComing ? 'More coming' : `${unlock.totalCount - unlock.openCount} more to unlock`}`
                    : unlock.kind === 'fullyUnlocked' ? 'All open' : `${unlock.openCount} of ${unlock.totalCount} open${unlock.moreComing ? ' · More coming' : ''}`}
                </Text>
                {unlock.kind !== 'freeOnly' ? <View style={styles.featuredProgressTrack}><View style={[styles.progressFill, { width: `${(unlock.openCount / unlock.totalCount) * 100}%` }]} /></View> : null}
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* All Categories Section */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>ALL CATEGORIES</Text>

        <View style={styles.allList}>
          {ALL.map((cat) => {
            const { total, unanswered } = progressFor(cat.id);
            const unlock = categoryUnlockSummary(openTranches(cat), cat);
            return (
              <Pressable
                key={cat.id}
                onPress={() => router.push(`/categories/${cat.id}`)}
                style={({ pressed }) => [
                  styles.categoryRow,
                  pressed && { opacity: 0.8 },
                ]}
              >
                <View style={[styles.rowIconBox, { backgroundColor: cat.color }]}>
                  <Text style={styles.rowEmoji}>{cat.emoji}</Text>
                </View>
                <View style={styles.rowText}>
                  <Text style={styles.rowName}>{cat.label.toUpperCase()}</Text>
                  <Text style={styles.rowCount}>{unanswered} of {total} unanswered</Text>
                  <Text style={styles.rowFreeHint}>
                    {unlock.kind === 'freeOnly'
                      ? `${unlock.openCount} free · ${unlock.moreComing ? 'More coming' : `${unlock.totalCount - unlock.openCount} more to unlock`}`
                      : unlock.kind === 'fullyUnlocked' ? 'All open' : `${unlock.openCount} of ${unlock.totalCount} open${unlock.moreComing ? ' · More coming' : ''}`}
                  </Text>
                  {unlock.kind !== 'freeOnly' ? <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${(unlock.openCount / unlock.totalCount) * 100}%` }]} /></View> : null}
                </View>
                <View style={styles.rowRight}>
                  <View style={[styles.unlockPill, unlock.kind === 'freeOnly' ? styles.freePill : styles.unlockedPill]}>
                    <Text style={[styles.unlockPillText, unlock.kind === 'freeOnly' ? styles.freePillText : styles.unlockedPillText]}>
                      {unlock.kind === 'freeOnly' ? 'FREE ONLY' : unlock.kind === 'fullyUnlocked' ? 'FULLY UNLOCKED' : 'UNLOCKED'}
                    </Text>
                  </View>
                  <Text style={styles.chevron}>›</Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={{ height: SPACING.xxl }} />
    </ScrollView>
  );
}

function makeStyles(colors: ThemeColors) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      padding: SPACING.lg,
      gap: SPACING.lg,
    },
    header: {
      alignItems: 'center',
      gap: SPACING.xs,
      paddingTop: SPACING.md,
    },
    appTitle: {
      color: colors.text,
      fontSize: FONTS.sizes.xxl,
      fontWeight: FONTS.weights.black,
      letterSpacing: 4,
      textAlign: 'center',
    },
    screenTitle: {
      color: colors.magenta,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.bold,
      letterSpacing: 2,
      textAlign: 'center',
    },
    trialBanner: {
      backgroundColor: colors.trialBannerBg,
      borderRadius: RADIUS.md,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
    },
    trialBannerText: {
      color: colors.trialBannerText,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.medium,
      textAlign: 'center',
      lineHeight: 20,
    },
    section: {
      gap: SPACING.md,
    },
    sectionLabel: {
      color: colors.magenta,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 3,
      textAlign: 'center',
    },
    featuredRow: {
      flexDirection: 'row',
      gap: SPACING.sm,
    },
    featuredCard: {
      flex: 1,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderRadius: RADIUS.lg,
      padding: SPACING.md,
      alignItems: 'center',
      gap: SPACING.xs,
      ...Platform.select({
        web: {
          cursor: 'pointer',
          transition: 'all 0.2s ease',
          boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
        },
      }),
    },
    featuredIconBox: {
      width: 48,
      height: 48,
      borderRadius: RADIUS.md,
      alignItems: 'center',
      justifyContent: 'center',
    },
    featuredEmoji: {
      fontSize: 24,
    },
    featuredName: {
      fontSize: 10,
      fontWeight: FONTS.weights.extrabold,
      textAlign: 'center',
      letterSpacing: 1,
    },
    featuredCount: {
      color: colors.textMuted,
      fontSize: 10,
      fontWeight: FONTS.weights.semibold,
      letterSpacing: 0.5,
    },
    featuredFreeHint: {
      color: colors.magenta,
      fontSize: 9,
      textAlign: 'center',
      lineHeight: 14,
    },
    featuredProgressTrack: {
      width: '100%',
      height: 4,
      borderRadius: RADIUS.full,
      backgroundColor: colors.border,
      overflow: 'hidden',
      marginTop: 2,
    },
    allList: {
      gap: SPACING.sm,
    },
    categoryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: RADIUS.lg,
      padding: SPACING.md,
      gap: SPACING.md,
      borderWidth: 1,
      borderColor: colors.border,
      ...Platform.select({
        web: {
          cursor: 'pointer',
          transition: 'all 0.15s ease',
          boxShadow: '0 2px 6px rgba(0,0,0,0.06)',
        },
      }),
    },
    rowIconBox: {
      width: 52,
      height: 52,
      borderRadius: RADIUS.md,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    rowEmoji: {
      fontSize: 26,
    },
    rowText: {
      flex: 1,
      gap: 2,
    },
    rowName: {
      color: colors.text,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 1,
    },
    rowCount: {
      color: colors.textMuted,
      fontSize: FONTS.sizes.xs,
      fontWeight: FONTS.weights.semibold,
      letterSpacing: 0.5,
    },
    rowFreeHint: {
      color: colors.magenta,
      fontSize: 10,
      marginTop: 2,
    },
    progressTrack: {
      height: 4,
      borderRadius: RADIUS.full,
      backgroundColor: colors.border,
      overflow: 'hidden',
      marginTop: 4,
    },
    progressFill: {
      height: '100%',
      backgroundColor: colors.premium,
      borderRadius: RADIUS.full,
    },
    rowRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      flexShrink: 0,
    },
    chevron: {
      color: colors.textMuted,
      fontSize: FONTS.sizes.xl,
      fontWeight: FONTS.weights.bold,
    },
    premiumPill: {
      backgroundColor: colors.premiumBg,
      borderWidth: 1,
      borderColor: colors.premium,
      borderRadius: RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 2,
    },
    premiumPillText: {
      color: colors.premium,
      fontSize: 9,
      fontWeight: FONTS.weights.bold,
      letterSpacing: 0.5,
    },
    freePill: {
      backgroundColor: colors.freeBg,
      borderWidth: 1,
      borderColor: colors.free,
      borderRadius: RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 2,
    },
    freePillText: {
      color: colors.free,
      fontSize: 9,
      fontWeight: FONTS.weights.bold,
      letterSpacing: 0.5,
    },
    unlockPill: {
      borderWidth: 1,
      borderRadius: RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 2,
    },
    unlockPillText: {
      fontSize: 9,
      fontWeight: FONTS.weights.bold,
      letterSpacing: 0.5,
    },
    unlockedPill: {
      backgroundColor: colors.premiumBg,
      borderColor: colors.premium,
    },
    unlockedPillText: {
      color: colors.premium,
    },
  });
}
