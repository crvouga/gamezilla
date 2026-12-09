import type { FactoryConfig } from './factory-config';

export type WorkerProvenance = {
  readonly platform: string;
  readonly cli: string;
  readonly model: string;
  readonly vendor: string;
};

export const METERED_API_KEY_ENV_VARS = [
  'ANTHROPIC_API_KEY',
  'ANTHROPIC_AUTH_TOKEN',
  'OPENAI_API_KEY',
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'OPENROUTER_API_KEY',
  'CURSOR_API_KEY',
] as const;

const PLATFORM_MARKERS: readonly (readonly [string, string])[] = [
  ['T3_ACP_MCP_NODE', 't3code'],
  ['PARADEV_WORKSPACE', 'paradev'],
  ['PARADEV_SESSION', 'paradev'],
  ['ORCA_SESSION', 'orca'],
  ['ORCA_WORKSPACE', 'orca'],
  ['SUPER_ENGINEERING_SESSION', 'super.engineering'],
  ['CLAUDE_CODE_ROUTINE', 'claude-routines'],
  ['CODEX_AUTOMATION', 'codex-automations'],
  ['ANTIGRAVITY_SESSION', 'antigravity'],
];

const CLI_MARKERS: readonly (readonly [string, string])[] = [
  ['CLAUDECODE', 'claude'],
  ['CLAUDE_CODE_ENTRYPOINT', 'claude'],
  ['CODEX_THREAD_ID', 'codex'],
  ['CODEX_SANDBOX', 'codex'],
  ['ANTIGRAVITY_SESSION', 'antigravity'],
  ['ANTIGRAVITY_AGENT', 'antigravity'],
];

const VENDOR_RULES: readonly (readonly [RegExp, string])[] = [
  [/claude|anthropic|sonnet|opus|haiku/, 'anthropic'],
  [/codex|openai|\bgpt|(?:^|[^a-z0-9])o[134](?:$|[^a-z0-9])/, 'openai'],
  [/gemini|google|antigravity/, 'google'],
];

function nonEmpty(value: string | undefined): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

export function detectMeteredEnvKeys(
  env: Readonly<Record<string, string | undefined>>
): readonly string[] {
  return METERED_API_KEY_ENV_VARS.filter(
    (name) => nonEmpty(env[name]) !== undefined
  ).toSorted();
}

export function detectPlatform(
  env: Readonly<Record<string, string | undefined>>
): string {
  const explicit = nonEmpty(env['FACTORY_PLATFORM']);
  if (explicit !== undefined) return explicit.toLowerCase();
  for (const [marker, platform] of PLATFORM_MARKERS) {
    if (nonEmpty(env[marker]) !== undefined) return platform;
  }
  return 'unknown';
}

export function inferVendor(
  cli: string,
  model: string,
  explicit?: string
): string {
  const cleanExplicit = nonEmpty(explicit)?.toLowerCase();
  if (cleanExplicit !== undefined && cleanExplicit !== 'unknown')
    return cleanExplicit;
  const combined = `${cli} ${model}`.toLowerCase();
  for (const [pattern, vendor] of VENDOR_RULES) {
    if (pattern.test(combined)) return vendor;
  }
  return 'unknown';
}

function detectCli(env: Readonly<Record<string, string | undefined>>): string {
  const explicit = nonEmpty(env['FACTORY_CLI']);
  if (explicit !== undefined) return explicit;
  for (const [marker, cli] of CLI_MARKERS) {
    if (nonEmpty(env[marker]) !== undefined) return cli;
  }
  return 'unknown';
}

export function resolveProvenance(
  flags: ReadonlyMap<string, string>,
  env: Readonly<Record<string, string | undefined>>
): WorkerProvenance {
  const platform =
    nonEmpty(flags.get('platform'))?.toLowerCase() ?? detectPlatform(env);
  const cli = nonEmpty(flags.get('cli')) ?? detectCli(env);
  const model =
    nonEmpty(flags.get('model')) ?? nonEmpty(env['FACTORY_MODEL']) ?? 'unknown';
  const vendor = inferVendor(
    cli,
    model,
    nonEmpty(flags.get('vendor')) ?? nonEmpty(env['FACTORY_VENDOR'])
  );
  return { platform, cli, model, vendor };
}

export function mergeProvenance(
  base: WorkerProvenance,
  flags: ReadonlyMap<string, string>
): WorkerProvenance {
  const platform =
    nonEmpty(flags.get('platform'))?.toLowerCase() ?? base.platform;
  const cli = nonEmpty(flags.get('cli')) ?? base.cli;
  const model = nonEmpty(flags.get('model')) ?? base.model;
  const explicitVendor =
    nonEmpty(flags.get('vendor')) ??
    (flags.has('cli') || flags.has('model') || base.vendor === 'unknown'
      ? undefined
      : base.vendor);
  return {
    platform,
    cli,
    model,
    vendor: inferVendor(cli, model, explicitVendor),
  };
}

export function provenanceTrailers(
  worker: string,
  provenance: WorkerProvenance
): readonly string[] {
  return [
    `Factory-Worker: ${worker}`,
    `Factory-Platform: ${provenance.platform}`,
    `Factory-CLI: ${provenance.cli}`,
    `Factory-Model: ${provenance.model}`,
    `Factory-Vendor: ${provenance.vendor}`,
  ];
}

function trailerValue(text: string, name: string): string {
  const match = new RegExp(`^${name}:\\s*(.+)$`, 'im').exec(text);
  return nonEmpty(match?.[1]) ?? 'unknown';
}

export function parseProvenance(text: string): WorkerProvenance {
  const platform = trailerValue(text, 'Factory-Platform').toLowerCase();
  const cli = trailerValue(text, 'Factory-CLI');
  const model = trailerValue(text, 'Factory-Model');
  const vendor = inferVendor(cli, model, trailerValue(text, 'Factory-Vendor'));
  return { platform, cli, model, vendor };
}

export function parseReviewerProvenance(text: string): WorkerProvenance {
  const platform = trailerValue(
    text,
    'Factory-Reviewer-Platform'
  ).toLowerCase();
  const cli = trailerValue(text, 'Factory-Reviewer-CLI');
  const model = trailerValue(text, 'Factory-Reviewer-Model');
  const vendor = inferVendor(
    cli,
    model,
    trailerValue(text, 'Factory-Reviewer-Vendor')
  );
  return { platform, cli, model, vendor };
}

export function platformGuardError(
  config: FactoryConfig,
  provenance: WorkerProvenance,
  meteredEnvKeys: readonly string[]
): string | undefined {
  if (meteredEnvKeys.length > 0)
    return `subscription-only policy violation: metered API key env vars are set (${meteredEnvKeys.join(', ')})`;
  const policy = config.platforms[provenance.platform];
  if (policy !== undefined && !policy.allowed)
    return `platform ${provenance.platform} is flagged (${policy.authMode}) and not allowed for factory work: ${policy.notes}`;
  return undefined;
}
