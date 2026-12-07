// @io-wall-ok filesystem process
import { chmodSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { verifyAppStoreConnectKey } from './mobile-release-asc-check';
import {
  MOBILE_RELEASE_SPEC,
  MOBILE_VALIDATORS,
  type ParsedMobileIdentity,
} from './mobile-release-config';
import {
  generateStrongPassword,
  ghClient,
  prompter,
  runExec,
  runInteractive,
  signingVaultDir,
  verifyP12Archive,
} from './mobile-release-setup-io';
import { readMobileReadinessSnapshot } from './mobile-release-status';

const REPO_ROOT = join(import.meta.dirname, '../../..');
const PLAY_TOFU_DIR = join(
  REPO_ROOT,
  'apps/product-client-ts/infra/play-publisher'
);
const CLIENT_DIR = join(REPO_ROOT, 'apps/product-client-ts');
const INTERNAL_ENV = MOBILE_RELEASE_SPEC.envs.internal;
const WEB_PROD_ENV = MOBILE_RELEASE_SPEC.envs.webProduction;

function createUploadKeystore(
  identity: ParsedMobileIdentity,
  vault: string,
  keystorePath: string,
  alias: string
): string {
  const password = generateStrongPassword();
  const gen = runExec(
    [
      'keytool',
      '-genkeypair',
      '-noprompt',
      '-keystore',
      keystorePath,
      '-alias',
      alias,
      '-keyalg',
      'RSA',
      '-keysize',
      '2048',
      '-validity',
      '10000',
      '-dname',
      `CN=${identity.brandName} Upload, O=${identity.brandName}`,
      '-storepass:env',
      'STORE_PASS',
      '-keypass:env',
      'KEY_PASS',
    ],
    { env: { STORE_PASS: password, KEY_PASS: password } }
  );
  if (!gen.ok) throw new Error(`keytool failed: ${gen.stderr}`);
  chmodSync(keystorePath, 0o600);
  const passFile = join(vault, 'android-upload.password.txt');
  writeFileSync(passFile, `${password}\n`, { mode: 0o600 });
  process.stdout.write(
    `[OK] Generated dedicated upload keystore: ${keystorePath}\n` +
      `     Password saved (0600) at: ${passFile}\n`
  );
  return password;
}

async function maybeBuildBootstrapAab(params: {
  readonly identity: ParsedMobileIdentity;
  readonly keystorePath: string;
  readonly alias: string;
  readonly password: string;
}): Promise<void> {
  const buildNow = await prompter.confirm(
    'Build & sign the one-time bootstrap Release .aab now for manual first upload in Play Console?',
    true
  );
  if (!buildNow) return;
  const apiUrl = `https://api.${params.identity.domain}`;
  process.stdout.write(`Building mobile bundle against ${apiUrl}...\n`);
  if (
    !runInteractive(['bun', 'run', 'mobile:sync'], {
      cwd: CLIENT_DIR,
      env: { VITE_API_URL: apiUrl, MOBILE_BUILD_NUMBER: '1' },
    })
  ) {
    throw new Error('mobile:sync failed');
  }
  const androidDir = join(CLIENT_DIR, 'android');
  if (
    !runInteractive(['./gradlew', ':app:bundleRelease', '--console=plain'], {
      cwd: androidDir,
      env: { MOBILE_BUILD_NUMBER: '1' },
    })
  ) {
    throw new Error('Gradle :app:bundleRelease failed');
  }
  const aabPath = join(
    androidDir,
    'app/build/outputs/bundle/release/app-release.aab'
  );
  const signed = runExec(
    [
      'jarsigner',
      '-keystore',
      params.keystorePath,
      '-storepass:env',
      'STORE_PASSWORD',
      '-keypass:env',
      'KEY_PASSWORD',
      aabPath,
      params.alias,
    ],
    { env: { STORE_PASSWORD: params.password, KEY_PASSWORD: params.password } }
  );
  if (!signed.ok) throw new Error(`jarsigner failed: ${signed.stderr}`);
  process.stdout.write(
    `[OK] Signed first Release AAB ready to upload manually in Play Console:\n` +
      `  File:         ${aabPath}\n` +
      '  Play Console: https://play.google.com/console\n' +
      `  Steps:        Create app (${params.identity.androidPackageId}) -> Testing -> Internal testing -> Create new release\n`
  );
}

export async function stepAndroidKeystore(
  repo: string,
  identity: ParsedMobileIdentity
): Promise<void> {
  process.stdout.write('\n=== 2. Android Upload Keystore (Automated) ===\n');
  const { snapshot } = readMobileReadinessSnapshot(repo);
  const hasKeystore =
    snapshot.mobileInternal.secrets.has('ANDROID_UPLOAD_STORE_B64') &&
    snapshot.mobileInternal.variables.has('ANDROID_KEY_ALIAS');
  if (
    hasKeystore &&
    !(await prompter.confirm(
      'Android upload keystore secrets are already set in mobile-internal. Regenerate?',
      false
    ))
  ) {
    return;
  }
  const vault = signingVaultDir(identity.namespace);
  const keystorePath = join(vault, 'android-upload.jks');
  const alias = 'upload';
  let password = '';
  if (
    existsSync(keystorePath) &&
    (await prompter.confirm(
      `Found existing keystore at ${keystorePath}. Reuse it?`,
      true
    ))
  ) {
    password = await prompter.readHidden('Enter existing keystore password: ');
  }
  if (password.length === 0) {
    password = createUploadKeystore(identity, vault, keystorePath, alias);
  }
  const b64 = readFileSync(keystorePath).toString('base64');
  ghClient.setEnvVar(repo, INTERNAL_ENV, 'ANDROID_KEY_ALIAS', alias);
  ghClient.setEnvSecret(repo, INTERNAL_ENV, 'ANDROID_UPLOAD_STORE_B64', b64);
  ghClient.setEnvSecret(repo, INTERNAL_ENV, 'ANDROID_STORE_PASSWORD', password);
  ghClient.setEnvSecret(repo, INTERNAL_ENV, 'ANDROID_KEY_PASSWORD', password);
  process.stdout.write(
    `[OK] Uploaded Android keystore & credentials to GitHub ${INTERNAL_ENV}\n`
  );
  await maybeBuildBootstrapAab({ identity, keystorePath, alias, password });
}

async function ensureGcpReady(projectId: string): Promise<void> {
  const adcCheck = runExec([
    'gcloud',
    'auth',
    'application-default',
    'print-access-token',
  ]);
  if (!adcCheck.ok) {
    process.stdout.write(
      'Google Cloud Application Default Credentials not active. Launching login...\n'
    );
    if (!runInteractive(['gcloud', 'auth', 'application-default', 'login'])) {
      throw new Error('gcloud auth application-default login failed');
    }
  }
  if (runExec(['gcloud', 'projects', 'describe', projectId]).ok) return;
  const create = await prompter.confirm(
    `GCP project "${projectId}" was not found (or not accessible). Create it now with gcloud?`,
    true
  );
  if (!create) {
    throw new Error(`Create or grant access to GCP project "${projectId}".`);
  }
  if (!runInteractive(['gcloud', 'projects', 'create', projectId])) {
    throw new Error(`gcloud projects create ${projectId} failed`);
  }
}

function applyPlayPublisherTofu(
  identity: ParsedMobileIdentity,
  gcpProjectId: string
): string {
  const ghTokenRes = runExec(['gh', 'auth', 'token']);
  if (!ghTokenRes.ok || ghTokenRes.stdout.length === 0) {
    throw new Error('Unable to read GitHub token from `gh auth token`.');
  }
  const statePath = join(
    signingVaultDir(identity.namespace),
    'play-publisher.tfstate'
  );
  const tofuEnv = {
    GITHUB_TOKEN: ghTokenRes.stdout,
    TF_IN_AUTOMATION: '1',
    TF_VAR_gcp_project_id: gcpProjectId,
    TF_VAR_github_owner: identity.githubOwner,
    TF_VAR_github_repo: identity.githubRepo,
    TF_VAR_service_account_id: `${identity.namespace}-play-publisher`,
  };
  const initOk = runInteractive(
    ['tofu', `-chdir=${PLAY_TOFU_DIR}`, 'init', '-lockfile=readonly'],
    { env: tofuEnv }
  );
  const applyOk =
    initOk &&
    runInteractive(
      ['tofu', `-chdir=${PLAY_TOFU_DIR}`, 'apply', `-state=${statePath}`],
      { env: tofuEnv }
    );
  if (!applyOk) throw new Error('OpenTofu play-publisher init/apply failed');
  const saOut = runExec(
    [
      'tofu',
      `-chdir=${PLAY_TOFU_DIR}`,
      'output',
      `-state=${statePath}`,
      '-raw',
      'play_publisher_service_account',
    ],
    { env: tofuEnv }
  );
  return saOut.stdout;
}

export async function stepGcpPlayPublisherIaC(
  repo: string,
  identity: ParsedMobileIdentity
): Promise<void> {
  process.stdout.write(
    '\n=== 3. Google Play Publisher GCP WIF (OpenTofu IaC) ===\n'
  );
  const { snapshot } = readMobileReadinessSnapshot(repo);
  const alreadySet =
    snapshot.mobileInternal.variables.has('PLAY_WORKLOAD_IDENTITY_PROVIDER') &&
    snapshot.mobileInternal.variables.has('PLAY_PUBLISHER_SERVICE_ACCOUNT');
  if (
    alreadySet &&
    !(await prompter.confirm(
      'Play Publisher WIF variables are already set in mobile-internal. Re-apply OpenTofu?',
      false
    ))
  ) {
    return;
  }
  process.stdout.write(
    'Google Cloud Console (create or view your dedicated project):\n' +
      '  Create project: https://console.cloud.google.com/projectcreate\n' +
      '  All projects:   https://console.cloud.google.com/cloud-resource-manager\n\n'
  );
  const gcpProjectId = await prompter.validated(
    `Enter dedicated GCP project ID for ${identity.brandName} (do NOT reuse any other app's project)`,
    MOBILE_VALIDATORS.gcpProjectId,
    `${identity.namespace}-mobile-play`
  );
  await ensureGcpReady(gcpProjectId);
  const serviceAccount = applyPlayPublisherTofu(identity, gcpProjectId);
  process.stdout.write(
    '\n[MANUAL STEP — Google Play Console]\n' +
      '  Play Console:    https://play.google.com/console\n' +
      '  1. Left menu  -> Users and permissions -> Invite new users\n' +
      `  2. Email:        ${serviceAccount}\n` +
      `  3. App access -> ${identity.androidPackageId} -> Release to testing tracks -> Invite user\n` +
      '  4. Testing    -> Internal testing -> upload your first signed .aab manually once\n'
  );
}

function packCerToP12(
  vault: string,
  keyPath: string,
  cerPath: string
): { readonly p12Path: string; readonly password: string } {
  const pemPath = join(vault, 'ios-distribution.cer.pem');
  const p12Path = join(vault, 'ios-distribution.p12');
  const derToPem = runExec([
    'openssl',
    'x509',
    '-inform',
    'DER',
    '-in',
    cerPath,
    '-out',
    pemPath,
  ]);
  if (!derToPem.ok) throw new Error(`CER->PEM failed: ${derToPem.stderr}`);
  const password = generateStrongPassword();
  const pack = runExec([
    'openssl',
    'pkcs12',
    '-export',
    '-inkey',
    keyPath,
    '-in',
    pemPath,
    '-out',
    p12Path,
    '-passout',
    `pass:${password}`,
  ]);
  if (!pack.ok) throw new Error(`PKCS12 export failed: ${pack.stderr}`);
  chmodSync(p12Path, 0o600);
  writeFileSync(join(vault, 'ios-distribution.password.txt'), `${password}\n`, {
    mode: 0o600,
  });
  process.stdout.write(`[OK] Packaged Apple Distribution .p12 at ${p12Path}\n`);
  return { p12Path, password };
}

async function generateP12FromAppleCer(
  identity: ParsedMobileIdentity
): Promise<{ readonly p12Path: string; readonly password: string }> {
  const vault = signingVaultDir(identity.namespace);
  const keyPath = join(vault, 'ios-distribution.key');
  const csrPath = join(vault, 'ios-distribution.csr');
  const csrGen = runExec([
    'openssl',
    'req',
    '-new',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    keyPath,
    '-out',
    csrPath,
    '-subj',
    `/CN=${identity.brandName} Distribution`,
  ]);
  if (!csrGen.ok) throw new Error(`openssl CSR failed: ${csrGen.stderr}`);
  chmodSync(keyPath, 0o600);
  process.stdout.write(
    `\n[OK] Generated CSR (no Mac required): ${csrPath}\n` +
      '  1. Open https://developer.apple.com/account/resources/certificates/list\n' +
      '  2. Click (+) -> choose "Apple Distribution" -> Continue -> upload the CSR above\n' +
      '  3. Download the resulting distribution.cer file.\n'
  );
  const cerPath = await prompter.existingFile(
    'Path to downloaded Apple Distribution .cer file'
  );
  return packCerToP12(vault, keyPath, cerPath);
}

async function resolveIosDistributionP12(
  identity: ParsedMobileIdentity
): Promise<{ readonly p12Path: string; readonly password: string }> {
  const haveP12 = await prompter.confirm(
    'Do you already have an exported Apple Distribution .p12 certificate?',
    false
  );
  if (!haveP12) return generateP12FromAppleCer(identity);
  const p12Path = await prompter.existingFile(
    'Path to Apple Distribution .p12 file'
  );
  const password = await prompter.readHidden('Password for .p12 file: ');
  if (!verifyP12Archive(p12Path, password)) {
    throw new Error(
      'openssl could not unlock that .p12 with the password provided.'
    );
  }
  return { p12Path, password };
}

function hasAllIosCreds(repo: string): boolean {
  const { snapshot } = readMobileReadinessSnapshot(repo);
  const v = snapshot.mobileInternal.variables;
  const s = snapshot.mobileInternal.secrets;
  return (
    v.has('APPLE_TEAM_ID') &&
    v.has('ASC_KEY_ID') &&
    v.has('ASC_ISSUER_ID') &&
    s.has('ASC_KEY_P8_B64') &&
    s.has('IOS_DISTRIBUTION_P12_B64') &&
    s.has('IOS_P12_PASSWORD')
  );
}

function uploadAppleCreds(
  repo: string,
  vals: {
    readonly teamId: string;
    readonly keyId: string;
    readonly issuerId: string;
    readonly p8Path: string;
    readonly p12Path: string;
    readonly p12Password: string;
  }
): void {
  const vars: readonly [string, string][] = [
    ['APPLE_TEAM_ID', vals.teamId],
    ['ASC_KEY_ID', vals.keyId],
    ['ASC_ISSUER_ID', vals.issuerId],
  ];
  for (const [k, v] of vars) ghClient.setEnvVar(repo, INTERNAL_ENV, k, v);
  const secrets: readonly [string, string][] = [
    ['ASC_KEY_P8_B64', readFileSync(vals.p8Path).toString('base64')],
    ['IOS_DISTRIBUTION_P12_B64', readFileSync(vals.p12Path).toString('base64')],
    ['IOS_P12_PASSWORD', vals.p12Password],
  ];
  for (const [k, v] of secrets) ghClient.setEnvSecret(repo, INTERNAL_ENV, k, v);
  ghClient.setEnvVar(repo, WEB_PROD_ENV, 'APPLE_APP_ID_PREFIX', vals.teamId);
  process.stdout.write(
    `[OK] Uploaded all 6 TestFlight credentials to ${INTERNAL_ENV} and APPLE_APP_ID_PREFIX to ${WEB_PROD_ENV}\n`
  );
}

function printAppleConsoleGuide(identity: ParsedMobileIdentity): void {
  process.stdout.write(
    'Apple Console links for this step (ensure you are signed into the right Apple Developer team):\n' +
      `  1. Identifiers (${identity.appleBundleId} with Associated Domains applinks:www.${identity.domain} & In-App Purchase):\n` +
      '     https://developer.apple.com/account/resources/identifiers/list\n' +
      '  2. Apple Team ID (10 characters under Membership details):\n' +
      '     https://developer.apple.com/account\n' +
      `  3. App Store Connect app (${identity.appleBundleId}) & TestFlight Internal group:\n` +
      '     https://appstoreconnect.apple.com/apps\n' +
      '  4. App Store Connect API Key (Admin role recommended -> Key ID, Issuer ID, .p8):\n' +
      '     https://appstoreconnect.apple.com/access/integrations/api\n\n'
  );
}

async function shouldConfigureApple(
  repo: string,
  identity: ParsedMobileIdentity
): Promise<boolean> {
  process.stdout.write(
    '\n=== 4. Apple TestFlight Credentials (Guided + Live Verified) ===\n'
  );
  if (
    hasAllIosCreds(repo) &&
    !(await prompter.confirm(
      'Apple TestFlight credentials already exist. Reconfigure?',
      false
    ))
  ) {
    return false;
  }
  printAppleConsoleGuide(identity);
  return prompter.confirm(
    'Ready to enter Apple Team ID, ASC API Key, and Distribution cert now?',
    true
  );
}

export async function stepAppleTestFlight(
  repo: string,
  identity: ParsedMobileIdentity
): Promise<void> {
  if (!(await shouldConfigureApple(repo, identity))) return;
  process.stdout.write(
    '  Team ID page (Membership details): https://developer.apple.com/account\n'
  );
  const teamId = await prompter.validated(
    'Apple Team ID (10 chars)',
    MOBILE_VALIDATORS.appleTeamId
  );
  process.stdout.write(
    '  ASC API Keys: https://appstoreconnect.apple.com/access/integrations/api\n'
  );
  const keyId = await prompter.validated(
    'App Store Connect Key ID',
    MOBILE_VALIDATORS.ascKeyId
  );
  const issuerId = await prompter.validated(
    'App Store Connect Issuer ID (UUID)',
    MOBILE_VALIDATORS.ascIssuerId
  );
  const p8Path = await prompter.existingFile(`Path to AuthKey_${keyId}.p8`);
  process.stdout.write('Verifying App Store Connect API key live...\n');
  const check = await verifyAppStoreConnectKey({
    keyId,
    issuerId,
    p8Path,
    bundleId: identity.appleBundleId,
  });
  process.stdout.write(`${check.ok ? '[OK]' : '[WARN]'} ${check.message}\n`);
  if (
    !check.ok &&
    !(await prompter.confirm('Upload credentials anyway?', false))
  )
    return;
  const { p12Path, password: p12Password } =
    await resolveIosDistributionP12(identity);
  uploadAppleCreds(repo, {
    teamId,
    keyId,
    issuerId,
    p8Path,
    p12Path,
    p12Password,
  });
}
