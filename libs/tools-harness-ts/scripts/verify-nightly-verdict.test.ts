import { describe, expect, test } from 'bun:test';
import { present } from '@pkgs/assert-root-shared-ts/present';
import {
  failedGroups,
  formatNightlyMarkdown,
  formatNightlyTable,
  nightlyGroups,
  scopeNotes,
} from './verify-nightly-verdict';
import { NIGHTLY_SUITES, profileDeadlineSeconds } from './verify-profile';
import { workflow } from './verify-workflow-fixture';

const NIGHTLY = { VERIFY_PROFILE: 'nightly' };
const nightly = workflow('verify-nightly.yml');
const gate = workflow('verify-full.yml');

describe('Verify Nightly verdict', () => {
  test('a green night says which groups verified only their turn of partitions', () => {
    const green = Object.fromEntries(
      Object.keys(nightly.jobs)
        .filter((job) => job !== 'verify-nightly-end')
        .map((job) => [job, { result: 'success' }])
    );
    const groups = nightlyGroups(green);
    expect(failedGroups(groups)).toEqual([]);
    expect(
      nightly.jobs['verify-nightly-gate']?.with?.['rotate-game-specs']
    ).toBe(
      "${{ github.event_name == 'schedule' || !inputs.group || inputs.group == 'all' }}"
    );
    expect(formatNightlyTable(groups)).toContain(
      '4 UTC turns of numbered game specs'
    );
    expect(nightlyGroups(green, 'gate')[0]?.summary).toContain(
      'complete verification catalog'
    );
    const rotating = Object.entries(NIGHTLY_SUITES)
      .filter(([, suite]) => suite.nightlyScope === 'rotating')
      .map(([name]) => name);
    expect(rotating).toEqual(['browser']);
    const [note] = scopeNotes(groups);
    expect(note).toContain('verify-nightly:browser');
    expect(note).toContain('not its whole suite');
    expect(formatNightlyTable(groups)).toContain(present(note, 'note'));
    expect(
      formatNightlyMarkdown(groups, { url: 'run', sha: 'head' })
    ).toContain(present(note, 'note'));
    const red = nightlyGroups({
      ...green,
      'verify-nightly-browser': { result: 'failure' },
    });
    expect(failedGroups(red).map((group) => group.name)).toEqual(['browser']);
    expect(
      present(
        red.find((group) => group.name === 'browser'),
        "red.find((group) => group.name === 'browser')"
      ).reproduce
    ).toContain('-f browser-partition=');
    expect(scopeNotes(nightlyGroups(green, 'random'))).toEqual([]);
  });
});

describe('Verify Nightly ending', () => {
  test('the ending word reads every group and fails on any red one', () => {
    const end = present(
      nightly.jobs['verify-nightly-end'],
      "nightly.jobs['verify-nightly-end']"
    );
    expect([...present(end.needs, 'end.needs')].sort()).toEqual(
      Object.keys(nightly.jobs)
        .filter((job) => job !== 'verify-nightly-end')
        .sort()
    );
    expect(end.if).toBe('always() && !cancelled()');
    expect(
      present(
        present(end.steps, 'end.steps').find(
          (step) => step.name === 'verify-nightly:end'
        ),
        "end.steps!.find((step) => step.name === 'verify-nightly:end')"
      ).run
    ).toContain('verify-nightly-verdict.ts');
    const needs = {
      'verify-nightly-gate': { result: 'success' },
      'verify-nightly-random': { result: 'failure' },
      'verify-nightly-browser': { result: 'success' },
      'verify-nightly-visual': { result: 'cancelled' },
      'verify-nightly-coverage': { result: 'success' },
      'verify-nightly-coverage-after-browser': { result: 'success' },
    };
    const groups = nightlyGroups(needs);
    expect(failedGroups(groups).map((group) => group.name)).toEqual([
      'random',
      'visual',
      'performance',
    ]);
    expect(formatNightlyTable(groups)).toContain(
      '3 of 6 nightly groups did not pass'
    );
    const markdown = formatNightlyMarkdown(groups, {
      url: 'https://example.test/run',
      sha: 'abc123',
    });
    expect(markdown).toContain('`bun verify-nightly random`');
    expect(markdown).toContain('abc123');
    expect(
      failedGroups(
        nightlyGroups(
          Object.fromEntries(
            Object.keys(nightly.jobs)
              .filter((job) => job !== 'verify-nightly-end')
              .map((job) => [job, { result: 'success' }])
          )
        )
      )
    ).toEqual([]);
  });
});

describe('Verify Nightly deadline', () => {
  test('the nightly shard deadline fires before its step timeout', () => {
    const step = present(
      present(
        present(gate.jobs['verify-shards'], "gate.jobs['verify-shards']").steps,
        "gate.jobs['verify-shards']!.steps"
      ).find((candidate) => candidate.name === 'verify'),
      "gate.jobs['verify-shards']!.steps!.find( (candidate) => candidate.name === 'veri"
    );
    const minutes = /inputs\.profile == 'nightly' && (\d+) \|\|/.exec(
      String(step['timeout-minutes'])
    );
    expect(minutes).not.toBeNull();
    expect(Number(present(minutes, 'minutes')[1]) * 60).toBeGreaterThan(
      present(
        profileDeadlineSeconds(NIGHTLY, true),
        'profileDeadlineSeconds(NIGHTLY, true)'
      )
    );
  });
});
