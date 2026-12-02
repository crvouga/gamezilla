#!/usr/bin/env bun
// @io-wall-ok filesystem process environment
import type { EnvFile } from '@libs/infra-shared-ts/env-file';
import { envFile } from '@libs/infra-shared-ts/envs';
import { ok, warn } from '@libs/secrets-server-ts/fmt';
import { SECRETS } from '@libs/secrets-server-ts/registry';
import {
  exportSecretsMapLive,
  setSecretIn,
} from '@libs/secrets-server-ts/secrets-io';
import type { Secret } from '@libs/secrets-shared-ts/secret';
import { validateSecretOrError } from '@libs/secrets-shared-ts/secret';
import {
  isSharedSecret,
  SHARED_SECRETS_ENV,
} from '@libs/secrets-shared-ts/shared-secrets';

type SeedArgs = {
  readonly env: EnvFile;
  readonly force: boolean;
  readonly names: readonly string[];
};

function parseArgs(argv: readonly string[]): SeedArgs {
  let env = (process.env['SECRETS_ENV'] ?? 'dev').trim();
  let force = false;
  let awaitingEnvValue = false;
  const names: string[] = [];
  for (const arg of argv) {
    if (awaitingEnvValue) {
      env = arg;
      awaitingEnvValue = false;
    } else if (arg === '--force') force = true;
    else if (arg === '--env') awaitingEnvValue = true;
    else if (arg.startsWith('--env=')) env = arg.slice('--env='.length);
    else if (arg !== '--') names.push(arg);
  }
  if (awaitingEnvValue) env = '';
  return { env: envFile(env), force, names };
}

function selectSecrets(
  args: SeedArgs,
  stored: ReadonlyMap<string, string>
): readonly Secret[] {
  if (args.names.length > 0) {
    return args.names.map((name) => {
      const secret = SECRETS.find((s) => s.name === name);
      if (secret === undefined) {
        throw new Error(`${name} is not in the secrets registry`);
      }
      return secret;
    });
  }
  return SECRETS.filter(
    (s) =>
      s.managedBy === null && (stored.get(s.name) ?? '').trim().length === 0
  );
}

async function readPipedValue(): Promise<string> {
  return (await Bun.stdin.text()).trim();
}

type HiddenLineOutcome =
  | { readonly kind: 'submitted'; readonly value: string }
  | { readonly kind: 'aborted' };

function createHiddenLineReader(
  settle: (outcome: HiddenLineOutcome) => void
): (chunk: string) => void {
  let value = '';
  return (chunk: string): void => {
    for (const ch of chunk) {
      if (ch === '\u0003') {
        settle({ kind: 'aborted' });
        return;
      }
      if (ch === '\r' || ch === '\n') {
        settle({ kind: 'submitted', value: value.trim() });
        return;
      }
      if (ch === '\u007f') value = value.slice(0, -1);
      else value += ch;
    }
  };
}

function restoreHiddenInput(stdin: NodeJS.ReadStream): void {
  stdin.setRawMode(false);
  stdin.pause();
  process.stdout.write('\n');
}

function readHiddenLine(label: string): Promise<string> {
  process.stdout.write(label);
  const stdin = process.stdin;
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding('utf8');
  return new Promise((resolve, reject) => {
    const onData = createHiddenLineReader((outcome) => {
      stdin.off('data', onData);
      restoreHiddenInput(stdin);
      if (outcome.kind === 'aborted') reject(new Error('aborted'));
      else resolve(outcome.value);
    });
    stdin.on('data', onData);
  });
}

async function seedOne(
  secret: Secret,
  args: SeedArgs,
  stored: Map<string, string>
): Promise<boolean> {
  const present = (stored.get(secret.name) ?? '').trim().length > 0;
  if (present && !args.force) {
    ok(
      secret.name,
      `already set in ${args.env.env} (use --force to overwrite)`
    );
    return true;
  }
  if (secret.managedBy !== null) {
    warn(
      secret.name,
      'normally written by @libs/infra#apply:foundation (OpenTofu)'
    );
  }
  const interactive = process.stdin.isTTY === true;
  if (interactive) {
    process.stdout.write(
      `\n${secret.name} (${args.env.env})\n${secret.hint}\n`
    );
  }
  const value = interactive
    ? await readHiddenLine(`${secret.name} (empty to skip): `)
    : await readPipedValue();
  if (value.length === 0) {
    warn(secret.name, 'skipped');
    return true;
  }
  const err = await validateSecretOrError(secret, {
    env: args.env,
    secretValue: value,
    secrets: stored,
  });
  if (err !== null) {
    console.error(`${secret.name}: ${err} — not written`);
    return false;
  }
  const target = isSharedSecret(secret.name)
    ? SHARED_SECRETS_ENV
    : args.env.env;
  await setSecretIn(target, secret.name, value);
  stored.set(secret.name, value);
  ok(secret.name, `written to secrets env ${target}`);
  return true;
}

async function main(): Promise<number> {
  const args = parseArgs(process.argv.slice(2));
  const stored = new Map(await exportSecretsMapLive(args.env.env));
  const targets = selectSecrets(args, stored);
  if (targets.length === 0) {
    ok('secrets:seed', `no missing manual secrets in ${args.env.env}`);
    return 0;
  }
  if (process.stdin.isTTY !== true && targets.length !== 1) {
    console.error('secrets:seed: piped stdin seeds exactly one named secret');
    return 2;
  }
  let failed = 0;
  for (const secret of targets) {
    if (!(await seedOne(secret, args, stored))) failed++;
  }
  if (failed === 0) {
    process.stdout.write(
      'Run `bun run secrets:pull` to refresh the offline cache.\n'
    );
  }
  return failed === 0 ? 0 : 1;
}

process.exit(await main());
