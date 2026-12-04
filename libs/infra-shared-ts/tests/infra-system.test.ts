import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { drainWorklist } from '@libs/infra-shared-ts/bounded-worklist';
import {
  cronText,
  deliveryActions,
  deliveryOf,
} from '@libs/infra-shared-ts/infra-delivery';
import { buildInfraModel } from '@libs/infra-shared-ts/infra-model';
import { renderInfraMap } from '@libs/infra-shared-ts/infra-render';
import { workerAppOf } from '@libs/infra-shared-ts/infra-worker-app';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import { z } from 'zod';
import {
  APP,
  INFRA_SCRIPTS,
  systemOf,
  WORKFLOW_TEXTS,
  WORKFLOWS,
  WRANGLER_DOC,
} from './infra-system-sources';

const PKG = join(import.meta.dirname, '..');
const SOURCE = /(\.tf|\.json|\.tftpl|\.hcl|\.rego)$/;

type Listed = {
  readonly path: string;
  readonly name: string;
  readonly directory: boolean;
};

function listing(dir: string): Listed[] {
  return readdirSync(dir, { withFileTypes: true }).map((entry) => ({
    path: join(dir, entry.name),
    name: entry.name,
    directory: entry.isDirectory(),
  }));
}

function collect(dir: string, into: Map<string, string>): void {
  drainWorklist(listing(dir), (entry) => {
    if (entry.name === '.terraform' || entry.name === '.cache') return [];
    if (entry.directory) return listing(entry.path);
    if (SOURCE.test(entry.name)) {
      into.set(
        slashPath(relative(PKG, entry.path)),
        readFileSync(entry.path, 'utf8')
      );
    }
    return [];
  });
}

const SOURCES = new Map<string, string>();
collect(join(PKG, 'tofu'), SOURCES);
collect(join(PKG, 'policy'), SOURCES);
const MODEL = buildInfraModel(SOURCES);
const SYSTEM = systemOf(MODEL);

const job = (run: string, extra: Record<string, unknown> = {}) => ({
  name: 'Fixture',
  on: { push: { branches: ['main'] }, workflow_dispatch: {} },
  jobs: { only: { steps: [{ run }], ...extra } },
});

describe('delivery', () => {
  test('an infra task resolves to the stack its script names', () => {
    const [workflow] = deliveryOf(
      [
        {
          file: 'x.yml',
          doc: job('bunx turbo run @libs/infra-server-ts#apply:alerting', {
            env: { SECRETS_ENV: 'prd' },
          }),
        },
      ],
      { 'apply:alerting': 'bun run scripts/tofu.ts apply --stack bootstrap' }
    );
    expect(workflow?.jobs[0]?.actions).toEqual([
      { verb: 'apply', target: 'bootstrap', env: null, manual: false },
    ]);
    expect(workflow?.triggers).toEqual(['push to main', 'manual']);
  });

  test('a job gated on a dispatch input runs on request; a negated input does not', () => {
    const actions = (condition: string) =>
      deliveryOf(
        [
          {
            file: 'x.yml',
            doc: job('bun run deploy:local', { if: condition }),
          },
        ],
        {}
      )[0]?.jobs[0]?.actions[0]?.manual;
    expect(actions("github.ref == 'refs/heads/main' && inputs.retire")).toBe(
      true
    );
    expect(actions("github.ref == 'refs/heads/main' && !inputs.retire")).toBe(
      false
    );
    expect(actions('${{ inputs.rollback }}')).toBe(true);
  });

  test('cron lines read as words for the common shapes', () => {
    expect(cronText('* * * * *')).toBe('every minute');
    expect(cronText('*/5 * * * *')).toBe('every 5 minutes');
    expect(cronText('7 * * * *')).toBe('hourly at :07');
    expect(cronText('41 6 * * *')).toBe('daily 06:41 UTC');
    expect(cronText('0 6 * * 1')).toBe('cron 0 6 * * 1');
  });
});

describe('delivery workflows', () => {
  test('every infra task a workflow runs resolves to a stack', () => {
    for (const [file, text] of WORKFLOW_TEXTS) {
      for (const m of text.matchAll(
        /@libs\/infra-server-ts#((?:apply|drift):[\w-]+)/g
      )) {
        const task = present(m[1], 'infra task name');
        expect(
          `${file}: ${task} → ${/--stack\s+([\w-]+)/.exec(INFRA_SCRIPTS[task] ?? '')?.[1]}`
        ).not.toEndWith('undefined');
      }
    }
  });

  test('every stack and the Worker is changed by some workflow', () => {
    const targets = new Set(
      deliveryActions(WORKFLOWS).map((a) => a.action.target)
    );
    for (const stack of [
      'bootstrap',
      'fleet',
      'foundation',
      'edge',
      'restore-drill',
      'worker',
    ]) {
      expect(targets).toContain(stack);
    }
  });
});

describe('worker app', () => {
  test('lists every Durable Object binding and marks SQLite classes as holding data', () => {
    const doc = z
      .looseObject({
        durable_objects: z.looseObject({
          bindings: z.array(z.looseObject({ name: z.string() })),
        }),
      })
      .parse(WRANGLER_DOC);
    const titles = APP.features.map((f) => f.title);
    for (const binding of doc.durable_objects.bindings) {
      expect(titles).toContain(`Durable Object ${binding.name}`);
    }
    expect(
      workerAppOf('w.toml', {
        main: 'w.ts',
        durable_objects: { bindings: [{ name: 'A', class_name: 'A' }] },
        migrations: [{ new_sqlite_classes: ['A'] }],
      }).features
    ).toEqual([
      {
        kind: 'durable-object',
        title: 'Durable Object A',
        detail: 'A · SQLite',
        stateful: true,
      },
    ]);
  });
});

describe('system overview', () => {
  test('has a lane per environment plus the global stacks', () => {
    expect(SYSTEM.lanes.map((l) => l.id)).toEqual([
      'global',
      ...MODEL.envs.map((e) => e.env),
    ]);
    expect(SYSTEM.lanes[0]?.panels.map((p) => p.title)).toEqual(
      MODEL.globals.map((s) => s.stack)
    );
  });

  test('each environment runs foundation → Worker → edge → endpoints', () => {
    for (const env of MODEL.envs) {
      const lane = SYSTEM.lanes.find((l) => l.id === env.env);
      expect(lane?.panels.map((p) => p.id)).toEqual([
        `${env.env}-foundation`,
        `${env.env}-worker`,
        `${env.env}-edge`,
        `${env.env}-endpoints`,
      ]);
      expect(lane?.links.map((l) => l.from)).toEqual([0, 1, 2]);
    }
  });

  test('production is applied and released by a workflow', () => {
    const lane = SYSTEM.lanes.find((l) => l.id === 'prd');
    const verbs = (id: string) =>
      lane?.panels.find((p) => p.id === id)?.chips.map((c) => c.verb) ?? [];
    expect(verbs('prd-foundation')).toContain('apply');
    expect(verbs('prd-edge')).toContain('apply');
    expect(verbs('prd-worker')).toContain('release');
  });

  test('environment stacks show what they use from the global stacks', () => {
    const foundation = SYSTEM.lanes
      .find((l) => l.id === 'prd')
      ?.panels.find((p) => p.id === 'prd-foundation');
    expect(foundation?.uses).toContain('bootstrap · Grafana Cloud stack');
  });

  test('is drawn on the page and byte-identical on every render', () => {
    const html = renderInfraMap(MODEL, { digest: 'test', system: SYSTEM });
    expect(html).toContain('<section id="overview">');
    for (const lane of SYSTEM.lanes)
      expect(html).toContain(`id="lane-${lane.id}"`);
    for (const w of WORKFLOWS)
      expect(html).toContain(`.github/workflows/${w.file}`);
    expect(
      renderInfraMap(MODEL, { digest: 'test', system: systemOf(MODEL) })
    ).toBe(html);
  });
});
