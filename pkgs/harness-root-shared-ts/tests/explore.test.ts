import { describe, expect, test } from 'bun:test';
import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import { defineProperty } from '@pkgs/harness-root-shared-ts/define-property';
import { defineRuntime } from '@pkgs/harness-root-shared-ts/define-runtime';
import { defineSystem } from '@pkgs/harness-root-shared-ts/define-system';
import { ExploreFailedError } from '@pkgs/harness-root-shared-ts/explore';
import { virtualTimeRuntime } from '@pkgs/harness-root-shared-ts/virtual-time-runtime';
import { dec, exampleApp, inc } from './example-app';

const app = exampleApp();

describe('explore / randomActions (defineAction only)', () => {
  test('example: scripted apply then read', async () => {
    await using s = await app.run({ seed: 1 });
    await s.apply(inc, 2);
    await s.apply(dec, 1);
    expect(await s.read((c) => c.n)).toBe(1);
  });

  test('monkey: randomActions walk holds properties', async () => {
    await using s = await app.run({ seed: 7 });
    const w = await s.randomActions({ steps: 40 });
    expect(w.violations).toEqual([]);
    expect(w.count).toBe(40);
    expect(Object.keys(w.coverage.actions).length).toBeGreaterThan(0);
  });

  test('explore: multi-episode search holds properties', async () => {
    const report = await app.explore({
      seed: 99,
      episodes: 8,
      steps: 30,
    });
    expect(report.ok).toBe(true);
    expect(report.failures).toEqual([]);
    expect(report.coverage.actions['inc'] ?? 0).toBeGreaterThan(0);
  });

  test('same seed → identical walk choices', async () => {
    async function choices(seed: number): Promise<string> {
      await using s = await app.run({ seed });
      const w = await s.randomActions({ steps: 20 });
      return JSON.stringify(w.steps);
    }
    expect(await choices(123)).toBe(await choices(123));
  });
});

describe('explore vacuity detection', () => {
  test('fails loudly with vacuity when a property is never exercised', async () => {
    const blockedAction = defineAction({
      name: 'neverEnabled',
      enabled: () => false,
      act: () => undefined,
    });
    const inertProperty = defineProperty({
      name: 'neverChecked',
      check: () => undefined,
    });
    const stalled = defineSystem({
      name: 'stalled-app',
      create: () => ({ value: 0 }),
      runtimes: [
        defineRuntime({
          default: true,
          name: 'virtual',
          create: () => virtualTimeRuntime(),
        }),
      ],
      actions: [blockedAction],
      properties: [inertProperty],
    });
    let caught: unknown;
    try {
      await stalled.explore({ seed: 1, episodes: 3, steps: 5 });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ExploreFailedError);
    if (caught instanceof ExploreFailedError) {
      expect(caught.report.ok).toBe(false);
      expect(caught.report.vacuity).toEqual(['neverChecked']);
    }
  });
});
