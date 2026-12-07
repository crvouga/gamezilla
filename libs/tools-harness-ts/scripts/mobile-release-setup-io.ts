// @io-wall-ok filesystem process environment
import { chmodSync, existsSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';

export type ExecResult = {
  readonly ok: boolean;
  readonly stdout: string;
  readonly stderr: string;
};

export function runExec(
  cmd: readonly string[],
  options?: {
    readonly cwd?: string;
    readonly env?: Readonly<Record<string, string | undefined>>;
    readonly stdin?: string;
  }
): ExecResult {
  const res = Bun.spawnSync([...cmd], {
    ...(options?.cwd !== undefined ? { cwd: options.cwd } : {}),
    env: options?.env ? { ...process.env, ...options.env } : process.env,
    ...(options?.stdin !== undefined
      ? { stdin: new TextEncoder().encode(options.stdin) }
      : {}),
    stdout: 'pipe',
    stderr: 'pipe',
  });
  return {
    ok: res.exitCode === 0,
    stdout: res.stdout.toString('utf8').trim(),
    stderr: res.stderr.toString('utf8').trim(),
  };
}

export function runInteractive(
  cmd: readonly string[],
  options?: {
    readonly cwd?: string;
    readonly env?: Readonly<Record<string, string | undefined>>;
  }
): boolean {
  const res = Bun.spawnSync([...cmd], {
    ...(options?.cwd !== undefined ? { cwd: options.cwd } : {}),
    env: options?.env ? { ...process.env, ...options.env } : process.env,
    stdin: 'inherit',
    stdout: 'inherit',
    stderr: 'inherit',
  });
  return res.exitCode === 0;
}

export function signingVaultDir(namespace: string): string {
  const dir = join(homedir(), '.config', `${namespace}-mobile-signing`);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  chmodSync(dir, 0o700);
  return dir;
}

export function generateStrongPassword(): string {
  const res = runExec(['openssl', 'rand', '-hex', '24']);
  if (!res.ok || res.stdout.length < 32) {
    throw new Error(`openssl rand failed: ${res.stderr}`);
  }
  return res.stdout;
}

export function verifyP12Archive(p12Path: string, password: string): boolean {
  return runExec([
    'openssl',
    'pkcs12',
    '-in',
    p12Path,
    '-noout',
    '-passin',
    `pass:${password}`,
  ]).ok;
}

async function askLine(
  question: string,
  defaultValue?: string
): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const suffix = defaultValue ? ` [${defaultValue}]` : '';
    const answer = (await rl.question(`${question}${suffix}: `)).trim();
    return answer.length > 0 ? answer : (defaultValue ?? '');
  } finally {
    rl.close();
  }
}

type HiddenOutcome =
  | { readonly kind: 'submitted'; readonly value: string }
  | { readonly kind: 'aborted' };

function createHiddenReader(
  settle: (outcome: HiddenOutcome) => void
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

const MAX_PROMPT_ATTEMPTS = 20;

export const prompter = {
  askLine,
  async confirm(question: string, defaultYes = true): Promise<boolean> {
    const hint = defaultYes ? 'Y/n' : 'y/N';
    const answer = (await askLine(`${question} (${hint})`)).toLowerCase();
    if (answer.length === 0) return defaultYes;
    return answer === 'y' || answer === 'yes';
  },
  readHidden(prompt: string): Promise<string> {
    process.stdout.write(prompt);
    const stdin = process.stdin;
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding('utf8');
    return new Promise((resolvePromise, reject) => {
      const finish = (outcome: HiddenOutcome) => {
        stdin.off('data', reader);
        stdin.setRawMode(false);
        stdin.pause();
        process.stdout.write('\n');
        if (outcome.kind === 'aborted') reject(new Error('Aborted by user'));
        else resolvePromise(outcome.value);
      };
      const reader = createHiddenReader(finish);
      stdin.on('data', reader);
    });
  },
  async validated(
    question: string,
    validate: (value: string) => string | null,
    defaultValue?: string
  ): Promise<string> {
    for (let attempt = 0; attempt < MAX_PROMPT_ATTEMPTS; attempt += 1) {
      const value = await askLine(question, defaultValue);
      const err = validate(value);
      if (err === null) return value;
      process.stdout.write(`  Invalid input: ${err}\n`);
    }
    throw new Error(`Too many invalid attempts for: ${question}`);
  },
  async existingFile(question: string): Promise<string> {
    for (let attempt = 0; attempt < MAX_PROMPT_ATTEMPTS; attempt += 1) {
      const raw = await askLine(question);
      const expanded = raw.startsWith('~/')
        ? join(homedir(), raw.slice(2))
        : resolve(raw);
      if (raw.length > 0 && existsSync(expanded)) return expanded;
      process.stdout.write(`  File not found: ${expanded}\n`);
    }
    throw new Error(`Too many invalid file paths for: ${question}`);
  },
} as const;

export const ghClient = {
  setRepoVar(repo: string, name: string, value: string): void {
    const res = runExec([
      'gh',
      'variable',
      'set',
      name,
      '--repo',
      repo,
      '--body',
      value,
    ]);
    if (!res.ok) {
      throw new Error(`gh variable set ${name} failed: ${res.stderr}`);
    }
  },
  setEnvVar(repo: string, envName: string, name: string, value: string): void {
    const res = runExec([
      'gh',
      'variable',
      'set',
      name,
      '--repo',
      repo,
      '--env',
      envName,
      '--body',
      value,
    ]);
    if (!res.ok) {
      throw new Error(
        `gh variable set ${envName}/${name} failed: ${res.stderr}`
      );
    }
  },
  setEnvSecret(
    repo: string,
    envName: string,
    name: string,
    value: string
  ): void {
    const res = runExec(
      ['gh', 'secret', 'set', name, '--repo', repo, '--env', envName],
      { stdin: value }
    );
    if (!res.ok) {
      throw new Error(`gh secret set ${envName}/${name} failed: ${res.stderr}`);
    }
  },
  ensureMainOnlyEnv(repo: string, envName: string): void {
    const putEnv = runExec([
      'gh',
      'api',
      '-X',
      'PUT',
      `repos/${repo}/environments/${envName}`,
      '-F',
      'wait_timer=0',
      '-F',
      'can_admins_bypass=false',
      '-F',
      'deployment_branch_policy[protected_branches]=false',
      '-F',
      'deployment_branch_policy[custom_branch_policies]=true',
    ]);
    if (!putEnv.ok) {
      throw new Error(
        `Failed to ensure GitHub env ${envName}: ${putEnv.stderr}`
      );
    }
    const policies = runExec([
      'gh',
      'api',
      `repos/${repo}/environments/${envName}/deployment-branch-policies`,
    ]);
    if (policies.ok && policies.stdout.includes('"name":"main"')) return;
    const addMain = runExec([
      'gh',
      'api',
      '-X',
      'POST',
      `repos/${repo}/environments/${envName}/deployment-branch-policies`,
      '-f',
      'name=main',
      '-f',
      'type=branch',
    ]);
    if (!addMain.ok && !addMain.stderr.includes('422')) {
      throw new Error(
        `Failed to add main branch policy on ${envName}: ${addMain.stderr}`
      );
    }
  },
} as const;
