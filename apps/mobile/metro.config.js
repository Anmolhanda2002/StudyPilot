// Expo SDK 52+ configures Metro for npm workspaces automatically (watch folders and
// node_modules lookup at the repo root), so the default config resolves @asp/shared.
const { getDefaultConfig } = require('expo/metro-config');

module.exports = getDefaultConfig(__dirname);
