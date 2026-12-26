module.exports = (async () => {
  const { getDefaultConfig, mergeConfig } = await import('@react-native/metro-config');
  return mergeConfig(getDefaultConfig(__dirname), { maxWorkers: 2 });
})();
