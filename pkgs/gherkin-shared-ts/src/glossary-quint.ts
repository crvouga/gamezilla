import type { LanguageInput, QuintSpecNames } from './glossary';

export const EVENTS_MODULE = 'events';

function exemptName(name: string, kind: string): boolean {
  if (name === 'init' || name === 'step') return true;
  if (name.startsWith('_')) return true;
  if (kind === 'val' && /^inv[A-Z]/.test(name)) return true;
  if (kind === 'temporal' && /^live[A-Z]/.test(name)) return true;
  return /^[A-Z][A-Z0-9_]*$/.test(name);
}

const EVENTS_IMPORT = /^(?:\.\/events|\.\.\/([a-z0-9-]+)\/events)$/;

type QuintImport = QuintSpecNames['imports'][number];

function importedDeclarations(
  spec: QuintSpecNames,
  imported: QuintImport,
  input: LanguageInput
): { readonly names: readonly string[]; readonly problem: string | null } {
  const where = `${spec.uri}:${String(imported.line)}`;
  const match = EVENTS_IMPORT.exec(imported.from);
  if (match === null) {
    return {
      names: [],
      problem: `${where}: imports "${imported.from}"; a context imports only published language — "./events" or "../<domain>/events"`,
    };
  }
  const upstream = match[1] ?? spec.domain;
  const events = input.quint.find(
    (q) => q.uri === `specs/${upstream}/${EVENTS_MODULE}.qnt`
  );
  if (events === undefined) {
    return {
      names: [],
      problem: `${where}: imports "${imported.from}", but specs/${upstream}/${EVENTS_MODULE}.qnt does not exist`,
    };
  }
  return {
    names: events.declarations.map((declared) => declared.name),
    problem: null,
  };
}

function declarationProblems(
  spec: QuintSpecNames,
  declared: QuintSpecNames['declarations'][number],
  allowed: ReadonlySet<string>,
  isEvents: boolean
): string[] {
  const where = `${spec.uri}:${String(declared.line)}`;
  const problems: string[] = [];
  if (isEvents && (declared.kind === 'var' || declared.kind === 'action')) {
    problems.push(
      `${where}: ${declared.kind} ${declared.name} — the published language declares types and values only`
    );
  }
  if (
    !exemptName(declared.name, declared.kind) &&
    !allowed.has(declared.name)
  ) {
    problems.push(
      `${where}: ${declared.kind} "${declared.name}" is not in the ubiquitous language — list it as a term's "model" in specs/${spec.domain}/ubiquitous-language.yml, or prefix a model helper with "_"`
    );
  }
  return problems;
}

export function checkQuintSpec(
  spec: QuintSpecNames,
  input: LanguageInput,
  errors: string[]
): void {
  const allowed = new Set([
    ...input.kernel.terms.flatMap((t) => t.model),
    ...(input.glossaries.get(spec.domain)?.terms ?? []).flatMap((t) => t.model),
  ]);
  const isEvents = spec.uri.endsWith(`/${EVENTS_MODULE}.qnt`);
  for (const imported of spec.imports) {
    const { names, problem } = importedDeclarations(spec, imported, input);
    if (problem !== null) errors.push(problem);
    for (const name of names) allowed.add(name);
  }
  if (isEvents && spec.module !== EVENTS_MODULE) {
    errors.push(
      `${spec.uri}: the published language is "module ${EVENTS_MODULE}"`
    );
  }
  for (const declared of spec.declarations) {
    errors.push(...declarationProblems(spec, declared, allowed, isEvents));
  }
}

function declaredNames(
  input: LanguageInput
): ReadonlyMap<string | null, ReadonlySet<string>> {
  const out = new Map<string | null, Set<string>>([[null, new Set()]]);
  for (const spec of input.quint) {
    const names = out.get(spec.domain) ?? new Set<string>();
    for (const declared of spec.declarations) {
      names.add(declared.name);
      out.get(null)?.add(declared.name);
    }
    out.set(spec.domain, names);
  }
  return out;
}

export function checkDanglingModels(
  input: LanguageInput,
  errors: string[]
): void {
  const declared = declaredNames(input);
  for (const glossary of [input.kernel, ...input.glossaries.values()]) {
    const names = declared.get(glossary.domain) ?? new Set<string>();
    const scope =
      glossary.domain === null ? '' : `in specs/${glossary.domain}/ `;
    for (const term of glossary.terms) {
      for (const name of term.model.filter((n) => !names.has(n))) {
        errors.push(
          `${glossary.uri}: "${term.term}" names model "${name}", which no Quint spec ${scope}declares`
        );
      }
    }
  }
}
