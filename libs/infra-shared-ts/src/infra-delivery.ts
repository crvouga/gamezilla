/**
 * How infrastructure changes reach the providers: the GitHub Actions
 * workflows, what starts each one, and what each job does to which stack or
 * Worker. Derived from the parsed workflow files and the infra package's
 * task table (`apply:<task>` → `--stack <stack>`), so a new job shows up on
 * the map without anyone listing it here. Pure.
 */

import { z } from 'zod';
import { compareText } from './hcl-value';

export type Verb =
  | 'apply'
  | 'release'
  | 'rollback'
  | 'destroy'
  | 'retire'
  | 'check';

/** What a job does, to a stack (`bootstrap`…) or to the `worker`. */
export type DeliveryAction = {
  readonly verb: Verb;
  readonly target: string;
  /** The environment it acts on; null for the global stacks. */
  readonly env: string | null;
  /** The job runs only when a person asks for it. */
  readonly manual: boolean;
};

export type DeliveryJob = {
  readonly id: string;
  readonly name: string;
  readonly needs: readonly string[];
  readonly actions: readonly DeliveryAction[];
};

export type DeliveryWorkflow = {
  readonly file: string;
  readonly name: string;
  readonly triggers: readonly string[];
  readonly jobs: readonly DeliveryJob[];
};

export type WorkflowSource = { readonly file: string; readonly doc: unknown };

const Step = z.looseObject({
  run: z.string().optional(),
  if: z.union([z.string(), z.boolean()]).optional(),
});
const Job = z.looseObject({
  name: z.string().optional(),
  if: z.union([z.string(), z.boolean()]).optional(),
  needs: z.union([z.string(), z.array(z.string())]).optional(),
  env: z.record(z.string(), z.unknown()).optional(),
  steps: z.array(Step).optional(),
});
const On = z.looseObject({
  push: z
    .looseObject({
      branches: z.array(z.string()).optional(),
      paths: z.array(z.string()).optional(),
    })
    .nullish(),
  schedule: z.array(z.looseObject({ cron: z.string() })).nullish(),
});
const Workflow = z.looseObject({
  name: z.string().optional(),
  on: z.unknown().optional(),
  jobs: z.record(z.string(), Job),
});

type Rule = {
  readonly pattern: RegExp;
  readonly action: (
    match: RegExpMatchArray,
    stackOf: (task: string) => string | null
  ) => { verb: Verb; target: string; env?: string } | null;
};

/** Commands in a `run:` step that change or check deployed infrastructure. */
const RULES: readonly Rule[] = [
  {
    pattern: /@libs\/infra-server-ts#(apply|drift|destroy):([\w-]+)/g,
    action: (m, stackOf) => {
      const target = stackOf(`${m[1]}:${m[2]}`);
      if (target === null) return null;
      const verb = m[1] === 'drift' ? 'check' : (m[1] as 'apply' | 'destroy');
      return { verb, target };
    },
  },
  {
    pattern: /\bdeploy:local\b/g,
    action: () => ({ verb: 'release', target: 'worker' }),
  },
  {
    pattern: /scripts\/rollback\.ts/g,
    action: () => ({ verb: 'rollback', target: 'worker' }),
  },
  {
    pattern: /\bretire:workers\b/g,
    action: () => ({ verb: 'retire', target: 'worker' }),
  },
  {
    pattern: /\bhealth:local\b/g,
    action: () => ({ verb: 'check', target: 'worker' }),
  },
  {
    pattern: /\binfra:destroy\b[^\n]*--env\s+(\w+)/g,
    action: (m) => ({ verb: 'destroy', target: 'env', env: m[1] ?? '' }),
  },
];

const GLOBAL = new Set(['bootstrap', 'fleet']);

function triggersOf(on: unknown): string[] {
  const keys =
    typeof on === 'string'
      ? [on]
      : Array.isArray(on)
        ? on.map(String)
        : on !== null && typeof on === 'object'
          ? Object.keys(on)
          : [];
  const record = On.safeParse(on).data ?? {};
  return keys.map((key) => {
    if (key === 'push') {
      const push = record.push;
      const to = push?.branches ? ` to ${push.branches.join(', ')}` : '';
      return `push${to}${push?.paths ? ' (infra files)' : ''}`;
    }
    if (key === 'schedule') {
      const crons = record.schedule ?? [];
      return crons.map((c) => cronText(c.cron)).join(', ');
    }
    return TRIGGER_LABELS[key] ?? key.replace(/_/g, ' ');
  });
}

const pad = (n: string): string => n.padStart(2, '0');

/** A cron line in words for the common shapes; anything else verbatim. */
export function cronText(cron: string): string {
  const [min, hour, dom, month, dow] = cron.trim().split(/\s+/);
  const rest = `${dom} ${month} ${dow}`;
  const num = /^\d+$/;
  if (rest === '* * *') {
    if (min === '*' && hour === '*') return 'every minute';
    const every = /^\*\/(\d+)$/.exec(min ?? '');
    if (every && hour === '*') return `every ${every[1]} minutes`;
    if (num.test(min ?? '') && hour === '*')
      return `hourly at :${pad(min ?? '')}`;
    if (num.test(min ?? '') && num.test(hour ?? '')) {
      return `daily ${pad(hour ?? '')}:${pad(min ?? '')} UTC`;
    }
  }
  return `cron ${cron}`;
}

const TRIGGER_LABELS: Readonly<Record<string, string>> = {
  pull_request: 'pull request',
  workflow_dispatch: 'manual',
  workflow_call: 'called by a workflow',
  workflow_run: 'after a workflow',
};

/** A condition that holds only when a person sets a dispatch input. */
function onRequest(condition: string | boolean | undefined): boolean {
  if (typeof condition !== 'string') return false;
  const bare = condition.replace(/^\s*\$\{\{|\}\}\s*$/g, '');
  return bare.split('&&').some((part) => /^inputs\.[\w-]+$/.test(part.trim()));
}

function jobActions(
  job: z.infer<typeof Job>,
  stackOf: (task: string) => string | null
): DeliveryAction[] {
  const secretsEnv =
    typeof job.env?.['SECRETS_ENV'] === 'string'
      ? job.env['SECRETS_ENV']
      : null;
  const envOf = (target: string): string | null =>
    GLOBAL.has(target) || secretsEnv === 'shared' ? null : secretsEnv;
  const all = (job.steps ?? []).flatMap((step) => {
    const manual = onRequest(job.if) || onRequest(step.if);
    return stepFindings(step.run ?? '', stackOf).map((found) => ({
      verb: found.verb,
      target: found.target,
      env: found.env ?? envOf(found.target),
      manual,
    }));
  });
  const seen = new Set<string>();
  return all.filter((a) => {
    const key = `${a.verb}\u0000${a.target}\u0000${a.env}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

type Finding = { verb: Verb; target: string; env?: string };

function stepFindings(
  run: string,
  stackOf: (task: string) => string | null
): Finding[] {
  return RULES.flatMap((rule) =>
    [...run.matchAll(rule.pattern)]
      .map((match) => rule.action(match, stackOf))
      .filter((found): found is Finding => found !== null)
  );
}

const PackageScripts = z.looseObject({
  scripts: z.record(z.string(), z.string()).default({}),
});

/** The script table of a parsed `package.json`. */
export function scriptsOf(manifest: unknown): Record<string, string> {
  return PackageScripts.parse(manifest).scripts;
}

/**
 * `scripts` is the infra package's script table; `apply:x`, `drift:x` and
 * `destroy:x` resolve to the stack named by their `--stack` flag.
 */
export function deliveryOf(
  sources: readonly WorkflowSource[],
  scripts: Readonly<Record<string, string>>
): DeliveryWorkflow[] {
  const stackOf = (task: string): string | null =>
    /--stack\s+([\w-]+)/.exec(scripts[task] ?? '')?.[1] ?? null;
  return [...sources]
    .sort((a, b) => compareText(a.file, b.file))
    .map((source) => {
      const doc = Workflow.parse(source.doc);
      const jobs = Object.entries(doc.jobs).map(([id, job]) => ({
        id,
        name: job.name ?? id,
        needs: typeof job.needs === 'string' ? [job.needs] : (job.needs ?? []),
        actions: jobActions(job, stackOf),
      }));
      return {
        file: source.file,
        name: doc.name ?? source.file,
        triggers: triggersOf(doc.on),
        jobs,
      };
    });
}

/** Every action across the workflows, with the workflow that runs it. */
export function deliveryActions(
  workflows: readonly DeliveryWorkflow[]
): { workflow: DeliveryWorkflow; job: DeliveryJob; action: DeliveryAction }[] {
  return workflows.flatMap((workflow) =>
    workflow.jobs.flatMap((job) =>
      job.actions.map((action) => ({ workflow, job, action }))
    )
  );
}
