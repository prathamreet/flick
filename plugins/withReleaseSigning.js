const fs = require('node:fs');
const path = require('node:path');
const {
  withAppBuildGradle,
  withDangerousMod,
  withGradleProperties,
} = require('expo/config-plugins');

/**
 * Configures Android release signing from CI environment variables, strips
 * SYSTEM_ALERT_WINDOW from release manifests, and trims unused Fresco
 * GIF/WebP decoders so release APKs stay minimal and updatable.
 */
module.exports = function withReleaseSigning(config) {
  config = withGradleProperties(config, (mod) => {
    const overrides = {
      'expo.gif.enabled': 'false',
      'expo.webp.enabled': 'false',
      'android.enableShrinkResourcesInReleaseBuilds': 'true',
      'EX_DEV_CLIENT_NETWORK_INSPECTOR': 'false',
    };
    const items = mod.modResults.filter(
      (item) => !(item.type === 'property' && item.key in overrides),
    );
    for (const [key, value] of Object.entries(overrides)) {
      items.push({ type: 'property', key, value });
    }
    mod.modResults = items;
    return mod;
  });

  config = withDangerousMod(config, [
    'android',
    async (mod) => {
      const releaseDir = path.join(
        mod.modRequest.platformProjectRoot,
        'app',
        'src',
        'release',
      );
      fs.mkdirSync(releaseDir, { recursive: true });
      fs.writeFileSync(
        path.join(releaseDir, 'AndroidManifest.xml'),
        `<manifest xmlns:android="http://schemas.android.com/apk/res/android" xmlns:tools="http://schemas.android.com/tools">\n  <uses-permission android:name="android.permission.SYSTEM_ALERT_WINDOW" tools:node="remove"/>\n</manifest>\n`,
      );
      return mod;
    },
  ]);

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
