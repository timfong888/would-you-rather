/** @type {import('jest').Config} */
module.exports = {
  // jest-expo 54 uses react-native/jest/setup.js which exists in RN 0.81.5
  preset: 'jest-expo',
  testMatch: ['<rootDir>/tests/component/**/*.test.tsx'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/$1',
  },
  transformIgnorePatterns: [
    '/node_modules/(?!(.pnpm|react-native|@react-native|@react-native-community|expo|@expo|@expo-google-fonts|react-navigation|@react-navigation|@sentry/react-native|native-base|standard-navigation|posthog-react-native|@revenuecat))',
    '/node_modules/react-native-reanimated/plugin/',
    '/node_modules/@react-native/babel-preset/',
  ],
};
