'use strict';
// Minimal native module stubs for react-native 0.81 in test environment.
// This fills in what @react-native/jest-preset@0.89's setup.js would have
// provided, without requiring files that don't exist in RN 0.81.5.

global.__DEV__ = true;

// jest-expo's setup.js requires react-native/Libraries/BatchedBridge/NativeModules
// which needs __fbBatchedBridgeConfig. Stub it out so the import succeeds.
global.__fbBatchedBridgeConfig = {
  remoteModuleConfig: [],
  localModulesConfig: [],
};

// Stub TurboModuleRegistry so RN features that require native modules return null
if (!global.__turboModuleProxy) {
  global.__turboModuleProxy = new Proxy({}, { get: () => null });
}
