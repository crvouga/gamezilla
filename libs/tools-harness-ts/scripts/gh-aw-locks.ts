import { createHash } from 'node:crypto';
import { jsonField, jsonRecordField, jsonString } from './json-fields';

export type GhAwMetadata = {
  readonly frontmatter_hash: string;
  readonly body_hash: string;
  readonly compiler_version: string;
  readonly strict: boolean;
  readonly agent_id: string;
  readonly agent_model: string;
  readonly agent_image_runner: string;
};

export type GhAwWorkflowPair = {
  readonly name: string;
  readonly markdown: string;
  readonly lockYaml: string;
  readonly computedFrontmatterHash?: string;
};

const METADATA_PREFIX = '# gh-aw-metadata: ';

function sha256Hex(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

function readMetadataJson(lockYaml: string): unknown {
  const firstLine = lockYaml.split('\n', 1)[0]?.trim() ?? '';
  if (!firstLine.startsWith(METADATA_PREFIX)) return undefined;
  try {
    return JSON.parse(firstLine.slice(METADATA_PREFIX.length));
  } catch {
    return undefined;
  }
}

export function parseGhAwMetadata(lockYaml: string): GhAwMetadata | undefined {
  const parsed = readMetadataJson(lockYaml);
  const strict = jsonField(parsed, 'strict');
  if (typeof strict !== 'boolean') return undefined;
  const fields = {
    frontmatter_hash: jsonString(jsonField(parsed, 'frontmatter_hash')),
    body_hash: jsonString(jsonField(parsed, 'body_hash')),
    compiler_version: jsonString(jsonField(parsed, 'compiler_version')),
    agent_id: jsonString(jsonField(parsed, 'agent_id')),
    agent_model: jsonString(jsonField(parsed, 'agent_model')),
    agent_image_runner: jsonString(jsonField(parsed, 'agent_image_runner')),
  };
  if (
    fields.frontmatter_hash === undefined ||
    fields.body_hash === undefined ||
    fields.compiler_version === undefined ||
    fields.agent_id === undefined ||
    fields.agent_model === undefined ||
    fields.agent_image_runner === undefined
  ) {
    return undefined;
  }
  return {
    frontmatter_hash: fields.frontmatter_hash,
    body_hash: fields.body_hash,
    compiler_version: fields.compiler_version,
    strict,
    agent_id: fields.agent_id,
    agent_model: fields.agent_model,
    agent_image_runner: fields.agent_image_runner,
  };
}

export function splitFrontmatter(
  markdown: string
): { readonly frontmatter: unknown; readonly body: string } | undefined {
  const normalized = markdown.replaceAll('\r\n', '\n');
  if (!normalized.startsWith('---\n')) return undefined;
  const end = normalized.indexOf('\n---\n', 4);
  if (end < 0) return undefined;
  const rawYaml = normalized.slice(4, end);
  const body = normalized.slice(end + 5);
  try {
    return { frontmatter: Bun.YAML.parse(rawYaml), body };
  } catch {
    return undefined;
  }
}

function hasBlockedProtectedFiles(
  config: Readonly<Record<string, unknown>>
): boolean {
  const direct = jsonString(config['protected-files']);
  if (direct === 'blocked') return true;
  const nested = jsonRecordField(config, 'protected-files');
  return jsonString(nested?.['policy']) === 'blocked';
}

function checkRunnerPinning(
  name: string,
  frontmatter: unknown,
  detection: Readonly<Record<string, unknown>> | undefined,
  meta: GhAwMetadata
): string[] {
  const runners = [
    jsonString(jsonField(frontmatter, 'runs-on')),
    jsonString(jsonField(frontmatter, 'runs-on-slim')),
    jsonString(detection?.['runs-on']),
    meta.agent_image_runner,
  ];
  return runners.every((runner) => runner === 'ubuntu-24.04')
    ? []
    : [`${name}: all gh-aw runners must be pinned to ubuntu-24.04`];
}

function checkProtectedFilesPolicy(
  name: string,
  safeOutputs: Readonly<Record<string, unknown>> | undefined
): string[] {
  const errors: string[] = [];
  for (const key of ['create-pull-request', 'push-to-pull-request-branch']) {
    const config = jsonRecordField(safeOutputs, key);
    if (config !== undefined && !hasBlockedProtectedFiles(config)) {
      errors.push(
        `${name}: safe-outputs.${key}.protected-files must enforce blocked policy`
      );
    }
  }
  return errors;
}

function checkFrontmatterAlignment(
  name: string,
  frontmatter: unknown,
  meta: GhAwMetadata
): string[] {
  const errors: string[] = [];
  const engine = jsonRecordField(frontmatter, 'engine');
  const safeOutputs = jsonRecordField(frontmatter, 'safe-outputs');
  const detection = jsonRecordField(safeOutputs, 'threat-detection');
  if (jsonField(frontmatter, 'strict') !== true || !meta.strict) {
    errors.push(`${name}: gh-aw workflow must enforce strict: true`);
  }
  if (jsonString(engine?.['id']) !== meta.agent_id) {
    errors.push(
      `${name}: engine.id does not match compiled lock metadata (${meta.agent_id})`
    );
  }
  if (jsonString(engine?.['model']) !== meta.agent_model) {
    errors.push(
      `${name}: engine.model does not match compiled lock metadata (${meta.agent_model})`
    );
  }
  errors.push(...checkRunnerPinning(name, frontmatter, detection, meta));
  errors.push(...checkProtectedFilesPolicy(name, safeOutputs));
  return errors;
}

export function verifyGhAwPair(pair: GhAwWorkflowPair): readonly string[] {
  const meta = parseGhAwMetadata(pair.lockYaml);
  if (meta === undefined) {
    return [
      `${pair.name}.lock.yml: missing or malformed gh-aw-metadata header`,
    ];
  }
  const split = splitFrontmatter(pair.markdown);
  if (split === undefined) {
    return [`${pair.name}.md: missing or malformed YAML frontmatter`];
  }
  const errors = checkFrontmatterAlignment(pair.name, split.frontmatter, meta);
  const actualBodyHash = sha256Hex(split.body.trim());
  if (actualBodyHash !== meta.body_hash) {
    errors.push(
      `${pair.name}: markdown body hash ${actualBodyHash} differs from lockfile ${meta.body_hash}; run gh aw compile`
    );
  }
  if (
    pair.computedFrontmatterHash !== undefined &&
    pair.computedFrontmatterHash !== meta.frontmatter_hash
  ) {
    errors.push(
      `${pair.name}: frontmatter hash ${pair.computedFrontmatterHash} differs from lockfile ${meta.frontmatter_hash}; run gh aw compile`
    );
  }
  return errors;
}

export function verifyWorkflowDirectoryPairs(
  entries: readonly string[]
): readonly string[] {
  const markdowns = new Set(
    entries
      .filter((entry) => entry.endsWith('.md'))
      .map((entry) => entry.slice(0, -3))
  );
  const locks = new Set(
    entries
      .filter((entry) => entry.endsWith('.lock.yml'))
      .map((entry) => entry.slice(0, -9))
  );
  const errors: string[] = [];
  for (const name of [...markdowns].sort()) {
    if (!locks.has(name)) {
      errors.push(`${name}.md: missing compiled ${name}.lock.yml`);
    }
  }
  for (const name of [...locks].sort()) {
    if (!markdowns.has(name)) {
      errors.push(`${name}.lock.yml: missing source ${name}.md`);
    }
  }
  return errors;
}
