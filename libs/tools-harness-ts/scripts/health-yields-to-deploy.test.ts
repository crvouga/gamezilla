import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

// regression: deploy-and-health-share-the-environment
test('a scheduled check yields to a release under way', () => {
  const health = readFileSync(
    join(import.meta.dirname, '../../../.github/workflows/health.yml'),
    'utf8'
  );
  expect(health).toContain('--workflow deploy.yml');
  expect(health).toContain('"$GH_EVENT" = "schedule"');
});
