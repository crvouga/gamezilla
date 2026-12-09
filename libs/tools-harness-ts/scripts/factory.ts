#!/usr/bin/env bun
// @io-wall-ok process environment timers
import { availableParallelism, homedir } from 'node:os';
import type { FactoryDeps } from './factory-context';
import { realDeps } from './factory-deps';
import { readText } from './factory-files';
import { reap, updateBehind } from './factory-housekeeping';
import { closeFixed, heartbeat, release } from './factory-lifecycle';
import { next } from './factory-next';
import { errorText, failed, type Outcome } from './factory-outcome';
import { planSubmit } from './factory-plan';
import {
  detectMeteredEnvKeys,
  mergeProvenance,
  resolveProvenance,
} from './factory-provenance';
import {
  type ReviewDecision,
  type ReviewOptions,
  review,
} from './factory-review';
import { init, status } from './factory-status';
import { submit } from './factory-submit';

export type ParsedArgs = {
  readonly command: string;
  readonly positional: readonly string[];
  readonly flags: ReadonlyMap<string, string>;
};

const BOOLEAN_FLAGS = new Set(['help', 'propose-protected']);

export function parseArgs(argv: readonly string[]): ParsedArgs {
  const positional: string[] = [];
  const flags = new Map<string, string>();
  const pending = { name: '' };
  for (const arg of argv) {
    if (pending.name !== '') {
      flags.set(pending.name, arg);
      pending.name = '';
    } else if (arg.startsWith('--')) {
      const [name = '', value] = arg.slice(2).split(/=(.*)/s);
      if (value !== undefined || BOOLEAN_FLAGS.has(name))
        flags.set(name, value ?? 'true');
      else pending.name = name;
    } else positional.push(arg);
  }
  if (pending.name !== '') throw new Error(`--${pending.name} needs a value`);
  const [command = 'help', ...rest] = positional;
  return { command, positional: rest, flags };
}

function numberArg(args: ParsedArgs): number {
  const value = Number(args.positional[0]);
  if (!Number.isSafeInteger(value) || value <= 0)
    throw new Error(`${args.command} needs an issue number`);
  return value;
}

function optionalNumberArg(args: ParsedArgs): number | undefined {
  const raw = args.positional[0];
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value <= 0)
    throw new Error(`${args.command} needs a valid pull request number`);
  return value;
}

function requiredFlag(args: ParsedArgs, name: string): string {
  const value = args.flags.get(name);
  if (value === undefined || value.trim() === '')
    throw new Error(`${args.command} needs --${name} <text>`);
  return value;
}

function reviewOptions(deps: FactoryDeps, args: ParsedArgs): ReviewOptions {
  const pull = optionalNumberArg(args);
  const rawDecision = args.flags.get('decision');
  if (
    rawDecision !== undefined &&
    rawDecision !== 'approve' &&
    rawDecision !== 'request-changes'
  )
    throw new Error('--decision must be approve or request-changes');
  const decision: ReviewDecision | undefined = rawDecision;
  const comment = args.flags.get('comment');
  return {
    ...(pull === undefined ? {} : { pull }),
    ...(decision === undefined ? {} : { decision }),
    ...(comment === undefined ? {} : { comment }),
    provenance: mergeProvenance(deps.provenance, args.flags),
  };
}

const USAGE = [
  'usage: bun libs/tools-harness-ts/scripts/factory.ts <command>',
  '  init | status | prompt',
  '  next [--role worker|planner] [--platform <name>] [--cli <name>] [--model <name>] [--vendor <name>]',
  '  heartbeat | submit [--propose-protected] [--platform <name>] [--cli <name>] [--model <name>] [--vendor <name>]',
  '  release --reason <text>',
  '  close-fixed <issue> --evidence <text>',
  '  plan-submit <goal> --file <plan.json>',
  '  review [<pull>] [--decision approve|request-changes --comment <text>] [--platform <name>] [--cli <name>] [--model <name>] [--vendor <name>]',
  '  reap | update-behind',
].join('\n');

type Handler = (deps: FactoryDeps, args: ParsedArgs) => Promise<Outcome>;

const HANDLERS: Readonly<Record<string, Handler>> = {
  init: (deps) => init(deps),
  status: (deps) => status(deps),
  prompt: async (deps) => ({
    code: 0,
    data: { ok: true, prompt: deps.instructions.harnessPrompt.join('\n') },
    message: deps.instructions.harnessPrompt.join('\n'),
  }),
  next: (deps, args) => {
    const role = args.flags.get('role') ?? 'worker';
    if (role !== 'worker' && role !== 'planner')
      throw new Error('--role must be worker or planner');
    return next(deps, role, mergeProvenance(deps.provenance, args.flags));
  },
  heartbeat: (deps) => heartbeat(deps),
  submit: (deps, args) =>
    submit(deps, {
      proposeProtected: args.flags.has('propose-protected'),
      provenance: mergeProvenance(deps.provenance, args.flags),
    }),
  release: (deps, args) => release(deps, requiredFlag(args, 'reason')),
  'close-fixed': (deps, args) =>
    closeFixed(deps, numberArg(args), requiredFlag(args, 'evidence')),
  'plan-submit': (deps, args) =>
    planSubmit(deps, numberArg(args), readText(requiredFlag(args, 'file'))),
  review: (deps, args) => review(deps, reviewOptions(deps, args)),
  reap: async (deps) => {
    const report = await reap(deps, await deps.gh.openPulls());
    const parts = [`freed ${String(report.deleted.length)} locks`];
    if (report.disarmed.length > 0)
      parts.push(`disarmed ${String(report.disarmed.length)} pull requests`);
    if (report.parked.length > 0)
      parts.push(`parked ${String(report.parked.length)} issues in triage`);
    return {
      code: 0,
      data: { ok: true, ...report },
      message: parts.join(', '),
    };
  },
  'update-behind': async (deps) => {
    const updated = await updateBehind(deps, await deps.gh.openPulls());
    return {
      code: 0,
      data: { ok: true, updated },
      message: `updated ${String(updated.length)} pull requests`,
    };
  },
};

export async function runFactory(
  argv: readonly string[],
  makeDeps: () => FactoryDeps
): Promise<Outcome> {
  try {
    const args = parseArgs(argv);
    const handler = HANDLERS[args.command];
    if (handler === undefined || args.flags.has('help'))
      return {
        code: args.command === 'help' ? 0 : 1,
        data: { ok: args.command === 'help', usage: USAGE },
        message: USAGE,
      };
    return await handler(makeDeps(), args);
  } catch (error) {
    return failed(errorText(error));
  }
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  const parsed = parseArgs(argv);
  const outcome = await runFactory(argv, () =>
    realDeps({
      provenance: mergeProvenance(
        resolveProvenance(parsed.flags, process.env),
        parsed.flags
      ),
      meteredEnvKeys: detectMeteredEnvKeys(process.env),
      home: homedir(),
      cwd: process.cwd(),
      cpus: availableParallelism(),
      schedule: (ms, run) => {
        const timer = setInterval(run, ms);
        timer.unref();
        return () => {
          clearInterval(timer);
        };
      },
      log: (line) => {
        process.stderr.write(`${line}\n`);
      },
    })
  );
  process.stdout.write(`${JSON.stringify(outcome.data, null, 2)}\n`);
  process.stderr.write(`${outcome.message}\n`);
  process.exit(outcome.code);
}
