// @io-wall-ok process clock
import { createInterface } from 'node:readline/promises';
import {
  buildPatGuide,
  formatPatGuide,
  type PatGuide,
} from './factory-setup-pat';
import { FACTORY_SETUP_CONFIG, type RepoReadiness } from './factory-setup-plan';
import {
  saveRepoSecret,
  updateWorkflowBilling,
  writeOut,
} from './factory-setup-repo';
import { validateToken } from './factory-setup-token-check';

const MAX_TOKEN_ATTEMPTS = 10;

async function confirmPrompt(
  prompt: string,
  defaultYes: boolean
): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const suffix = defaultYes ? '[Y/n]' : '[y/N]';
    const answer = (await rl.question(`${prompt} ${suffix} `))
      .trim()
      .toLowerCase();
    if (answer === '') return defaultYes;
    return answer === 'y' || answer === 'yes';
  } finally {
    rl.close();
  }
}

async function readRawInput(prompt: string): Promise<string> {
  const stdin = process.stdin;
  const wasRaw = stdin.isRaw;
  const { promise, resolve, reject } = Promise.withResolvers<string>();
  let value = '';
  const onData = (chunk: Buffer): void => {
    for (const ch of chunk.toString('utf8')) {
      if (ch === '\u0003') {
        reject(new Error('Setup cancelled by user.'));
        return;
      }
      if (ch === '\r' || ch === '\n') {
        resolve(value);
        return;
      }
      if (ch === '\u007f' || ch === '\b') {
        value = value.slice(0, -1);
      } else if (ch >= '!' && ch <= '~') {
        value += ch;
      }
    }
  };
  process.stdout.write(prompt);
  stdin.setRawMode(true);
  stdin.on('data', onData);
  stdin.resume();
  try {
    return await promise;
  } finally {
    stdin.off('data', onData);
    stdin.setRawMode(wasRaw);
    stdin.pause();
    process.stdout.write('\n');
  }
}

async function readHiddenInput(prompt: string): Promise<string> {
  if (process.stdin.isTTY) return readRawInput(prompt);
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return rl.question(prompt).finally(() => rl.close());
}

function buildRotationSuffix(): string {
  const now = new Date();
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}-${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}`;
}

async function configureSecretInteractive(options: {
  readonly repo: string;
  readonly guide: PatGuide;
  readonly alreadySet: boolean;
}): Promise<void> {
  const { repo, guide, alreadySet } = options;
  const prompt = alreadySet
    ? `${guide.secretName} is already set. Rotate and validate a new token now?`
    : `Configure ${guide.secretName} now? (${guide.permissions.join(', ')})`;
  if (!(await confirmPrompt(prompt, !alreadySet))) return;
  writeOut('');
  if (alreadySet) {
    writeOut(
      `Rotating ${guide.secretName}: delete the old token first so stale tokens do not accumulate:`
    );
    writeOut(`  ${guide.manageUrl}`);
    writeOut('');
  }
  writeOut(formatPatGuide(guide));
  for (let attempt = 1; attempt <= MAX_TOKEN_ATTEMPTS; attempt++) {
    const rawToken = await readHiddenInput(
      `Paste ${guide.secretName} (hidden, press Enter when done): `
    );
    writeOut(`Validating ${guide.secretName}...`);
    const validation = await validateToken(repo, guide.kind, rawToken);
    if (validation.ok) {
      writeOut(`[ok] ${validation.summary}`);
      saveRepoSecret(repo, guide.secretName, rawToken.trim());
      writeOut(`[ok] Saved ${guide.secretName} to ${repo}.`);
      return;
    }
    writeOut('');
    writeOut(`[INVALID TOKEN] ${guide.secretName}: ${validation.error}`);
    writeOut(`  Pre-filled URL: ${guide.url}`);
    writeOut('  The invalid token was NOT saved.');
    if (attempt === MAX_TOKEN_ATTEMPTS) break;
    if (!(await confirmPrompt('Try pasting another token?', true))) break;
  }
  throw new Error(
    `Aborted: ${guide.secretName} failed validation and was not saved.`
  );
}

export async function configureBillingAndSecrets(
  state: RepoReadiness
): Promise<boolean> {
  let billingMode = state.billingMode;
  let billingChanged = false;
  if (state.ownerType === 'Organization') {
    const useOrg = await confirmPrompt(
      'Organization repository detected. Use org Copilot CLI billing (`copilot-requests: write`) instead of `COPILOT_GITHUB_TOKEN`?',
      billingMode === 'org'
    );
    billingMode = useOrg ? 'org' : 'seat';
    if (billingMode !== state.billingMode) {
      updateWorkflowBilling(billingMode);
      billingChanged = true;
      writeOut(`Updated workflow billing mode to: ${billingMode}`);
    }
  }
  if (billingMode === 'seat') {
    const copilotAlreadySet = state.configuredSecrets.has(
      FACTORY_SETUP_CONFIG.requiredSeatSecret
    );
    await configureSecretInteractive({
      repo: state.repo,
      guide: buildPatGuide(
        state.repo,
        'copilot',
        copilotAlreadySet ? buildRotationSuffix() : undefined
      ),
      alreadySet: copilotAlreadySet,
    });
  }
  const ciAlreadySet = state.configuredSecrets.has(
    FACTORY_SETUP_CONFIG.recommendedCiSecret
  );
  await configureSecretInteractive({
    repo: state.repo,
    guide: buildPatGuide(
      state.repo,
      'ci-trigger',
      ciAlreadySet ? buildRotationSuffix() : undefined
    ),
    alreadySet: ciAlreadySet,
  });
  return billingChanged;
}
