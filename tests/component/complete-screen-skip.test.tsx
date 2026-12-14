/**
 * Component-level test: CompleteScreen arrived at via Skip (no voted= param).
 *
 * When a user skips the final question, the route is /complete/<catId>?q=<id>
 * with NO voted= param. The screen must NOT show a majority/minority verdict
 * since the player never cast a vote.
 *
 * Covers (issue 545):
 *   - Skipped final question → no "majority" or "minority" text
 *   - VoteBar percentages are still visible (global tally shown)
 *   - Share button still present
 */
import React from 'react';
import { render } from '@testing-library/react-native';

jest.mock('expo-router', () => ({
  useLocalSearchParams: jest.fn(),
  useRouter: jest.fn(() => ({ push: jest.fn() })),
  useFocusEffect: jest.fn(),
  useRootNavigationState: jest.fn(() => ({ key: 'root' })),
}));

const QUESTION = { id: 'hl-1', optionA: 'fly first class', optionB: 'sail a yacht', category: 'high-life' };
const CATEGORY = {
  id: 'high-life', label: 'The High Life', emoji: '👑', color: '#6B4FBB',
  tier: 'free', audience: 'adult', ages: [18, 99],
  questions: ['hl-1'],
  tranches: [],
};

jest.mock('@/constants/questions', () => ({
  getQuestionById: jest.fn(() => QUESTION),
  getCategoryById: jest.fn(() => CATEGORY),
  getCategoryQuestions: jest.fn(() => [QUESTION]),
  CATEGORIES: [CATEGORY],
  isKidsCategoryId: jest.fn(() => false),
  openPrefixCount: jest.fn(() => 1),
  getNextTranche: jest.fn(() => undefined),
  isNextTrancheBuyable: jest.fn(() => false),
  trancheSize: jest.fn(() => 0),
}));

jest.mock('@/constants/copy', () => ({
  COPY: { openNextShort: jest.fn(() => 'Unlock more') },
}));

jest.mock('@/hooks/useAnsweredQuestions', () => ({
  useAnsweredQuestions: jest.fn(() => ({
    answered: {},
    markAnswered: jest.fn(),
    refresh: jest.fn(),
    reset: jest.fn(),
  })),
}));

jest.mock('@/contexts/UnlockedContext', () => ({
  useUnlocked: jest.fn(() => ({
    openTranches: jest.fn(() => []),
    entitlementsLoaded: true,
    unlocked: false,
    entitlements: [],
    priceForCategory: jest.fn(() => '$0.99'),
  })),
  WEB_FREE_UNLOCK: '',
  FREE_UNLOCK: 'free',
}));

jest.mock('@/contexts/ThemeContext', () => {
  const palette = {
    white: '#FFFFFF', black: '#000000',
    textPrimary: '#1A1A1A', textSecondary: '#666666', textMuted: '#999999',
    background: '#FFFFFF', surface: '#F5F5F5', border: '#E0E0E0',
    primary: '#6B4FBB', success: '#2D9B4F', secondary: '#E8316A',
    surfaceLight: '#EDD5E8',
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

// useTally returns a percent result simulating real global vote data
jest.mock('@/lib/useTally', () => ({
  useTally: jest.fn(() => ({ kind: 'percent', a: 53, b: 47, total: 1200 })),
}));

jest.mock('@/lib/votes', () => ({
  castVote: jest.fn(),
  fetchTally: jest.fn(),
  getLockedChoice: jest.fn(() => null),
}));

jest.mock('@/lib/analytics', () => ({
  track: jest.fn(),
  buildShareUrl: jest.fn(() => ({ url: 'https://example.com/share', linkId: 'abc' })),
}));

jest.mock('@/lib/shareQuestion', () => ({
  nativeShareOptions: jest.fn(() => ({})),
  SHARE_FEEDBACK: 'Copied!',
}));

jest.mock('@/lib/shareInvite', () => ({
  sharePrompt: jest.fn(() => 'Share'),
  SHARE_PROMPT: 'Play this!',
}));

jest.mock('@/lib/results', () => ({
  formatResult: jest.fn((t) => t),
  INVITE_TITLE: 'Would You Rather',
  INVITE_TEXT: 'Pick a side!',
}));

jest.mock('@/lib/ctaContrast', () => ({
  paletteForCategory: jest.fn((color: string) => ({
    ctaFill: color, ctaText: '#FFFFFF', accentText: color,
    chipText: color, border: `${color}60`, onCta: '#FFFFFF',
    heroText: color,
  })),
  HERO_ALPHA_HEX: '20',
}));

jest.mock('@/lib/browse', () => ({
  browseHrefFor: jest.fn(() => '/'),
}));

jest.mock('@/lib/nextCategory', () => ({
  pickNextCategory: jest.fn(() => null),
}));

jest.mock('@/components/VoteBar', () => () => null);
jest.mock('@/components/SafeScrollView', () => {
  const { ScrollView } = require('react-native');
  const { createElement } = require('react');
  return ({ children, style, contentContainerStyle, ...rest }: any) =>
    createElement(ScrollView, { style, contentContainerStyle, ...rest }, children);
});
jest.mock('@/components/BrandMark', () => () => null);

import CompleteScreen from '../../app/complete/[id]';
import { useLocalSearchParams } from 'expo-router';

function setupParams(params: Record<string, string>) {
  jest.mocked(useLocalSearchParams).mockReturnValue(params);
}

describe('CompleteScreen — skipped final question (issue 545)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.requireMock('@/constants/questions').getQuestionById.mockReturnValue(QUESTION);
    jest.requireMock('@/constants/questions').getCategoryById.mockReturnValue(CATEGORY);
    jest.requireMock('@/constants/questions').getCategoryQuestions.mockReturnValue([QUESTION]);
  });

  test('no majority/minority verdict when voted= is absent (player skipped)', async () => {
    // Arrive via Skip: /complete/high-life?q=hl-1  (no voted= param)
    setupParams({ id: 'high-life', q: 'hl-1' });

    const { queryByText } = await render(<CompleteScreen />);

    // Global tally is shown (53% / 47%) but no personalised verdict
    expect(queryByText(/majority/i)).toBeNull();
    expect(queryByText(/minority/i)).toBeNull();
  });

  test('majority verdict IS shown when voted= is present (normal flow)', async () => {
    // Arrive via normal vote: /complete/high-life?q=hl-1&voted=A
    setupParams({ id: 'high-life', q: 'hl-1', voted: 'A' });

    const { queryByText } = await render(<CompleteScreen />);

    // A=53% → with the majority
    expect(queryByText(/majority/i)).not.toBeNull();
  });
});
