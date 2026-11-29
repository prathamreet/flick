const fs = require('node:fs');
const path = require('node:path');
const {
  AndroidConfig,
  withAndroidColors,
  withDangerousMod,
} = require('expo/config-plugins');

/**
 * Replaces the bare template wireframe splashscreen PNGs with a centered Flick
 * mark on the darkroom background (#141413) without needing expo-splash-screen.
 */
module.exports = function withBrandSplash(config) {
  config = withAndroidColors(config, (mod) => {
    mod.modResults = AndroidConfig.Colors.assignColorValue(mod.modResults, {
      name: 'splashscreen_background',
      value: '#141413',
    });
    return mod;
  });

  return withDangerousMod(config, [
    'android',
    (mod) => {
      const resDir = path.join(mod.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res');
      const densities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
      for (const density of densities) {
        const legacyPng = path.join(resDir, `drawable-${density}`, 'splashscreen_logo.png');
        if (fs.existsSync(legacyPng)) {
          fs.rmSync(legacyPng, { force: true });
        }
      }

      const xxxhdpiDir = path.join(resDir, 'drawable-xxxhdpi');
      fs.mkdirSync(xxxhdpiDir, { recursive: true });
      fs.copyFileSync(
        path.join(mod.modRequest.projectRoot, 'assets', 'splash-icon.png'),
        path.join(xxxhdpiDir, 'flick_splash_mark.png'),
      );

      const drawableDir = path.join(resDir, 'drawable');
      fs.mkdirSync(drawableDir, { recursive: true });
      fs.writeFileSync(
        path.join(drawableDir, 'splashscreen_logo.xml'),
        `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
  <item android:drawable="@color/splashscreen_background" />
  <item>
    <bitmap
      android:gravity="center"
      android:src="@drawable/flick_splash_mark" />
  </item>
</layer-list>
`,
        'utf8',
      );

      return mod;
    },
  ]);
};
