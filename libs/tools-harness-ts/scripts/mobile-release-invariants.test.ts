import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { readYamlFixture, valueAt } from './yaml-fixture';

const ROOT = join(import.meta.dirname, '../../..');
const CLIENT = join(ROOT, 'apps/product-client-ts');

function readText(relativePath: string): string {
  return readFileSync(join(ROOT, relativePath), 'utf8');
}

test('iOS bundle includes PrivacyInfo.xcprivacy and export compliance exemption', () => {
  const privacyPath = join(CLIENT, 'ios/App/App/PrivacyInfo.xcprivacy');
  expect(existsSync(privacyPath)).toBe(true);
  const privacy = readFileSync(privacyPath, 'utf8');
  expect(privacy).toContain('<key>NSPrivacyTracking</key>');
  expect(privacy).toContain('<false/>');
  expect(privacy).toContain('<key>NSPrivacyCollectedDataTypes</key>');

  const pbxproj = readText(
    'apps/product-client-ts/ios/App/App.xcodeproj/project.pbxproj'
  );
  expect(pbxproj).toContain('PrivacyInfo.xcprivacy in Resources');
  expect(pbxproj).toContain('store-billing-plugin.swift in Sources');
  expect(pbxproj).toContain('native-sqlite-plugin.swift in Sources');

  const infoPlist = readText('apps/product-client-ts/ios/App/App/Info.plist');
  expect(infoPlist).toContain('<key>ITSAppUsesNonExemptEncryption</key>');
  expect(infoPlist).toContain('<false/>');
});

test('Android manifest and Capacitor config enforce secure local-only WebView', () => {
  const manifest = readText(
    'apps/product-client-ts/android/app/src/main/AndroidManifest.xml'
  );
  expect(manifest).toContain('android:allowBackup="false"');
  expect(manifest).toContain('android:usesCleartextTraffic="false"');
  expect(manifest).toContain('android:enableOnBackInvokedCallback="true"');

  const capConfig = readText('apps/product-client-ts/capacitor.config.ts');
  expect(capConfig).toContain("webDir: 'dist-mobile'");
  expect(capConfig).toContain("androidScheme: 'https'");
  expect(capConfig).toContain('allowMixedContent: false');
  expect(capConfig).toContain('webContentsDebuggingEnabled: false');
  expect(capConfig).not.toMatch(/\burl\s*:/);

  const mobileHtml = readText('apps/product-client-ts/scripts/mobile-html.mts');
  expect(mobileHtml).toContain("default-src 'self'");
  expect(mobileHtml).toContain("object-src 'none'");
  expect(mobileHtml).toContain("base-uri 'none'");
  expect(mobileHtml).toContain("form-action 'none'");
});

test('first-party native billing and iOS SQLite plugins are wired without private WebKit scraping', () => {
  const capView = readText(
    'apps/product-client-ts/ios/App/App/CapacitorView.swift'
  );
  expect(capView).toContain('registerPluginInstance(StoreBillingPlugin())');
  expect(capView).toContain('registerPluginInstance(NativeSqlitePlugin())');
  expect(capView).not.toContain('UserDefaults');
  expect(capView).not.toContain('localstorage.sqlite3');

  const mainActivity = readText(
    'apps/product-client-ts/android/app/src/main/java/app/product/mobile/MainActivity.java'
  );
  expect(mainActivity).toContain('registerPlugin(StoreBillingPlugin.class)');
  expect(mainActivity).toContain('registerPlugin(SystemChromePlugin.class)');

  const gradle = readText('apps/product-client-ts/android/app/build.gradle');
  expect(gradle).toContain('com.android.billingclient:billing:');
});

test('mobile workflow gates store credentials away from pull requests', () => {
  const workflow = readText('.github/workflows/mobile.yml');
  expect(workflow).toContain("github.event_name != 'pull_request'");
  expect(workflow).toContain('environment: mobile-internal');
  expect(workflow).not.toMatch(/pull_request_target/);

  const testflight = readText('.github/actions/mobile-release/testflight.sh');
  const schemeMatch = /-scheme\s+(\S+)/.exec(testflight);
  expect(schemeMatch?.[1]).toBe('mobile');
  expect(
    existsSync(
      join(
        CLIENT,
        `ios/App/App.xcodeproj/xcshareddata/xcschemes/${schemeMatch?.[1]}.xcscheme`
      )
    )
  ).toBe(true);
  expect(testflight).toContain('testFlightInternalTestingOnly -bool YES');

  const playInternal = readText(
    '.github/actions/mobile-release/play-internal.mjs'
  );
  expect(playInternal).toContain('/tracks/internal');
  expect(playInternal).not.toContain('/tracks/production');

  const uploadIos = readText('.github/actions/mobile-release/upload-ios.mjs');
  expect(uploadIos).toContain("buildAudienceType !== 'INTERNAL_ONLY'");

  const playPromote = readText(
    '.github/actions/mobile-release/play-promote.mjs'
  );
  expect(playPromote).toContain('/tracks/internal');
  expect(workflow).toContain('environment: mobile-production');
});

test('no competing cross-platform UI or third-party subscription SaaS frameworks are installed', () => {
  const pkgTexts = [
    readText('apps/product-client-ts/package.json'),
    readText('pkgs/device-capacitor-client-ts/package.json'),
    readText('pkgs/billing-store-server-ts/package.json'),
  ];
  for (const pkg of pkgTexts) {
    expect(pkg).not.toContain('react-native');
    expect(pkg).not.toContain('@ionic/core');
    expect(pkg).not.toContain('@ionic/react');
    expect(pkg).not.toContain('purchases-capacitor');
    expect(pkg).not.toContain('revenuecat');
  }
});

test('compact SpaceShell clears the top safe area inset on edge-to-edge mobile devices', () => {
  const spaceShellCss = readText(
    'pkgs/space-ui-client-ts/src/space-shell/space-shell.module.css'
  );
  expect(spaceShellCss).toContain('env(safe-area-inset-top');
});

test('mobile release infrastructure is declared in OpenTofu with draft-app Play fallback', () => {
  const globalVars = readText('libs/infra-shared-ts/tofu/global.tfvars.json');
  expect(globalVars).toContain('"mobile-internal"');
  expect(globalVars).toContain('"mobile-production"');

  const playMain = readText(
    'apps/product-client-ts/infra/play-publisher/main.tf'
  );
  expect(playMain).toContain('androidpublisher.googleapis.com');
  expect(playMain).toContain('google_iam_workload_identity_pool_provider');
  expect(playMain).toContain("assertion.ref == 'refs/heads/main'");
  expect(playMain).toContain('PLAY_WORKLOAD_IDENTITY_PROVIDER');
  expect(playMain).toContain('PLAY_PUBLISHER_SERVICE_ACCOUNT');
  expect(
    existsSync(
      join(
        ROOT,
        'apps/product-client-ts/infra/play-publisher/.terraform.lock.hcl'
      )
    )
  ).toBe(true);

  const playInternal = readText(
    '.github/actions/mobile-release/play-internal.mjs'
  );
  expect(playInternal).toContain("setInternalRelease('completed')");
  expect(playInternal).toContain("setInternalRelease('draft')");
});

test('mobile builds cancel superseded runs without serializing whole main pushes', () => {
  const workflow = readYamlFixture(join(ROOT, '.github/workflows/mobile.yml'));
  expect(valueAt(workflow, 'concurrency')).toBeUndefined();
  expect(valueAt(workflow, 'jobs', 'mobile-android', 'concurrency')).toEqual({
    group:
      'mobile-android-${{ github.event.pull_request.number || github.ref }}',
    'cancel-in-progress': true,
  });
  expect(valueAt(workflow, 'jobs', 'mobile-ios', 'concurrency')).toEqual({
    group: 'mobile-ios-${{ github.event.pull_request.number || github.ref }}',
    'cancel-in-progress': true,
  });
  expect(valueAt(workflow, 'jobs', 'mobile-play', 'concurrency')).toEqual({
    group: 'mobile-play-internal',
    'cancel-in-progress': false,
  });
  expect(valueAt(workflow, 'jobs', 'mobile-testflight', 'concurrency')).toEqual(
    {
      group: 'mobile-testflight-internal',
      'cancel-in-progress': false,
    }
  );
  expect(
    valueAt(workflow, 'jobs', 'mobile-play-promote', 'concurrency')
  ).toEqual({
    group: 'mobile-play-production',
    'cancel-in-progress': false,
  });

  const rawWorkflow = readText('.github/workflows/mobile.yml');
  expect(rawWorkflow).toContain('SWIFT_OPTIMIZATION_LEVEL=-Onone');
  expect(rawWorkflow).toContain('GCC_OPTIMIZATION_LEVEL=0');
  expect(rawWorkflow).toContain('SWIFT_COMPILATION_MODE=singlefile');
  expect(rawWorkflow).toContain('DEBUG_INFORMATION_FORMAT=dwarf');

  const testflight = readText('.github/actions/mobile-release/testflight.sh');
  expect(testflight).toContain('-configuration Release');
  expect(testflight).not.toContain('SWIFT_OPTIMIZATION_LEVEL=-Onone');
});
