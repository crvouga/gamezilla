// @io-wall-ok process
import { wallClock } from '@pkgs/clock-shared-ts/wall';
import { createLogger } from '@pkgs/logger-shared-ts/logger';
import manifest from '@pkgs/sounds-shared-ts/manifest.json';

const log = createLogger({
  name: 'sounds:verify-licenses',
  now: wallClock.now,
});

const ALLOWED_LICENSES: readonly string[] = ['CC0-1.0'];

const problems = manifest.flatMap((entry) => [
  ...(ALLOWED_LICENSES.includes(entry.license)
    ? []
    : [`Invalid license for ${entry.id}: ${entry.license}`]),
  ...(entry.sourceUrl.startsWith('https://')
    ? []
    : [`Missing source URL for ${entry.id}`]),
]);

if (problems.length > 0) {
  for (const problem of problems) console.error(problem);
  process.exit(1);
}

log.info(`Verified licenses for ${String(manifest.length)} sounds.`);
