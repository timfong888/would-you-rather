import React, { useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { Link, useRouter, useFocusEffect } from 'expo-router';
import { FONTS, SPACING, RADIUS, type ThemeColors } from '@/constants/theme';
import { CATEGORIES, getCategoryQuestions, getAccessibleQuestions, getFreeQuestionCount, getLockedQuestionCount } from '@/constants/questions';
import { homeBadgeSummary } from '@/lib/categoryAccess';
import ModeSwitch from '@/components/ModeSwitch';
import { categoriesForMode } from '@/lib/browse';
import { COPY } from '@/constants/copy';
import { SEO, SITE_URL } from '@/constants/config';
import PageHead from '@/components/PageHead';
import JsonLd from '@/components/JsonLd';
import { SEO_PAGES } from '@/constants/seoPages';
import { homeJsonLd, categoriesIndexJsonLd } from '@/lib/seo';
import { randomPlayCategories } from '@/lib/nextCategory';
import { useThemedStyles } from '@/contexts/ThemeContext';
import { useUnlocked } from '@/contexts/UnlockedContext';
import ThemeToggle from '@/components/ThemeToggle';
import BrandMark from '@/components/BrandMark';
import SafeScrollView from '@/components/SafeScrollView';
import VersionText from '@/components/VersionText';
import { useAnsweredQuestions } from '@/hooks/useAnsweredQuestions';

/** Grown-ups mode lists adult categories only; kids and teen categories live under With kids (/kids). */
const GROWNUP_CATEGORIES = categoriesForMode('grownups', CATEGORIES);

// react-native-web turns role="heading" + aria-level into a real <h1>/<h2>.
const h1 = { role: 'heading', 'aria-level': 1 } as object;
const h2 = { role: 'heading', 'aria-level': 2 } as object;

// Grown-up questions only, so the number matches the grown-up categories listed below (Tim, 2026-11-25).
const TOTAL_QUESTIONS = GROWNUP_CATEGORIES.reduce((sum, c) => sum + getCategoryQuestions(c.id).length, 0);

export default function HomeScreen() {
  const router = useRouter();
  const { width } = useWindowDimensions();
  const { styles } = useThemedStyles((colors) => makeStyles(colors, width), [width]);
  const { openTranches } = useUnlocked();
  const { answered, refresh } = useAnsweredQuestions();
  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  const progressFor = (catId: (typeof CATEGORIES)[number]['id']) => {
    const qs = getCategoryQuestions(catId);
    const answeredCount = qs.filter((q) => answered[q.id] !== undefined).length;
    return { total: qs.length, unanswered: qs.length - answeredCount };
  };

  // Random play only ever lands on a question the user can actually play.
  // The game screen expects the category index, so look the question up in the
  // category list (the playable ones need not be a prefix once tranches exist).
  const navigateToQuestion = (cat: typeof CATEGORIES[number]) => {
    const questions = getAccessibleQuestions(cat, openTranches(cat));
    if (!questions.length) return;
    const q = questions[Math.floor(Math.random() * questions.length)];
    router.push(`/game/${q.id}?cat=${cat.id}&idx=${getCategoryQuestions(cat.id).indexOf(q)}`);
  };

  const handleRandomQuestion = () => {
    const freeCats = randomPlayCategories(GROWNUP_CATEGORIES);
    const cat = freeCats[Math.floor(Math.random() * freeCats.length)];
    navigateToQuestion(cat);
  };

  return (
    <SafeScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <PageHead
        title={SEO.defaultTitle}
        description={SEO.defaultDescription}
        canonicalUrl={SITE_URL}
        twitterCard="summary_large_image"
      />
      <JsonLd data={homeJsonLd(SEO.defaultDescription, GROWNUP_CATEGORIES)} />
      {/* Top bar for headerless home screen */}
      <View style={styles.topBar}>
        <BrandMark size={28} />
        <View style={styles.topBarRight}>
          <ThemeToggle />
          <Pressable
            onPress={() => router.push('/settings')}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            style={({ pressed }) => [styles.settingsButton, pressed && { opacity: 0.6 }]}
            accessibilityLabel="Open settings"
            accessibilityRole="button"
          >
            <Text style={styles.settingsIcon}>⚙️</Text>
          </Pressable>
        </View>
      </View>

      <ModeSwitch mode="grownups" />

      {/* Hero */}
      <View style={styles.hero}>
        <Text style={styles.appLabel}>Turn boredom into real conversation</Text>
        <Text style={styles.heroTitle} {...h1}>Would You Rather?</Text>
        <Text style={styles.heroSubtitle}>
          One question. Instant debate. The kind of fun that actually brings people closer.
        </Text>

        <View style={styles.heroActions}>
          <Pressable
            onPress={handleRandomQuestion}
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.buttonPressed,
            ]}
          >
            <Text style={styles.primaryButtonText}>START PLAYING</Text>
            <Text style={styles.buttonEmoji}>🎲</Text>
          </Pressable>
        </View>
      </View>

      {/* Stats Row */}
      <View style={styles.statsRow}>
        {[
          { label: 'Questions', value: TOTAL_QUESTIONS.toString() },
          { label: 'Categories', value: GROWNUP_CATEGORIES.length.toString() },
        ].map((stat) => (
          <View key={stat.label} style={styles.statCard}>
            <Text style={styles.statValue}>{stat.value}</Text>
            <Text style={styles.statLabel}>{stat.label}</Text>
          </View>
        ))}
      </View>


      {/* All Categories */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle} {...h2}>ALL CATEGORIES</Text>

        <View style={styles.categoryList}>
          {GROWNUP_CATEGORIES.map((cat) => {
            const { total, unanswered } = progressFor(cat.id);
            return (
              <Pressable
                key={cat.id}
                onPress={() => router.push(`/categories/${cat.id}`)}
                style={({ pressed }) => [
                  styles.categoryRow,
                  pressed && styles.buttonPressed,
                ]}
              >
                <View style={[styles.categoryRowIcon, { backgroundColor: cat.color }]}>
                  <Text style={styles.categoryRowEmoji}>{cat.emoji}</Text>
                </View>
                <View style={styles.categoryRowContent}>
                  <Text style={styles.categoryRowLabel}>{cat.label.toUpperCase()}</Text>
                  <Text style={styles.categoryRowCount}>{unanswered} of {total} unanswered</Text>
                  <Text style={styles.categoryRowFreeHint}>
                    {COPY.freeMoreHint(getFreeQuestionCount(cat), getLockedQuestionCount(cat))}
                  </Text>
                </View>
                {(() => {
                  const badge = homeBadgeSummary(openTranches(cat), cat);
                  const isUnlocked = badge.kind !== 'locked';
                  return (
                    <View style={[styles.freeBadge, isUnlocked && styles.unlockedBadge]}>
                      <Text style={[styles.freeBadgeText, isUnlocked && styles.unlockedBadgeText]}>{badge.text}</Text>
                    </View>
                  );
                })()}
                <Text style={styles.rowChevron}>›</Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {/* Crawlable links to the SEO landing pages (real <a href>). */}
      <View style={styles.exploreWrap}>
        <Text style={styles.exploreLabel} {...h2}>POPULAR QUESTION LISTS</Text>
        {SEO_PAGES.map((p) => (
          <Link key={p.slug} href={`/${p.slug}`} style={styles.exploreLink}>
            {p.headline}
          </Link>
        ))}
      </View>

      <VersionText style={styles.version} />
      <View style={styles.bottomPadding} />
    </SafeScrollView>
  );
}

function makeStyles(colors: ThemeColors, viewportWidth: number) {
  const isNarrow = viewportWidth < 600;
  const horizontalPadding = isNarrow ? SPACING.md : SPACING.xl;

  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      width: '100%',
      maxWidth: 960,
      alignSelf: 'center',
      paddingHorizontal: horizontalPadding,
      paddingTop: isNarrow ? SPACING.md : SPACING.lg,
    },
    topBar: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: SPACING.sm,
    },
    topBarRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
    },
    settingsButton: {
      padding: 4,
      ...Platform.select({
        web: { cursor: 'pointer' as const },
      }),
    },
    settingsIcon: {
      fontSize: 20,
    },
    version: {
      fontSize: FONTS.sizes.xs,
      color: colors.textSecondary,
      textAlign: 'center',
      letterSpacing: 1,
      marginTop: SPACING.lg,
    },
    hero: {
      gap: SPACING.md,
      marginBottom: SPACING.xl,
      alignItems: 'flex-start',
    },
    appLabel: {
      color: colors.primary,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.semibold,
      textTransform: 'uppercase',
      letterSpacing: 1.5,
    },
    heroTitle: {
      color: colors.text,
      fontSize: FONTS.sizes.xxxl,
      fontWeight: FONTS.weights.extrabold,
      lineHeight: 44,
    },
    heroSubtitle: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.md,
      lineHeight: 24,
      maxWidth: 340,
    },
    quickPlaySection: {
      marginTop: SPACING.xs,
      gap: SPACING.xs,
    },
    quickPlayLabel: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.xs,
      fontWeight: FONTS.weights.bold,
      letterSpacing: 2,
    },
    audiencePills: {
      flexDirection: 'row',
      gap: SPACING.sm,
      flexWrap: 'wrap',
    },
    audiencePill: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.border,
      borderRadius: RADIUS.full,
      paddingHorizontal: SPACING.md,
      paddingVertical: 8,
      ...Platform.select({
        web: {
          cursor: 'pointer' as const,
          transition: 'all 0.15s ease',
        },
      }),
    },
    audiencePillDaring: {
      borderColor: colors.daringAccent,
      backgroundColor: colors.daringBg,
    },
    audiencePillPressed: {
      opacity: 0.75,
      transform: [{ scale: 0.96 }],
    },
    audiencePillText: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.semibold,
    },
    audiencePillHint: {
      color: colors.textSecondary,
      fontSize: 10,
    },
    heroActions: {
      flexDirection: isNarrow ? 'column' : 'row',
      alignItems: isNarrow ? 'stretch' : 'flex-start',
      gap: SPACING.sm,
      marginTop: SPACING.sm,
      flexWrap: 'wrap',
    },
    primaryButton: {
      backgroundColor: colors.magenta,
      borderRadius: RADIUS.full,
      paddingHorizontal: SPACING.xl,
      paddingVertical: SPACING.md,
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      ...Platform.select({
        web: {
          cursor: 'pointer' as const,
          transition: 'opacity 0.15s ease',
        },
      }),
    },
    primaryButtonText: {
      color: colors.textOnColor,
      fontSize: FONTS.sizes.md,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 2,
    },
    buttonEmoji: {
      fontSize: 16,
    },
    buttonPressed: {
      opacity: 0.75,
      transform: [{ scale: 0.97 }],
    },
    discoverButton: {
      borderWidth: 1.5,
      borderColor: colors.magenta,
      borderRadius: RADIUS.full,
      paddingHorizontal: SPACING.lg,
      paddingVertical: SPACING.md,
      ...Platform.select({
        web: {
          cursor: 'pointer' as const,
          transition: 'opacity 0.15s ease',
        },
      }),
    },
    discoverButtonText: {
      color: colors.magenta,
      fontSize: FONTS.sizes.md,
      fontWeight: FONTS.weights.semibold,
    },
    statsRow: {
      flexDirection: 'row',
      gap: SPACING.sm,
      marginBottom: SPACING.xl,
    },
    statCard: {
      flex: 1,
      backgroundColor: colors.surface,
      borderRadius: RADIUS.lg,
      padding: SPACING.md,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.border,
      gap: 2,
    },
    statValue: {
      color: colors.text,
      fontSize: FONTS.sizes.xl,
      fontWeight: FONTS.weights.extrabold,
    },
    statLabel: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.xs,
      letterSpacing: 0.5,
    },
    section: {
      marginBottom: SPACING.xl,
      gap: SPACING.md,
    },
    exploreWrap: {
      alignItems: 'center',
      marginTop: SPACING.lg,
    },
    exploreLabel: {
      fontSize: FONTS.sizes.xs,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 2,
      color: colors.textSecondary,
      marginBottom: SPACING.sm,
    },
    exploreLink: {
      fontSize: FONTS.sizes.sm,
      color: colors.textSecondary,
      paddingVertical: SPACING.xs,
    },
    sectionTitle: {
      color: colors.text,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 3,
    },
    featuredGrid: {
      flexDirection: 'row',
      gap: SPACING.sm,
      flexWrap: 'wrap',
    },
    featuredCard: {
      flexGrow: 1,
      flexBasis: isNarrow ? '46%' : '30%',
      minWidth: isNarrow ? 140 : 180,
      borderWidth: 1.5,
      borderRadius: RADIUS.lg,
      padding: SPACING.md,
      alignItems: 'center',
      gap: SPACING.xs,
      ...Platform.select({
        web: {
          cursor: 'pointer' as const,
          transition: 'all 0.2s ease',
        },
      }),
    },
    featuredEmoji: {
      fontSize: 28,
    },
    featuredLabel: {
      fontSize: 10,
      fontWeight: FONTS.weights.extrabold,
      textAlign: 'center',
      letterSpacing: 1,
    },
    featuredCount: {
      color: colors.textSecondary,
      fontSize: 10,
    },
    featuredPremiumBadge: {
      backgroundColor: colors.premiumBg,
      borderRadius: RADIUS.full,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderWidth: 1,
      borderColor: colors.premium,
    },
    featuredPremiumText: {
      color: colors.premium,
      fontSize: 9,
      fontWeight: FONTS.weights.bold,
    },
    categoryList: {
      gap: SPACING.sm,
    },
    categoryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: RADIUS.md,
      padding: SPACING.md,
      gap: SPACING.md,
      borderWidth: 1,
      borderColor: colors.border,
      ...Platform.select({
        web: {
          cursor: 'pointer' as const,
          transition: 'all 0.15s ease',
        },
      }),
    },
    categoryRowIcon: {
      width: 44,
      height: 44,
      borderRadius: RADIUS.sm,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    categoryRowEmoji: {
      fontSize: 22,
    },
    categoryRowContent: {
      flex: 1,
      gap: 2,
    },
    categoryRowLabel: {
      color: colors.text,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 1,
    },
    categoryRowCount: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.xs,
      letterSpacing: 0.5,
    },
    categoryRowFreeHint: {
      color: colors.magenta,
      fontSize: 10,
      marginTop: 2,
    },
    premiumBadge: {
      backgroundColor: colors.premiumBg,
      borderRadius: RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 3,
      borderWidth: 1,
      borderColor: colors.premium,
    },
    premiumBadgeText: {
      color: colors.premium,
      fontSize: 9,
      fontWeight: FONTS.weights.bold,
      letterSpacing: 0.5,
    },
    freeBadge: {
      backgroundColor: colors.freeBg,
      borderRadius: RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 3,
      borderWidth: 1,
      borderColor: colors.free,
    },
    freeBadgeText: {
      color: colors.free,
      fontSize: 9,
      fontWeight: FONTS.weights.bold,
      letterSpacing: 0.5,
    },
    unlockedBadge: {
      backgroundColor: colors.premiumBg,
      borderColor: colors.premium,
    },
    unlockedBadgeText: {
      color: colors.premium,
    },
    rowChevron: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.xl,
    },
    bottomPadding: {
      height: SPACING.xxl,
    },
  });
}
