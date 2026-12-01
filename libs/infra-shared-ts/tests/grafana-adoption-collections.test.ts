import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';

const SOURCE = readFileSync(
  join(import.meta.dir, '../tofu/stacks/bootstrap/grafana-adoption.tf'),
  'utf8'
);
const CHECKS = [
  {
    id: 67564,
    job: 'broker-dev',
    settings: { http: { validStatusCodes: [401] } },
  },
  {
    id: 67565,
    job: 'app-shell-prd',
    settings: {
      http: { validStatusCodes: [200], cacheBustingQueryParamName: 'sm-run' },
    },
  },
];

// regression: grafana-adoption-heterogeneous-checks
test('Grafana adoption reads heterogeneous checks and remains empty when disabled', () => {
  const collection = /for check in (.+) :\n\s+tostring\(check.id\)/.exec(
    SOURCE
  )?.[1];
  if (collection === undefined)
    throw new Error('Missing check adoption collection');
  const cache = join(import.meta.dir, '../.cache');
  mkdirSync(cache, { recursive: true });
  const cwd = mkdtempSync(join(cache, 'grafana-checks-'));
  try {
    for (const enabled of [true, false]) {
      const responses = enabled
        ? [{ response_body: JSON.stringify(CHECKS) }]
        : [];
      const expression = collection
        .replaceAll('local.adopt_grafana', String(enabled))
        .replaceAll('data.http.kept_checks', JSON.stringify(responses));
      const result = Bun.spawnSync({
        cmd: ['tofu', 'console', '-no-color'],
        cwd,
        stdin: Buffer.from(
          `jsonencode([for check in ${expression} : tostring(check.id)])\n`
        ),
      });
      expect(result.exitCode, result.stderr.toString()).toBe(0);
      const encoded: unknown = JSON.parse(result.stdout.toString());
      if (typeof encoded !== 'string')
        throw new Error('Missing console result');
      const ids: unknown = JSON.parse(encoded);
      expect(ids).toEqual(enabled ? ['67564', '67565'] : []);
    }
  } finally {
    rmdirSync(cwd);
  }
});
