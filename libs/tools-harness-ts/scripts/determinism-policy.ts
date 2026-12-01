import {
  CAPABILITIES,
  CAPABILITY_ADVICE,
  type Capability,
  isCapability,
} from './determinism-catalog';
import { capabilityUses } from './determinism-uses';

export type PolicyFile = { readonly path: string; readonly text: string };

export type ImportedCapabilities = {
  readonly specifier: string;
  readonly capabilities: readonly Capability[];
};

export type ExternalDeclaration = {
  readonly reads: readonly string[];
  readonly reason: string;
};

export type PolicyInput = {
  readonly category: string | undefined;
  readonly wallModules: Readonly<Record<string, string>>;
  readonly externalDeclarations?: Readonly<Record<string, ExternalDeclaration>>;
  readonly files: readonly PolicyFile[];
  readonly importedCapabilities: (
    file: PolicyFile
  ) => readonly ImportedCapabilities[];
};

export type Marker = {
  readonly line: number;
  readonly capabilities: readonly Capability[];
  readonly unknown: readonly string[];
};

type FileKind = 'contract' | 'test' | 'production';

const MARKER = /^\/\/ @io-wall-ok(?<words>(?: [^\s]+)*)$/m;
const SOURCE = /\.[cm]?[jt]sx?$/;
const TEST_POLICED: readonly Capability[] = [
  'clock',
  'timers',
  'random',
  'network',
];

export function isPolicedSource(path: string): boolean {
  return SOURCE.test(path) && !path.endsWith('.d.ts');
}

export function parseMarker(text: string): Marker | undefined {
  const match = MARKER.exec(text);
  if (match === null) return undefined;
  const words = (match.groups?.['words'] ?? '').split(' ').filter(Boolean);
  const line = text.slice(0, match.index).split('\n').length;
  return {
    line,
    capabilities: [...new Set(words.filter(isCapability))],
    unknown: words.filter((word) => !isCapability(word)),
  };
}

export function fileKind(path: string): FileKind {
  if (/\.contract\.test\.[cm]?[jt]sx?$/.test(path)) return 'contract';
  if (
    /\.(?:test|spec|stories|example)\.[cm]?[jt]sx?$/.test(path) ||
    /(?:^|\/)tests\//.test(path)
  )
    return 'test';
  return 'production';
}

export function isCoreSource(
  category: string | undefined,
  path: string
): boolean {
  return (
    category === 'isomorphic' &&
    fileKind(path) === 'production' &&
    !/(?:^|\/)scripts\//.test(path)
  );
}

function policed(kind: FileKind): readonly Capability[] {
  if (kind === 'contract') return [];
  return kind === 'test' ? TEST_POLICED : CAPABILITIES;
}

type Reading = { readonly line: number; readonly what: string };

function firstReadings(
  path: string,
  uses: ReturnType<typeof capabilityUses>
): Map<Capability, Reading> {
  const readings = new Map<Capability, Reading>();
  for (const use of uses) {
    if (use.path !== path || readings.has(use.capability)) continue;
    readings.set(use.capability, { line: use.line, what: use.what });
  }
  return readings;
}

function undeclared(
  file: PolicyFile,
  facts: {
    readonly reads: ReadonlyMap<Capability, Reading>;
    readonly declared: ReadonlySet<Capability>;
  }
): string[] {
  const kind = fileKind(file.path);
  const allowed = policed(kind);
  const messages: string[] = [];
  for (const [capability, reading] of facts.reads) {
    if (!allowed.includes(capability) || facts.declared.has(capability))
      continue;
    messages.push(
      `${file.path}:${reading.line}: ${reading.what} reads the ${capability} capability — ${CAPABILITY_ADVICE[capability]}. Only an entry-point file declares it, with "// @io-wall-ok ${capability}".`
    );
  }
  return messages;
}

function stale(
  file: PolicyFile,
  marker: Marker,
  reads: ReadonlyMap<Capability, Reading>
): string[] {
  const allowed = policed(fileKind(file.path));
  return marker.capabilities
    .filter(
      (capability) => !reads.has(capability) || !allowed.includes(capability)
    )
    .map(
      (capability) =>
        `${file.path}:${marker.line}: declares "${capability}" but reads nothing of that kind — delete it from the "// @io-wall-ok" line (an unused declaration hides the next real use).`
    );
}

function markerShape(
  file: PolicyFile,
  marker: Marker,
  external: boolean
): string[] {
  const messages = marker.unknown.map(
    (word) =>
      `${file.path}:${marker.line}: "${word}" is not a capability; use ${CAPABILITIES.join(', ')}.`
  );
  if (
    !external &&
    marker.capabilities.length === 0 &&
    marker.unknown.length === 0
  )
    messages.push(
      `${file.path}:${marker.line}: "// @io-wall-ok" must name the capabilities the file reads (${CAPABILITIES.join(', ')}); a blanket exemption is not allowed.`
    );
  return messages;
}

function coreBoundary(
  file: PolicyFile,
  marker: Marker | undefined,
  wallModules: Readonly<Record<string, string>>
): string[] {
  const listed = wallModules[file.path] !== undefined;
  if (marker !== undefined && !listed)
    return [
      `${file.path}:${marker.line}: a deterministic (isomorphic) package may not read the wall here. Take the value as an argument, or list the file under "wallModules" in the package.json with the reason it must exist.`,
    ];
  if (marker === undefined && listed)
    return [
      `${file.path}: listed under "wallModules" but carries no "// @io-wall-ok" declaration — a listed wall module declares what it reads.`,
    ];
  return [];
}

function wallModuleListing(input: PolicyInput): string[] {
  const present = new Set(input.files.map((file) => file.path));
  const messages: string[] = [];
  for (const [path, reason] of Object.entries(input.wallModules)) {
    if (input.category !== 'isomorphic')
      messages.push(
        `package.json "wallModules" ${path}: only isomorphic packages list wall modules; ${input.category ?? 'this package'} may declare "// @io-wall-ok" in any file.`
      );
    else if (!present.has(path))
      messages.push(`package.json "wallModules" ${path}: no such file.`);
    if (reason.trim().length < 12)
      messages.push(
        `package.json "wallModules" ${path}: say why this file must read the wall (at least a short sentence).`
      );
  }
  return messages;
}

function externalListing(input: PolicyInput): string[] {
  const present = new Set(input.files.map((file) => file.path));
  const messages: string[] = [];
  for (const [path, entry] of Object.entries(
    input.externalDeclarations ?? {}
  )) {
    const where = `package.json "externalDeclarations" ${path}`;
    if (input.category === 'isomorphic')
      messages.push(
        `${where}: a deterministic (isomorphic) package lists wall modules, not external declarations.`
      );
    if (!present.has(path)) messages.push(`${where}: no such file.`);
    if (entry.reason.trim().length < 12)
      messages.push(
        `${where}: say why the file cannot carry its own "// @io-wall-ok" line (at least a short sentence).`
      );
    for (const word of entry.reads.filter((read) => !isCapability(read)))
      messages.push(`${where}: "${word}" is not a capability.`);
    if (entry.reads.length === 0)
      messages.push(`${where}: name the capabilities the file reads.`);
  }
  return messages;
}

function externalConflicts(
  file: PolicyFile,
  marker: Marker | undefined
): string[] {
  if (
    marker === undefined ||
    (marker.capabilities.length === 0 && marker.unknown.length === 0)
  )
    return [];
  return [
    `${file.path}:${marker.line}: declared both in the file and under package.json "externalDeclarations" — declare it in one place.`,
  ];
}

function externalStale(
  file: PolicyFile,
  external: ExternalDeclaration,
  reads: ReadonlyMap<Capability, Reading>
): string[] {
  const allowed = policed(fileKind(file.path));
  return external.reads
    .filter(isCapability)
    .filter(
      (capability) => !reads.has(capability) || !allowed.includes(capability)
    )
    .map(
      (capability) =>
        `${file.path}: package.json "externalDeclarations" declares "${capability}" but the file reads nothing of that kind — delete it (an unused declaration hides the next real use).`
    );
}

function importedReads(
  file: PolicyFile,
  input: PolicyInput
): Map<Capability, Reading> {
  const reads = new Map<Capability, Reading>();
  const core = isCoreSource(input.category, file.path);
  if (!core && fileKind(file.path) !== 'test') return reads;
  for (const { specifier, capabilities } of input.importedCapabilities(file))
    for (const capability of capabilities)
      if (!reads.has(capability))
        reads.set(capability, {
          line: 1,
          what: `importing ${specifier} (a declared wall module)`,
        });
  return reads;
}

export function determinismViolations(input: PolicyInput): readonly string[] {
  const sources = input.files.filter((file) => isPolicedSource(file.path));
  const uses = capabilityUses(sources);
  const messages = [...wallModuleListing(input), ...externalListing(input)];
  for (const file of sources) {
    const marker = parseMarker(file.text);
    const external = input.externalDeclarations?.[file.path];
    const reads = new Map([
      ...importedReads(file, input),
      ...firstReadings(file.path, uses),
    ]);
    const declared = new Set([
      ...(marker?.capabilities ?? []),
      ...(external?.reads.filter(isCapability) ?? []),
    ]);
    messages.push(...undeclared(file, { reads, declared }));
    if (marker !== undefined) {
      messages.push(
        ...markerShape(file, marker, external !== undefined),
        ...stale(file, marker, reads)
      );
    }
    if (external !== undefined)
      messages.push(
        ...externalConflicts(file, marker),
        ...externalStale(file, external, reads)
      );
    if (isCoreSource(input.category, file.path))
      messages.push(...coreBoundary(file, marker, input.wallModules));
  }
  return messages;
}
