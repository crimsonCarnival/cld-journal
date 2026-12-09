// Expo SDK 52+ configures Metro for monorepos automatically (watchFolders,
// nodeModulesPaths), so only NativeWind needs adding here.
const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

module.exports = withNativeWind(config, { input: './src/global.css' });
