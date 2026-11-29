module.exports = ({ config }) => {
  const versionCodeEnv = process.env.ANDROID_VERSION_CODE;
  const versionNameEnv = process.env.ANDROID_VERSION_NAME;

  const parsedVersionCode = versionCodeEnv ? Number.parseInt(versionCodeEnv, 10) : NaN;

  return {
    ...config,
    version: versionNameEnv || config.version,
    android: {
      ...config.android,
      versionCode: Number.isFinite(parsedVersionCode)
        ? parsedVersionCode
        : config.android?.versionCode ?? 1,
    },
  };
};
