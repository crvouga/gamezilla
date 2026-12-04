export const SPECS_ROOT_FILES: readonly string[] = [
  'ubiquitous-language.yml',
  'conformance.yaml',
  'product.machine.json',
  'journeys.yaml',
  'README.md',
];

export type BindingKind = {
  readonly field: 'decisions' | 'structures' | 'objectives';
  readonly suffix: string;
  readonly dir: string;
  readonly noun: string;
};

export const BINDING_KINDS: readonly BindingKind[] = [
  { field: 'decisions', suffix: '.dmn', dir: 'dmn', noun: 'decision table' },
  { field: 'structures', suffix: '.als', dir: 'alloy', noun: 'structure' },
  {
    field: 'objectives',
    suffix: '.openslo.yaml',
    dir: 'openslo',
    noun: 'objective file',
  },
];

const UNRUN_SUFFIXES: readonly string[] = ['.ebnf', '.schema.json'];

const CONTEXT_SUFFIXES: readonly string[] = [
  '.feature',
  '.qnt',
  ...BINDING_KINDS.map((kind) => kind.suffix),
];

const CONTEXT_FILES =
  'ubiquitous-language.yml, *.feature, *.qnt, *.dmn, *.als and *.openslo.yaml';

export function specsRootEntryProblem(
  name: string,
  isDirectory: boolean
): string | null {
  if (isDirectory || SPECS_ROOT_FILES.includes(name)) return null;
  return `specs/${name}: specs/ holds only <context>/ directories, ${SPECS_ROOT_FILES.join(', ')}`;
}

export function contextEntryProblem(
  context: string,
  name: string,
  isDirectory: boolean
): string | null {
  const path = `specs/${context}/${name}`;
  if (isDirectory) {
    return `${path}/: specs/${context}/ is flat — no nested directories`;
  }
  const unrun = UNRUN_SUFFIXES.find((suffix) => name.endsWith(suffix));
  if (unrun !== undefined) {
    return `${path}: no runner verifications *${unrun} specs yet — an unrun spec would be a false green; add its runner before the spec`;
  }
  if (
    name === 'ubiquitous-language.yml' ||
    CONTEXT_SUFFIXES.some((suffix) => name.endsWith(suffix))
  ) {
    return null;
  }
  return `${path}: a context holds only ${CONTEXT_FILES}`;
}

export function specStem(path: string, kind: BindingKind): string {
  return path.replace(/^.*\//, '').slice(0, -kind.suffix.length);
}

const SPEC_BINDING = /\bspec:\s*['"]([a-z0-9-]+)['"]/g;

export type BindingInput = {
  readonly dir: string;
  readonly kind: BindingKind;
  readonly specs: readonly string[];
  readonly files: readonly { readonly path: string; readonly text: string }[];
  readonly hasEntry: boolean;
};

function bindingsByStem(
  files: BindingInput['files']
): ReadonlyMap<string, readonly string[]> {
  const out = new Map<string, string[]>();
  for (const file of files) {
    for (const match of file.text.matchAll(SPEC_BINDING)) {
      const stem = match[1] ?? '';
      out.set(stem, [...(out.get(stem) ?? []), file.path]);
    }
  }
  return out;
}

function missingEntryProblems(input: BindingInput): string[] {
  if (input.specs.length === 0 || input.hasEntry) return [];
  return [
    `${input.dir}: runs ${input.kind.noun}s (*${input.kind.suffix}) but has no tests/${input.kind.dir}/index.ts loading their bindings`,
  ];
}

function stemsOf(
  specs: readonly string[],
  kind: BindingKind
): Map<string, string[]> {
  const stems = new Map<string, string[]>();
  for (const path of specs) {
    const stem = specStem(path, kind);
    stems.set(stem, [...(stems.get(stem) ?? []), path]);
  }
  return stems;
}

function specBindingProblems(
  path: string,
  kind: BindingKind,
  bindingDir: string,
  files: readonly string[]
): string[] {
  if (files.length === 0) {
    const stem = specStem(path, kind);
    return [
      `${path}: no binding — add ${bindingDir}/${stem}.binding.ts with spec: '${stem}' (tests/${kind.dir}/index.ts loads every *.binding.ts)`,
    ];
  }
  if (files.length > 1) {
    return [`${path}: bound more than once (${files.join(', ')})`];
  }
  return [];
}

function sharedStemProblems(
  stems: ReadonlyMap<string, readonly string[]>,
  kind: BindingKind
): string[] {
  return [...stems]
    .filter(([, paths]) => paths.length > 1)
    .map(
      ([stem, paths]) =>
        `${paths.join(', ')}: ${kind.noun}s of one package share the name "${stem}" — a binding names one`
    );
}

function orphanBindingProblems(
  bindings: ReadonlyMap<string, readonly string[]>,
  stems: ReadonlyMap<string, readonly string[]>,
  kind: BindingKind
): string[] {
  return [...bindings]
    .filter(([stem]) => !stems.has(stem))
    .map(
      ([stem, files]) =>
        `${files.join(', ')}: binds ${kind.noun} "${stem}", which is not a specs/<domain>/${stem}${kind.suffix} this package runs`
    );
}

export function bindingProblems(input: BindingInput): readonly string[] {
  const { dir, kind, specs } = input;
  const bindingDir = `${dir}/tests/${kind.dir}`;
  const bindings = bindingsByStem(input.files);
  const stems = stemsOf(specs, kind);
  return [
    ...missingEntryProblems(input),
    ...specs.flatMap((path) =>
      specBindingProblems(
        path,
        kind,
        bindingDir,
        bindings.get(specStem(path, kind)) ?? []
      )
    ),
    ...sharedStemProblems(stems, kind),
    ...orphanBindingProblems(bindings, stems, kind),
  ];
}
