import React, { useState, useMemo, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Platform,
} from 'react-native';
import { useRouter } from 'expo-router';
import { FONTS, SPACING, RADIUS, type ThemeColors } from '@/constants/theme';
import {
  QUESTIONS,
  getCategoryById,
  type Question,
  type CategoryId,
  isQuestionLocked,
  getNextTranche,
  isNextTrancheBuyable,
} from '@/constants/questions';
import { useThemedStyles, useTheme } from '@/contexts/ThemeContext';
import { optionPaletteForTheme, paletteForCategory, CHIP_ALPHA_HEX, HERO_ALPHA_HEX, type CategoryPalette } from '@/lib/ctaContrast';
import { useUnlocked, WEB_FREE_UNLOCK } from '@/contexts/UnlockedContext';
import PageHead from '@/components/PageHead';
import { SEO, SITE_URL } from '@/constants/config';
import { fetchTallies } from '@/lib/votes';
import { FEED_QUESTIONS, FEED_CATEGORIES } from '@/lib/feedQuestions';
import { formatResult, INVITE_TITLE, type ResultDisplay, type Tally } from '@/lib/results';

const WEB_FREE_UI = Platform.OS === 'web' && process.env.EXPO_PUBLIC_WEB_FREE_UNLOCK === '1' && WEB_FREE_UNLOCK;

// ---------------------------------------------------------------------------
// Feed tab types
// ---------------------------------------------------------------------------

type FeedTab = 'for-you' | 'trending' | 'new';

interface FeedItem {
  question: Question;
  /** Real counts from the server, or none yet. Percentages only at/above the vote threshold. */
  display: ResultDisplay;
  totalVotes: number;
  isHot: boolean;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function buildFeedItem(q: Question, tally?: Tally): FeedItem {
  const display = formatResult(tally);
  const totalVotes = display.kind === 'percent' ? display.total : 0;
  return { question: q, display, totalVotes, isHot: totalVotes > 1200 };
}

function formatVotes(n: number): string {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return n.toString();
}

// ---------------------------------------------------------------------------
// Category strip data
// ---------------------------------------------------------------------------

type FilterId = 'all' | CategoryId;

const CATEGORY_FILTERS: { id: FilterId; label: string; emoji: string }[] = [
  { id: 'all', label: 'All', emoji: '✨' },
  ...FEED_CATEGORIES.map((c) => ({ id: c.id as FilterId, label: c.label, emoji: c.emoji })),
];

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function CategoryChip({
  item,
  active,
  palette,
  onPress,
}: {
  item: (typeof CATEGORY_FILTERS)[number];
  active: boolean;
  palette: CategoryPalette;
  onPress: () => void;
}) {
  const { styles } = useThemedStyles(makeChipStyles);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        active && { backgroundColor: palette.ctaFill, borderColor: palette.ctaFill },
        pressed && { opacity: 0.75 },
      ]}
    >
      <Text style={styles.chipEmoji}>{item.emoji}</Text>
      <Text style={[styles.chipLabel, active && { color: palette.onCta }]}>
        {item.label}
      </Text>
    </Pressable>
  );
}

function makeChipStyles(colors: ThemeColors) {
  return StyleSheet.create({
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.border,
      borderRadius: RADIUS.full,
      paddingHorizontal: SPACING.md,
      paddingVertical: 6,
      ...Platform.select({
        web: { cursor: 'pointer' as const, transition: 'all 0.15s ease' },
      }),
    },
    chipEmoji: { fontSize: 13 },
    chipLabel: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.semibold,
    },
  });
}

function TabButton({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  const { styles, colors } = useThemedStyles(makeTabStyles);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.tab, pressed && { opacity: 0.7 }]}
    >
      <Text style={[styles.tabLabel, active && { color: colors.magenta }]}>
        {label}
      </Text>
      {active && <View style={[styles.tabUnderline, { backgroundColor: colors.magenta }]} />}
    </Pressable>
  );
}

function makeTabStyles(colors: ThemeColors) {
  return StyleSheet.create({
    tab: {
      alignItems: 'center',
      paddingVertical: SPACING.sm,
      paddingHorizontal: SPACING.md,
      position: 'relative',
      ...Platform.select({ web: { cursor: 'pointer' as const } }),
    },
    tabLabel: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 1.5,
    },
    tabUnderline: {
      position: 'absolute',
      bottom: 0,
      left: SPACING.md,
      right: SPACING.md,
      height: 2.5,
      borderRadius: RADIUS.full,
    },
  });
}

// ---------------------------------------------------------------------------
// Question feed card
// ---------------------------------------------------------------------------

function QuestionCard({
  item,
  onPlay,
}: {
  item: FeedItem;
  onPlay: () => void;
}) {
  const { styles, colors } = useThemedStyles(makeCardStyles);
  const { isDark } = useTheme();
  const optPal = optionPaletteForTheme(isDark);
  const { question, display, isHot } = item;
  const topPct = display.kind === 'percent' ? Math.max(display.a, display.b) : 0;
  const topOption: 'A' | 'B' = display.kind === 'percent' && display.b > display.a ? 'B' : 'A';
  const isMajority = topPct >= 70;
  const cat = getCategoryById(question.category);
  const catColor = cat?.color ?? colors.magenta;
  const palette = paletteForCategory(catColor, isDark);

  return (
    <View style={[styles.card, { borderColor: palette.border }]}>
      {/* Card header: category + badges */}
      <View style={styles.cardHeader}>
        <View style={[styles.catBadge, { backgroundColor: `${catColor}${CHIP_ALPHA_HEX}` }]}>
          <Text style={styles.catEmoji}>{cat?.emoji}</Text>
          <Text style={[styles.catLabel, { color: palette.surfaceChipText }]}>
            {cat?.label.toUpperCase()}
          </Text>
        </View>

        <View style={styles.badges}>
          {isHot && (
            <View style={styles.hotBadge}>
              <Text style={styles.hotBadgeText}>🔥 HOT</Text>
            </View>
          )}
          {isMajority && (
            <View style={styles.majorityBadge}>
              <Text style={styles.majorityBadgeText}>
                {topPct}% CHOSE {topOption}
              </Text>
            </View>
          )}
        </View>
      </View>

      {/* Prompt */}
      <Text style={styles.prompt}>WOULD YOU RATHER…</Text>

      {/* Options preview */}
      <View style={styles.options}>
        <View style={[styles.optionRow, { borderLeftColor: optPal.borderA }]}>
          <View style={[styles.optionBadge, { backgroundColor: `${optPal.solidFillA}20` }]}>
            <Text style={[styles.optionLetter, { color: optPal.badgeLabelA }]}>A</Text>
          </View>
          <Text style={styles.optionText} numberOfLines={2}>
            {question.optionA}
          </Text>
        </View>

        <View style={styles.orRow}>
          <View style={styles.orLine} />
          <View style={[styles.orBubble, { borderColor: palette.border, backgroundColor: `${catColor}${HERO_ALPHA_HEX}` }]}>
            <Text style={[styles.orText, { color: palette.surfaceHeroText }]}>OR</Text>
          </View>
          <View style={styles.orLine} />
        </View>

        <View style={[styles.optionRow, { borderLeftColor: optPal.borderB }]}>
          <View style={[styles.optionBadge, { backgroundColor: `${optPal.solidFillB}20` }]}>
            <Text style={[styles.optionLetter, { color: optPal.badgeLabelB }]}>B</Text>
          </View>
          <Text style={styles.optionText} numberOfLines={2}>
            {question.optionB}
          </Text>
        </View>
      </View>

      {/* Consensus bar: real percentages only; otherwise an invitation */}
      {display.kind === 'percent' ? (
        <View style={styles.consensusSection}>
          <View style={styles.consensusBar}>
            <View
              style={[
                styles.consensusFillA,
                { backgroundColor: optPal.solidFillA, width: `${display.a}%` as any },
              ]}
            />
            <View
              style={[
                styles.consensusFillB,
                { backgroundColor: optPal.solidFillB, width: `${display.b}%` as any },
              ]}
            />
          </View>
          <View style={styles.consensusLabels}>
            <Text style={[styles.consensusPct, { color: optPal.textA }]}>{display.a}%</Text>
            <Text style={styles.voteCount}>
              {formatVotes(display.total)} votes
            </Text>
            <Text style={[styles.consensusPct, { color: optPal.textB }]}>{display.b}%</Text>
          </View>
        </View>
      ) : (
        <View style={styles.consensusSection}>
          <Text style={styles.voteCount}>{INVITE_TITLE}: be one of the first to vote</Text>
        </View>
      )}

      {/* Play CTA */}
      <Pressable
        onPress={onPlay}
        style={({ pressed }) => [
          styles.playButton,
          { backgroundColor: palette.ctaFill },
          pressed && { opacity: 0.8, transform: [{ scale: 0.97 }] },
        ]}
      >
        <Text style={[styles.playButtonText, { color: palette.onCta }]}>CAST YOUR VOTE →</Text>
      </Pressable>
    </View>
  );
}

function makeCardStyles(colors: ThemeColors) {
  return StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderRadius: RADIUS.xl,
      borderWidth: 1.5,
      padding: SPACING.lg,
      gap: SPACING.md,
      ...Platform.select({
        web: {
          boxShadow: '0 4px 16px rgba(0,0,0,0.07)',
        },
      }),
    },
    cardHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      flexWrap: 'wrap',
      gap: SPACING.xs,
    },
    catBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      borderRadius: RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 4,
    },
    catEmoji: { fontSize: 13 },
    catLabel: {
      fontSize: 10,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 1,
    },
    badges: {
      flexDirection: 'row',
      gap: SPACING.xs,
      alignItems: 'center',
      flexWrap: 'wrap',
    },
    hotBadge: {
      backgroundColor: '#FFF0E6',
      borderRadius: RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 3,
      borderWidth: 1,
      borderColor: '#FF8C42',
    },
    hotBadgeText: {
      color: '#C15800',
      fontSize: 9,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 0.5,
    },
    majorityBadge: {
      backgroundColor: colors.freeBg,
      borderRadius: RADIUS.full,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 3,
      borderWidth: 1,
      borderColor: colors.free,
    },
    majorityBadgeText: {
      color: colors.free,
      fontSize: 9,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 0.5,
    },
    prompt: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.xs,
      fontWeight: FONTS.weights.bold,
      letterSpacing: 2,
      fontStyle: 'italic',
    },
    options: {
      gap: SPACING.sm,
    },
    optionRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.background,
      borderRadius: RADIUS.md,
      padding: SPACING.md,
      gap: SPACING.sm,
      borderLeftWidth: 3,
    },
    optionBadge: {
      width: 30,
      height: 30,
      borderRadius: RADIUS.full,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    optionLetter: {
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.extrabold,
    },
    optionText: {
      flex: 1,
      color: colors.text,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.medium,
      lineHeight: 20,
    },
    orRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    orLine: {
      flex: 1,
      height: 1,
      backgroundColor: colors.border,
    },
    orBubble: {
      width: 36,
      height: 36,
      borderRadius: RADIUS.full,
      borderWidth: 1.5,
      alignItems: 'center',
      justifyContent: 'center',
    },
    orText: {
      fontSize: 10,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 1,
    },
    consensusSection: {
      gap: SPACING.xs,
    },
    consensusBar: {
      flexDirection: 'row',
      height: 8,
      borderRadius: RADIUS.full,
      overflow: 'hidden',
      backgroundColor: colors.surfaceLight,
    },
    consensusFillA: {
      height: '100%',
      borderTopLeftRadius: RADIUS.full,
      borderBottomLeftRadius: RADIUS.full,
    },
    consensusFillB: {
      height: '100%',
      borderTopRightRadius: RADIUS.full,
      borderBottomRightRadius: RADIUS.full,
    },
    consensusLabels: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    consensusPct: {
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.extrabold,
    },
    voteCount: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.xs,
      fontWeight: FONTS.weights.semibold,
    },
    playButton: {
      borderRadius: RADIUS.full,
      paddingVertical: SPACING.md,
      alignItems: 'center',
      marginTop: SPACING.xs,
      ...Platform.select({
        web: { cursor: 'pointer' as const, transition: 'all 0.15s ease' },
      }),
    },
    playButtonText: {
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 2,
    },
  });
}

// ---------------------------------------------------------------------------
// Main Feed Screen
// ---------------------------------------------------------------------------

export default function FeedScreen() {
  const router = useRouter();
  const { styles, colors } = useThemedStyles(makeStyles);
  const { isDark } = useTheme();
  const { openTranches } = useUnlocked();
  const [activeTab, setActiveTab] = useState<FeedTab>('for-you');
  const [activeFilter, setActiveFilter] = useState<FilterId>('all');

  // The questions on screen, in a stable order. Ordering by real popularity
  // uses the counts below (only for what is shown); there are no seeded numbers.
  const visible = useMemo(() => {
    let questions = [...FEED_QUESTIONS];
    if (activeFilter !== 'all') {
      questions = questions.filter((q) => q.category === activeFilter);
    }
    if (activeTab === 'new') questions = questions.reverse();
    return questions.slice(0, 30);
  }, [activeTab, activeFilter]);

  const [tallies, setTallies] = useState<Record<string, Tally>>({});
  useEffect(() => {
    let live = true;
    fetchTallies(visible.map((q) => q.id)).then((t) => {
      if (live && t) setTallies(t);
    });
    return () => {
      live = false;
    };
  }, [visible]);

  const feedItems = useMemo(() => {
    const items = visible.map((q) => buildFeedItem(q, tallies[q.id]));
    if (activeTab !== 'new') items.sort((x, y) => y.totalVotes - x.totalVotes);
    return items;
  }, [visible, tallies, activeTab]);

  const handlePlay = (item: FeedItem) => {
    const q = item.question;
    const catQuestions = QUESTIONS.filter((x) => x.category === q.category);
    const idx = Math.max(0, catQuestions.findIndex((x) => x.id === q.id));
    const cat = getCategoryById(q.category);
    if (cat && isQuestionLocked(cat, idx, openTranches(cat))) {
      const catAccess = openTranches(cat);
      const catNextTranche = getNextTranche(cat, catAccess);
      const sellable = catNextTranche === undefined || isNextTrancheBuyable(cat, catNextTranche, WEB_FREE_UI);
      router.push(sellable ? `/unlock/${q.category}` : `/categories/${q.category}`);
      return;
    }
    router.push(`/game/${q.id}?cat=${q.category}&idx=${idx}`);
  };

  const getFilterPalette = (id: FilterId): CategoryPalette => {
    const c = id === 'all' ? colors.magenta : (getCategoryById(id as CategoryId)?.color ?? colors.magenta);
    return paletteForCategory(c, isDark);
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      stickyHeaderIndices={[2]}
    >
      <PageHead
        title="Discover — Would You Rather?"
        description="Browse trending Would You Rather dilemmas across all categories. Cast your vote and see how the crowd votes."
        canonicalUrl={`${SITE_URL}/feed`}
      />

      {/* Screen header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Text style={styles.headerTitle}>Discover</Text>
          <Text style={styles.headerSub}>
            {FEED_QUESTIONS.length.toLocaleString()} dilemmas waiting
          </Text>
        </View>
        <Pressable
          onPress={() => router.push('/')}
          style={({ pressed }) => [styles.browseButton, pressed && { opacity: 0.7 }]}
        >
          <Text style={styles.browseButtonText}>Browse All</Text>
        </Pressable>
      </View>

      {/* Sticky tab bar + category filters */}
      <View style={styles.stickySection}>
        {/* Tabs */}
        <View style={[styles.tabBar, { borderBottomColor: colors.border }]}>
          {(
            [
              { id: 'for-you', label: 'FOR YOU' },
              { id: 'trending', label: 'TRENDING' },
              { id: 'new', label: 'NEW' },
            ] as { id: FeedTab; label: string }[]
          ).map((tab) => (
            <TabButton
              key={tab.id}
              label={tab.label}
              active={activeTab === tab.id}
              onPress={() => setActiveTab(tab.id)}
            />
          ))}
        </View>

        {/* Category filter chips */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
          style={styles.chipsScroll}
        >
          {CATEGORY_FILTERS.map((f) => (
            <CategoryChip
              key={f.id}
              item={f}
              active={activeFilter === f.id}
              palette={getFilterPalette(f.id)}
              onPress={() => setActiveFilter(f.id)}
            />
          ))}
        </ScrollView>
      </View>

      {/* Feed results count */}
      <View style={styles.resultsRow}>
        <Text style={styles.resultsCount}>
          {feedItems.length} dilemmas
        </Text>
        {activeFilter !== 'all' && (
          <Pressable onPress={() => setActiveFilter('all')}>
            <Text style={[styles.clearFilter, { color: colors.magenta }]}>Clear filter ✕</Text>
          </Pressable>
        )}
      </View>

      {/* Feed cards */}
      <View style={styles.feed}>
        {feedItems.map((item) => (
          <QuestionCard
            key={item.question.id}
            item={item}
            onPlay={() => handlePlay(item)}
          />
        ))}
      </View>

      <View style={styles.bottomPadding} />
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
      paddingBottom: SPACING.xxl,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: SPACING.lg,
      paddingTop: SPACING.lg,
      paddingBottom: SPACING.md,
    },
    headerLeft: {
      gap: 2,
    },
    headerTitle: {
      color: colors.text,
      fontSize: FONTS.sizes.xxl,
      fontWeight: FONTS.weights.black,
      letterSpacing: -0.5,
    },
    headerSub: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.medium,
    },
    browseButton: {
      backgroundColor: colors.surface,
      borderWidth: 1.5,
      borderColor: colors.border,
      borderRadius: RADIUS.full,
      paddingHorizontal: SPACING.md,
      paddingVertical: 8,
      ...Platform.select({ web: { cursor: 'pointer' as const } }),
    },
    browseButtonText: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.semibold,
    },
    stickySection: {
      backgroundColor: colors.background,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    tabBar: {
      flexDirection: 'row',
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      paddingHorizontal: SPACING.md,
    },
    chipsScroll: {
      flexGrow: 0,
    },
    chipsRow: {
      flexDirection: 'row',
      gap: SPACING.sm,
      paddingHorizontal: SPACING.lg,
      paddingVertical: SPACING.sm,
    },
    resultsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: SPACING.lg,
      paddingTop: SPACING.md,
      paddingBottom: SPACING.xs,
    },
    resultsCount: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.xs,
      fontWeight: FONTS.weights.bold,
      letterSpacing: 1,
      textTransform: 'uppercase',
    },
    clearFilter: {
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.semibold,
      ...Platform.select({ web: { cursor: 'pointer' as const } }),
    },
    feed: {
      paddingHorizontal: SPACING.lg,
      paddingTop: SPACING.sm,
      gap: SPACING.md,
    },
    bottomPadding: {
      height: SPACING.xxl,
    },
  });
}
