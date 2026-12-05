#!/usr/bin/env bun
// @io-wall-ok process
import {
  evaluateProviderStatuses,
  evaluateReadiness,
  formatProviderStatusReport,
  formatReadinessReport,
  formatRepoLinks,
  parseSetupArgs,
} from './factory-setup-plan';
import { configureBillingAndSecrets } from './factory-setup-prompts';
import {
  applyRepoSettings,
  ensureGhAuthenticated,
  ensureGhAwInstalled,
  locksConsistent,
  readRepoReadiness,
  runFinalValidation,
  writeOut,
} from './factory-setup-repo';

async function main(): Promise<number> {
  const options = parseSetupArgs(process.argv.slice(2));
  ensureGhAuthenticated(options.checkOnly);
  const ghAw = ensureGhAwInstalled(options.checkOnly);
  const before = readRepoReadiness(options.repoOverride);
  const beforeItems = evaluateReadiness(before);
  writeOut(formatReadinessReport(before.repo, beforeItems));
  writeOut(formatProviderStatusReport(evaluateProviderStatuses(before)));
  if (options.checkOnly) {
    const locksOk = locksConsistent();
    writeOut(`  [${locksOk ? 'ok' : 'missing'}] gh-aw lockfiles match sources`);
    writeOut('');
    writeOut(formatRepoLinks(before.repo));
    const requiredOk =
      locksOk &&
      beforeItems
        .filter((item) => item.id !== 'ci-trigger')
        .every((item) => item.ok);
    return requiredOk ? 0 : 1;
  }
  applyRepoSettings(before);
  const billingChanged = await configureBillingAndSecrets(before);
  runFinalValidation(ghAw, before.repo, billingChanged);
  const after = readRepoReadiness(before.repo);
  writeOut('');
  writeOut(formatReadinessReport(after.repo, evaluateReadiness(after)));
  writeOut(formatProviderStatusReport(evaluateProviderStatuses(after)));
  writeOut(formatRepoLinks(after.repo));
  return 0;
}

if (import.meta.main) {
  main().then(
    (code) => process.exit(code),
    (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      console.error(`factory:setup error: ${message}`);
      process.exit(1);
    }
  );
}
