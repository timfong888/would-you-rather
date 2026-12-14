/**
 * Shared Jest mock factories for component tests.
 *
 * Used by jest.mock() factories via require('./mockFactories') to avoid
 * duplicating identical mock blocks across component test files.
 */

export function makeExpoRouterMock() {
  return {
    useLocalSearchParams: jest.fn(),
    useRouter: jest.fn(() => ({ push: jest.fn() })),
    useFocusEffect: jest.fn(),
    useRootNavigationState: jest.fn(() => ({ key: 'root' })),
  };
}

export function makeVotesMock() {
  return {
    castVote: jest.fn(),
    fetchTally: jest.fn(),
    getLockedChoice: jest.fn(() => null),
  };
}

export function makeAnalyticsContextMock() {
  return {
    useAnalytics: jest.fn(() => ({ incomingLinkId: null, incomingGeneration: 0, visitorId: 'anon' })),
  };
}
