#!/usr/bin/env bun
// @io-wall-ok process
import {
  evaluateMobileReadiness,
  formatReadinessReport,
  MOBILE_RELEASE_SPEC,
  MOBILE_VALIDATORS,
  type ParsedMobileIdentity,
  parseMobileIdentityJson,
  updateIdentityAppleBundleId,
} from './mobile-release-config';
import { ghClient, prompter } from './mobile-release-setup-io';
import {
  stepAndroidKeystore,
  stepAppleTestFlight,
  stepGcpPlayPublisherIaC,
} from './mobile-release-setup-steps';
import {
  readMobileReadinessSnapshot,
  readRawProductIdentity,
} from './mobile-release-status';

type SetupScope = {
  readonly ios: boolean;
  readonly android: boolean;
  readonly links: boolean;
};

function parseScope(argv: readonly string[]): SetupScope {
  const flags = new Set(argv);
  const explicit =
    flags.has('--ios') || flags.has('--android') || flags.has('--links');
  if (!explicit) return { ios: true, android: true, links: true };
  return {
    ios: flags.has('--ios'),
    android: flags.has('--android'),
    links: flags.has('--links'),
  };
}

function printAppleBundleGuide(identity: ParsedMobileIdentity): void {
  process.stdout.write(
    `Current Apple Bundle ID "${identity.appleBundleId}" is a local placeholder.\n` +
      'Register your App ID in Apple Developer Portal (make sure you are signed into the right Apple Developer team):\n' +
      '  Identifiers:         https://developer.apple.com/account/resources/identifiers/list\n' +
      '  Steps:               Click (+) -> App IDs -> App -> enter Explicit Bundle ID\n' +
      `  Enable capabilities: Associated Domains (applinks:www.${identity.domain}) and In-App Purchase\n` +
      'Create the matching app record in App Store Connect:\n' +
      '  https://appstoreconnect.apple.com/apps\n\n'
  );
}

async function stepIdentityAndEnvironments(
  repo: string
): Promise<ParsedMobileIdentity> {
  process.stdout.write('\n=== 1. Product Identity & GitHub Environments ===\n');
  const raw = readRawProductIdentity(repo);
  if (raw === null) {
    throw new Error(
      'PRODUCT_IDENTITY_JSON repo variable is missing. Configure product identity first.'
    );
  }
  let identity = parseMobileIdentityJson(raw);
  if (MOBILE_VALIDATORS.appleBundleId(identity.appleBundleId) !== null) {
    printAppleBundleGuide(identity);
    const nextBundleId = await prompter.validated(
      'Enter your registered Apple Bundle ID',
      MOBILE_VALIDATORS.appleBundleId,
      `app.${identity.namespace}.mobile`
    );
    const updatedJson = updateIdentityAppleBundleId(raw, nextBundleId);
    ghClient.setRepoVar(repo, 'PRODUCT_IDENTITY_JSON', updatedJson);
    identity = parseMobileIdentityJson(updatedJson);
    process.stdout.write(
      `[OK] Updated PRODUCT_IDENTITY_JSON appleBundleId -> ${identity.appleBundleId}\n`
    );
  } else {
    process.stdout.write(`[OK] Apple Bundle ID: ${identity.appleBundleId}\n`);
  }
  process.stdout.write(
    `[OK] Android Package ID: ${identity.androidPackageId}\n`
  );
  for (const envName of [
    MOBILE_RELEASE_SPEC.envs.internal,
    MOBILE_RELEASE_SPEC.envs.production,
  ]) {
    ghClient.ensureMainOnlyEnv(repo, envName);
    process.stdout.write(
      `[OK] GitHub environment "${envName}" locked to main branch\n`
    );
  }
  process.stdout.write(
    `     Environments: https://github.com/${repo}/settings/environments\n`
  );
  return identity;
}

async function stepDeepLinks(repo: string): Promise<void> {
  process.stdout.write('\n=== 5. Universal Links / App Links (Optional) ===\n');
  const { snapshot } = readMobileReadinessSnapshot(repo);
  if (snapshot.production.variables.has('PLAY_APP_SIGNING_CERTIFICATES')) {
    process.stdout.write(
      '[OK] PLAY_APP_SIGNING_CERTIFICATES is already set.\n'
    );
    return;
  }
  process.stdout.write(
    'Find your Play App Signing SHA-256 fingerprint in Google Play Console:\n' +
      '  https://play.google.com/console\n' +
      '  (Select app -> Test and release / Setup -> App integrity -> App signing)\n'
  );
  const setPlayFp = await prompter.confirm(
    'Set PLAY_APP_SIGNING_CERTIFICATES now?',
    false
  );
  if (!setPlayFp) return;
  const fp = await prompter.validated(
    'SHA-256 certificate fingerprint(s) (comma-separated if multiple)',
    MOBILE_VALIDATORS.sha256Fingerprint
  );
  ghClient.setEnvVar(
    repo,
    MOBILE_RELEASE_SPEC.envs.webProduction,
    'PLAY_APP_SIGNING_CERTIFICATES',
    fp
  );
  process.stdout.write(
    `[OK] Set PLAY_APP_SIGNING_CERTIFICATES in ${MOBILE_RELEASE_SPEC.envs.webProduction}\n`
  );
}

async function main(): Promise<void> {
  if (!process.stdin.isTTY) {
    throw new Error('mobile:setup must be run in an interactive terminal.');
  }
  const scope = parseScope(process.argv.slice(2));
  const { repo } = readMobileReadinessSnapshot();
  process.stdout.write(`Mobile Release Setup Wizard (${repo})\n`);
  const identity = await stepIdentityAndEnvironments(repo);
  if (scope.android) {
    await stepAndroidKeystore(repo, identity);
    await stepGcpPlayPublisherIaC(repo, identity);
  }
  if (scope.ios) {
    await stepAppleTestFlight(repo, identity);
  }
  if (scope.links) {
    await stepDeepLinks(repo);
  }
  process.stdout.write('\n=== Final Readiness Summary ===\n');
  const finalState = readMobileReadinessSnapshot(repo);
  const report = evaluateMobileReadiness(finalState.snapshot);
  process.stdout.write(`${formatReadinessReport(report)}\n\n`);
  process.stdout.write(
    `GitHub Environments: https://github.com/${repo}/settings/environments\n` +
      `Mobile Workflow:     https://github.com/${repo}/actions/workflows/mobile.yml\n`
  );
  if (report.iosReady || report.androidReady) {
    process.stdout.write(
      'Next step: merge PR into main (or run `gh workflow run mobile.yml --ref main`) to deploy to internal testing.\n'
    );
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
