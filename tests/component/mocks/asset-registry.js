// Stub for react-native/asset-registry path that doesn't exist in react-native 0.81
module.exports = {
  registerAsset: jest.fn(() => 1),
  getAssetByID: jest.fn(() => null),
};
