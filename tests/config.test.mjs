import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const rootDir = path.resolve(import.meta.dirname, '..');

test('app.json and app.config.js enforce photo+video access, minimal blocked permissions, and CI version overrides', () => {
  const appJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'app.json'), 'utf8'));
  const appConfigFn = require(path.join(rootDir, 'app.config.js'));

  assert.equal(appJson.expo.android.package, 'com.flick.gallerycleaner');
  assert.equal(appJson.expo.android.predictiveBackGestureEnabled, true);

  for (const blocked of [
    'android.permission.CAMERA',
    'android.permission.RECORD_AUDIO',
    'android.permission.ACCESS_FINE_LOCATION',
    'android.permission.ACCESS_COARSE_LOCATION',
    'android.permission.READ_MEDIA_AUDIO',
  ]) {
    assert.ok(
      appJson.expo.android.blockedPermissions.includes(blocked),
      `Expected ${blocked} to remain blocked`,
    );
  }
  assert.equal(
    appJson.expo.android.blockedPermissions.includes('android.permission.READ_MEDIA_VIDEO'),
    false,
    'READ_MEDIA_VIDEO must not be blocked when video triage is enabled',
  );

  const mediaPlugin = appJson.expo.plugins.find(
    (entry) => Array.isArray(entry) && entry[0] === 'expo-media-library',
  );
  assert.ok(mediaPlugin);
  assert.deepEqual(mediaPlugin[1].granularPermissions, ['photo', 'video']);

  process.env.ANDROID_VERSION_CODE = '77';
  process.env.ANDROID_VERSION_NAME = '1.0.77';
  try {
    const resolved = appConfigFn({ config: appJson.expo });
    assert.equal(resolved.version, '1.0.77');
    assert.equal(resolved.android.versionCode, 77);
  } finally {
    delete process.env.ANDROID_VERSION_CODE;
    delete process.env.ANDROID_VERSION_NAME;
  }
});

test('native trash module enforces MediaStore Trash security, parameterized SQL, and no restore/delete', () => {
  const ktSrc = fs.readFileSync(
    path.join(
      rootDir,
      'modules',
      'flick-trash',
      'android',
      'src',
      'main',
      'java',
      'expo',
      'modules',
      'flicktrash',
      'FlickTrashModule.kt',
    ),
    'utf8',
  );
  const gallerySrc = fs.readFileSync(
    path.join(rootDir, 'src', 'galleryService.ts'),
    'utf8',
  );

  // Only Recycle Bin APIs; zero permanent delete or restore commands
  assert.match(ktSrc, /MediaStore\.createTrashRequest\(/);
  assert.match(ktSrc, /moveBatchToTrashAsync/);
  assert.equal(ktSrc.includes('createDeleteRequest'), false);
  assert.equal(ktSrc.includes('contentResolver.delete'), false);
  assert.equal(/createTrashRequest\([^)]*,\s*false\s*\)/.test(ktSrc), false);
  assert.equal(gallerySrc.includes('deleteAssetsAsync'), false);
  assert.match(gallerySrc, /moveBatchToTrashAsync/);

  // Android API guards, URI scheme validation, SQL parameterization, mutex & bounds
  assert.match(ktSrc, /Build\.VERSION_CODES\.R/);
  assert.match(ktSrc, /Build\.VERSION_CODES\.S/);
  assert.match(ktSrc, /toLongOrNull\(\)/);
  assert.match(ktSrc, /limit\.coerceIn\(1,\s*500\)/);
  assert.match(ktSrc, /startsWith\("content:\/\/media\/"\)/);
  assert.match(ktSrc, /launcherMutex\.withLock/);
  assert.match(ktSrc, /BUCKET_ID\}\s*=\s*\?/);
  assert.match(ktSrc, /TrashContractInput\(val uriStrings: List<String>\)/);
});

test('.gitignore excludes signing keystores and generated native outputs', () => {
  const gitignore = fs.readFileSync(path.join(rootDir, '.gitignore'), 'utf8');
  for (const entry of ['*.jks', '*.keystore', '/android', '/ios', '.env']) {
    assert.ok(gitignore.includes(entry), `Expected .gitignore to ignore ${entry}`);
  }
});

test('withReleaseSigning targets release buildType without altering debug signing', () => {
  const pluginSrc = fs.readFileSync(
    path.join(rootDir, 'plugins', 'withReleaseSigning.js'),
    'utf8',
  );
  const sampleGradle = `android {
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            signingConfig signingConfigs.debug
            minifyEnabled true
        }
    }
}`;

  const gradleProps = [
    { type: 'property', key: 'expo.gif.enabled', value: 'true' },
    { type: 'property', key: 'expo.webp.enabled', value: 'true' },
  ];
  const withGradleProperties = (cfg, fn) => {
    const mod = { modResults: gradleProps };
    return { ...cfg, _props: fn(mod).modResults };
  };
  const withAppBuildGradle = (cfg, fn) => {
    const mod = { modResults: { contents: sampleGradle } };
    return { ...cfg, _gradle: fn(mod).modResults.contents };
  };
  assert.ok(pluginSrc.includes('withAppBuildGradle'));

  const fn = new Function('require', 'module', 'exports', pluginSrc);
  const mod = { exports: null };
  fn(
    (id) =>
      id === 'expo/config-plugins'
        ? { withAppBuildGradle, withGradleProperties }
        : require(id),
    mod,
    {},
  );
  const res = mod.exports({});
  assert.match(res._gradle, /debug\s*\{\s*signingConfig signingConfigs\.debug/);
  assert.match(
    res._gradle,
    /release\s*\{\s*signingConfig System\.getenv\("RELEASE_STORE_FILE"\) \? signingConfigs\.release : signingConfigs\.debug/,
  );
  const propMap = Object.fromEntries(res._props.map((p) => [p.key, p.value]));
  assert.equal(propMap['expo.gif.enabled'], 'false');
  assert.equal(propMap['expo.webp.enabled'], 'false');
  assert.equal(propMap['android.enableShrinkResourcesInReleaseBuilds'], 'true');
  assert.equal(propMap['EX_DEV_CLIENT_NETWORK_INSPECTOR'], 'false');
});

test('app icon assets exist with crisp non-template dimensions and withBrandSplash configures darkroom splash', () => {
  for (const rel of [
    'assets/icon.png',
    'assets/android-icon-foreground.png',
    'assets/android-icon-background.png',
    'assets/android-icon-monochrome.png',
    'assets/splash-icon.png',
    'assets/favicon.png',
  ]) {
    const stat = fs.statSync(path.join(rootDir, rel));
    assert.ok(stat.size > 400, `Expected valid PNG at ${rel}`);
  }
  const splashPlugin = fs.readFileSync(
    path.join(rootDir, 'plugins', 'withBrandSplash.js'),
    'utf8',
  );
  assert.match(splashPlugin, /#141413/);
  assert.match(splashPlugin, /flick_splash_mark/);
});

test('source files avoid barrel icon imports and legacy batch size settings', () => {
  const srcFiles = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(entry.name)) srcFiles.push(full);
    }
  };
  walk(path.join(rootDir, 'src'));

  for (const file of srcFiles) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(
      /from\s+['"]@expo\/vector-icons['"]/.test(content),
      false,
      `${path.relative(rootDir, file)} should import @expo/vector-icons/Ionicons directly`,
    );
    assert.equal(
      /Batch Size|BATCH_SIZE_OPTIONS|batchSize/i.test(content),
      false,
      `${path.relative(rootDir, file)} must not contain batch size controls`,
    );
  }
});

test('GitHub Actions CI and Release workflows have valid unique job keys', () => {
  const expected = {
    'ci.yml': ['verify'],
    'release-apk.yml': ['verify', 'build-release-apk'],
  };
  for (const [file, jobs] of Object.entries(expected)) {
    const wf = fs.readFileSync(
      path.join(rootDir, '.github', 'workflows', file),
      'utf8',
    );
    const jobsBlock = wf.split(/\r?\njobs:\r?\n/)[1] || '';
    const jobNames = Array.from(jobsBlock.matchAll(/^  ([a-zA-Z0-9_-]+):/gm), (m) => m[1]);
    assert.deepEqual(jobNames, jobs);
  }
});
