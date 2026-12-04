import { drainWorklist } from './bounded-worklist';
import { type Frame, runFrames } from './explicit-frames';
import type { Ref } from './hcl-refs';
import { bodyRefs, exprRefs } from './hcl-refs';
import type { ResourceEntry, Scope } from './infra-scope';

export type ScopedEntry = {
  readonly scope: Scope;
  readonly entry: ResourceEntry;
};

export type GraphEdge = { readonly from: string; readonly to: string };

const MAX_SCOPES = 100_000;
const STEP_LIMIT = 10_000_000;

export function scopesOf(root: Scope): Scope[] {
  const out: Scope[] = [];
  drainWorklist(
    [root],
    (scope) => {
      out.push(scope);
      return [...scope.children.values()];
    },
    MAX_SCOPES
  );
  return out;
}

export function entriesOf(root: Scope): ScopedEntry[] {
  return scopesOf(root).flatMap((scope) =>
    scope.resources.map((entry) => ({ scope, entry }))
  );
}

type Demand = { readonly refs: readonly Ref[]; readonly scope: Scope };

type Target =
  | { readonly kind: 'known'; readonly ids: ReadonlySet<string> }
  | { readonly kind: 'memo'; readonly key: string; readonly demand: Demand };

type Resolution = Frame<Demand, ReadonlySet<string>>;

function known(ids: Iterable<string>): Target {
  return { kind: 'known', ids: new Set(ids) };
}

class Resolver {
  private readonly memo = new Map<string, ReadonlySet<string>>();

  resolve(refs: readonly Ref[], scope: Scope): ReadonlySet<string> {
    return runFrames(
      this.resolveFrame(refs, scope),
      (demand) => this.resolveFrame(demand.refs, demand.scope),
      STEP_LIMIT
    );
  }

  private *resolveFrame(refs: readonly Ref[], scope: Scope): Resolution {
    const out = new Set<string>();
    for (const ref of refs) {
      const target = this.target(ref, scope);
      const ids =
        target.kind === 'known'
          ? target.ids
          : yield* this.memoized(target.key, target.demand);
      for (const id of ids) out.add(id);
    }
    return out;
  }

  private *memoized(key: string, demand: Demand): Resolution {
    const hit = this.memo.get(key);
    if (hit !== undefined) return hit;
    this.memo.set(key, new Set());
    const value = yield demand;
    this.memo.set(key, value);
    return value;
  }

  private target(ref: Ref, scope: Scope): Target {
    const [first, second] = ref.path;
    const prefix = scope.path.map((s) => `module.${s}.`).join('');
    switch (ref.root) {
      case 'var':
        return this.variableTarget(first, scope);
      case 'local':
        return this.localTarget(first, scope);
      case 'module':
        return this.moduleTarget(first, second, scope);
      case 'data':
        return known(
          first !== undefined && second !== undefined
            ? [`${prefix}data.${first}.${second}`]
            : []
        );
      default:
        return known(
          first !== undefined && this.owns(scope, ref.root, first)
            ? [`${prefix}${ref.root}.${first}`]
            : []
        );
    }
  }

  private owns(scope: Scope, type: string, name: string): boolean {
    return scope.resources.some(
      (r) => r.mode === 'managed' && r.type === type && r.name === name
    );
  }

  private variableTarget(name: string | undefined, scope: Scope): Target {
    if (name === undefined || scope.parent === null) return known([]);
    const arg = scope.args.get(name);
    if (arg === undefined) return known([]);
    return {
      kind: 'memo',
      key: `${scope.id}|var|${name}`,
      demand: { refs: exprRefs(arg), scope: scope.parent },
    };
  }

  private localTarget(name: string | undefined, scope: Scope): Target {
    const located =
      name === undefined ? undefined : scope.config.locals.get(name);
    if (located === undefined) return known([]);
    return {
      kind: 'memo',
      key: `${scope.id}|local|${name}`,
      demand: { refs: exprRefs(located.value), scope },
    };
  }

  private moduleTarget(
    name: string | undefined,
    output: string | undefined,
    scope: Scope
  ): Target {
    const child = name === undefined ? undefined : scope.children.get(name);
    if (child === undefined) return known([]);
    if (output === undefined) {
      return known(child.resources.map((r) => r.address));
    }
    const expr = child.config.outputs
      .get(output)
      ?.value.body.attributes.get('value');
    if (expr === undefined) return known([]);
    return {
      kind: 'memo',
      key: `${child.id}|output|${output}`,
      demand: { refs: exprRefs(expr), scope: child },
    };
  }
}

export function graphEdges(root: Scope): GraphEdge[] {
  const resolver = new Resolver();
  const edges = new Map<string, GraphEdge>();
  for (const { scope, entry } of entriesOf(root)) {
    const targets = resolver.resolve(bodyRefs(entry.body), scope);
    for (const from of targets) {
      if (from === entry.address) continue;
      edges.set(`${from}->${entry.address}`, { from, to: entry.address });
    }
  }
  return [...edges.values()];
}
