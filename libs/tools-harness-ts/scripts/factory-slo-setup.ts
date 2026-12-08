#!/usr/bin/env bun
// @io-wall-ok process
import {
  probeDispatchToken,
  readSloSetupSnapshot,
  triggerInfraWorkflow,
  watchLatestInfraRun,
} from './factory-slo-setup-io';
import {
  buildSloSetupLinks,
  evaluateSloReadiness,
  formatPatCreationGuide,
  formatSloReadinessReport,
  formatWorkerCadenceGuide,
  isFineGrainedPat,
  SLO_SETUP_SPEC,
  type SloSetupLinks,
  type SloSetupSnapshot,
  validateDispatchTokenFormat,
} from './factory-slo-setup-model';
import { ghClient, prompter } from './mobile-release-setup-io';
import { resolveGitHubRepo } from './mobile-release-status';

type SetupFlags = {
  readonly statusOnly: boolean;
  readonly rotate: boolean;
};

const MAX_TOKEN_ATTEMPTS = 5;

function parseFlags(argv: readonly string[]): SetupFlags {
  const flags = new Set(argv);
  return {
    statusOnly: flags.has('--status'),
    rotate: flags.has('--rotate'),
  };
}

async function promptAndVerifyToken(repo: string): Promise<string | null> {
  for (let attempt = 0; attempt < MAX_TOKEN_ATTEMPTS; attempt += 1) {
    const raw = await prompter.readHidden(
      `Paste ${SLO_SETUP_SPEC.dispatchSecretName} (hidden, empty to skip): `
    );
    if (raw.length === 0) return null;
    const formatErr = validateDispatchTokenFormat(raw);
    if (formatErr !== null) {
      process.stdout.write(`  Invalid token: ${formatErr}\n`);
      continue;
    }
    if (!isFineGrainedPat(raw)) {
      process.stdout.write(
        '  Note: token does not start with "github_pat_". Fine-grained PATs are strongly recommended.\n'
      );
    }
    process.stdout.write(
      `  Verifying token against GitHub repository_dispatch (${SLO_SETUP_SPEC.probeEventType})...\n`
    );
    const probe = await probeDispatchToken(repo, raw);
    if (probe.ok) {
      process.stdout.write(`  [OK] ${probe.message}\n`);
      return raw.trim();
    }
    process.stdout.write(`  [FAIL] ${probe.message}\n`);
    const retry = await prompter.confirm('Try pasting another token?', true);
    if (!retry) return null;
  }
  throw new Error('Too many failed token verification attempts.');
}

async function stepDispatchToken(
  snapshot: SloSetupSnapshot,
  links: SloSetupLinks,
  rotate: boolean
): Promise<void> {
  process.stdout.write(
    `\n=== 1. GitHub Dispatch Token (${SLO_SETUP_SPEC.dispatchSecretName}) ===\n`
  );
  if (!snapshot.productionEnvExists) {
    process.stdout.write(
      `Creating GitHub environment "${SLO_SETUP_SPEC.productionEnv}" (locked to main)...\n`
    );
    ghClient.ensureMainOnlyEnv(snapshot.repo, SLO_SETUP_SPEC.productionEnv);
  }
  if (snapshot.dispatchSecretSet && !rotate) {
    process.stdout.write(
      `[OK] ${SLO_SETUP_SPEC.dispatchSecretName} is already set in "${SLO_SETUP_SPEC.productionEnv}".\n` +
        `     Manage: ${links.productionEnv}\n`
    );
    const wantRotate = await prompter.confirm(
      `Rotate ${SLO_SETUP_SPEC.dispatchSecretName} now?`,
      false
    );
    if (!wantRotate) return;
  }
  process.stdout.write(formatPatCreationGuide(snapshot.repo, links));
  const token = await promptAndVerifyToken(snapshot.repo);
  if (token === null) {
    process.stdout.write(
      `[SKIPPED] ${SLO_SETUP_SPEC.dispatchSecretName} was not updated.\n`
    );
    return;
  }
  ghClient.setEnvSecret(
    snapshot.repo,
    SLO_SETUP_SPEC.productionEnv,
    SLO_SETUP_SPEC.dispatchSecretName,
    token
  );
  process.stdout.write(
    `[OK] Saved ${SLO_SETUP_SPEC.dispatchSecretName} in GitHub environment "${SLO_SETUP_SPEC.productionEnv}".\n` +
      `     Verify: ${links.productionEnv}\n`
  );
}

async function stepApplyAlerting(
  snapshot: SloSetupSnapshot,
  links: SloSetupLinks
): Promise<void> {
  process.stdout.write(
    '\n=== 2. Apply Repository Labels & Grafana Alert Routing ===\n'
  );
  if (!snapshot.workflowOnMain) {
    process.stdout.write(
      `[WAITING] ${SLO_SETUP_SPEC.alertWorkflowPath} is not on main yet.\n` +
        `  1. Merge this branch to main: ${links.pullRequests}\n` +
        `  2. Merging automatically runs the Infra workflow: ${links.infraWorkflow}\n` +
        '     which creates the "incident" label and the Grafana -> GitHub contact point.\n' +
        '  3. Re-run `bun run factory:slo-setup --status` afterward to confirm everything is green.\n'
    );
    return;
  }
  const trigger = await prompter.confirm(
    'Trigger the Infra workflow on main now to apply repository policy and Grafana alerting?',
    true
  );
  if (!trigger) {
    process.stdout.write(`  Manual trigger URL: ${links.infraWorkflow}\n`);
    return;
  }
  const res = triggerInfraWorkflow(snapshot.repo);
  if (!res.ok) {
    process.stdout.write(
      `[WARN] Could not trigger infra.yml automatically: ${res.stderr}\n` +
        `       Run it manually at: ${links.infraWorkflow}\n`
    );
    return;
  }
  process.stdout.write(
    `[OK] Triggered ${SLO_SETUP_SPEC.infraWorkflowFile} on main.\n` +
      `     Watch in browser: ${links.infraWorkflow}\n`
  );
  const watch = await prompter.confirm(
    'Watch the Infra workflow run here in the terminal?',
    false
  );
  if (watch) {
    watchLatestInfraRun(snapshot.repo);
  }
}

function stepWorkerCadence(
  snapshot: SloSetupSnapshot,
  links: SloSetupLinks
): void {
  process.stdout.write('\n=== 3. Factory Worker Schedule & Useful Links ===\n');
  process.stdout.write(formatWorkerCadenceGuide(snapshot.repo, links));
}

async function main(): Promise<void> {
  const flags = parseFlags(process.argv.slice(2));
  const repo = resolveGitHubRepo();
  const initial = readSloSetupSnapshot(repo);
  const initialReadiness = evaluateSloReadiness(initial);
  if (flags.statusOnly) {
    process.stdout.write(formatSloReadinessReport(initial, initialReadiness));
    process.exit(initialReadiness.ready ? 0 : 1);
  }
  if (!process.stdin.isTTY) {
    throw new Error(
      'factory:slo-setup requires an interactive terminal (use --status for non-interactive checks).'
    );
  }
  const links = buildSloSetupLinks(repo, initial.grafanaStackSlug);
  process.stdout.write(`SLO Alert -> Software Factory Setup (${repo})\n\n`);
  process.stdout.write(formatSloReadinessReport(initial, initialReadiness));
  await stepDispatchToken(initial, links, flags.rotate);
  const afterToken = readSloSetupSnapshot(repo);
  await stepApplyAlerting(afterToken, links);
  stepWorkerCadence(afterToken, links);
  const finalSnapshot = readSloSetupSnapshot(repo);
  const finalReadiness = evaluateSloReadiness(finalSnapshot);
  process.stdout.write('\n=== Final Readiness Summary ===\n');
  process.stdout.write(formatSloReadinessReport(finalSnapshot, finalReadiness));
}

if (import.meta.main) {
  await main();
}
