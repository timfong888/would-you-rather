import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  Platform,
  Share,
} from 'react-native';
import { Link, useRouter } from 'expo-router';
import { FONTS, SPACING, RADIUS, type ThemeColors } from '@/constants/theme';
import { CATEGORIES, QUESTIONS, type Question } from '@/constants/questions';
import { getRelatedSeoPages, getSeoPage, getSeoPageQuestions, getSeoPageUpdated, type SeoPageDef } from '@/constants/seoPages';
import { SITE_URL } from '@/constants/config';
import { ORGANIZATION_DESCRIPTION, landingPageJsonLd } from '@/lib/seo';
import { track, buildShareUrl } from '@/lib/analytics';
import { nativeShareOptions } from '@/lib/shareQuestion';
import { SHARE_PROMPT } from '@/lib/shareInvite';
import { questionPageUrl } from '@/lib/seoLinks';
import PageHead from '@/components/PageHead';
import JsonLd from '@/components/JsonLd';
import { useThemedStyles, useTheme } from '@/contexts/ThemeContext';
import { optionPaletteForTheme } from '@/lib/ctaContrast';
import SafeScrollView from '@/components/SafeScrollView';
import NativeBackBar from '@/components/NativeBackBar';
import BrandMark from '@/components/BrandMark';

// react-native-web turns role="heading" + aria-level into a real <h1>/<h2>;
// the prop is not in React Native's own Text types.
const h1 = { role: 'heading', 'aria-level': 1 } as object;
const h2 = { role: 'heading', 'aria-level': 2 } as object;
const h3 = { role: 'heading', 'aria-level': 3 } as object;

function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d || m < 1 || m > 12 || d < 1 || d > 31) return iso;
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return `${months[m - 1]} ${d}, ${y}`;
}

const PERSONA_HEADING: Record<SeoPageDef['persona'], string> = {
  parents: 'MORE FOR FAMILIES',
  couples: 'MORE FOR COUPLES',
  groups: 'MORE FOR GROUPS',
};

interface SeoLandingPageProps {
  /** Key into SEO_PAGES (constants/seoPages.ts). Everything else comes from there. */
  slug: string;
}

/**
 * Template for every SEO landing page. Order, top to bottom:
 * hero + one-tap play → intro → the questions (each playable and shareable)
 * → how to play / parent tips → explore CTA → links to the persona's other pages.
 * Copy lives in constants/seoPages.ts; the process is docs/seo-content-skill.md.
 */
export default function SeoLandingPage({ slug }: SeoLandingPageProps) {
  const router = useRouter();
  const { styles } = useThemedStyles(makeStyles);
  const { isDark } = useTheme();
  const optPal = optionPaletteForTheme(isDark);
  const [sharedId, setSharedId] = useState<string | null>(null);

  const page = getSeoPage(slug);
  if (!page) return null;
  const questions = getSeoPageQuestions(page);
  const { samePersona, other } = getRelatedSeoPages(page);
  const dilemmaCount = `${Math.floor(QUESTIONS.length / 10) * 10}+`;
  const primaryCategory = CATEGORIES.find((c) => c.id === page.categoryIds[0]);

  const gameHref = (q: Question) => `/game/${q.id}?cat=${q.category}`;

  const handleCtaPlay = () => {
    if (questions.length === 0) return;
    const q = questions[Math.floor(Math.random() * Math.min(questions.length, 5))];
    track('seo_cta_clicked', { slug: page.slug, persona: page.persona, funnel: page.funnel, question_id: q.id });
    router.push(gameHref(q) as never);
  };

  const handleShare = async (q: Question) => {
    const { url, linkId } = buildShareUrl(q.id, 0);
    track('share_clicked', { question_id: q.id, surface: 'seo_landing', slug: page.slug, link_id: linkId });
    const text = SHARE_PROMPT;
    if (Platform.OS !== 'web') {
      // Native app routes: the OS share sheet.
      try {
        await Share.share(nativeShareOptions({ title: 'Would You Rather?', text, url, os: Platform.OS }));
      } catch {
        // Dismissed or unavailable: nothing else to do.
      }
      return;
    }
    if (typeof navigator === 'undefined') return;
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Would You Rather?', text, url });
        return;
      } catch {
        // Cancelled or unavailable: fall through to copying the link.
      }
    }
    try {
      await navigator.clipboard?.writeText(`${text} ${url}`);
      setSharedId(q.id);
      setTimeout(() => setSharedId((id) => (id === q.id ? null : id)), 2000);
    } catch {
      // Clipboard blocked: nothing else to do.
    }
  };

  const getCategoryLabel = (catId: string) =>
    CATEGORIES.find((c) => c.id === catId)?.label ?? '';

  const getCategoryEmoji = (catId: string) =>
    CATEGORIES.find((c) => c.id === catId)?.emoji ?? '🎲';

  return (
    <SafeScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <PageHead
        title={page.title}
        description={page.description}
        canonicalUrl={`${SITE_URL}/${page.slug}`}
        imageUrl={questions[0] ? `${SITE_URL}/api/card?id=${questions[0].id}&ratio=1.91x1` : undefined}
      />
      <JsonLd data={landingPageJsonLd(page, questions)} />

      <View style={styles.column}>
        <View style={styles.topBar}>
          <BrandMark size={28} />
        </View>
        <NativeBackBar />
        {/* Hero */}
        <View style={styles.hero}>
          <Link href="/" style={styles.appLabel}>Would You Rather?</Link>
          <Text style={styles.heroTitle} {...h1}>{page.headline}</Text>
          <Text style={styles.heroSub}>{page.subheadline}</Text>
          {page.bestFor ? <Text style={styles.bestFor}>{page.bestFor}</Text> : null}
          <Pressable
            style={({ pressed }) => [styles.heroCta, pressed && { opacity: 0.85 }]}
            onPress={handleCtaPlay}
            accessibilityRole="button"
            accessibilityLabel={page.ctaLabel}
          >
            <Text style={styles.heroCtaText}>{page.ctaLabel}</Text>
          </Pressable>
          <Text style={styles.heroNote}>Free · no sign-up · nothing to install</Text>
        </View>

        {/* Answer first: a direct answer to the question the searcher asked. */}
        {page.answer ? (
          <View style={[styles.section, styles.answerBox]}>
            {page.answerQuestion ? (
              <Text style={styles.answerQuestion} {...h2}>{page.answerQuestion}</Text>
            ) : null}
            <Text style={styles.answerText}>{page.answer}</Text>
            <Text style={styles.updated}>Last updated {formatDate(getSeoPageUpdated(page))}</Text>
          </View>
        ) : null}

        {/* Intro */}
        {page.intro?.length ? (
          <View style={styles.section}>
            {page.intro.map((para, i) => (
              <Text key={i} style={styles.introText}>{para}</Text>
            ))}
          </View>
        ) : null}

        {/* Question List */}
        <View style={styles.section}>
          <Text style={styles.listHeading} {...h2}>{page.listHeading ?? 'Sample Questions'}</Text>
          {questions.map((q, i) => {
            return (
              <View key={q.id} style={styles.card}>
                <View style={styles.cardBadge}>
                  <Text style={styles.cardBadgeText}>
                    {getCategoryEmoji(q.category)} {getCategoryLabel(q.category).toUpperCase()}
                  </Text>
                  <Text style={styles.cardNumber}>#{i + 1}</Text>
                </View>
                {/* One heading per question: "Would you rather A — or — B" */}
                <Text style={styles.options} {...h3}>
                  <Text style={styles.cardQuestion}>Would you rather…{'\n'}</Text>
                  <Text style={[styles.optionA, { color: optPal.textA }]}>{q.optionA}</Text>
                  <Text style={styles.orDivider}>{'\n'}— OR —{'\n'}</Text>
                  <Text style={[styles.optionB, { color: optPal.textB }]}>{q.optionB}</Text>
                </Text>
                <View style={styles.cardActions}>
                  {/* Web: a question with a read-only page links to it. The app (and any question without a page) keeps the playable screen (S3). */}
                  {Platform.OS === 'web' && questionPageUrl(q.id) ? (
                    <Link
                      href={questionPageUrl(q.id) as never}
                      style={styles.cardCta}
                      onPress={() => track('seo_question_clicked', { slug: page.slug, question_id: q.id, target: 'q' })}
                    >
                      See this question →
                    </Link>
                  ) : (
                    <Link
                      href={gameHref(q) as never}
                      style={styles.cardCta}
                      onPress={() => track('seo_question_clicked', { slug: page.slug, question_id: q.id, target: 'game' })}
                    >
                      Play this one →
                    </Link>
                  )}
                  <Pressable
                    onPress={() => handleShare(q)}
                    accessibilityRole="button"
                    accessibilityLabel="Share this question"
                    style={({ pressed }) => [styles.shareBtn, pressed && { opacity: 0.7 }]}
                  >
                    <Text style={styles.shareText}>{sharedId === q.id ? 'Link copied ✓' : 'Share ↗'}</Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>

        {/* How to play / tips */}
        {page.tips?.length ? (
          <View style={styles.section}>
            <Text style={styles.listHeading} {...h2}>How to Play</Text>
            {page.tips.map((tip) => (
              <View key={tip.title} style={styles.tip}>
                <Text style={styles.tipTitle} {...h3}>{tip.title}</Text>
                <Text style={styles.tipBody}>{tip.body}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {/* FAQ: visible Q&A, mirrored in FAQPage JSON-LD (lib/seo.ts). */}
        {page.faq?.length ? (
          <View style={styles.section}>
            <Text style={styles.listHeading} {...h2}>
              {page.persona === 'parents' ? 'Questions Parents Ask' : 'Common Questions'}
            </Text>
            {page.faq.map((f) => (
              <View key={f.q} style={styles.tip}>
                <Text style={styles.tipTitle} {...h3}>{f.q}</Text>
                <Text style={styles.tipBody}>{f.a}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {/* Bottom CTA */}
        <View style={styles.bottomCta}>
          <Text style={styles.bottomCtaTitle} {...h2}>
            {dilemmaCount} Dilemmas Across {CATEGORIES.length} Categories
          </Text>
          <Text style={styles.bottomCtaDesc}>
            {page.persona === 'parents'
              ? 'Start with the free Kids & Family pack: written for ages 4 to 11, no sign-up, nothing to install.'
              : 'Family-friendly packs, daring conversation starters for couples, and everything in between. Free to start, no account required.'}
          </Text>
          <Pressable
            style={({ pressed }) => [styles.heroCta, pressed && { opacity: 0.85 }]}
            onPress={handleCtaPlay}
            accessibilityRole="button"
          >
            <Text style={styles.heroCtaText}>{page.ctaLabel}</Text>
          </Pressable>
          {primaryCategory ? (
            <Link href={`/categories/${primaryCategory.id}` as never} style={styles.secondaryLink}>
              Browse all {primaryCategory.label} questions
            </Link>
          ) : null}
        </View>

        {/* Real <a href> links between the landing pages, so crawlers can find them. */}
        {samePersona.length ? (
          <View style={styles.relatedWrap}>
            <Text style={styles.relatedLabel} {...h2}>{PERSONA_HEADING[page.persona]}</Text>
            {samePersona.map((p) => (
              <Link key={p.slug} href={`/${p.slug}` as never} style={styles.relatedLink}>
                {p.headline}
              </Link>
            ))}
          </View>
        ) : null}
        {other.length ? (
          <View style={styles.relatedWrap}>
            <Text style={styles.relatedLabel} {...h2}>MORE QUESTION LISTS</Text>
            {other.map((p) => (
              <Link key={p.slug} href={`/${p.slug}` as never} style={styles.relatedLink}>
                {p.headline}
              </Link>
            ))}
          </View>
        ) : null}

        {/* Who publishes this (answer engines weigh a clear source). */}
        <View style={[styles.section, styles.about]}>
          <Text style={styles.relatedLabel} {...h2}>ABOUT WOULD YOU RATHER</Text>
          <Text style={styles.aboutText}>
            {ORGANIZATION_DESCRIPTION} Every question on this page was written for it and is free to play
            {page.ages ? `, and was written for ages ${page.ages.min} to ${page.ages.max}` : ''}.
          </Text>
        </View>
      </View>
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
      paddingBottom: SPACING.xxl,
    },
    column: {
      width: '100%',
      maxWidth: 680,
      alignSelf: 'center',
    },
    topBar: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingTop: SPACING.sm,
      paddingHorizontal: SPACING.md,
      marginBottom: SPACING.xs,
    },
    bestFor: {
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.semibold,
      color: colors.primary,
      textAlign: 'center',
      marginBottom: SPACING.lg,
    },
    heroNote: {
      fontSize: FONTS.sizes.xs,
      color: colors.textSecondary,
      marginTop: SPACING.sm,
    },
    answerBox: {
      backgroundColor: colors.surface,
      borderRadius: RADIUS.lg,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: SPACING.lg,
      marginHorizontal: SPACING.lg,
      marginBottom: SPACING.lg,
    },
    answerQuestion: {
      fontSize: FONTS.sizes.md,
      fontWeight: FONTS.weights.bold,
      color: colors.text,
      marginBottom: SPACING.sm,
    },
    answerText: {
      fontSize: FONTS.sizes.md,
      color: colors.text,
      lineHeight: 24,
    },
    updated: {
      fontSize: FONTS.sizes.xs,
      color: colors.textSecondary,
      marginTop: SPACING.sm,
    },
    about: {
      alignItems: 'center',
      marginTop: SPACING.md,
    },
    aboutText: {
      fontSize: FONTS.sizes.xs,
      color: colors.textSecondary,
      textAlign: 'center',
      lineHeight: 18,
      maxWidth: 480,
    },
    introText: {
      fontSize: FONTS.sizes.md,
      color: colors.textSecondary,
      lineHeight: 24,
      marginBottom: SPACING.md,
    },
    listHeading: {
      fontSize: FONTS.sizes.lg,
      fontWeight: FONTS.weights.black,
      color: colors.text,
      marginTop: SPACING.md,
      marginBottom: SPACING.md,
    },
    cardActions: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginTop: SPACING.xs,
    },
    shareBtn: {
      paddingVertical: SPACING.xs,
      paddingHorizontal: SPACING.sm,
      minHeight: 32,
      justifyContent: 'center',
    },
    shareText: {
      fontSize: FONTS.sizes.sm,
      color: colors.textSecondary,
      fontWeight: FONTS.weights.semibold,
    },
    tip: {
      marginBottom: SPACING.md,
    },
    tipTitle: {
      fontSize: FONTS.sizes.md,
      fontWeight: FONTS.weights.bold,
      color: colors.text,
      marginBottom: SPACING.xs,
    },
    tipBody: {
      fontSize: FONTS.sizes.sm,
      color: colors.textSecondary,
      lineHeight: 21,
    },
    secondaryLink: {
      fontSize: FONTS.sizes.sm,
      color: colors.primary,
      fontWeight: FONTS.weights.semibold,
      marginTop: SPACING.md,
    },
    hero: {
      alignItems: 'center',
      paddingHorizontal: SPACING.lg,
      paddingTop: SPACING.xxl,
      paddingBottom: SPACING.xl,
    },
    appLabel: {
      fontSize: FONTS.sizes.xs,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 3,
      color: colors.primary,
      textTransform: 'uppercase',
      marginBottom: SPACING.sm,
    },
    heroTitle: {
      fontSize: Platform.OS === 'web' ? 32 : FONTS.sizes.xxxl,
      fontWeight: FONTS.weights.black,
      color: colors.text,
      textAlign: 'center',
      lineHeight: Platform.OS === 'web' ? 40 : 44,
      marginBottom: SPACING.sm,
    },
    heroSub: {
      fontSize: FONTS.sizes.md,
      color: colors.textSecondary,
      textAlign: 'center',
      lineHeight: 22,
      marginBottom: SPACING.lg,
      maxWidth: 480,
    },
    heroCta: {
      backgroundColor: colors.primary,
      borderRadius: RADIUS.full,
      paddingHorizontal: SPACING.xl,
      paddingVertical: SPACING.md,
    },
    heroCtaText: {
      color: colors.textOnColor,
      fontWeight: FONTS.weights.bold,
      fontSize: FONTS.sizes.md,
    },
    section: {
      paddingHorizontal: SPACING.lg,
    },
    sectionLabel: {
      fontSize: FONTS.sizes.xs,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 2,
      color: colors.textSecondary,
      marginBottom: SPACING.md,
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: RADIUS.lg,
      padding: SPACING.lg,
      marginBottom: SPACING.md,
      borderWidth: 1,
      borderColor: colors.border,
    },
    cardBadge: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: SPACING.sm,
    },
    cardBadgeText: {
      fontSize: FONTS.sizes.xs,
      fontWeight: FONTS.weights.bold,
      letterSpacing: 1,
      color: colors.textSecondary,
    },
    cardNumber: {
      fontSize: FONTS.sizes.xs,
      color: colors.textSecondary,
    },
    cardQuestion: {
      fontSize: FONTS.sizes.sm,
      color: colors.textSecondary,
      marginBottom: SPACING.xs,
    },
    options: {
      marginBottom: SPACING.sm,
      lineHeight: 26,
    },
    optionA: {
      fontSize: FONTS.sizes.md,
      fontWeight: FONTS.weights.bold,
      marginBottom: SPACING.xs,
    },
    orDivider: {
      fontSize: FONTS.sizes.xs,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 2,
      color: colors.textSecondary,
      marginVertical: SPACING.xs,
    },
    optionB: {
      fontSize: FONTS.sizes.md,
      fontWeight: FONTS.weights.bold,
    },
    cardVoteHint: {
      fontSize: FONTS.sizes.xs,
      color: colors.textSecondary,
      marginBottom: SPACING.xs,
    },
    cardCta: {
      fontSize: FONTS.sizes.sm,
      color: colors.primary,
      fontWeight: FONTS.weights.semibold,
    },
    bottomCta: {
      margin: SPACING.lg,
      backgroundColor: colors.surface,
      borderRadius: RADIUS.lg,
      padding: SPACING.xl,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: colors.border,
    },
    bottomCtaTitle: {
      fontSize: FONTS.sizes.lg,
      fontWeight: FONTS.weights.black,
      color: colors.text,
      textAlign: 'center',
      marginBottom: SPACING.sm,
    },
    relatedWrap: {
      paddingHorizontal: SPACING.lg,
      paddingBottom: SPACING.lg,
      alignItems: 'center',
    },
    relatedLabel: {
      fontSize: FONTS.sizes.xs,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 2,
      color: colors.textSecondary,
      marginBottom: SPACING.sm,
    },
    relatedLink: {
      fontSize: FONTS.sizes.sm,
      color: colors.primary,
      fontWeight: FONTS.weights.semibold,
      paddingVertical: SPACING.xs,
    },
    bottomCtaDesc: {
      fontSize: FONTS.sizes.sm,
      color: colors.textSecondary,
      textAlign: 'center',
      lineHeight: 20,
      marginBottom: SPACING.lg,
    },
  });
}
