import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  evidenceDir,
  readEvidence,
} from '@pkgs/conformance-server-ts/evidence-store';
import { sha256 } from '@pkgs/conformance-shared-ts/evidence';
import { removeTree } from '@pkgs/fs-server-ts/remove-tree';
import { runFeature } from '@pkgs/gherkin-server-ts/bun-test';
import { recordScenario } from '@pkgs/gherkin-server-ts/evidence';
import {
  hostLimit,
  setWorld,
  stepsFor,
} from '@pkgs/gherkin-shared-ts/registry';

const reportDir = mkdtempSync(join(tmpdir(), 'gherkin-evidence-'));
afterAll(() => removeTree(reportDir, { whenLocked: 'leave' }));

const { Then } = stepsFor<object>();
setWorld<object>({ create: async () => ({}), dispose: async () => {} });
Then('the evidence world holds', () => {});
Then('the evidence world cannot run here', () => {
  throw hostLimit('this host cannot do that');
});

const feature = `Feature: Evidence
  Scenario: A scenario that passes
    Then the evidence world holds

  Scenario: A scenario the host cannot finish
    Then the evidence world cannot run here
`;

runFeature(feature, {
  packageName: '@pkgs/gherkin',
  featureUri: 'specs/gherkin/evidence.feature',
  reportDir,
  layer: 'release',
});

// regression: report-host-limit-evidence
test('the passing scenario is recorded, the host-limited one is not', () => {
  const { records, malformed } = readEvidence(reportDir);
  expect(malformed).toEqual([]);
  expect(records).toEqual([
    {
      specUri: 'specs/gherkin/evidence.feature',
      kind: 'behavior',
      specSha256: sha256(feature),
      packageName: '@pkgs/gherkin',
      obligations: [
        {
          id: 'scenario:A scenario that passes',
          layer: 'release',
          status: 'pass',
        },
      ],
    },
  ]);
});

test('a failed scenario is recorded as failing, beside the others', () => {
  recordScenario({
    reportDir,
    packageName: '@pkgs/gherkin',
    featureUri: 'specs/gherkin/evidence.feature',
    featureSource: feature,
    layer: 'release',
    scenarioName: 'A scenario that fails',
    status: 'fail',
    detail: 'expected 1 to be 2',
  });
  const [record] = readEvidence(reportDir).records;
  expect(record?.obligations).toEqual([
    {
      id: 'scenario:A scenario that fails',
      layer: 'release',
      status: 'fail',
      detail: 'expected 1 to be 2',
    },
    { id: 'scenario:A scenario that passes', layer: 'release', status: 'pass' },
  ]);
});

test('corrupted evidence JSON is reported as malformed instead of throwing', () => {
  const brokenDir = mkdtempSync(join(tmpdir(), 'gherkin-malformed-'));
  try {
    const dir = evidenceDir(brokenDir);
    recordScenario({
      reportDir: brokenDir,
      packageName: '@pkgs/gherkin',
      featureUri: 'specs/gherkin/evidence.feature',
      featureSource: feature,
      layer: 'release',
      scenarioName: 'A scenario that passes',
      status: 'pass',
    });
    const brokenFile = join(dir, 'truncated.json');
    writeFileSync(brokenFile, '{"specUri":');
    const result = readEvidence(brokenDir);
    expect(result.malformed).toEqual([brokenFile]);
    expect(result.records).toHaveLength(1);
  } finally {
    removeTree(brokenDir, { whenLocked: 'leave' });
  }
});
