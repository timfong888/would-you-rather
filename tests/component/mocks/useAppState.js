// Stub for react-native 0.81 which does not ship Libraries/AppState/useAppState
// (the hook was added in a later minor). @react-native/jest-preset@0.89 tries to
// mock it; this file satisfies the resolver so the preset can load.
module.exports = jest.fn(() => 'active');
