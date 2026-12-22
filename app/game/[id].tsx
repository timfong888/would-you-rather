import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Pressable,
  Platform,
  Share,
  Animated,
  AccessibilityInfo,
} from 'react-native';
import { useLocalSearchParams, useRouter, useFocusEffect, useRootNavigationState } from 'expo-router';
import { browseHrefFor } from '@/lib/browse';
import { navigateForSkip } from '@/lib/skipRoute';
import { FONTS, SPACING, RADIUS, type ThemeColors } from '@/constants/theme';
import { getQuestionById, getCategoryById, getCategoryQuestions, isKidsCategoryId, isQuestionLocked, endsOpenSet, getNextTranche, isNextTrancheBuyable } from '@/constants/questions';
import type { CategoryId } from '@/constants/questions';
import { SITE_URL } from '@/constants/config';
import PageHead from '@/components/PageHead';
import JsonLd from '@/components/JsonLd';
import { questionPageJsonLd } from '@/lib/seo';
import { isSeoBatchId } from '@/lib/seoBatch';
import { truncateAtWord } from '@/lib/questionPage';
import OptionButton from '@/components/OptionButton';
import { useAnsweredQuestions } from '@/hooks/useAnsweredQuestions';
import { useUnlocked, WEB_FREE_UNLOCK } from '@/contexts/UnlockedContext';
import { questionGate } from '@/lib/access';
import { replaceWhenReady } from '@/lib/navigateWhenReady';
import { useThemedStyles, useTheme } from '@/contexts/ThemeContext';
import { paletteForCategory, CHIP_ALPHA_HEX } from '@/lib/ctaContrast';
import { useAnalytics } from '@/contexts/AnalyticsContext';
import { track, buildShareUrl, trackVoteForActivation } from '@/lib/analytics';
import { shareLink, shareEvents, SHARE_FEEDBACK } from '@/lib/shareQuestion';
import { sharePrompt } from '@/lib/shareInvite';
import { decodeFriend, matchOutcome, pickLine, headingFor, verdictFor, shareText, uiText, matchEvent } from '@/lib/matchShare';
import { castVote, fetchTally, getLockedChoice } from '@/lib/votes';
import { reconcileChoice } from '@/lib/votes-core';
import { flagBoring, hasBoringFlag } from '@/lib/boring';
import { formatResult, INVITE_TITLE, INVITE_TEXT, type ResultDisplay } from '@/lib/results';
import { APP_STORE_LIVE, appStoreUrl, shareCampaign, isIphoneBrowser } from '@/lib/appStore';
import { recipientEvents, recipientIntro, theyPickedLine, type RecipientAction } from '@/lib/recipient';

// Shape of the link_id that buildShareUrl() emits (RFC 4122 v4 UUID).
const SHARE_LINK_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// Must agree with app/categories/[id].tsx and app/unlock/[id].tsx — a discrepancy
// between screens creates a silent dead-end loop when the tranche is not yet for sale.
const WEB_FREE_UI = Platform.OS === 'web' && process.env.EXPO_PUBLIC_WEB_FREE_UNLOCK === '1' && WEB_FREE_UNLOCK;

/** Copy for browsers without the async clipboard API (e.g. an insecure context). */
function legacyCopy(value: string): boolean {
  if (typeof document === 'undefined') return false;
  const el = document.createElement('textarea');
  el.value = value;
  el.setAttribute('readonly', '');
  el.style.position = 'fixed';
  el.style.opacity = '0';
  document.body.appendChild(el);
  el.select();
  try {
    return document.execCommand('copy');
  } finally {
    document.body.removeChild(el);
  }
}

export default function GameScreen() {
  const { id, cat, idx, link_id, f } = useLocalSearchParams<{ id: string; cat: string; idx: string; link_id: string; f: string }>();
  const router = useRouter();
  const { openTranches, entitlementsLoaded } = useUnlocked();
  const { styles, colors } = useThemedStyles(makeStyles);
  const { isDark } = useTheme();
  const [selected, setSelected] = useState<'A' | 'B' | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  // Real result for this question. Stays the invite until the server answers,
  // and whenever there are fewer than VOTE_THRESHOLD votes (#65).
  const [result, setResult] = useState<ResultDisplay>({ kind: 'invite' });
  const { markAnswered, refresh } = useAnsweredQuestions();
  useFocusEffect(useCallback(() => { refresh(); }, [refresh]));
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  // Arriving from a share link, the reveal sits below the options: scroll to it after the tap (#134).
  const scrollRef = useRef<ScrollView>(null);
  const actionsY = useRef(0);
  const { incomingLinkId, incomingGeneration, visitorId } = useAnalytics();
  const revealAnim = useRef(new Animated.Value(0)).current;
  const [reduceMotion, setReduceMotion] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion).catch(() => {});
  }, []);

  const question = getQuestionById(id);
  // The category always comes from the question itself (the URL's `cat` is a
  // hint, never a source of truth), so a bare /game/:id link still gates.
  const catId = (question?.category ?? (cat as CategoryId | undefined)) as CategoryId | undefined;
  const category = catId ? getCategoryById(catId) : undefined;
  const categoryQuestions = catId ? getCategoryQuestions(catId) : [];
  // Likewise the index is the question's real position, not the URL's `idx`.
  const realIdx = question ? categoryQuestions.findIndex((q) => q.id === question.id) : -1;
  const currentIdx = realIdx >= 0 ? realIdx : (idx !== undefined ? parseInt(idx, 10) || 0 : 0);
  const totalInCategory = categoryQuestions.length;

  // Self-guard: a locked question reached by typing a URL is sent to the
  // category's paywall. Until the redirect lands (or if it cannot run), the
  // screen shows a locked card with an Unlock button instead of a blank page.
  // Exception: arriving via a share link (link_id) — the shared question is
  // intentionally playable as the hook of the share loop; the gate still
  // applies the moment they try to continue.
  //
  // This exception is NOT a security gate. It is intentionally permissive
  // for the sharing UX: link_ids are generated client-side (lib/analytics
  // buildShareUrl) with no server to validate against, so anyone can forge a
  // v4 UUID (e.g. 00000000-0000-4000-8000-000000000000) and play one locked
  // question per URL. The shape check only keeps accidental or malformed
  // params from triggering the exception. Real enforcement needs server-side
  // entitlements (see docs/owner-access.md, "Related client-side gating limits").
  // The friend's pick from a match-share link (#92). It also counts as arriving via a share
  // link, so a shared kids question (whose link has no link_id) stays playable.
  // `friend` is their pick, or 'ask' for a link shared before answering (no pick yet).
  const friend = decodeFriend(f);
  const friendPick = friend === 'A' || friend === 'B' ? friend : null;
  const arrivedViaShare = (typeof link_id === 'string' && SHARE_LINK_ID_RE.test(link_id)) || friend !== null;
  const currentLocked = !!(category && question && isQuestionLocked(category, currentIdx, openTranches(category)));
  const gate = questionGate({ locked: currentLocked, arrivedViaShare, entitlementsLoaded });
  // A buyer's entitlements arrive asynchronously (RevenueCat). Until the first
  // fetch settles, a locked-looking question may belong to a paid category, so
  // show "checking" rather than bouncing the buyer to the paywall.
  const checkingAccess = gate === 'checking';
  const mustRedirect = gate === 'paywall';
  // On a cold deep link the root navigator may not be mounted on first render;
  // navigating before it is ready throws, so wait for the root state key.
  const navReady = !!useRootNavigationState()?.key;
  // Computed here (before early returns) so it is available in both the mustRedirect
  // auto-redirect effect and the mustRedirect fallback render block below.
  const catAccessEarly = category ? openTranches(category) : false;
  const catNextTrancheEarly = category ? getNextTranche(category, catAccessEarly) : undefined;
  const sellable = catNextTrancheEarly === undefined || (!!category && isNextTrancheBuyable(category, catNextTrancheEarly, WEB_FREE_UI));
  useEffect(() => {
    if (!(mustRedirect && category && navReady)) return;
    return replaceWhenReady(router, sellable ? `/unlock/${category.id}` : `/categories/${category.id}`);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mustRedirect, category, navReady, router, sellable]);

  // Revisiting a question whose vote the server already holds (reload, back button,
  // shared link): restore and lock that answer instead of letting it be answered again.
  // Read-only: it shows the counts but never sends a vote. Answers saved by older
  // versions (never sent to the server) are not locked, so those players can still vote.
  const restoredChoice = question ? getLockedChoice(question.id) ?? undefined : undefined;
  useEffect(() => {
    if (!question || !restoredChoice || confirmed) return;
    let live = true;
    setSelected(restoredChoice);
    setConfirmed(true);
    fetchTally(question.id).then((t) => {
      if (live) setResult(formatResult(t));
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question?.id, restoredChoice]);

  // Every hook must run before the early returns below: revoking owner access
  // while this screen is mounted flips `mustRedirect` and the next render
  // returns early, which would otherwise render fewer hooks and throw.
  // Share the question: before confirming ("challenge a friend first") and after
  // (the "send it to someone" prompt). Works in every category. The Kids & Family
  // category sends no analytics at all (the shared link is the bare question URL: no link_id or generation).
  const isKidsCategory = !!catId && isKidsCategoryId(catId);

  const [boringFlagged, setBoringFlagged] = useState(false);
  const boringInFlight = useRef(false);
  useEffect(() => {
    // Kids routes: no boring signal (COPPA — no device id or persisted state).
    if (!question || isKidsCategory) { setBoringFlagged(false); return; }
    let live = true;
    hasBoringFlag(question.id).then((v) => { if (live) setBoringFlagged(v); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question?.id, isKidsCategory]);
  const runShare = useCallback(async (shareUrl: string, text: string, copyMessage = false) => {
    const web = Platform.OS === 'web' && typeof navigator !== 'undefined';
    const result = await shareLink({
      title: 'Would You Rather?',
      text,
      url: shareUrl,
      // Without a share sheet, keep the message with its link (match actions).
      copyText: copyMessage ? `${text}\n${shareUrl}` : undefined,
      nav: web ? (navigator as any) : undefined,
      legacyCopy: web ? legacyCopy : undefined,
      nativeShare: Platform.OS === 'web' ? undefined : (o) => Share.share(o),
      os: Platform.OS === 'android' ? 'android' : 'ios',
    });
    const message = SHARE_FEEDBACK[result];
    if (message) {
      setCopyFeedback(message);
      setTimeout(() => setCopyFeedback(null), 2500);
    }
  }, [setCopyFeedback]);

  const handleChallengeShare = useCallback(async (surface: 'game_challenge' | 'game_result' = 'game_challenge') => {
    // After answering, the link carries this player's pick so the friend can see if they match (#92).
    // Before answering the link says so ('ask'), so the friend's answer can be sent back.
    const myPick = surface === 'game_result' && confirmed && selected ? selected : 'ask';
    const { url: shareUrl, linkId } = buildShareUrl(id ?? '', incomingGeneration, isKidsCategory, myPick);

    // Kids & Family: no events and no link_id/gen in the shared URL (see shareEvents).
    for (const ev of shareEvents({
      kids: isKidsCategory,
      questionId: id ?? '',
      surface,
      linkId,
      visitorId,
      incomingLinkId,
      incomingGeneration,
    })) {
      track(ev.name, ev.props);
    }

    // The link card shows the question, so the text is only an invitation (#521).
    await runShare(shareUrl, sharePrompt(isKidsCategory, myPick !== 'ask'));
  }, [question, catId, id, selected, confirmed, incomingGeneration, incomingLinkId, visitorId, isKidsCategory, runShare]);

  // Match share (#92): once this player has an answer, compare it with the friend's pick
  // from the link. Computed in the browser only; nothing is stored or sent.
  const outcome = confirmed && selected && friendPick ? matchOutcome(selected, friendPick) : null;
  // Arrived on a share made before answering, and has now answered: offer "Tell them".
  const asked = confirmed && !!selected && friend === 'ask';
  const matchLine = useMemo(
    () => (outcome ? pickLine(isKidsCategory, outcome) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [outcome, isKidsCategory, id],
  );
  useEffect(() => {
    if (!friend || !question) return;
    for (const ev of matchEvent('opened', { kids: isKidsCategory, questionId: question.id, visitorId })) {
      track(ev.name, ev.props);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question?.id, friend]);
  useEffect(() => {
    if (!confirmed || !arrivedViaShare) return;
    const t = setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, actionsY.current - SPACING.lg), animated: true }), 50);
    return () => clearTimeout(t);
  }, [confirmed, arrivedViaShare]);
  useEffect(() => {
    if (!outcome || !question) return;
    for (const ev of matchEvent('answered', { kids: isKidsCategory, questionId: question.id, visitorId, outcome })) {
      track(ev.name, ev.props);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outcome, question?.id]);

  useEffect(() => {
    if (!outcome && !asked) return;
    revealAnim.setValue(0);
    if (reduceMotion) { revealAnim.setValue(1); return; }
    Animated.timing(revealAnim, { toValue: 1, duration: 350, useNativeDriver: true }).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [outcome, asked, reduceMotion]);

  if (!question) {
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorText}>Question not found</Text>
        <Pressable onPress={() => router.back()} style={styles.backButton}>
          <Text style={styles.backButtonText}>Go Back</Text>
        </Pressable>
      </View>
    );
  }

  if (checkingAccess) {
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorText}>Checking your unlocks…</Text>
      </View>
    );
  }

  if (mustRedirect && category) {
    const lockedPalette = paletteForCategory(category.color, isDark);
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorText}>🔒 This question is part of {category.label}.</Text>
        {sellable ? (
          <Pressable
            onPress={() => router.replace(`/unlock/${category.id}`)}
            style={[styles.backButton, { backgroundColor: lockedPalette.ctaFill }]}
            accessibilityRole="button"
          >
            <Text style={[styles.backButtonText, { color: lockedPalette.onCta }]}>Unlock {category.label}</Text>
          </Pressable>
        ) : (
          <View style={styles.backButton}>
            <Text style={styles.backButtonText}>Available soon</Text>
          </View>
        )}
        <Pressable onPress={() => router.replace(`/categories/${category.id}`)} accessibilityRole="button">
          <Text style={styles.errorText}>Back to the category</Text>
        </Pressable>
      </View>
    );
  }

  const catColor = category?.color ?? colors.magenta;
  const palette = paletteForCategory(catColor, isDark);
  const isLastInCategory = catId ? currentIdx >= totalInCategory - 1 : false;
  const nextIdx = currentIdx + 1;
  const nextQuestion = catId && nextIdx < categoryQuestions.length ? categoryQuestions[nextIdx] : null;
  // Is the next question behind the unlock? (the free set or an owned tranche has ended)
  const nextLocked = !!(category && nextQuestion && isQuestionLocked(category, nextIdx, openTranches(category)));
  // `sellable` is computed before the early returns above so it is usable in both the
  // mustRedirect render and here in handleNext / handleSkip.
  // Reaching the end of the free set or of an owned tranche is a real milestone:
  // celebrate it on the complete screen (which carries the upsell for the next
  // tranche) instead of dropping straight onto the paywall. Only the exact
  // last-open → first-locked step counts: someone who arrived via a share link
  // on a locked question and continues goes to the paywall, not to a "you
  // finished" screen they never played.
  const endsFreeSet = category !== undefined && endsOpenSet(category, currentIdx, openTranches(category));

  // Funnel events for someone who opened a shared link (#134). Kids items send nothing.
  const trackRecipient = (action: RecipientAction, surface?: string, outcomeNow = outcome) => {
    if (!arrivedViaShare || !question) return;
    for (const ev of recipientEvents(action, {
      kids: isKidsCategory,
      questionId: question.id,
      category: catId,
      linkId: incomingLinkId,
      generation: incomingGeneration,
      visitorId,
      friend,
      outcome: outcomeNow,
      surface,
    })) {
      track(ev.name, ev.props);
    }
  };

  const confirmChoice = (choice: 'A' | 'B') => {
    if (confirmed) return;
    setSelected(choice);
    setConfirmed(true);
    markAnswered(question!.id, choice);
    const votedQuestionId = question!.id;
    const tapped = choice;
    castVote(votedQuestionId, tapped).then(({ tally, choice }) => {
      // Ignore a late answer if the player has already moved to another question.
      if (votedQuestionId !== question?.id) return;
      setResult(formatResult(tally));
      // First vote wins on the server: show and keep the answer it actually holds.
      const kept = reconcileChoice(tapped, choice);
      if (kept !== tapped) {
        setSelected(kept);
        markAnswered(votedQuestionId, kept);
      }
      // After reconciliation, so `matched` agrees with what the recipient sees.
      trackRecipient('answered', undefined, friendPick ? matchOutcome(kept, friendPick) : null);
    });
    track('question_answered', {
      question_id: question!.id,
      category: catId ?? undefined,
      choice,
      visitor_id: visitorId,
    });
    trackVoteForActivation({ visitor_id: visitorId });
    if (incomingLinkId) {
      track('visitor_answered_after_link', {
        link_id: incomingLinkId,
        question_id: question!.id,
        visitor_id: visitorId,
      });
    }
  };

  const handleConfirm = () => {
    if (selected) confirmChoice(selected);
  };

  // Arriving from a share link, one tap answers: no confirm step (#134).
  const handleOptionPress = (choice: 'A' | 'B') => {
    if (confirmed) return;
    if (arrivedViaShare) confirmChoice(choice);
    else setSelected(choice);
  };

  // Send the result back: the link carries this player's pick, so the friend sees it too.
  const handleTellThem = async () => {
    if (!(outcome || asked) || !selected) return;
    const { url: replyUrl } = buildShareUrl(id ?? '', incomingGeneration, isKidsCategory, selected);
    for (const ev of matchEvent('reply_sent', { kids: isKidsCategory, questionId: id ?? '', visitorId, outcome: outcome ?? undefined })) {
      track(ev.name, ev.props);
    }
    const key = outcome === 'matched' ? 'tell_matched' : outcome === 'different' ? 'tell_different' : 'tell_asked';
    await runShare(replyUrl, shareText(isKidsCategory, key, matchLine ?? ''), true);
  };

  const handleNext = () => {
    if (!selected) return;

    if (isLastInCategory && catId) {
      router.push(`/complete/${catId}?voted=${selected}&q=${id}`);
      return;
    }

    if (nextQuestion && catId) {
      if (endsFreeSet) {
        router.push(`/complete/${catId}?voted=${selected}&q=${id}`);
        return;
      }
      if (nextLocked) {
        router.push(sellable ? `/unlock/${catId}` : `/categories/${catId}`);
        return;
      }
      router.push(`/game/${nextQuestion.id}?cat=${catId}&idx=${nextIdx}`);
    } else {
      router.push('/');
    }
  };

  // Recipient next steps (#134): the next question in this category, or a share back with this pick.
  const handlePlayAnother = () => {
    trackRecipient('play_another');
    handleNext();
  };
  const handleSendBack = async () => {
    trackRecipient('send_back', outcome || asked ? 'tell_them' : 'share_pick');
    if (outcome || asked) await handleTellThem();
    else await handleChallengeShare('game_result');
  };

  // "Get the app" (#134): iPhone browsers only, hidden until the app is public (APP_STORE_LIVE).
  // The App Store link carries a campaign name, so App Store Connect counts installs by source.
  const showGetApp =
    APP_STORE_LIVE &&
    Platform.OS === 'web' &&
    typeof navigator !== 'undefined' &&
    isIphoneBrowser(navigator.userAgent);
  const handleGetApp = () => {
    trackRecipient('app_cta_click', 'game_recipient');
    if (typeof window !== 'undefined') window.location.href = appStoreUrl({ campaign: shareCampaign(isKidsCategory) });
  };

  const handleSkip = () => {
    navigateForSkip(
      { isLastInCategory, nextQuestion, catId, endsFreeSet, nextLocked, sellable, id: id ?? '', nextIdx },
      (url) => router.push(url as Parameters<typeof router.push>[0]),
      browseHrefFor,
    );
  };

  const handleLeaveCategory = () => {
    router.push(browseHrefFor(catId));
  };

  const handleBoring = useCallback(async () => {
    if (!question || boringFlagged || boringInFlight.current) return;
    boringInFlight.current = true;
    try {
      const sent = await flagBoring(question.id);
      // Show "Boring — noted" if the flag was accepted OR already on record.
      // On network/server error `sent` is false and `hasBoringFlag` returns false
      // so the button re-enables and the player can retry.
      const flagged = sent || await hasBoringFlag(question.id);
      setBoringFlagged(flagged);
    } finally {
      boringInFlight.current = false;
    }
  }, [question?.id, boringFlagged]);

  // Real percentages only, from the server, at or above the vote threshold.
  const pctFor = (label: 'A' | 'B'): number | undefined =>
    confirmed && result.kind === 'percent' ? (label === 'A' ? result.a : result.b) : undefined;

  const rawQuestionTitle = `Would You Rather ${question.optionA} or ${question.optionB}?`;
  const questionTitlePart = truncateAtWord(rawQuestionTitle, 60);
  const truncatedTitle = `${questionTitlePart} | Would You Rather`;
  const rawDescription = `Would you rather ${question.optionA.toLowerCase()} or ${question.optionB.toLowerCase()}? Pick a side and see how others voted.`;
  const pageDescription = truncateAtWord(rawDescription, 155);

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      <PageHead
        title={truncatedTitle}
        description={pageDescription.slice(0, 200)}
        // A question with a read-only page (/q/<id>) is indexed there; this playable page points at it (docs/specs/seo-question-pages.md).
        canonicalUrl={`${SITE_URL}${isSeoBatchId(question.id) ? '/q/' : '/game/'}${question.id}`}
        imageUrl={`${SITE_URL}/api/card?id=${encodeURIComponent(question.id)}&ratio=1.91x1`}
        twitterCard="summary_large_image"
      />
      {!isSeoBatchId(question.id) && <JsonLd data={questionPageJsonLd(question, category)} />}
      {/* Leave Category Link */}
      {category && (
        <Pressable
          onPress={handleLeaveCategory}
          hitSlop={{ top: 12, bottom: 12, left: 16, right: 16 }}
          style={({ pressed }) => [
            styles.leaveTopButton,
            pressed && { opacity: 0.6 },
          ]}
        >
          <Text style={styles.leaveActionText}>← All Categories</Text>
        </Pressable>
      )}

      {/* Category + Progress Header */}
      {category && (
        <View style={styles.progressHeader}>
          <View style={[styles.categoryBadge, { backgroundColor: `${catColor}${CHIP_ALPHA_HEX}` }]}>
            <Text style={styles.categoryEmoji}>{category.emoji}</Text>
            <Text style={[styles.categoryLabel, { color: palette.chipText }]}>
              {category.label.toUpperCase()}
            </Text>
          </View>
          {totalInCategory > 0 && (
            <Text style={styles.progressText}>
              QUESTION {currentIdx + 1} OF {totalInCategory}
            </Text>
          )}
        </View>
      )}

      {/* Progress Bar */}
      {totalInCategory > 0 && (
        <View style={styles.progressBar}>
          <View
            style={[
              styles.progressFill,
              {
                backgroundColor: palette.border,
                width: `${((currentIdx + (confirmed ? 1 : 0)) / totalInCategory) * 100}%` as any,
              },
            ]}
          />
        </View>
      )}

      {/* Opened from a share link: say what one tap does (#134). */}
      {arrivedViaShare && !confirmed && (
        <Text style={[styles.recipientIntro, { color: palette.accentText }]} testID="recipient-intro">
          {recipientIntro(isKidsCategory, friend)}
        </Text>
      )}

      {/* WYR Label */}
      <Text style={styles.wyrLabel}>WOULD YOU RATHER...</Text>

      {/* Options */}
      <View style={styles.options}>
        <OptionButton
          label="A"
          text={question.optionA}
          selected={selected === 'A'}
          onPress={() => handleOptionPress('A')}
          disabled={confirmed}
          percentage={pctFor('A')}
          borderColorOverride={palette.border}
        />

        <View style={styles.orDivider}>
          <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
          <View style={[styles.heartBadge, { borderColor: palette.border, backgroundColor: `${catColor}15` }]}>
            <Text style={[styles.heartText, { color: palette.border }]}>♥</Text>
          </View>
          <View style={[styles.dividerLine, { backgroundColor: palette.border }]} />
        </View>

        <OptionButton
          label="B"
          text={question.optionB}
          selected={selected === 'B'}
          onPress={() => handleOptionPress('B')}
          disabled={confirmed}
          percentage={pctFor('B')}
          borderColorOverride={palette.border}
        />
      </View>

      {/* Actions */}
      <View style={styles.actions} onLayout={(e) => { actionsY.current = e.nativeEvent.layout.y; }}>
        {!confirmed && arrivedViaShare ? (
          <Text style={styles.disclosure}>
            Your answer is recorded anonymously to show how others voted.
          </Text>
        ) : !confirmed ? (
          <>
            <Pressable
              onPress={handleConfirm}
              disabled={!selected}
              style={({ pressed }) => [
                styles.confirmButton,
                selected
                  ? { backgroundColor: palette.ctaFill }
                  : { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: palette.border },
                pressed && selected && styles.buttonPressed,
              ]}
            >
              <Text style={[
                styles.confirmButtonText,
                selected ? { color: palette.onCta } : styles.confirmButtonTextDisabled,
              ]}>
                {selected ? 'CONFIRM PREFERENCE' : 'PICK AN OPTION FIRST'}
              </Text>
            </Pressable>
            <Text style={styles.disclosure}>
              Your answer is recorded anonymously to show how others voted.
            </Text>

            {/* Contextual challenge invite — shown when user picked but hasn't confirmed */}
            {selected && (
              <Pressable
                onPress={() => handleChallengeShare('game_challenge')}
                style={({ pressed }) => [
                  styles.challengeButton,
                  { borderColor: palette.border },
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Text style={styles.challengeText}>{copyFeedback ?? uiText(isKidsCategory, 'challenge')}</Text>
              </Pressable>
            )}

            {(nextQuestion || isLastInCategory) && (
              <Pressable
                onPress={handleSkip}
                accessibilityRole="button"
                accessibilityLabel="Skip this question"
                hitSlop={{ top: 8, bottom: 8, left: 16, right: 16 }}
                style={({ pressed }) => [
                  styles.skipButton,
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Text style={styles.skipText}>Skip →</Text>
              </Pressable>
            )}

            {category && (
              <Pressable
                onPress={handleLeaveCategory}
                hitSlop={{ top: 12, bottom: 12, left: 16, right: 16 }}
                style={({ pressed }) => [
                  styles.leaveBottomButton,
                  pressed && { opacity: 0.6 },
                ]}
              >
                <Text style={styles.leaveActionText}>✕ Leave Category</Text>
              </Pressable>
            )}
          </>
        ) : (
          <>
            <View style={[styles.resultBanner, { borderColor: palette.border }]}>
              <Text style={styles.resultBannerEmoji}>
                {result.kind !== 'percent'
                  ? '✨'
                  : (selected === 'A' ? result.a : result.b) >= 50 ? '🎯' : '🔥'}
              </Text>
              <View style={styles.resultBannerText}>
                <Text style={styles.resultBannerTitle}>
                  {(() => {
                    if (result.kind !== 'percent') return INVITE_TITLE;
                    const mine = selected === 'A' ? result.a : result.b;
                    return mine >= 50 ? 'With the majority!' : 'Uniquely yours!';
                  })()}
                </Text>
                <Text style={styles.resultBannerSub}>
                  {result.kind === 'percent'
                    ? `${selected === 'A' ? result.a : result.b}% of ${result.total.toLocaleString()} players chose Option ${selected}`
                    : INVITE_TEXT}
                </Text>
              </View>
            </View>

            {((outcome && matchLine !== null) || asked) && (
              <Animated.View
                style={[
                  styles.matchCard,
                  { borderColor: palette.border },
                  {
                    opacity: revealAnim,
                    transform: [{ translateY: revealAnim.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }],
                  },
                ]}
                testID="match-card"
              >
                <Text style={styles.matchTitle}>
                  {uiText(isKidsCategory, outcome === 'matched' ? 'icon_matched' : outcome === 'different' ? 'icon_different' : 'icon_asked')}
                  {headingFor(isKidsCategory, outcome ?? 'asked')}
                </Text>

                {/* Side-by-side reveal (#521) */}
                {outcome && friendPick && selected && (
                  <View style={styles.matchReveal} testID="they-picked">
                    <View style={styles.matchSide}>
                      <Text style={styles.matchSideLabel}>You</Text>
                      <Text style={styles.matchSideOption}>{selected === 'A' ? question.optionA : question.optionB}</Text>
                    </View>
                    <Text style={[styles.matchVs, { color: palette.accentText }]}>vs</Text>
                    <View style={styles.matchSide}>
                      <Text style={styles.matchSideLabel}>Them</Text>
                      <Text style={styles.matchSideOption}>{friendPick === 'A' ? question.optionA : question.optionB}</Text>
                    </View>
                  </View>
                )}

                {/* Short verdict */}
                {outcome && (
                  <Text style={[styles.matchVerdict, { color: palette.accentText }]}>
                    {verdictFor(isKidsCategory, outcome)}
                  </Text>
                )}

                {/* Fun line */}
                {outcome && <Text style={styles.matchLine}>{matchLine}</Text>}
              </Animated.View>
            )}

            {/* Recipient next steps (#134, #521): send one back (primary), play more (secondary). */}
            {arrivedViaShare && (
              <View style={styles.recipientActions} testID="recipient-actions">
                <Pressable
                  onPress={handleSendBack}
                  accessibilityRole="button"
                  testID="send-back"
                  style={({ pressed }) => [
                    styles.nextButton,
                    { backgroundColor: palette.ctaFill },
                    pressed && styles.buttonPressed,
                  ]}
                >
                  <Text style={[styles.nextButtonText, { color: palette.onCta }]}>
                    {copyFeedback ?? uiText(isKidsCategory, 'recipient_send_back')}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={handlePlayAnother}
                  accessibilityRole="button"
                  testID="play-another"
                  style={({ pressed }) => [
                    styles.shareButton,
                    { borderColor: palette.border },
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Text style={[styles.shareButtonText, { color: palette.accentText }]}>{uiText(isKidsCategory, 'recipient_play_another')}</Text>
                </Pressable>
                {showGetApp && (
                  <Pressable
                    onPress={handleGetApp}
                    accessibilityRole="link"
                    testID="get-app"
                    style={({ pressed }) => [styles.getAppButton, pressed && { opacity: 0.7 }]}
                  >
                    <Text style={styles.getAppText}>{uiText(isKidsCategory, 'recipient_get_app')}</Text>
                  </Pressable>
                )}
              </View>
            )}

            {!arrivedViaShare && (
            <>
            <Pressable
              onPress={() => handleChallengeShare('game_result')}
              accessibilityRole="button"
              accessibilityLabel="Share this question"
              style={({ pressed }) => [
                styles.shareCtaButton,
                { backgroundColor: palette.ctaFill },
                pressed && styles.buttonPressed,
              ]}
            >
              <Text style={[styles.shareCtaButtonText, { color: palette.onCta }]}>
                {copyFeedback ?? uiText(isKidsCategory, 'send_question')}
              </Text>
            </Pressable>

            <Pressable
              onPress={handleNext}
              style={({ pressed }) => [
                styles.nextButtonSecondary,
                { borderColor: palette.border },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Text style={[styles.nextButtonText, { color: palette.accentText }]}>
                {isLastInCategory || endsFreeSet ? 'SEE RESULTS →' : 'NEXT QUESTION →'}
              </Text>
            </Pressable>
            </>
            )}

            {/* Boring signal (#539): adults only — kids routes omit this control entirely (COPPA). */}
            {!isKidsCategory && (
            <Pressable
              onPress={handleBoring}
              disabled={boringFlagged}
              accessibilityRole="button"
              accessibilityLabel={boringFlagged ? 'You flagged this question as boring' : 'Flag this question as boring'}
              hitSlop={{ top: 12, bottom: 12, left: 16, right: 16 }}
              style={({ pressed }) => [
                styles.boringButton,
                pressed && !boringFlagged && { opacity: 0.6 },
              ]}
            >
              <Text style={[styles.boringText, boringFlagged && styles.boringTextFlagged]}>
                {boringFlagged ? '😴 Boring — noted' : '😴 Boring'}
              </Text>
            </Pressable>
            )}

          </>
        )}
      </View>

      {!selected && !confirmed && !arrivedViaShare && (
        <Text style={styles.hint}>Tap an option to make your choice</Text>
      )}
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
      flexGrow: 1,
      paddingBottom: SPACING.xxl,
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
    progressHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    categoryBadge: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.xs,
      paddingHorizontal: SPACING.sm,
      paddingVertical: 4,
      borderRadius: RADIUS.full,
    },
    categoryEmoji: {
      fontSize: 14,
    },
    categoryLabel: {
      fontSize: FONTS.sizes.xs,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 1,
    },
    progressText: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.xs,
      fontWeight: FONTS.weights.bold,
      letterSpacing: 1.5,
    },
    progressBar: {
      height: 4,
      backgroundColor: colors.surfaceLight,
      borderRadius: RADIUS.full,
      overflow: 'hidden',
    },
    progressFill: {
      height: '100%',
      borderRadius: RADIUS.full,
    },
    wyrLabel: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.md,
      fontStyle: 'italic',
      fontWeight: FONTS.weights.medium,
      textAlign: 'center',
      letterSpacing: 0.5,
    },
    options: {
      gap: SPACING.md,
    },
    orDivider: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: SPACING.sm,
    },
    dividerLine: {
      flex: 1,
      height: 1,
      backgroundColor: colors.border,
    },
    heartBadge: {
      width: 40,
      height: 40,
      borderRadius: RADIUS.full,
      borderWidth: 1.5,
      alignItems: 'center',
      justifyContent: 'center',
    },
    heartText: {
      fontSize: 18,
    },
    actions: {
      gap: SPACING.sm,
      marginTop: SPACING.sm,
    },
    confirmButton: {
      borderRadius: RADIUS.full,
      paddingVertical: SPACING.md,
      alignItems: 'center',
      ...Platform.select({
        web: {
          cursor: 'pointer' as const,
          transition: 'all 0.15s ease',
        },
      }),
    },
    confirmButtonText: {
      color: colors.textOnColor,
      fontSize: FONTS.sizes.md,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 2,
    },
    confirmButtonTextDisabled: {
      color: colors.textSecondary,
    },
    challengeButton: {
      alignItems: 'center',
      paddingVertical: SPACING.sm,
      borderWidth: 1,
      borderRadius: RADIUS.full,
      backgroundColor: colors.surface,
      ...Platform.select({ web: { cursor: 'pointer' as const } }),
    },
    shareButton: {
      alignItems: 'center',
      paddingVertical: SPACING.md,
      borderWidth: 1.5,
      borderRadius: RADIUS.full,
      backgroundColor: colors.surface,
      ...Platform.select({ web: { cursor: 'pointer' as const } }),
    },
    shareButtonText: {
      fontSize: FONTS.sizes.md,
      fontWeight: FONTS.weights.bold,
    },
    challengeText: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.medium,
    },
    skipButton: {
      alignItems: 'center',
      paddingVertical: 14,
      paddingHorizontal: SPACING.lg,
      ...Platform.select({
        web: {
          cursor: 'pointer' as const,
        },
      }),
    },
    skipText: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.md,
      fontWeight: FONTS.weights.medium,
    },
    matchCard: {
      backgroundColor: colors.surface,
      borderRadius: RADIUS.lg,
      borderWidth: 1.5,
      padding: SPACING.md,
      gap: SPACING.sm,
    },
    matchTitle: {
      color: colors.text,
      fontSize: FONTS.sizes.md,
      fontWeight: FONTS.weights.bold,
    },
    matchReveal: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: SPACING.sm,
    },
    matchSide: {
      flex: 1,
      gap: 2,
    },
    matchSideLabel: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.xs,
      fontWeight: FONTS.weights.bold,
      letterSpacing: 1,
      textTransform: 'uppercase' as const,
    },
    matchSideOption: {
      color: colors.text,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.semibold,
    },
    matchVs: {
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.bold,
      marginTop: 18,
    },
    matchVerdict: {
      fontSize: FONTS.sizes.lg,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 0.3,
    },
    matchLine: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.md,
    },
    resultBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderRadius: RADIUS.lg,
      padding: SPACING.md,
      gap: SPACING.md,
      borderWidth: 1,
    },
    resultBannerEmoji: {
      fontSize: 32,
    },
    resultBannerText: {
      flex: 1,
      gap: 2,
    },
    resultBannerTitle: {
      color: colors.text,
      fontSize: FONTS.sizes.lg,
      fontWeight: FONTS.weights.extrabold,
    },
    resultBannerSub: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.sm,
    },
    nextButton: {
      borderRadius: RADIUS.full,
      paddingVertical: SPACING.md,
      alignItems: 'center',
      ...Platform.select({
        web: {
          cursor: 'pointer' as const,
          transition: 'opacity 0.15s ease',
        },
      }),
    },
    nextButtonSecondary: {
      borderRadius: RADIUS.full,
      paddingVertical: SPACING.md,
      alignItems: 'center',
      borderWidth: 1.5,
      ...Platform.select({
        web: {
          cursor: 'pointer' as const,
          transition: 'opacity 0.15s ease',
        },
      }),
    },
    nextButtonText: {
      fontSize: FONTS.sizes.md,
      fontWeight: FONTS.weights.extrabold,
      letterSpacing: 2,
    },
    shareCtaButton: {
      alignItems: 'center',
      paddingVertical: 16,
      borderRadius: RADIUS.full,
      ...Platform.select({ web: { cursor: 'pointer' as const, transition: 'opacity 0.15s ease' } }),
    },
    shareCtaButtonText: {
      fontSize: 17,
      fontWeight: FONTS.weights.semibold,
      letterSpacing: 0.5,
    },
    disclosure: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.sm,
      textAlign: 'center',
    },
    buttonPressed: {
      opacity: 0.8,
      transform: [{ scale: 0.98 }],
    },
    hint: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.sm,
      textAlign: 'center',
      fontStyle: 'italic',
    },
    recipientIntro: {
      fontSize: FONTS.sizes.md,
      fontWeight: FONTS.weights.bold,
      textAlign: 'center',
    },
    theyPicked: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.semibold,
    },
    getAppButton: {
      alignItems: 'center',
      paddingVertical: SPACING.sm,
      ...Platform.select({ web: { cursor: 'pointer' as const } }),
    },
    getAppText: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.md,
      fontWeight: FONTS.weights.bold,
    },
    recipientActions: {
      gap: SPACING.md,
    },
    leaveActionText: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.sm,
      fontWeight: FONTS.weights.medium,
      letterSpacing: 0.3,
    },
    leaveTopButton: {
      alignSelf: 'flex-start',
      paddingVertical: SPACING.xs,
      ...Platform.select({
        web: { cursor: 'pointer' as const },
      }),
    },
    leaveBottomButton: {
      alignItems: 'center',
      paddingVertical: SPACING.sm,
      marginTop: SPACING.xs,
      ...Platform.select({
        web: { cursor: 'pointer' as const },
      }),
    },
    boringButton: {
      alignItems: 'center',
      paddingVertical: SPACING.sm,
      marginTop: SPACING.xs,
      minHeight: 44,
      justifyContent: 'center',
      ...Platform.select({
        web: { cursor: 'pointer' as const },
      }),
    },
    boringText: {
      color: colors.textSecondary,
      fontSize: FONTS.sizes.sm,
    },
    boringTextFlagged: {
      color: colors.textSecondary,
    },
  });
}
