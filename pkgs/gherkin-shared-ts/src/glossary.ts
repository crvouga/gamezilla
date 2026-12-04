import { checkDanglingModels, checkQuintSpec } from './glossary-quint';

export type GlossaryTerm = {
  readonly term: string;
  readonly definition: string | null;
  readonly source: string | null;
  readonly from: string | null;
  readonly forms: readonly string[];
  readonly avoid: readonly string[];
  readonly model: readonly string[];
  readonly published: boolean;
};

export type Glossary = {
  readonly profile?: 'app' | 'maintenance';
  readonly uri: string;
  readonly domain: string | null;
  readonly context: string;
  readonly purpose: string;
  readonly terms: readonly GlossaryTerm[];
};

export type ProseLine = { readonly line: number; readonly text: string };

export type FeatureProse = {
  readonly uri: string;
  readonly domain: string;
  readonly lines: readonly ProseLine[];
};

export type QuintSpecNames = {
  readonly uri: string;
  readonly domain: string;
  readonly module: string | null;
  readonly imports: readonly {
    readonly from: string;
    readonly line: number;
  }[];
  readonly declarations: readonly {
    readonly name: string;
    readonly kind: string;
    readonly line: number;
  }[];
};

export type LanguageInput = {
  readonly kernel: Glossary;
  readonly glossaries: ReadonlyMap<string, Glossary>;
  readonly features: readonly FeatureProse[];
  readonly quint: readonly QuintSpecNames[];
};

export const KERNEL = 'kernel';

const TERM_KEYS = new Set([
  'term',
  'definition',
  'source',
  'from',
  'forms',
  'avoid',
  'model',
  'published',
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonBlankString(item: unknown): item is string {
  return typeof item === 'string' && item.trim() !== '';
}

function strings(
  value: unknown,
  where: string,
  problems: string[]
): readonly string[] {
  if (value === undefined) return [];
  const list: unknown[] = Array.isArray(value) ? value : [value];
  if (!list.every(isNonBlankString)) {
    problems.push(`${where}: expected a string or a list of strings`);
    return [];
  }
  return list.map((item) => item.trim());
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function unknownTermKeyProblems(
  raw: Record<string, unknown>,
  at: string
): string[] {
  return Object.keys(raw)
    .filter((key) => !TERM_KEYS.has(key))
    .map((key) => `${at}: unknown key "${key}"`);
}

function publishedTypeProblems(
  raw: Record<string, unknown>,
  at: string
): string[] {
  const published = raw['published'];
  return published !== undefined && typeof published !== 'boolean'
    ? [`${at}: "published" is true or false`]
    : [];
}

function borrowedTermProblems(
  term: GlossaryTerm,
  from: string,
  at: string
): string[] {
  const problems: string[] = [];
  if (term.definition !== null || term.source !== null) {
    problems.push(
      `${at}: a borrowed term (from: ${from}) takes its definition from there; drop "definition" / "source"`
    );
  }
  if (term.avoid.length > 0) {
    problems.push(
      `${at}: a borrowed term keeps its owner's "avoid"; declare it in ${from}'s glossary`
    );
  }
  return problems;
}

function ownershipProblems(term: GlossaryTerm, at: string): string[] {
  if (term.from !== null) {
    const problems = borrowedTermProblems(term, term.from, at);
    return term.published
      ? [`${at}: only the owning context publishes a term`, ...problems]
      : problems;
  }
  if (term.definition === null && term.source === null) {
    return [
      `${at}: needs a "definition", an outside "source", or "from: <domain>"`,
    ];
  }
  return [];
}

function termFields(
  raw: Record<string, unknown>,
  term: string,
  at: string,
  problems: string[]
): GlossaryTerm {
  return {
    term,
    definition: text(raw['definition']),
    source: text(raw['source']),
    from: text(raw['from']),
    forms: strings(raw['forms'], `${at}: forms`, problems),
    avoid: strings(raw['avoid'], `${at}: avoid`, problems),
    model: strings(raw['model'], `${at}: model`, problems),
    published: raw['published'] === true,
  };
}

function parseTerm(
  raw: unknown,
  where: string,
  problems: string[]
): GlossaryTerm | null {
  if (!isRecord(raw)) {
    problems.push(`${where}: a term is a mapping with a "term" key`);
    return null;
  }
  const term = text(raw['term']);
  if (term === null) {
    problems.push(`${where}: missing "term"`);
    return null;
  }
  const at = `${where} (${term})`;
  problems.push(...unknownTermKeyProblems(raw, at));
  const parsed = termFields(raw, term, at, problems);
  problems.push(
    ...publishedTypeProblems(raw, at),
    ...ownershipProblems(parsed, at)
  );
  return parsed;
}

const HEADER_KEYS = ['context', 'purpose', 'terms', 'profile'] as const;

function headerProblems(data: Record<string, unknown>, uri: string): string[] {
  const problems: string[] = [];
  const context = text(data['context']);
  const purpose = text(data['purpose']);
  const profile = data['profile'] ?? 'app';
  if (profile !== 'app' && profile !== 'maintenance') {
    problems.push(`${uri}: profile must be app or maintenance`);
  }
  if (context === null) problems.push(`${uri}: missing "context" (its name)`);
  if (purpose === null) {
    problems.push(`${uri}: missing "purpose" (why this context exists)`);
  }
  for (const key of Object.keys(data)) {
    if (!HEADER_KEYS.some((known) => known === key)) {
      problems.push(`${uri}: unknown key "${key}"`);
    }
  }
  return problems;
}

type TermList = {
  readonly uri: string;
  readonly domain: string | null;
  readonly seen: Map<string, number>;
};

function termOrderProblems(
  term: GlossaryTerm,
  index: number,
  list: TermList
): string[] {
  const problems: string[] = [];
  if (list.domain === null && term.from !== null) {
    problems.push(
      `${list.uri}: ${term.term}: the shared kernel defines its terms`
    );
  }
  const before = list.seen.get(term.term.toLowerCase());
  if (before !== undefined) {
    problems.push(
      `${list.uri}: "${term.term}" is defined twice (terms[${String(before)}] and terms[${String(index)}])`
    );
  }
  return problems;
}

function parseTermList(
  data: Record<string, unknown>,
  uri: string,
  domain: string | null,
  problems: string[]
): GlossaryTerm[] {
  if (!Array.isArray(data['terms'])) problems.push(`${uri}: "terms" is a list`);
  const rawTerms: unknown[] = Array.isArray(data['terms']) ? data['terms'] : [];
  const terms: GlossaryTerm[] = [];
  const list: TermList = { uri, domain, seen: new Map<string, number>() };
  rawTerms.forEach((raw, index) => {
    const term = parseTerm(raw, `${uri}: terms[${String(index)}]`, problems);
    if (term === null) return;
    problems.push(...termOrderProblems(term, index, list));
    list.seen.set(term.term.toLowerCase(), index);
    terms.push(term);
  });
  return terms;
}

export function parseGlossary(
  data: unknown,
  uri: string,
  domain: string | null
): { readonly glossary: Glossary; readonly problems: readonly string[] } {
  const empty: Glossary = { uri, domain, context: '', purpose: '', terms: [] };
  if (!isRecord(data)) {
    const problems = [
      `${uri}: expected a mapping with context, purpose and terms`,
    ];
    return { glossary: empty, problems };
  }
  const context = text(data['context']);
  const purpose = text(data['purpose']);
  const profile = data['profile'] ?? 'app';
  const problems = headerProblems(data, uri);
  const terms = parseTermList(data, uri, domain, problems);
  return {
    glossary: {
      uri,
      domain,
      profile: profile === 'maintenance' ? 'maintenance' : 'app',
      context: context ?? '',
      purpose: purpose ?? '',
      terms,
    },
    problems,
  };
}

function escape(phrase: string): string {
  return phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
}

function phrasePattern(phrase: string): RegExp {
  const flags = /^\p{Lu}/u.test(phrase) ? 'gu' : 'giu';
  return new RegExp(`(?<![\\w-])${escape(phrase)}(?:s|es)?(?![\\w-])`, flags);
}

type Vocabulary = {
  readonly terms: readonly GlossaryTerm[];
  readonly borrowedFrom: ReadonlyMap<string, string>;
};

function ownerTerm(
  term: GlossaryTerm,
  glossaries: ReadonlyMap<string, Glossary>,
  kernel?: Glossary
): GlossaryTerm | null {
  if (term.from === null) return term;
  const owner = term.from === KERNEL ? kernel : glossaries.get(term.from);
  return (
    owner?.terms.find(
      (t) => t.term.toLowerCase() === term.term.toLowerCase() && t.from === null
    ) ?? null
  );
}

function vocabularyOf(domain: string, input: LanguageInput): Vocabulary {
  const own = input.glossaries.get(domain);
  const terms: GlossaryTerm[] = [...input.kernel.terms];
  const borrowedFrom = new Map<string, string>();
  for (const term of own?.terms ?? []) {
    const resolved = ownerTerm(term, input.glossaries);
    if (resolved === null) continue;
    terms.push(resolved);
    if (term.from !== null)
      borrowedFrom.set(term.term.toLowerCase(), term.from);
  }
  return { terms, borrowedFrom };
}

function phrasesOf(term: GlossaryTerm): readonly string[] {
  return [term.term, ...term.forms];
}

function lendingProblem(
  term: GlossaryTerm,
  domain: string,
  input: LanguageInput
): string | null {
  const from = term.from ?? '';
  if (from === domain) return 'borrows from itself';
  if (!input.glossaries.has(from)) {
    return `borrows from "${from}", which is not a specs/<domain>/`;
  }
  const owner = ownerTerm(term, input.glossaries);
  if (owner === null) {
    return `borrows from ${from}, whose glossary does not define it`;
  }
  if (!owner.published) {
    return `borrows from ${from}, which does not publish it (published: true there)`;
  }
  return null;
}

function kernelProblem(
  term: GlossaryTerm,
  kernelTerms: ReadonlySet<string>,
  kernelUri: string
): string | null {
  const shared = kernelTerms.has(term.term.toLowerCase());
  if (term.from === KERNEL) {
    return shared ? null : `is not a shared-kernel term (${kernelUri})`;
  }
  return shared
    ? `is a shared-kernel term (${kernelUri}); drop it, or write "from: kernel" to name it in this context's models`
    : null;
}

function checkBorrowing(input: LanguageInput, errors: string[]): void {
  const kernelTerms = new Set(
    input.kernel.terms.map((t) => t.term.toLowerCase())
  );
  for (const [domain, glossary] of input.glossaries) {
    for (const term of glossary.terms) {
      const problem =
        kernelProblem(term, kernelTerms, input.kernel.uri) ??
        (term.from === null || term.from === KERNEL
          ? null
          : lendingProblem(term, domain, input));
      if (problem !== null) {
        errors.push(`${glossary.uri}: "${term.term}" ${problem}`);
      }
    }
  }
}

function avoidConflictsOf(
  glossary: Glossary,
  input: LanguageInput
): readonly string[] {
  const vocabulary =
    glossary.domain === null
      ? input.kernel.terms
      : vocabularyOf(glossary.domain, input).terms;
  const words = new Set(
    vocabulary.flatMap((t) => phrasesOf(t).map((p) => p.toLowerCase()))
  );
  return glossary.terms.flatMap((term) =>
    term.avoid
      .filter((avoided) => words.has(avoided.toLowerCase()))
      .map(
        (avoided) =>
          `${glossary.uri}: "${term.term}" avoids "${avoided}", which is itself a term here`
      )
  );
}

function checkAvoidConflicts(input: LanguageInput, errors: string[]): void {
  for (const glossary of [input.kernel, ...input.glossaries.values()]) {
    errors.push(...avoidConflictsOf(glossary, input));
  }
}

type Hit = { readonly phrase: string; readonly term: GlossaryTerm };

const MASK = '\u0000';

function maskTerms(line: string, terms: readonly GlossaryTerm[]): string {
  let out = line;
  for (const phrase of terms.flatMap(phrasesOf)) {
    for (const match of line.matchAll(phrasePattern(phrase))) {
      const end = match.index + match[0].length;
      out =
        out.slice(0, match.index) +
        MASK.repeat(match[0].length) +
        out.slice(end);
    }
  }
  return out;
}

function foreignTerms(
  domain: string,
  input: LanguageInput
): ReadonlyMap<string, readonly GlossaryTerm[]> {
  const out = new Map<string, GlossaryTerm[]>();
  for (const [other, glossary] of input.glossaries) {
    if (other === domain) continue;
    out.set(
      other,
      glossary.terms.filter((t) => t.published)
    );
  }
  return out;
}

function avoidedHits(
  avoided: readonly Hit[],
  masked: string,
  where: string
): string[] {
  return avoided.flatMap((hit) => {
    const found = phrasePattern(hit.phrase).exec(masked);
    if (found === null) return [];
    return [
      `${where}: "${found[0].trim()}" — say "${hit.term.term}" (the glossary avoids "${hit.phrase}")`,
    ];
  });
}

function firstPhraseMatch(
  term: GlossaryTerm,
  masked: string
): RegExpExecArray | null {
  for (const phrase of phrasesOf(term)) {
    const found = phrasePattern(phrase).exec(masked);
    if (found !== null) return found;
  }
  return null;
}

function foreignHits(
  foreign: ReadonlyMap<string, readonly GlossaryTerm[]>,
  domain: string,
  masked: string,
  where: string
): string[] {
  const out: string[] = [];
  for (const [owner, terms] of foreign) {
    for (const term of terms) {
      const found = firstPhraseMatch(term, masked);
      if (found === null) continue;
      out.push(
        `${where}: "${found[0].trim()}" is ${owner}'s term; borrow it in specs/${domain}/ubiquitous-language.yml (term: ${term.term}, from: ${owner}) or define this context's own`
      );
    }
  }
  return out;
}

function checkFeature(
  feature: FeatureProse,
  input: LanguageInput,
  errors: string[]
): void {
  const vocabulary = vocabularyOf(feature.domain, input);
  const foreign = foreignTerms(feature.domain, input);
  const avoided: Hit[] = vocabulary.terms.flatMap((term) =>
    term.avoid.map((phrase) => ({ phrase, term }))
  );
  for (const prose of feature.lines) {
    const masked = maskTerms(prose.text, vocabulary.terms);
    const where = `${feature.uri}:${String(prose.line)}`;
    errors.push(...avoidedHits(avoided, masked, where));
    errors.push(...foreignHits(foreign, feature.domain, masked, where));
  }
}

export function checkLanguage(input: LanguageInput): readonly string[] {
  const errors: string[] = [];
  checkBorrowing(input, errors);
  checkAvoidConflicts(input, errors);
  for (const feature of input.features) checkFeature(feature, input, errors);
  for (const spec of input.quint) checkQuintSpec(spec, input, errors);
  checkDanglingModels(input, errors);
  return errors;
}

const KEYWORD =
  /^\s*(?:Feature|Rule|Background|Scenario Outline|Scenario Template|Scenario|Example|Examples|Given|When|Then|And|But|\*)\s*:?\s*/;

export function featureProse(source: string): readonly ProseLine[] {
  const out: ProseLine[] = [];
  let inDocString = false;
  let previousWasDescription = false;
  source.split('\n').forEach((raw, index) => {
    const trimmed = raw.trim();
    if (trimmed.startsWith('"""') || trimmed.startsWith('```')) {
      inDocString = !inDocString;
      previousWasDescription = false;
      return;
    }
    if (inDocString || trimmed === '' || /^[@#|]/.test(trimmed)) {
      previousWasDescription = false;
      return;
    }
    const text = trimmed
      .replace(KEYWORD, '')
      .replace(/"[^"]*"|“[^”]*”|<[^>]*>/g, (m) => ' '.repeat(m.length))
      .trim();
    const description = !KEYWORD.test(trimmed);
    const previous = out.at(-1);
    if (description && previousWasDescription && previous !== undefined) {
      out[out.length - 1] = { ...previous, text: `${previous.text} ${text}` };
    } else if (text !== '') out.push({ line: index + 1, text });
    previousWasDescription = description;
  });
  return out;
}
