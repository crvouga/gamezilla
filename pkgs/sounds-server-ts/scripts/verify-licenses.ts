// @io-wall-ok process
import { wallClock } from '@pkgs/clock-shared-ts/wall';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import manifest from '@pkgs/sounds-shared-ts/manifest.json';
import { ALLOWED_LICENSES } from './curate-mapping';

const log = createLogger({
  name: 'sounds:verify-licenses',
  now: wallClock.now,
});

interface ManifestEntry {
  readonly id: string;
  readonly license: string;
  readonly sourceUrl: string;
}

function problemsFor(
  entry: ManifestEntry,
  allowedLicenses: ReadonlySet<string>
): string[] {
  const problems: string[] = [];
  if (!allowedLicenses.has(entry.license)) {
    problems.push(`Invalid license for ${entry.id}: ${entry.license}`);
  }
  if (!entry.sourceUrl.startsWith('https://')) {
    problems.push(`Missing source URL for ${entry.id}`);
  }
  return problems;
}

function collectProblems(entries: readonly ManifestEntry[]): string[] {
  const allowedLicenses: ReadonlySet<string> = new Set(ALLOWED_LICENSES);
  return entries.flatMap((entry) => problemsFor(entry, allowedLicenses));
}

const problems = collectProblems(manifest);
for (const problem of problems) {
  console.error(problem);
}

if (problems.length > 0) {
  process.exit(1);
}

log.info(`Verified licenses for ${manifest.length} sounds.`);
