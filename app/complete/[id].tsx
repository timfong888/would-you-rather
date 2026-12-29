import React, { useEffect, useRef, useCallback, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Platform,
  Animated,
  Share,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { browseHrefFor } from '@/lib/browse';
import { FONTS, SPACING, RADIUS, type ThemeColors } from '@/constants/theme';
import {
  CATEGORIES,
  getCategoryById,
  getCategoryQuestions,
  getQuestionById,
  openPrefixCount,
  getNextTranche,
  isKidsCategoryId,
  isNextTrancheBuyable,
  trancheSize,
} from '@/constants/questions';
import { COPY } from '@/constants/copy';
import type { CategoryId } from '@/constants/questions';
import { useUnlocked, WEB_FREE_UNLOCK } from '@/contexts/UnlockedContext';
import { SITE_URL } from '@/constants/config';
// Inline env test so the minifier drops the marker string when the flag is off (see app/unlock/[id].tsx).
const WEB_FREE_UI = Platform.OS === 'web' && process.env.EXPO_PUBLIC_WEB_FREE_UNLOCK === '1' && WEB_FREE_UNLOCK;
import { useThemedStyles, useTheme } from '@/contexts/ThemeContext';
import { paletteForCategory, HERO_ALPHA_HEX } from '@/lib/ctaContrast';
import VoteBar from '@/components/VoteBar';
import { useAnalytics } from '@/contexts/AnalyticsContext';
import { track, buildShareUrl } from '@/lib/analytics';
import { nativeShareOptions } from '@/lib/shareQuestion';
import { SHARE_PROMPT, sharePrompt } from '@/lib/shareInvite';
import { useTally } from '@/lib/useTally';
import { INVITE_TITLE, INVITE_TEXT } from '@/lib/results';
import { pickNextCategory } from '@/lib/nextCategory';
import SafeScrollView from '@/components/SafeScrollView';
import BrandMark from '@/components/BrandMark';

export default function CompleteScreen() {
  const { id, voted, q } = useLocalSearchParams<{ id: string; voted: 'A' | 'B'; q: string }>();
  const router = useRouter();
  const { openTranches, priceForCategory } = useUnlocked();
  const { styles, colors } = useThemedStyles(makeStyles);
  const { isDark } = useTheme();
  const anim = useRef(new Animated.Value(0)).current;
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const isKids = isKidsCategoryId(id ?? '');
  const [moreRequested, setMoreRequested] = useState<boolean>(false);
  const { incomingLinkId, incomingGeneration, visitorId } = useAnalytics();

  const category = getCategoryById((id ?? '') as CategoryId);
  const questions = getCategoryQuestions((id ?? '') as CategoryId);
  const safeVoted = voted === 'A' || voted === 'B' ? voted : null;
  const lastQuestion = q ? getQuestionById(q) : questions[questions.length - 1];
  const result = useTally(lastQuestion?.id);

  useEffect(() => {
    if (category) track('category_completed', { category: category.id, visitor_id: visitorId });
  }, [category?.id]);

  useEffect(() => {
    Animated.timing(anim, {
      toValue: 1,
      duration: 600,
      useNativeDriver: true,
    }).start();
  }, []);

  const handleShareChallenge = useCallback(async () => {
    if (!lastQuestion) return;
    const title = 'Would You Rather?';
    const text = SHARE_PROMPT;
    const { url: shareUrl, linkId } = buildShareUrl(lastQuestion.id, incomingGeneration, isKidsCategoryId(id ?? ''));

    track('share_clicked', {
      question_id: lastQuestion.id,
      surface: 'complete_challenge',
      link_id: linkId,
      visitor_id: visitorId,
    });
    if (incomingLinkId) {
      track('visitor_shared_after_link', {
        link_id: incomingLinkId,
        generation: incomingGeneration,
        new_link_id: linkId,
        visitor_id: visitorId,
      });
    }

    if (Platform.OS === 'web') {
      if (typeof navigator !== 'undefined' && navigator.share) {
        try { await navigator.share({ title, text, url: shareUrl }); return; } catch {}
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        setCopyFeedback('Copied!');
        setTimeout(() => setCopyFeedback(null), 2000);
      }
    } else {
      Share.share(nativeShareOptions({ title, text, url: shareUrl, os: Platform.OS }));
    }
  }, [lastQuestion, id, incomingGeneration, incomingLinkId, visitorId]);

  const handleShareMyTake = useCallback(async () => {
    if (!lastQuestion || !safeVoted) return;
    const title = 'My Would You Rather Take';
    const text = sharePrompt(isKidsCategoryId(id ?? ''), true);
    // The pick travels as the `f` code and is shown only inside the app after the recipient answers (#188).
    const { url: shareUrl, linkId } = buildShareUrl(lastQuestion.id, incomingGeneration, isKidsCategoryId(id ?? ''), safeVoted);

    track('share_clicked', {
      question_id: lastQuestion.id,
      surface: 'complete_my_take',
      link_id: linkId,
      visitor_id: visitorId,
    });
    if (incomingLinkId) {
      track('visitor_shared_after_link', {
        link_id: incomingLinkId,
        generation: incomingGeneration,
        new_link_id: linkId,
        visitor_id: visitorId,
      });
    }

    if (Platform.OS === 'web') {
      if (typeof navigator !== 'undefined' && navigator.share) {
        try { await navigator.share({ title, text, url: shareUrl }); return; } catch {}
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(`${text}\n${shareUrl}`);
        setCopyFeedback('Copied!');
        setTimeout(() => setCopyFeedback(null), 2000);
      }
    } else {
      Share.share(nativeShareOptions({ title, text, url: shareUrl, os: Platform.OS }));
    }
  }, [lastQuestion, safeVoted, id, incomingGeneration, incomingLinkId, visitorId]);

  const handleRequestMore = useCallback(async () => {
    if (!id || moreRequested || !visitorId) return;
    // Derive the event id before any await so concurrent taps produce the same id;
    // the server deduplicates via ON CONFLICT DO NOTHING on event_id.
    const eventIdStr = `more-requested:${visitorId}:${id}`;
    setMoreRequested(true);
    track('more_requested', { category: id, visitor_id: visitorId });
    const base = Platform.OS === 'web' && typeof window !== 'undefined' ? '' : SITE_URL;
    try {
      const res = await fetch(`${base}/api/request-more`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ eventId: eventIdStr, categoryId: id }),
      });
      if (!res.ok) setMoreRequested(false);
    } catch {
      setMoreRequested(false);
    }
  }, [id, visitorId, moreRequested]);

  if (!category) {
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorText}>Category not found</Text>
        <Pressable onPress={() => router.push('/')} style={styles.homeButton}>
          <Text style={styles.homeButtonText}>Go Home</Text>
        </Pressable>
      </View>
    );
  }

  const catColor = category.color;
  const palette = paletteForCategory(catColor, isDark);
  const access = openTranches(category);
  // "Completed" is the open run from question 1 (the free set plus consecutive owned tranches);
  // what's left is the upsell: the next tranche to open.
  const completedCount = openPrefixCount(category, access);
  const remaining = questions.length - completedCount;
  const nextTranche = getNextTranche(category, access);
  const nextSize = nextTranche ? trancheSize(nextTranche) : 0;
  const sellable = nextTranche !== undefined && !!category && isNextTrancheBuyable(category, nextTranche, WEB_FREE_UI);

  const nextCategory = pickNextCategory(CATEGORIES, id ?? '');
  const nextCatPalette = nextCategory ? paletteForCategory(nextCategory.color, isDark) : palette;

  const myChoice = safeVoted;
  // Only compute a personal percentage when the player actually voted — a Skip
  // routes here without voted=, so myChoice is null and no verdict should show.
  const myPct = result.kind === 'percent' && myChoice !== null
    ? (myChoice === 'A' ? result.a : result.b)
    : null;
  const withMajority = myPct !== null && myPct >= 50;

  return (
    <SafeScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.topBar}>
        <BrandMark size={28} />
      </View>
      <Animated.View style={{ opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [20, 0] }) }] }}>

        {/* Completion Header */}
        <View style={[styles.completionHeader, { borderColor: palette.border, backgroundColor: `${catColor}${HERO_ALPHA_HEX}` }]}>
          <Text style={styles.completionEmoji}>🏁</Text>
          <Text style={[styles.completionTitle, { color: palette.heroText }]} accessibilityRole="header">
            {remaining > 0 ? `You've finished the free part of ${category.label}` : `You've finished ${category.label}`}
          </Text>
          <Text style={styles.completionSubtitle}>
            {completedCount} OF {questions.length} COMPLETED
          </Text>
        </View>

        {/* YOUR CHOICE vs GLOBAL VOTE */}
        {lastQuestion && (
          <View style={[styles.resultsCard, { borderColor: palette.border }]}>
            <Text style={styles.resultsCardLabel}>WOULD YOU RATHER...</Text>

            <VoteBar
              label="A"
              text={lastQuestion.optionA}
              percent={result.kind === 'percent' ? result.a : undefined}
              total={result.kind === 'percent' ? result.total : undefined}
              userVoted={myChoice === 'A'}
            />

            <View style={styles.orRow}>
              <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
              <Text style={styles.orText}>OR</Text>
              <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
            </View>

            <VoteBar
              label="B"
              text={lastQuestion.optionB}
              percent={result.kind === 'percent' ? result.b : undefined}
              total={result.kind === 'percent' ? result.total : undefined}
              userVoted={myChoice === 'B'}
            />

            {result.kind === 'percent' ? (
              <Text style={styles.totalVotesText}>{result.total.toLocaleString()} total votes</Text>
            ) : (
              <Text style={styles.totalVotesText}>{INVITE_TITLE}. {INVITE_TEXT}</Text>
            )}

            {/* Majority verdict — only when player voted (not skipped) */}
            {result.kind === 'percent' && myChoice !== null && (
            <View style={[styles.verdictRow, { borderColor: withMajority ? colors.success : colors.secondary }]}>
              <Text style={styles.verdictEmoji}>{withMajority ? '🎯' : '🔥'}</Text>
              <Text style={[styles.verdictText, { color: withMajority ? colors.success : colors.secondary }]}>
                {withMajority
                  ? `You're with the majority! (${myPct}% agreed)`
                  : `You're in the minority — uniquely you!${myChoice ? ` (${myPct}% chose Option ${myChoice})` : ''}`}
              </Text>
            </View>
            )}
          </View>
        )}

        {/* Share Row */}
        <View style={[styles.shareCard, { borderColor: palette.border }]}>
          <Pressable
            onPress={handleShareChallenge}
            style={({ pressed }) => [styles.sharePrimaryBtn, pressed && { opacity: 0.8 }]}
          >
            <Text style={styles.sharePrimaryBtnText}>
              {copyFeedback ?? '🔗  Challenge friends'}
            </Text>
          </Pressable>
          {voted && (
            <Pressable
              onPress={handleShareMyTake}
              style={({ pressed }) => [styles.shareSecondaryBtn, pressed && { opacity: 0.8 }]}
            >
              <Text style={styles.shareSecondaryBtnText}>
                {`${withMajority ? '🎯' : '🔥'}  Share my take`}
              </Text>
            </Pressable>
          )}
        </View>

        {/* Upsell Card: sellable tranche */}
        {remaining > 0 && sellable && (
          <Pressable
            onPress={() => router.push(`/unlock/${id}`)}
            style={({ pressed }) => [styles.upsellCard, pressed && { opacity: 0.9 }]}
          >
            <View style={styles.upsellTop}>
              <Text style={styles.upsellIcon}>🔓</Text>
              <View style={styles.upsellTextBlock}>
                <Text style={styles.upsellTitle}>KEEP THE CONVERSATION GOING</Text>
                <Text style={styles.upsellHook}>
                  {`You've played all ${completedCount} ${category.label} dilemmas. ${nextSize} more are waiting.`}
                </Text>
              </View>
            </View>
            <Text style={styles.upsellDesc}>
              Your favorite topic doesn't have to end here. Fresh dilemmas, same category, brand-new debates.
            </Text>
            <View style={styles.upsellCta}>
              <Text style={styles.upsellCtaText}>
                {`${COPY.openNextShort(nextSize)} · ${priceForCategory(id as string)}${WEB_FREE_UI ? ' · FREE FOR NOW' : ''}`}
              </Text>
            </View>
          </Pressable>
        )}

        {/* Request more dilemmas: shown for adult non-sellable completed categories (issue #541) */}
        {remaining > 0 && !sellable && !isKids && (
          <View style={styles.upsellCard}>
            <View style={styles.upsellTop}>
              <Text style={styles.upsellIcon}>🔓</Text>
              <View style={styles.upsellTextBlock}>
                <Text style={styles.upsellTitle}>KEEP THE CONVERSATION GOING</Text>
                <Text style={styles.upsellHook}>
                  {`You've played all ${completedCount} ${category.label} dilemmas. ${nextSize} more are waiting.`}
                </Text>
              </View>
            </View>
            <Text style={styles.upsellDesc}>
              Your favorite topic doesn't have to end here. Fresh dilemmas, same category, brand-new debates.
            </Text>
            <Pressable
              onPress={handleRequestMore}
              disabled={moreRequested}
              accessibilityRole="button"
              accessibilityLabel={moreRequested ? 'Requested. Thanks.' : 'Request more dilemmas'}
              style={({ pressed }) => [
                moreRequested ? styles.requestMoreConfirmedBtn : styles.requestMoreBtn,
                pressed && !moreRequested && { opacity: 0.8 },
              ]}
            >
              <Text style={moreRequested ? styles.requestMoreConfirmedText : styles.requestMoreBtnText}>
                {moreRequested ? '✓  Requested. Thanks.' : 'Request more dilemmas'}
              </Text>
            </Pressable>
          </View>
        )}

        {/* Navigation Actions */}
        <View style={styles.actions}>
          {nextCategory && (
            <Pressable
              onPress={() => {
                track('next_category_clicked', { from: id, to: nextCategory.id, visitor_id: visitorId });
                const first = getCategoryQuestions(nextCategory.id as CategoryId)[0];
                router.push(`/game/${first.id}?cat=${nextCategory.id}&idx=0`);
              }}
              accessibilityRole="button"
              style={({ pressed }) => [styles.nextCta, { backgroundColor: nextCatPalette.ctaFill }, pressed && { opacity: 0.85 }]}
            >
              <Text style={[styles.nextCtaText, { color: nextCatPalette.onCta }]}>{`NEXT: ${nextCategory.emoji} ${nextCategory.label.toUpperCase()} →`}</Text>
            </Pressable>
          )}
          <Pressable
            onPress={() => router.push(browseHrefFor(category.id))}
            style={({ pressed }) => [
              styles.exploreCta,
              { borderColor: palette.border },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Text style={[styles.exploreCtaText, { color: palette.accentText }]}>ALL CATEGORIES →</Text>
          </Pressable>

          <Pressable
            onPress={() => {
              const firstQ = questions[0];
              router.push(`/game/${firstQ.id}?cat=${id}&idx=0`);
            }}
            style={({ pressed }) => [
              styles.replayLink,
              pressed && { opacity: 0.7 },
            ]}
          >
            <Text style={styles.replayLinkText}>Replay this category</Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/')}
            style={({ pressed }) => [
              styles.homeLink,
              pressed && { opacity: 0.7 },
            ]}
          >
            <Text style={styles.homeLinkText}>Back to Home</Text>
          </Pressable>
        </View>

      </Animated.View>
    </SafeScrollView>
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
      paddingBottom: SPACING.xxl,
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: -SPACING.sm,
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
    homeButton: {
      backgroundColor: colors.magenta,
      borderRadius: RADIUS.full,
      paddingHorizontal: SPACING.xl,
      paddingVertical: SPACING.md,
    },
    homeButtonText: {
      color: colors.textOnColor,
      fontWeight: FONTS.weights.bold,
    },
    completionHeader: {
      borderWidth: 1,
      borderRadius: RADIUS.xl,
      padding: SPACING.xl,
      alignItems: 'center',
      gap: SPACING.sm,
    },
    completionEmoji: {
      fontSize: 48,
    },
    completionTitle: {
      fontSize: FONTS.sizes.xl,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 0.5,
      textAlign: 'center',
    },
    completionSubtitle: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.sm,
      letterSpacing: 2,
      fontWeight: FONTS.weights.bold,
    },
    resultsCard: {
      backgroundColor: colors.surface,
      borderRadius: RADIUS.lg,
      padding: SPACING.lg,
      gap: SPACING.md,
      borderWidth: 1,
    },
    resultsCardLabel: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.sm,
      fontStyle: 'italic',
      letterSpacing: 0.5,
    },
    orRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    dividerLine: {
      flex: 1,
      height: 1,
      backgroundColor: colors.border,
    },
    orText: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.xs,
      fontWeight: FONTS.weights.bold,
      letterSpacing: 2,
    },
    totalVotesText: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.sm,
      textAlign: 'center',
    },
    verdictRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
      borderWidth: 1,
      borderRadius: RADIUS.md,
      padding: SPACING.md,
    },
    verdictEmoji: {
      fontSize: 24,
    },
    verdictText: {
      flex: 1,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.semibold,
      lineHeight: 20,
    },
    shareCard: {
      backgroundColor: colors.surface,
      borderRadius: RADIUS.lg,
      padding: SPACING.md,
      borderWidth: 1,
      gap: SPACING.sm,
    },
    sharePrimaryBtn: {
      backgroundColor: colors.magenta,
      borderRadius: RADIUS.full,
      paddingVertical: SPACING.md,
      alignItems: 'center',
      ...Platform.select({ web: { cursor: 'pointer' as const } }),
    },
    sharePrimaryBtnText: {
      color: colors.textOnColor,
      fontSize: FONTS.sizes.md,
      fontWeight: FONTS.weights.bold,
    },
    shareSecondaryBtn: {
      backgroundColor: colors.surface,
      borderRadius: RADIUS.full,
      paddingVertical: SPACING.md,
      alignItems: 'center',
      borderWidth: 1.5,
      borderColor: colors.primary,
      ...Platform.select({ web: { cursor: 'pointer' as const } }),
    },
    shareSecondaryBtnText: {
      color: colors.primary,
      fontSize: FONTS.sizes.md,
      fontWeight: FONTS.weights.bold,
    },
    upsellCard: {
      backgroundColor: colors.premiumBg,
      borderWidth: 1.5,
      borderColor: colors.premium,
      borderRadius: RADIUS.lg,
      padding: SPACING.lg,
      gap: SPACING.md,
      ...Platform.select({
        web: { cursor: 'pointer' as const },
      }),
    },
    upsellTop: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: SPACING.md,
    },
    upsellIcon: {
      fontSize: 32,
    },
    upsellTextBlock: {
      flex: 1,
      gap: SPACING.xs,
    },
    upsellTitle: {
      color: colors.premium,
      fontSize: FONTS.sizes.lg,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 2,
    },
    upsellHook: {
      color: colors.text,
      fontSize: FONTS.sizes.md,
      fontWeight: FONTS.weights.semibold,
      lineHeight: 22,
    },
    upsellDesc: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.sm,
      lineHeight: 20,
    },
    upsellCta: {
      backgroundColor: colors.premium,
      borderRadius: RADIUS.full,
      paddingVertical: SPACING.md,
      alignItems: 'center',
      marginTop: SPACING.xs,
    },
    upsellCtaText: {
      color: colors.textOnColor,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 2,
    },
    // 'Request more dilemmas' default state — colors.text on colors.surface ≥ 15:1 in both themes
    requestMoreBtn: {
      borderWidth: 2,
      borderColor: colors.text,
      borderRadius: RADIUS.full,
      paddingVertical: SPACING.md,
      alignItems: 'center',
      marginTop: SPACING.xs,
      ...Platform.select({ web: { cursor: 'pointer' as const } }),
    },
    requestMoreBtnText: {
      color: colors.text,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 1.5,
    },
    // Confirmed state — same high-contrast text, green border for visual signal
    requestMoreConfirmedBtn: {
      borderWidth: 2,
      borderColor: colors.success,
      borderRadius: RADIUS.full,
      paddingVertical: SPACING.md,
      alignItems: 'center',
      marginTop: SPACING.xs,
    },
    requestMoreConfirmedText: {
      color: colors.text,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.bold,
    },
    actions: {
      gap: SPACING.sm,
    },
    nextCta: {
      borderRadius: RADIUS.full,
      paddingVertical: SPACING.md,
      paddingHorizontal: SPACING.md,
      alignItems: 'center',
      ...Platform.select({ web: { cursor: 'pointer' as const } }),
    },
    nextCtaText: {
      color: colors.textOnColor,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 1.5,
      textAlign: 'center',
    },
    exploreCta: {
      borderWidth: 1.5,
      borderRadius: RADIUS.full,
      paddingVertical: SPACING.md,
      alignItems: 'center',
      ...Platform.select({
        web: { cursor: 'pointer' as const, transition: 'opacity 0.15s ease' },
      }),
    },
    exploreCtaText: {
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 2,
    },
    replayLink: {
      alignItems: 'center',
      paddingVertical: SPACING.sm,
      ...Platform.select({ web: { cursor: 'pointer' as const } }),
    },
    replayLinkText: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.md,
    },
    homeLink: {
      alignItems: 'center',
      paddingVertical: SPACING.xs,
      ...Platform.select({ web: { cursor: 'pointer' as const } }),
    },
    homeLinkText: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.sm,
    },
  });
}
