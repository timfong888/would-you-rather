import React, { useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Platform,
} from 'react-native';
import { Link, Redirect, useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { FONTS, SPACING, RADIUS, type ThemeColors } from '@/constants/theme';
import {
  CATEGORIES,
  getCategoryQuestions,
  getFreeQuestionCount,
  getLockedQuestionCount,
  isNextTrancheBuyable,
  getNextTranche,
  getTranches,
  hasPaidContent,
  isQuestionLocked,
  trancheSize,
  getPublicQuestions,
  RETIRED_KIDS_CATEGORY_IDS,
} from '@/constants/questions';
import { COPY } from '@/constants/copy';
import type { CategoryId } from '@/constants/questions';
import { SITE_URL } from '@/constants/config';
import PageHead from '@/components/PageHead';
import JsonLd from '@/components/JsonLd';
import { categoryJsonLd } from '@/lib/seo';
import { questionPageUrl } from '@/lib/seoLinks';
import { useAnsweredQuestions } from '@/hooks/useAnsweredQuestions';
import { useUnlocked, WEB_FREE_UNLOCK } from '@/contexts/UnlockedContext';
import { openUnlockRoute, homeBadgeSummary } from '@/lib/categoryAccess';
import { useThemedStyles, useTheme } from '@/contexts/ThemeContext';
import { paletteForCategory, HERO_ALPHA_HEX } from '@/lib/ctaContrast';

// Inline env test so the minifier drops the copy when the flag is off (see app/unlock/[id].tsx).
const WEB_FREE_UI = Platform.OS === 'web' && process.env.EXPO_PUBLIC_WEB_FREE_UNLOCK === '1' && WEB_FREE_UNLOCK;

export default function CategoryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { answered, refresh } = useAnsweredQuestions();
  const { openTranches, priceForCategory } = useUnlocked();
  const { styles, colors } = useThemedStyles(makeStyles);
  const { isDark } = useTheme();

  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));

  const category = CATEGORIES.find((c) => c.id === id);

  // The single Kids & Family category was replaced by topic categories (#124). Old links go to the
  // With kids screen (/kids); the web build also redirects before the app loads (vercel.json). The unit tests pin both.
  if (!category && id && RETIRED_KIDS_CATEGORY_IDS.includes(id)) {
    return <Redirect href="/kids" />;
  }

  if (!category) {
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorText}>Category not found</Text>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backButtonText}>Go Back</Text>
        </Pressable>
      </View>
    );
  }

  const questions = getCategoryQuestions(category.id);
  const palette = paletteForCategory(category.color, isDark);

  const access = openTranches(category);
  const paid = hasPaidContent(category);
  // What is still locked for this player: banners, headers and the button follow it, not a yes/no unlock.
  const nextTranche = getNextTranche(category, access);
  const stillLocked = questions.filter((_, i) => isQuestionLocked(category, i, access)).length;
  const sellable = nextTranche !== undefined && isNextTrancheBuyable(category, nextTranche, WEB_FREE_UI);
  const freeCount = getFreeQuestionCount(category);
  const lockedCount = getLockedQuestionCount(category);
  const badgeSummary = homeBadgeSummary(access, category);
  const bannerText = badgeSummary.kind === 'locked'
    ? COPY.lockedBanner(freeCount, stillLocked)
    : badgeSummary.bannerText;
  const total = questions.length;

  const answeredCount = questions.filter((q) => answered[q.id] !== undefined).length;
  const unanswered = total - answeredCount;

  const handlePlay = (startIdx = 0) => {
    if (questions.length === 0) return;
    const q = questions[startIdx];
    router.push(`/game/${q.id}?cat=${category.id}&idx=${startIdx}`);
  };

  const openUnlock = () => router.push(openUnlockRoute(category.id) as never);

  const pageTitle = `${category.label} — Would You Rather? ${category.emoji}`;
  const pageDescription = `${total} Would You Rather dilemmas in the ${category.label} category. ${freeCount} free to play, ${lockedCount} more to unlock. See how your answers compare.`;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <PageHead
        title={pageTitle}
        description={pageDescription}
        canonicalUrl={`${SITE_URL}/categories/${category.id}`}
      />
      {/* Schema lists only the free questions, never locked text. */}
      <JsonLd data={categoryJsonLd(category, getPublicQuestions(category))} />
      {/* Category Hero */}
      <View style={[styles.hero, { borderColor: palette.border, backgroundColor: `${category.color}${HERO_ALPHA_HEX}` }]}>
        <Text style={styles.heroEmoji}>{category.emoji}</Text>
        <Text style={[styles.heroName, { color: palette.heroText }]}>
          {category.label.toUpperCase()}
        </Text>
        <Text style={styles.heroCount}>{unanswered} of {total} unanswered</Text>

        {answeredCount > 0 && (
          <>
            <View style={[styles.progressPill, { borderColor: palette.border }]}>
              <Text style={styles.progressPillText}>
                ✓ {answeredCount} OF {total} ANSWERED
              </Text>
            </View>
            <View style={styles.heroProgressTrack}>
              <View
                style={[
                  styles.heroProgressFill,
                  {
                    backgroundColor: palette.border,
                    width: `${(answeredCount / questions.length) * 100}%` as any,
                  },
                ]}
              />
            </View>
          </>
        )}

        {nextTranche && sellable && (
          <Pressable
            onPress={openUnlock}
            accessibilityRole="button"
            accessibilityLabel={`Unlock ${stillLocked} more dilemmas`}
            style={({ pressed }) => [styles.trialBanner, styles.trialBannerPressable, pressed && styles.buttonPressed]}
          >
            <Text style={styles.trialBannerText}>{bannerText}</Text>
          </Pressable>
        )}
        {nextTranche && !sellable && (
          <View style={styles.trialBanner}>
            <Text style={styles.trialBannerText}>Available soon</Text>
          </View>
        )}
        {paid && !nextTranche && (
          <View style={[styles.trialBanner, styles.unlockedBanner]}>
            <Text style={[styles.trialBannerText, styles.unlockedBannerText]}>
              {badgeSummary.bannerText}
            </Text>
          </View>
        )}

        <Pressable
          onPress={() => handlePlay(0)}
          style={({ pressed }) => [
            styles.playButton,
            { backgroundColor: palette.ctaFill },
            pressed && styles.buttonPressed,
          ]}
        >
          <Text style={[styles.playButtonText, { color: palette.onCta }]}>PLAY ALL →</Text>
        </Pressable>
      </View>

      {/* Questions List */}
      <View style={styles.list}>
        {questions.map((q, idx) => {
          const isLocked = isQuestionLocked(category, idx, openTranches(category));
          const answeredChoice = answered[q.id];
          const isAnswered = answeredChoice !== undefined;
          // Header above the first question beyond the free set — only while locked,
          // so paying / owner-access users never see an upsell divider.
          const trancheHere = getTranches(category).find((t) => t.first - 1 === idx);
          const showPackHeader = trancheHere !== undefined && isLocked;
          // Web only: a question with a read-only page shows its text, even before the unlock, and links to
          // that page (S3). The question text is public there already. The app keeps the blurred rows.
          const pageUrl = Platform.OS === 'web' ? questionPageUrl(q.id) : null;
          const showText = !isLocked || pageUrl !== null;

          return (
            <React.Fragment key={q.id}>
            {showPackHeader && (
              <View style={styles.packHeader}>
                <Text style={[styles.packHeaderText, { color: palette.accentText }]}>
                  {COPY.moreDilemmas(trancheSize(trancheHere!))}
                </Text>
                <Text style={styles.packHeaderSub}>
                  {`${COPY.openNext(trancheSize(trancheHere!))} to keep the conversation going`}
                </Text>
              </View>
            )}
            {(() => {
            const row = (
            <Pressable
              onPress={() => {
                if (isLocked) {
                  if (sellable) openUnlock();
                } else {
                  handlePlay(idx);
                }
              }}
              style={({ pressed }) => [
                styles.questionRow,
                { borderColor: palette.border },
                isLocked && styles.questionRowLocked,
                isAnswered && styles.questionRowAnswered,
                pressed && { opacity: 0.8 },
                pageUrl !== null && styles.questionRowFlex,
              ]}
            >
              <View style={styles.questionRowLeft}>
                {isLocked ? (
                  <Text style={[styles.questionNum, { color: colors.textSecondary }]}>🔒</Text>
                ) : isAnswered ? (
                  <View style={[styles.answeredBadge, { backgroundColor: palette.ctaFill }]}>
                    <Text style={[styles.answeredBadgeText, { color: palette.onCta }]}>✓</Text>
                  </View>
                ) : (
                  <Text style={[styles.questionNum, { color: palette.accentText }]}>{idx + 1}</Text>
                )}
              </View>
              <View style={styles.questionRowContent}>
                <Text style={[styles.questionOptionA, !showText && styles.textLockedBlur]} numberOfLines={1}>
                  {!showText ? '••••••••••••••••' : q.optionA}
                </Text>
                <Text style={styles.questionOr}>or</Text>
                <Text style={[styles.questionOptionB, !showText && styles.textLockedBlur]} numberOfLines={1}>
                  {!showText ? '••••••••••••••••' : q.optionB}
                </Text>
              </View>
              {!isLocked && !isAnswered && (
                <Text style={styles.questionChevron}>›</Text>
              )}
              {isLocked && (
                <View style={styles.unlockHint}>
                  <Text style={styles.unlockHintText}>{sellable ? 'Unlock' : 'Available soon'}</Text>
                </View>
              )}
              {isAnswered && (
                <View style={[styles.answeredTag, { borderColor: palette.border }]}>
                  <Text style={[styles.answeredTagText, { color: palette.accentText }]}>
                    {answeredChoice}
                  </Text>
                </View>
              )}
            </Pressable>
            );
            return pageUrl === null ? row : (
              <View style={styles.questionRowWithLink}>
                {row}
                <Link href={pageUrl as never} style={styles.questionPageLink} accessibilityLabel="Read this question on its own page">
                  Read ↗
                </Link>
              </View>
            );
            })()}
            </React.Fragment>
          );
        })}
      </View>

      {nextTranche && (
        <Pressable
          disabled={!sellable}
          onPress={openUnlock}
          style={({ pressed }) => [
            styles.unlockCta,
            pressed && styles.buttonPressed,
            !sellable && { opacity: 0.5 },
          ]}
        >
          <Text style={styles.unlockCtaEmoji}>👑</Text>
          <View style={styles.unlockCtaText}>
            <Text style={styles.unlockCtaTitle}>
              {COPY.openNext(trancheSize(nextTranche))}
            </Text>
            <Text style={styles.unlockCtaSub}>
              {!sellable ? 'Available soon' : `One-time unlock · ${priceForCategory(category.id)}${WEB_FREE_UI ? ' · free for now' : ''}`}
            </Text>
          </View>
          <Text style={styles.unlockCtaArrow}>→</Text>
        </Pressable>
      )}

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
    errorContainer: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      gap: SPACING.md,
      backgroundColor: colors.background,
    },
    errorText: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.lg,
    },
    backButton: {
      backgroundColor: colors.magenta,
      borderRadius: RADIUS.full,
      paddingHorizontal: SPACING.xl,
      paddingVertical: SPACING.md,
    },
    backButtonText: {
      color: colors.textOnColor,
      fontWeight: FONTS.weights.bold,
    },
    hero: {
      borderWidth: 1,
      borderRadius: RADIUS.xl,
      padding: SPACING.xl,
      alignItems: 'center',
      gap: SPACING.sm,
    },
    heroEmoji: {
      fontSize: 48,
    },
    heroName: {
      fontSize: FONTS.sizes.xxl,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 3,
      textAlign: 'center',
    },
    heroCount: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.sm,
      letterSpacing: 1.5,
    },
    progressPill: {
      backgroundColor: colors.surface,
      borderRadius: RADIUS.full,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.xs,
      borderWidth: 1,
    },
    progressPillText: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.xs,
      fontWeight: FONTS.weights.bold,
      letterSpacing: 1.5,
    },
    heroProgressTrack: {
      width: '100%',
      height: 4,
      backgroundColor: colors.surfaceLight,
      borderRadius: RADIUS.full,
      overflow: 'hidden',
    },
    heroProgressFill: {
      height: '100%',
      borderRadius: RADIUS.full,
    },
    trialBanner: {
      backgroundColor: colors.premiumBg,
      borderRadius: RADIUS.full,
      paddingHorizontal: SPACING.md,
      paddingVertical: SPACING.sm,
      borderWidth: 1,
      borderColor: colors.premium,
      marginTop: SPACING.xs,
    },
    trialBannerText: {
      color: colors.premium,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.semibold,
      textAlign: 'center',
    },
    trialBannerPressable: {
      ...Platform.select({
        web: { cursor: 'pointer' as const, transition: 'opacity 0.15s ease' },
      }),
    },
    unlockedBanner: {
      backgroundColor: colors.freeBg,
      borderColor: colors.free,
    },
    unlockedBannerText: {
      color: colors.free,
    },
    playButton: {
      borderRadius: RADIUS.full,
      paddingHorizontal: SPACING.xxl,
      paddingVertical: SPACING.md,
      marginTop: SPACING.sm,
      ...Platform.select({
        web: {
          cursor: 'pointer' as const,
          transition: 'opacity 0.15s ease',
        },
      }),
    },
    playButtonText: {
      color: colors.textOnColor,
      fontSize: FONTS.sizes.md,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 2,
    },
    buttonPressed: {
      opacity: 0.8,
      transform: [{ scale: 0.97 }],
    },
    list: {
      gap: SPACING.sm,
    },
    packHeader: {
      paddingTop: SPACING.md,
      paddingBottom: SPACING.xs,
      paddingHorizontal: SPACING.xs,
      gap: 2,
    },
    packHeaderText: {
      fontSize: FONTS.sizes.xs,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 1.5,
    },
    packHeaderSub: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.xs,
    },
    questionRowWithLink: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    questionRowFlex: { flex: 1 },
    questionPageLink: {
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.medium,
      color: colors.textSecondary,
    },
    questionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: RADIUS.md,
      padding: SPACING.md,
      gap: SPACING.md,
      borderWidth: 1,
      ...Platform.select({
        web: {
          cursor: 'pointer' as const,
          transition: 'all 0.15s ease',
        },
      }),
    },
    questionRowLocked: {
      opacity: 0.6,
    },
    questionRowAnswered: {
      opacity: 0.75,
    },
    answeredBadge: {
      width: 22,
      height: 22,
      borderRadius: RADIUS.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    answeredBadgeText: {
      color: colors.textOnColor,
      fontSize: 11,
      fontWeight: FONTS.weights.extrabold,
    },
    answeredTag: {
      borderWidth: 1,
      borderRadius: RADIUS.sm,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 3,
      flexShrink: 0,
    },
    answeredTagText: {
      fontSize: 10,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 0.5,
    },
    questionRowLeft: {
      width: 28,
      alignItems: 'center',
      flexShrink: 0,
    },
    questionNum: {
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 0.5,
    },
    questionRowContent: {
      flex: 1,
      gap: 2,
    },
    questionOptionA: {
      color: colors.text,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.medium,
      lineHeight: 18,
    },
    questionOr: {
      color: colors.textSecondary,
      fontSize: 10,
      fontStyle: 'italic',
    },
    questionOptionB: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.medium,
      lineHeight: 18,
    },
    textLockedBlur: {
      color: colors.textMuted,
      letterSpacing: 2,
    },
    questionChevron: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.xl,
      flexShrink: 0,
    },
    unlockHint: {
      backgroundColor: colors.premiumBg,
      borderRadius: RADIUS.sm,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 3,
      borderWidth: 1,
      borderColor: colors.premium,
      flexShrink: 0,
    },
    unlockHintText: {
      color: colors.premium,
      fontSize: 10,
      fontWeight: FONTS.weights.bold,
    },
    unlockCta: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.premiumBg,
      borderRadius: RADIUS.lg,
      padding: SPACING.md,
      gap: SPACING.md,
      borderWidth: 1,
      borderColor: colors.premium,
      ...Platform.select({
        web: {
          cursor: 'pointer' as const,
          transition: 'all 0.15s ease',
        },
      }),
    },
    unlockCtaEmoji: {
      fontSize: 24,
    },
    unlockCtaText: {
      flex: 1,
      gap: 2,
    },
    unlockCtaTitle: {
      color: colors.premium,
      fontSize: FONTS.sizes.md,
      fontWeight: FONTS.weights.bold,
    },
    unlockCtaSub: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.sm,
    },
    unlockCtaArrow: {
      color: colors.premium,
      fontSize: FONTS.sizes.xl,
    },
  });
}
