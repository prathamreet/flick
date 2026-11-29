const { withAppBuildGradle } = require('expo/config-plugins');

/**
 * Configures Android release signing from CI environment variables so every
 * APK built from main shares the same signing certificate and updates cleanly.
 */
module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    let contents = mod.modResults.contents;

    const releaseSigningBlock = `
        release {
            if (System.getenv("RELEASE_STORE_FILE")) {
                storeFile file(System.getenv("RELEASE_STORE_FILE"))
                storePassword System.getenv("RELEASE_STORE_PASSWORD")
                keyAlias System.getenv("RELEASE_KEY_ALIAS")
                keyPassword System.getenv("RELEASE_KEY_PASSWORD")
            }
        }`;

    if (!contents.includes('System.getenv("RELEASE_STORE_FILE")')) {
      contents = contents.replace(
        /(signingConfigs\s*\{[\s\S]*?debug\s*\{[\s\S]*?\})/,
        `$1${releaseSigningBlock}`,
      );

      contents = contents.replace(
        /(buildTypes\s*\{[\s\S]*?\n\s{8}release\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/,
        `$1signingConfig System.getenv("RELEASE_STORE_FILE") ? signingConfigs.release : signingConfigs.debug`,
      );
    }

    mod.modResults.contents = contents;
    return mod;
  });
};
