import { describe, expect, test } from 'bun:test';
import { join, relative } from 'node:path';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import {
  allSpecs,
  parseCli,
  RELEASE_JOURNEYS,
  scopedSpecs,
  selectSpecs,
  targetEnv,
} from '../../scripts/health-scope';
import { REPO_ROOT } from './health-fixtures';

export function runHealthSelectionTests(): void {
  defineSelectionTests();
  defineSyntheticTests();
}

function defineSelectionTests(): void {
  describe('health runs features, health --objectives runs objectives', () => {
    const feature = join(REPO_ROOT, 'specs/runtime/serving-people.feature');
    const objective = join(
      REPO_ROOT,
      'specs/runtime/availability.openslo.yaml'
    );
    const journeys = join(
      REPO_ROOT,
      'specs/journeys/critical-journeys.feature'
    );
    const all = [feature, objective, journeys];
    const select = (argv: readonly string[]) =>
      selectSpecs({ all, cli: parseCli(argv) });

    test('a plain run checks every feature and no objective', () => {
      expect(select([])).toEqual({
        ok: true,
        specs: [feature, journeys],
      });
    });

    test('an objectives run checks every objective and no feature', () => {
      expect(select(['--objectives'])).toEqual({
        ok: true,
        specs: [objective],
      });
    });

    test("a named spec must be of the run's kind", () => {
      expect(select(['specs/runtime/availability.openslo.yaml'])).toEqual({
        ok: false,
        error:
          'specs/runtime/availability.openslo.yaml is an objective file: run it with --objectives',
      });
      expect(
        select(['--objectives', 'specs/runtime/serving-people.feature'])
      ).toEqual({
        ok: false,
        error: 'specs/runtime/serving-people.feature is not an objective file',
      });
      expect(
        select(['--objectives', 'specs/runtime/availability.openslo.yaml'])
      ).toEqual({ ok: true, specs: [objective] });
    });

    test('objectives take no tags, and named specs must be live', () => {
      expect(select(['--objectives', '--tags', '@synthetic']).ok).toBe(false);
      expect(select(['specs/games/puzzle-play.feature']).ok).toBe(false);
    });
  });
}

function defineSyntheticTests(): void {
  describe('synthetic discovery', () => {
    const uri = (path: string) => slashPath(relative(REPO_ROOT, path));

    test('a live run sees journeys, every synthetic feature, and the live objective', () => {
      const specs = allSpecs().map(uri);
      expect(specs).toContain('specs/journeys/critical-journeys.feature');
      expect(specs).toContain('specs/runtime/reaching-the-app.feature');
      expect(specs).toContain('specs/auth/sign-in.feature');
      expect(specs).toContain('specs/billing/payments.feature');
      expect(specs).toContain('specs/spaces/spaces.feature');
      expect(specs).toContain('specs/spaces/live-updates.feature');
      expect(specs).toContain('specs/profile/finding-a-person.feature');
      expect(specs).toContain('specs/runtime/availability.openslo.yaml');
      expect(specs).toContain('specs/runtime/request-success.openslo.yaml');
      expect(specs).toContain('specs/runtime/request-speed.openslo.yaml');
      expect(specs.some((path) => path.startsWith('specs/health/'))).toBe(
        false
      );
    });

    test('--synthetic keeps tagged features and drops journeys and objectives', () => {
      const specs = scopedSpecs(parseCli(['--synthetic'])).map(uri);
      expect(specs).toContain('specs/runtime/serving-people.feature');
      expect(specs).not.toContain('specs/journeys/critical-journeys.feature');
      expect(specs).not.toContain('specs/runtime/availability.openslo.yaml');
      expect(specs.every((path) => path.endsWith('.feature'))).toBe(true);
    });

    defineReleaseAndTargetTests();
  });
}

function defineReleaseAndTargetTests(): void {
  const uri = (path: string) => slashPath(relative(REPO_ROOT, path));

  // regression: release-runs-full-multiplayer-games
  test('Release checks live service probes and critical journeys while Health retains full games and infrastructure drift', () => {
    const release = scopedSpecs(parseCli(['--release'])).map(uri);
    const hourly = scopedSpecs(parseCli([])).map(uri);
    for (const path of release) expect(hourly).toContain(path);
    for (const path of [
      ...RELEASE_JOURNEYS,
      'specs/runtime/reaching-the-app.feature',
      'specs/spaces/live-updates.feature',
      'specs/billing/payments.feature',
    ])
      expect(release).toContain(path);
    for (const path of [
      'specs/battleship/battleship-health.feature',
      'specs/connect-four/connect-four-health.feature',
      'specs/quoridor/quoridor-health.feature',
      'specs/runtime/declared-environment.feature',
    ]) {
      expect(hourly).toContain(path);
      expect(release).not.toContain(path);
    }
  });

  test('target aliases and the synthetic flag', () => {
    expect(targetEnv('dev')).toBe('dev');
    expect(targetEnv('test')).toBe('dev');
    expect(targetEnv('prd')).toBe('prd');
    expect(targetEnv('production')).toBe('prd');
    expect(targetEnv('staging')).toBeNull();
    expect(parseCli(['--synthetic', '--target', 'production'])).toMatchObject({
      synthetic: true,
      objectives: false,
      target: 'production',
    });
    expect(parseCli(['--target=test']).target).toBe('test');
  });
}
