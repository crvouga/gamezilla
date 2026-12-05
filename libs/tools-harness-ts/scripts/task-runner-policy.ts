export type Scripts = Readonly<Record<string, string>>;
export type TurboTask = {
  readonly cache?: boolean;
  readonly inputs?: readonly string[];
  readonly outputs?: readonly string[];
};
export type TurboTasks = Readonly<Record<string, TurboTask>>;

export const ROOT_TERMINAL_COMMANDS: Readonly<Record<string, string>> = {
  'factory:setup':
    'interactive gh-aw software factory prerequisite setup runs gh login, prompts for secrets, and configures GitHub repository settings',
  obs: 'its stdout is the data agents parse (`--json`)',
  own: 'supervises an arbitrary command it is handed',
  psql: 'an interactive SQL prompt',
  'secrets:login':
    'interactive Infisical login reads the terminal and receives a browser callback',
  'secrets:seed': 'reads each secret from the terminal, or from a pipe',
  'secrets:turbo-token': 'ends in `turbo login`, which needs the terminal',
  'sims:open': 'an interactive simulator picker',
};

export const TURBO_ENTRY_PROGRAMS = [
  'libs/tools-harness-ts/scripts/turbo-ci-run.ts',
  'libs/tools-harness-ts/scripts/verify-local.ts',
  'apps/product-ts/scripts/dev-run.ts',
] as const;

const LAUNCHER_PREFIXES = [
  'bun run libs/secrets-server-ts/scripts/secrets-run.ts --fixture --isolated -- ',
  'bun run libs/secrets-server-ts/scripts/secrets-run.ts --fixture -- ',
  'bun run libs/secrets-server-ts/scripts/secrets-run.ts -- ',
  'bun run own -- ',
] as const;

const AGGREGATORS = new Set(['//#verify']);

const PACKAGE_MANAGER_HOOKS = new Set([
  'preinstall',
  'install',
  'postinstall',
  'prepare',
  'prepack',
  'postpack',
  'prepublishOnly',
]);

const ENV_ASSIGNMENT = /^[A-Z][A-Z0-9_]*=\S+\s+/;

function stripEnvironment(command: string): string {
  let rest = command.trim();
  const limit = rest.length;
  for (let pass = 0; pass <= limit; pass++) {
    const assignment = ENV_ASSIGNMENT.exec(rest);
    const prefix = LAUNCHER_PREFIXES.find((wrapper) =>
      rest.startsWith(wrapper)
    );
    if (assignment !== null) rest = rest.slice(assignment[0].length);
    else if (prefix !== undefined) rest = rest.slice(prefix.length);
    else return rest;
  }
  return rest;
}

function scriptCalls(command: string, scripts: Scripts): readonly string[] {
  const calls: string[] = [];
  for (const match of command.matchAll(
    /\b(?:bun|npm|pnpm|yarn)\s+run\s+((?:--?[\w-]+(?:[= ]\S+)?\s+)*)([^\s-]\S*)/g
  )) {
    const name = match[2] ?? '';
    if (Object.hasOwn(scripts, name)) calls.push(name);
  }
  return calls;
}

function compositionViolations(
  name: string,
  command: string,
  scripts: Scripts
): readonly string[] {
  const out: string[] = [];
  if (/(?:^|\s)--(?:filter|cwd)(?:[=\s]|$)/.test(command))
    out.push(
      `\`${name}\` runs a script in another package (--filter / --cwd) — name that task in turbo.json (dependsOn) or run it with \`turbo run <package>#<task>\``
    );
  else
    for (const called of scriptCalls(command, scripts))
      out.push(
        `\`${name}\` runs the script \`${called}\` — a script never runs a script: make it a dependsOn in turbo.json`
      );
  if (/(?<!&)&(?!&)/.test(command.replace(/[<>]&|&>/g, '')))
    out.push(
      `\`${name}\` backgrounds a process (&) — processes that run side by side are Turborepo tasks`
    );
  return out;
}

function hookViolations(scripts: Scripts): readonly string[] {
  return Object.keys(scripts).flatMap((name) => {
    if (PACKAGE_MANAGER_HOOKS.has(name)) return [];
    const hooked = /^(?:pre|post)(.+)$/.exec(name)?.[1];
    return hooked !== undefined && Object.hasOwn(scripts, hooked)
      ? [
          `\`${name}\` runs around \`${hooked}\` as a package-manager hook — that order belongs in turbo.json (dependsOn)`,
        ]
      : [];
  });
}

export function packageScriptViolations(args: {
  readonly pkg: string;
  readonly scripts: Scripts;
}): readonly string[] {
  const scripts = args.scripts;
  return [
    ...hookViolations(scripts),
    ...Object.entries(scripts).flatMap(([name, command]) => [
      ...compositionViolations(name, command, scripts),
      ...(/(?:^|[\s;&|])(?:bunx\s+(?:--no-install\s+)?)?turbo(?:\s|$)/.test(
        command
      )
        ? [
            `\`${name}\` starts turbo — only a root script does; inside a task, say what it needs in turbo.json`,
          ]
        : []),
    ]),
  ];
}

type RootScript =
  | { readonly kind: 'launcher'; readonly tasks: readonly string[] }
  | { readonly kind: 'entry' }
  | { readonly kind: 'alias'; readonly of: string }
  | { readonly kind: 'body' }
  | { readonly kind: 'terminal' }
  | { readonly kind: 'outside' };

function classifyRoot(
  name: string,
  command: string,
  scripts: Scripts,
  tasks: TurboTasks
): RootScript {
  const bare = stripEnvironment(command);
  const turbo = /^turbo run (.+)$/.exec(bare);
  if (turbo !== null) {
    const words = (turbo[1] ?? '').split(/\s+/);
    const flags = words.findIndex((word) => word.startsWith('-'));
    return {
      kind: 'launcher',
      tasks: flags === -1 ? words : words.slice(0, flags),
    };
  }
  if (Object.hasOwn(tasks, `//#${name}`) && !AGGREGATORS.has(`//#${name}`))
    return { kind: 'body' };
  if (
    TURBO_ENTRY_PROGRAMS.some(
      (program) =>
        bare === `bun run ${program}` || bare.startsWith(`bun run ${program} `)
    )
  )
    return { kind: 'entry' };
  const alias = /^bun run (?:--silent )?(\S+)$/.exec(bare);
  if (alias?.[1] !== undefined && Object.hasOwn(scripts, alias[1]))
    return { kind: 'alias', of: alias[1] };
  if (Object.hasOwn(ROOT_TERMINAL_COMMANDS, name)) return { kind: 'terminal' };
  return { kind: 'outside' };
}

function taskIsDeclared(id: string, tasks: TurboTasks): boolean {
  if (Object.hasOwn(tasks, id)) return true;
  const generic = id.includes('#') ? id.slice(id.indexOf('#') + 1) : id;
  return !id.startsWith('//#') && Object.hasOwn(tasks, generic);
}

function outsideViolation(name: string): string {
  return `\`${name}\` runs outside Turborepo — move its command to \`task:${name}\`, declare \`//#task:${name}\` in turbo.json, and make \`${name}\` \`turbo run //#task:${name} --\``;
}

function launcherViolations(
  name: string,
  command: string,
  taskIds: readonly string[],
  tasks: TurboTasks
): string[] {
  if (/&&|\|\||[;|]|(?<!&)&(?!&)/.test(command))
    return [
      `\`${name}\` chains commands around turbo — a launcher is one \`turbo run\`; the order of its tasks is dependsOn`,
    ];
  const out: string[] = [];
  if (taskIds.length === 0)
    out.push(`\`${name}\` runs turbo without naming a task`);
  for (const task of taskIds) {
    if (!taskIsDeclared(task, tasks))
      out.push(
        `\`${name}\` runs \`${task}\`, which turbo.json does not declare`
      );
  }
  return out;
}

function bodyViolations(
  name: string,
  command: string,
  scripts: Scripts,
  kinds: ReadonlyMap<string, RootScript>
): string[] {
  const out = [...compositionViolations(name, command, scripts)];
  const own = /^task:(.+)$/.exec(name)?.[1];
  if (own === undefined) return out;
  const launcher = kinds.get(own);
  if (launcher?.kind !== 'launcher' || !launcher.tasks.includes(`//#${name}`))
    out.push(
      `\`${name}\` is the body of the command \`${own}\`, but \`${own}\` does not run \`//#${name}\``
    );
  return out;
}

type RootView = {
  readonly scripts: Scripts;
  readonly tasks: TurboTasks;
  readonly kinds: ReadonlyMap<string, RootScript>;
};

function rootKindViolations(
  name: string,
  kind: RootScript,
  view: RootView
): readonly string[] {
  const { scripts, tasks, kinds } = view;
  if (kind.kind === 'outside') return [outsideViolation(name)];
  if (kind.kind === 'launcher')
    return launcherViolations(name, scripts[name] ?? '', kind.tasks, tasks);
  if (kind.kind === 'alias') {
    const target = kinds.get(kind.of)?.kind;
    return target === 'body' || target === 'outside'
      ? [
          `\`${name}\` runs the task body \`${kind.of}\` directly — run it through turbo (\`turbo run //#${kind.of}\`)`,
        ]
      : [];
  }
  if (kind.kind === 'body')
    return bodyViolations(name, scripts[name] ?? '', scripts, kinds);
  return [];
}

function terminalViolations(scripts: Scripts): string[] {
  return Object.keys(ROOT_TERMINAL_COMMANDS)
    .filter((name) => !Object.hasOwn(scripts, name))
    .map(
      (name) =>
        `\`${name}\` is listed as a terminal command but is not a root script — remove it from ROOT_TERMINAL_COMMANDS`
    );
}

export function rootScriptViolations(args: {
  readonly scripts: Scripts;
  readonly tasks: TurboTasks;
}): readonly string[] {
  const { scripts, tasks } = args;
  const kinds = new Map(
    Object.entries(scripts).map(([name, command]) => [
      name,
      classifyRoot(name, command, scripts, tasks),
    ])
  );
  const out: string[] = [];
  for (const [name, kind] of kinds)
    out.push(...rootKindViolations(name, kind, { scripts, tasks, kinds }));
  return [...out, ...terminalViolations(scripts), ...hookViolations(scripts)];
}

export function taskCachingViolations(tasks: TurboTasks): readonly string[] {
  return Object.entries(tasks).flatMap(([id, task]) => {
    if (task.cache === false || AGGREGATORS.has(id)) return [];
    const missing = (['inputs', 'outputs'] as const).filter(
      (key) => task[key] === undefined
    );
    return missing.length === 0
      ? []
      : [
          `\`${id}\` is cached without declaring its ${missing.join(' and ')} — say what it reads and writes, or set \`"cache": false\` if it acts on the world`,
        ];
  });
}
