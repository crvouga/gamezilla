#!/usr/bin/env bun
// @io-wall-ok process environment
import { homedir } from 'node:os';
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

function requiredFlag(args: ParsedArgs, name: string): string {
  const value = args.flags.get(name);
  if (value === undefined || value.trim() === '')
    throw new Error(`${args.command} needs --${name} <text>`);
  return value;
}

const USAGE = [
  'usage: bun libs/tools-harness-ts/scripts/factory.ts <command>',
  '  init | status | prompt',
  '  next [--role worker|planner] [--platform <name>] [--cli <name>] [--model <name>] [--vendor <name>]',
  '  heartbeat | submit [--propose-protected] [--platform <name>] [--cli <name>] [--model <name>] [--vendor <name>]',
  '  release --reason <text>',
  '  close-fixed <issue> --evidence <text>',
  '  plan-submit <goal> --file <plan.json>',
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
  reap: async (deps) => {
    const report = await reap(deps, await deps.gh.openPulls());
    const message =
      report.disarmed.length > 0
        ? `freed ${String(report.deleted.length)} locks and disarmed ${String(report.disarmed.length)} pull requests`
        : `freed ${String(report.deleted.length)} locks`;
    return {
      code: 0,
      data: { ok: true, ...report },
      message,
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
      log: (line) => {
        process.stderr.write(`${line}\n`);
      },
    })
  );
  process.stdout.write(`${JSON.stringify(outcome.data, null, 2)}\n`);
  process.stderr.write(`${outcome.message}\n`);
  process.exit(outcome.code);
}
