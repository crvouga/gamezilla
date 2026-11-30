/**
 * The system overview as data: one lane for delivery, one for the global
 * stacks and one per environment, each a row of panels that list what they
 * hold, which workflow changes them and what they use from the global
 * stacks. Everything is derived from the OpenTofu model, the workflows and
 * the Worker's wrangler file; `infra-render-system` only draws it.
 */

import { compareText } from './hcl-value';
import type { DeliveryAction, DeliveryWorkflow, Verb } from './infra-delivery';
import { deliveryActions } from './infra-delivery';
import type {
  EnvModel,
  InfraModel,
  NodeModel,
  StackModel,
} from './infra-model-types';
import { nodeLabel } from './infra-render-cards';
import { moduleAnchor, stackAnchor } from './infra-render-text';
import type { WorkerApp } from './infra-worker-app';

export type SystemRow = {
  readonly logo: string;
  readonly name: string;
  readonly detail: string;
  readonly count: number | null;
  readonly stateful: boolean;
  readonly href: string | null;
};

export type SystemChip = { readonly verb: Verb; readonly label: string };

export type SystemPanel = {
  readonly id: string;
  readonly title: string;
  readonly subtitle: string;
  readonly logo: string;
  readonly href: string | null;
  readonly tone: 'managed' | 'external';
  readonly rows: readonly SystemRow[];
  readonly chips: readonly SystemChip[];
  readonly uses: readonly string[];
};

export type SystemLane = {
  readonly id: string;
  readonly title: string;
  readonly note: string;
  readonly chips: readonly SystemChip[];
  readonly panels: readonly SystemPanel[];
  /** Arrows between neighbouring panels: index i → i + 1, with a label. */
  readonly links: readonly { from: number; label: string }[];
};

export type SystemOverview = {
  /** Repository path of the wrangler file the Worker panels read. */
  readonly workerFile: string;
  readonly workflows: readonly DeliveryWorkflow[];
  readonly lanes: readonly SystemLane[];
};

/** "released by Release" for routine runs, "Infra destroys it on request" otherwise. */
const PASSIVE: Readonly<Record<Verb, string>> = {
  apply: 'applied by',
  release: 'released by',
  rollback: 'rolled back by',
  destroy: 'destroyed by',
  retire: 'old Workers retired by',
  check: 'checked by',
};

const ACTIVE: Readonly<Record<Verb, string>> = {
  apply: 'applies it',
  release: 'releases it',
  rollback: 'rolls it back',
  destroy: 'destroys it',
  retire: 'retires old Workers',
  check: 'checks it',
};

function chipFor(
  workflow: DeliveryWorkflow,
  action: DeliveryAction
): SystemChip {
  const label = action.manual
    ? `${workflow.name} ${ACTIVE[action.verb]} on request`
    : `${PASSIVE[action.verb]} ${workflow.name}`;
  return { verb: action.verb, label };
}

function chipsFor(
  workflows: readonly DeliveryWorkflow[],
  target: string,
  env: string | null
): SystemChip[] {
  const seen = new Set<string>();
  const chips: SystemChip[] = [];
  for (const { workflow, action } of deliveryActions(workflows)) {
    if (action.target !== target || action.env !== env) continue;
    const chip = chipFor(workflow, action);
    if (seen.has(chip.label)) continue;
    seen.add(chip.label);
    chips.push(chip);
  }
  return chips;
}

function shown(node: NodeModel): boolean {
  return node.mode === 'managed' && node.category !== 'Plumbing';
}

function instanceCount(node: NodeModel): number {
  return node.expansion === 'unknown' ? 1 : node.instances.length;
}

/** Distinct resource titles, most frequent first. */
function titlesOf(nodes: readonly NodeModel[]): string {
  const counts = new Map<string, number>();
  for (const n of nodes) counts.set(n.title, (counts.get(n.title) ?? 0) + 1);
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || compareText(a[0], b[0]))
    .map(([title]) => title)
    .join(', ');
}

function dominantLogo(nodes: readonly NodeModel[]): string {
  const counts = new Map<string, number>();
  for (const n of nodes) counts.set(n.logo, (counts.get(n.logo) ?? 0) + 1);
  const sorted = [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || compareText(a[0], b[0])
  );
  return sorted[0]?.[0] ?? 'opentofu';
}

function stackRows(env: string | null, stack: StackModel): SystemRow[] {
  const rows: SystemRow[] = [];
  const byTitle = new Map<string, NodeModel[]>();
  for (const node of stack.nodes.filter((n) => n.group === '' && shown(n))) {
    byTitle.set(node.title, [...(byTitle.get(node.title) ?? []), node]);
  }
  for (const [title, nodes] of byTitle) {
    rows.push({
      logo: dominantLogo(nodes),
      name: title,
      detail: nodes.map(nodeLabel).join(', '),
      count: nodes.reduce((sum, n) => sum + instanceCount(n), 0),
      stateful: nodes.some((n) => n.stateful),
      href: `#${moduleAnchor(env, stack.stack, '')}`,
    });
  }
  for (const module of stack.modules) {
    const nodes = stack.nodes.filter(
      (n) => n.group === module.name && shown(n)
    );
    if (nodes.length === 0) continue;
    rows.push({
      logo: dominantLogo(nodes),
      name: module.name,
      detail: titlesOf(nodes),
      count: nodes.reduce((sum, n) => sum + instanceCount(n), 0),
      stateful: nodes.some((n) => n.stateful),
      href: `#${moduleAnchor(env, stack.stack, module.name)}`,
    });
  }
  return rows;
}

function labelsOf(node: NodeModel): string {
  return node.instances.map((i) => i.label ?? '').join('|');
}

/**
 * What an environment stack takes from the global stacks: a data lookup of
 * something a global stack manages (same type and name), or a global
 * resource with an instance keyed by this environment.
 */
function usesOf(
  env: string,
  stack: StackModel,
  globals: readonly StackModel[]
): string[] {
  const uses = new Set<string>();
  for (const global of globals) {
    for (const managed of global.nodes.filter(shown)) {
      const looked = stack.nodes.some(
        (n) =>
          n.mode === 'data' &&
          n.type === managed.type &&
          labelsOf(n) === labelsOf(managed)
      );
      const keyed = managed.instances.some((i) => i.key === env);
      if (looked || (keyed && stack.stack === 'foundation')) {
        uses.add(`${global.stack} · ${managed.title}`);
      }
    }
  }
  return [...uses].sort(compareText);
}

function facts(stack: StackModel): string {
  const managed = stack.nodes.filter(shown);
  const instances = managed.reduce((sum, n) => sum + instanceCount(n), 0);
  return `${managed.length} resources · ${instances} instances`;
}

function stackPanel(
  env: string | null,
  stack: StackModel,
  context: {
    workflows: readonly DeliveryWorkflow[];
    globals: readonly StackModel[];
  }
): SystemPanel {
  const rows = stackRows(env, stack);
  return {
    id: `${env ?? 'global'}-${stack.stack}`,
    title: stack.stack,
    subtitle: facts(stack),
    logo: dominantLogo(stack.nodes.filter(shown)),
    href: `#${stackAnchor(env, stack.stack)}`,
    tone: 'managed',
    rows,
    chips: chipsFor(context.workflows, stack.stack, env),
    uses: env === null ? [] : usesOf(env, stack, context.globals),
  };
}

function workerPanel(
  env: EnvModel,
  app: WorkerApp,
  workflows: readonly DeliveryWorkflow[]
): SystemPanel {
  return {
    id: `${env.env}-worker`,
    title: env.worker ?? 'Worker',
    subtitle: `wrangler · ${app.file}`,
    logo: 'cloudflare-workers',
    href: null,
    tone: 'external',
    rows: app.features.map((f) => ({
      logo: 'cloudflare-workers',
      name: f.title,
      detail: f.detail,
      count: null,
      stateful: f.stateful,
      href: null,
    })),
    chips: chipsFor(workflows, 'worker', env.env),
    uses: [],
  };
}

const HOST_LABELS: Readonly<Record<string, string>> = {
  apex: 'Apex',
  web: 'Web',
  api: 'API',
  broker: 'Realtime broker',
  auth: 'Sign-in callback',
};

function endpointsPanel(env: EnvModel): SystemPanel {
  const hosts = Object.entries(env.hosts);
  return {
    id: `${env.env}-endpoints`,
    title: 'Public endpoints',
    subtitle: `${hosts.length} hostnames people reach`,
    logo: 'cloudflare',
    href: `#endpoints-${env.env}`,
    tone: 'external',
    rows: hosts.map(([key, host]) => ({
      logo: key === 'broker' ? 'aws' : 'cloudflare-workers',
      name: HOST_LABELS[key] ?? key,
      detail: key === 'broker' ? `wss://${host}/mqtt` : host,
      count: null,
      stateful: false,
      href: null,
    })),
    chips: [],
    uses: [],
  };
}

function envLane(
  env: EnvModel,
  context: {
    workflows: readonly DeliveryWorkflow[];
    globals: readonly StackModel[];
    app: WorkerApp;
  }
): SystemLane {
  const stack = (name: string) => env.stacks.find((s) => s.stack === name);
  const foundation = stack('foundation');
  const edge = stack('edge');
  const panels: SystemPanel[] = [];
  const links: { from: number; label: string }[] = [];
  if (foundation !== undefined)
    panels.push(stackPanel(env.env, foundation, context));
  if (env.worker !== null) {
    if (panels.length > 0)
      links.push({ from: panels.length - 1, label: 'secrets' });
    panels.push(workerPanel(env, context.app, context.workflows));
  }
  if (edge !== undefined) {
    if (env.worker !== null)
      links.push({ from: panels.length - 1, label: 'domains' });
    panels.push(stackPanel(env.env, edge, context));
  }
  links.push({ from: panels.length - 1, label: 'serves' });
  panels.push(endpointsPanel(env));
  return {
    id: env.env,
    title: env.displayName,
    note: `${env.protection} · envs/${env.env}.tfvars.json`,
    chips: chipsFor(context.workflows, 'env', env.env),
    panels,
    links,
  };
}

export function systemOverview(
  model: InfraModel,
  workflows: readonly DeliveryWorkflow[],
  app: WorkerApp
): SystemOverview {
  const context = { workflows, globals: model.globals, app };
  const global: SystemLane = {
    id: 'global',
    title: 'Global',
    note: 'applied once for the whole project',
    chips: [],
    panels: model.globals.map((s) => stackPanel(null, s, context)),
    links: [],
  };
  return {
    workerFile: app.file,
    workflows,
    lanes: [global, ...model.envs.map((env) => envLane(env, context))],
  };
}
