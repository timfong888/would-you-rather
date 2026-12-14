/**
 * Component-level test: mount GameScreen and press its Skip control.
 *
 * Purpose: prove the Skip Pressable is wired to handleSkip.
 * Removing `onPress={handleSkip}` from the Pressable, or making handleSkip
 * call a vote path before routing, would cause these tests to fail.
 *
 * Covers (issue 545):
 *   - isLastInCategory: pressing Skip → router.push('/complete/<catId>?q=<id>')
 *   - nextLocked: pressing Skip → router.push('/unlock/<catId>')
 *   - Skip never calls castVote / confirmChoice / markAnswered
 */
import React from 'react';
import { render, fireEvent, act } from '@testing-library/react-native';

// ---- mock router BEFORE importing GameScreen --------------------------------
// jest.mock is hoisted: factories must be self-contained (no outer variables).

jest.mock('expo-router', () => ({
  useLocalSearchParams: jest.fn(),
  useRouter: jest.fn(() => ({ push: jest.fn() })),
  useFocusEffect: jest.fn(),
  useRootNavigationState: jest.fn(() => ({ key: 'root' })),
}));

// ---- mock data layer --------------------------------------------------------

const QUESTION = { id: 'hl-1', optionA: 'fly first class', optionB: 'sail a yacht', category: 'high-life' };
const CATEGORY = { id: 'high-life', label: 'The High Life', emoji: '👑', color: '#6B4FBB', tier: 'free', audience: 'adult', ages: [18, 99], questions: [], tranches: [] };

jest.mock('@/constants/questions', () => ({
  getQuestionById: jest.fn(() => QUESTION),
  getCategoryById: jest.fn(() => CATEGORY),
  getCategoryQuestions: jest.fn(() => [QUESTION]),
  isKidsCategoryId: jest.fn(() => false),
  isQuestionLocked: jest.fn(() => false),
  endsOpenSet: jest.fn(() => false),
  openTranches: jest.fn(() => []),
  // getNextTranche returning undefined → sellable=true (catNextTrancheEarly===undefined)
  getNextTranche: jest.fn(() => undefined),
  isNextTrancheBuyable: jest.fn(() => true),
  FREE_QUESTION_COUNT: 5,
  RETIRED_KIDS_CATEGORY_IDS: [],
}));

jest.mock('@/constants/config', () => ({
  SITE_URL: 'https://wouldyourather.example.com',
}));

// ---- mock contexts and hooks ------------------------------------------------

jest.mock('@/hooks/useAnsweredQuestions', () => {
  // A single stable spy instance so assertions can reference the same object the
  // component receives, rather than a fresh spy created by each mock invocation.
  const markAnswered = jest.fn();
  const useAnsweredQuestions = jest.fn(() => ({
    answered: {},
    markAnswered,
    refresh: jest.fn(),
    reset: jest.fn(),
  }));
  return { useAnsweredQuestions, __markAnswered: markAnswered };
});

jest.mock('@/contexts/UnlockedContext', () => ({
  useUnlocked: jest.fn(() => ({
    openTranches: jest.fn(() => []),
    entitlementsLoaded: true,
    unlocked: false,
    entitlements: [],
  })),
  WEB_FREE_UNLOCK: 'free',
  FREE_UNLOCK: 'free',
}));

jest.mock('@/contexts/ThemeContext', () => {
  const palette = {
    white: '#FFFFFF',
    black: '#000000',
    textPrimary: '#1A1A1A',
    textSecondary: '#666666',
    textMuted: '#999999',
    background: '#FFFFFF',
    surface: '#F5F5F5',
    border: '#E0E0E0',
    primary: '#6B4FBB',
  };
  return {
    useTheme: jest.fn(() => ({ isDark: false, colors: palette })),
    useThemedStyles: jest.fn((makeStyles: (c: typeof palette) => unknown) => ({
      styles: makeStyles(palette),
      colors: palette,
    })),
  };
});

jest.mock('@/contexts/AnalyticsContext', () => ({
  useAnalytics: jest.fn(() => ({ incomingLinkId: null, incomingGeneration: 0, visitorId: 'anon' })),
}));

// ---- mock vote / async network functions ------------------------------------

jest.mock('@/lib/votes', () => ({
  castVote: jest.fn(),
  fetchTally: jest.fn(),
  getLockedChoice: jest.fn(() => null),
}));

jest.mock('@/lib/votes-core', () => ({
  reconcileChoice: jest.fn((a: unknown) => a),
}));

// ---- mock access / route libs -----------------------------------------------

jest.mock('@/lib/access', () => ({
  questionGate: jest.fn(() => 'play'),
}));

jest.mock('@/lib/browse', () => ({
  browseHrefFor: jest.fn((catId: string | null | undefined) =>
    catId === 'kids' || catId === 'teen' ? '/kids' : '/',
  ),
}));

// ---- mock non-interactive UI sub-components ---------------------------------

jest.mock('@/components/PageHead', () => () => null);
jest.mock('@/components/JsonLd', () => () => null);
jest.mock('@/components/OptionButton', () => () => null);

// ---- mock pure libs that don't need real impl here --------------------------

jest.mock('@/lib/seo', () => ({ questionPageJsonLd: jest.fn(() => ({})) }));
jest.mock('@/lib/seoBatch', () => ({ isSeoBatchId: jest.fn(() => false) }));
jest.mock('@/lib/questionPage', () => ({ truncateAtWord: jest.fn((s: string) => s) }));
jest.mock('@/lib/navigateWhenReady', () => ({ replaceWhenReady: jest.fn() }));
jest.mock('@/lib/analytics', () => ({
  track: jest.fn(),
  buildShareUrl: jest.fn(() => 'https://example.com/share'),
  trackVoteForActivation: jest.fn(),
}));
jest.mock('@/lib/shareQuestion', () => ({
  shareLink: jest.fn(),
  shareEvents: jest.fn(),
  SHARE_FEEDBACK: 'Copied!',
}));
jest.mock('@/lib/shareInvite', () => ({ sharePrompt: jest.fn(() => 'Share') }));
jest.mock('@/lib/matchShare', () => ({
  decodeFriend: jest.fn(() => null),
  matchOutcome: jest.fn(() => null),
  pickLine: jest.fn(() => null),
  headingFor: jest.fn(() => ''),
  verdictFor: jest.fn(() => ''),
  shareText: jest.fn(() => ''),
  uiText: jest.fn(() => ''),
  matchEvent: jest.fn(() => ''),
}));
jest.mock('@/lib/appStore', () => ({
  APP_STORE_LIVE: false,
  appStoreUrl: jest.fn(() => 'https://apps.apple.com/app'),
  shareCampaign: jest.fn(() => 'test'),
  isIphoneBrowser: jest.fn(() => false),
}));
jest.mock('@/lib/recipient', () => ({
  recipientEvents: jest.fn(() => null),
  recipientIntro: jest.fn(() => ''),
  theyPickedLine: jest.fn(() => ''),
}));
jest.mock('@/lib/results', () => ({
  formatResult: jest.fn(() => ({ kind: 'invite' })),
  INVITE_TITLE: 'Would You Rather',
  INVITE_TEXT: 'Pick a side!',
}));
jest.mock('@/lib/ctaContrast', () => ({
  paletteForCategory: jest.fn((color: string) => ({
    ctaFill: color,
    ctaText: '#FFFFFF',
    accentText: color,
    chipText: color,
    border: `${color}60`,
    onCta: '#FFFFFF',
  })),
  CHIP_ALPHA_HEX: '20',
}));

// ---- import component (after all mocks) -------------------------------------

import GameScreen from '../../app/game/[id]';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { castVote, getLockedChoice } from '@/lib/votes';
import { useAnsweredQuestions } from '@/hooks/useAnsweredQuestions';

// ---- test helpers -----------------------------------------------------------

function setupRouter() {
  const push = jest.fn();
  jest.mocked(useRouter).mockReturnValue({ push } as unknown as ReturnType<typeof useRouter>);
  return push;
}

function setupParams(params: Record<string, string>) {
  jest.mocked(useLocalSearchParams).mockReturnValue(params);
}

// ---- tests ------------------------------------------------------------------

describe('GameScreen Skip control — component mount (issue 545)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    const { getCategoryQuestions, isQuestionLocked, getQuestionById, getCategoryById } = jest.requireMock('@/constants/questions');
    getQuestionById.mockReturnValue(QUESTION);
    getCategoryById.mockReturnValue(CATEGORY);
    getCategoryQuestions.mockReturnValue([QUESTION]);
    isQuestionLocked.mockReturnValue(false);
    jest.mocked(getLockedChoice).mockReturnValue(null);
    jest.requireMock('@/lib/access').questionGate.mockReturnValue('play');
  });

  test('isLastInCategory: pressing Skip pushes /complete/<catId>?q=<id>, never a vote URL', async () => {
    // Single question in category → currentIdx=0, totalInCategory=1 → isLastInCategory=true
    const mockPush = setupRouter();
    setupParams({ id: 'hl-1', cat: 'high-life', idx: '0' });

    const { getByLabelText } = await render(<GameScreen />);

    const skipBtn = getByLabelText('Skip this question');
    fireEvent.press(skipBtn);

    expect(mockPush).toHaveBeenCalledTimes(1);
    const pushed = String(mockPush.mock.calls[0][0]);
    expect(pushed).toMatch(/^\/complete\/high-life/);
    expect(pushed).toContain('q=hl-1');
    // Skip must never carry voted= (a vote path)
    expect(pushed).not.toContain('voted=');
    // Vote functions must not have been called by the Skip handler
    expect(castVote).not.toHaveBeenCalled();
    // Use the stable spy exposed by the mock factory (not a new invocation which returns a fresh spy)
    expect(jest.requireMock('@/hooks/useAnsweredQuestions').__markAnswered).not.toHaveBeenCalled();
  });

  test('nextLocked: pressing Skip pushes /unlock/<catId> (locked-next skip)', async () => {
    const q1 = { id: 'hl-1', optionA: 'A', optionB: 'B', category: 'high-life' };
    const q2 = { id: 'hl-2', optionA: 'C', optionB: 'D', category: 'high-life' };
    const { getCategoryQuestions, isQuestionLocked, getQuestionById } = jest.requireMock('@/constants/questions');
    getQuestionById.mockReturnValue(q1);
    getCategoryQuestions.mockReturnValue([q1, q2]);
    // isQuestionLocked(category, idx, openTranches) — returns true for idx=1 (next question)
    isQuestionLocked.mockImplementation((_cat: unknown, idx: number) => idx === 1);

    const mockPush = setupRouter();
    setupParams({ id: 'hl-1', cat: 'high-life', idx: '0' });

    const { getByLabelText } = await render(<GameScreen />);

    const skipBtn = getByLabelText('Skip this question');
    fireEvent.press(skipBtn);

    expect(mockPush).toHaveBeenCalledTimes(1);
    const pushed = String(mockPush.mock.calls[0][0]);
    expect(pushed).toBe('/unlock/high-life');
    expect(castVote).not.toHaveBeenCalled();
  });

  test('endsFreeSet + nextLocked: pressing Skip pushes /complete (not /unlock)', async () => {
    // This is the last-open → first-locked transition: endsFreeSet=true AND nextLocked=true.
    // navigateForSkip must prioritize endsFreeSet → /complete over nextLocked → /unlock.
    // Previously, the early `if (nextLocked)` return in handleSkip sent this to /unlock instead.
    const q1 = { id: 'hl-1', optionA: 'A', optionB: 'B', category: 'high-life' };
    const q2 = { id: 'hl-2', optionA: 'C', optionB: 'D', category: 'high-life' };
    const { getCategoryQuestions, isQuestionLocked, getQuestionById, endsOpenSet } = jest.requireMock('@/constants/questions');
    getQuestionById.mockReturnValue(q1);
    getCategoryQuestions.mockReturnValue([q1, q2]);
    // next question is locked
    isQuestionLocked.mockImplementation((_cat: unknown, idx: number) => idx === 1);
    // answering q1 ends the free set
    endsOpenSet.mockReturnValue(true);

    const mockPush = setupRouter();
    setupParams({ id: 'hl-1', cat: 'high-life', idx: '0' });

    const { getByLabelText } = await render(<GameScreen />);

    const skipBtn = getByLabelText('Skip this question');
    fireEvent.press(skipBtn);

    expect(mockPush).toHaveBeenCalledTimes(1);
    const pushed = String(mockPush.mock.calls[0][0]);
    expect(pushed).toMatch(/^\/complete\/high-life/);
    expect(pushed).toContain('q=hl-1');
    expect(castVote).not.toHaveBeenCalled();
  });
});
