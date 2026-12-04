import {
  CucumberExpression,
  type ParameterTypeRegistry,
} from '@cucumber/cucumber-expressions';
import type { ExtractedStep } from './extract';
import type { SpecFeature, SpecStep } from './parse';
import { domainOf } from './tags';

export type PackageSpecs = {
  readonly name: string;
  readonly domains: readonly string[];
  readonly features: readonly SpecFeature[];
  readonly definitions: readonly ExtractedStep[];
  readonly imports: readonly string[];
  readonly sharedSteps?: boolean;
};

export type SpecCheckInput = {
  readonly allowedImplementationWords?: ReadonlyMap<string, readonly string[]>;
  readonly packages: readonly PackageSpecs[];
  readonly shared: readonly ExtractedStep[];
  readonly external?: readonly ExtractedStep[];
  readonly parameterTypes: ParameterTypeRegistry;
};

export const MECHANICS_WORDS = [
  'tap',
  'taps',
  'tapped',
  'click',
  'clicks',
  'clicked',
  'press',
  'presses',
  'pressed',
  'button',
  'modal',
  'dialog',
  'scroll',
  'scrolls',
  'swipe',
  'swipes',
  'navigate',
  'navigates',
  'menu',
  'input',
] as const;

const MECHANICS = new RegExp(`\\b(${MECHANICS_WORDS.join('|')})\\b`, 'i');

export const IMPLEMENTATION_WORDS = [
  'api',
  'apis',
  'bucket',
  'cache',
  'cached',
  'callback',
  'callbacks',
  'certificate',
  'column',
  'columns',
  'cookie',
  'cookies',
  'cors',
  'credential',
  'credentials',
  'database',
  'databases',
  'dns',
  'emqx',
  'endpoint',
  'endpoints',
  'env var',
  'grafana',
  'header',
  'headers',
  'http',
  'https',
  'indexeddb',
  'json',
  'localstorage',
  'migration',
  'migrations',
  'mqtt',
  'oauth',
  'opentofu',
  'otlp',
  'postgres',
  'redirect',
  'redirects',
  'schema',
  'secret store',
  'service worker',
  'sql',
  'sqlite',
  'tempo',
  'terraform',
  'tls',
  'token',
  'tokens',
  'webhook',
  'webhooks',
  'websocket',
  'websockets',
  'worker',
  'workers',
  'wss',
] as const;

const NARRATOR = /\b(I|I'm|I've|me|my|mine)\b|\bthe users?\b/;

const IMPLEMENTATION = new RegExp(
  `\\b(${IMPLEMENTATION_WORDS.join('|')})\\b`,
  'i'
);

type Compiled = {
  readonly step: ExtractedStep;
  readonly expression: CucumberExpression;
  readonly owner: string;
};

function compileAll(
  input: SpecCheckInput,
  errors: string[]
): readonly Compiled[] {
  const out: Compiled[] = [];
  const add = (step: ExtractedStep, owner: string) => {
    try {
      out.push({
        step,
        owner,
        expression: new CucumberExpression(step.text, input.parameterTypes),
      });
    } catch (cause) {
      errors.push(
        `${step.file}:${String(step.line)}: bad step expression "${step.text}": ${cause instanceof Error ? cause.message : String(cause)}`
      );
    }
  };
  for (const step of input.shared) add(step, 'shared');
  for (const step of input.external ?? []) add(step, 'external');
  for (const pkg of input.packages) {
    for (const step of pkg.definitions) add(step, pkg.name);
  }
  return out;
}

function visibleTo(pkg: PackageSpecs, compiled: Compiled): boolean {
  return (
    (compiled.owner === 'shared' && pkg.sharedSteps !== false) ||
    compiled.owner === pkg.name ||
    pkg.imports.includes(compiled.step.file)
  );
}

export function allowedDomains(
  pkg: PackageSpecs,
  uri: string
): readonly string[] {
  const dir = /^specs\/([a-z0-9-]+)\/[^/]+\.feature$/.exec(uri)?.[1];
  return dir === undefined ? pkg.domains : [dir];
}

type ScenarioStepCheck = {
  readonly pkg: PackageSpecs;
  readonly feature: SpecFeature;
  readonly compiled: readonly Compiled[];
  readonly used: Set<Compiled>;
  readonly errors: string[];
};

function checkMatchedStep(
  step: SpecStep,
  where: string,
  matches: readonly Compiled[],
  check: ScenarioStepCheck
): void {
  const { errors, used } = check;
  if (matches.length === 0) {
    errors.push(`${where}: undefined step "${step.keyword} ${step.text}"`);
    return;
  }
  if (matches.length > 1) {
    errors.push(
      `${where}: ambiguous step "${step.text}" matches ${matches
        .map((m) => `"${m.step.text}" (${m.step.file}:${String(m.step.line)})`)
        .join(', ')}`
    );
  }
  for (const match of matches) {
    used.add(match);
    if (match.step.pending) {
      errors.push(
        `${where}: pending step "${step.text}" (${match.step.file}:${String(match.step.line)})`
      );
    }
  }
}

function checkScenarioSteps(check: ScenarioStepCheck): void {
  const { compiled, feature, pkg } = check;
  const visible = compiled.filter((c) => visibleTo(pkg, c));
  for (const scenario of feature.scenarios) {
    for (const step of scenario.steps) {
      const where = `${feature.uri}:${String(step.line)}`;
      const matches = visible.filter(
        (c) => c.expression.match(step.text) !== null
      );
      checkMatchedStep(step, where, matches, check);
    }
  }
}

function checkScenarioTags(
  pkg: PackageSpecs,
  feature: SpecFeature,
  errors: string[]
): void {
  const names = new Map<string, number>();
  for (const scenario of feature.scenarios) {
    const where = `${feature.uri}:${String(scenario.line)}`;
    if (
      names.has(scenario.declarationName) &&
      names.get(scenario.declarationName) !== scenario.declarationLine
    ) {
      errors.push(
        `${where}: duplicate scenario name "${scenario.declarationName}"`
      );
    }
    names.set(scenario.declarationName, scenario.declarationLine);
    const domain = domainOf(scenario.tags);
    const allowed = allowedDomains(pkg, feature.uri);
    if (domain === null) {
      errors.push(
        `${where}: scenario has no @domain tag (expected @domain:${allowed.join(' or @domain:')})`
      );
    } else if (!allowed.includes(domain)) {
      errors.push(
        `${where}: @domain:${domain} but the feature lives in ${feature.uri} (expected @domain:${allowed.join(' or @domain:')})`
      );
    }
  }
}

function checkScenarioShape(feature: SpecFeature, errors: string[]): void {
  for (const scenario of feature.scenarios) {
    const where = `${feature.uri}:${String(scenario.line)}: scenario "${scenario.name}"`;
    if (!scenario.steps.some((step) => step.type === 'Outcome')) {
      errors.push(`${where} has no Then; every scenario states an outcome`);
    }
    let acted = false;
    for (const step of scenario.steps) {
      if (step.type === 'Action' || step.type === 'Outcome') acted = true;
      else if (step.type === 'Context' && acted) {
        errors.push(
          `${feature.uri}:${String(step.line)}: Given "${step.text}" comes after the scenario acted; context goes first (or split the scenario)`
        );
      }
    }
  }
}

function checkStepWording(
  feature: SpecFeature,
  errors: string[],
  allowedWords: readonly string[]
): void {
  const allowed = new Set(allowedWords.map((word) => word.toLowerCase()));
  for (const scenario of feature.scenarios) {
    for (const step of scenario.steps) {
      const narrator = NARRATOR.exec(step.text);
      if (narrator !== null) {
        errors.push(
          `${feature.uri}:${String(step.line)}: step "${step.text}" is narrated ("${narrator[0]}"); name the person (Alice, a guest) instead`
        );
      }
      const hit = MECHANICS.exec(step.text);
      if (hit !== null) {
        errors.push(
          `${feature.uri}:${String(step.line)}: step "${step.text}" describes UI mechanics ("${hit[1] ?? ''}"); say the intent instead`
        );
      }
      const leak = [
        ...step.text.matchAll(new RegExp(IMPLEMENTATION, 'gi')),
      ].find((match) => {
        const word = match[1];
        if (word === undefined) {
          throw new Error('expected the implementation word to be present');
        }
        return !allowed.has(word.toLowerCase());
      });
      if (leak !== undefined) {
        errors.push(
          `${feature.uri}:${String(step.line)}: step "${step.text}" names implementation ("${leak[1] ?? ''}"); say the product behavior instead`
        );
      }
    }
  }
}

function checkUnused(
  compiled: readonly Compiled[],
  used: ReadonlySet<Compiled>,
  errors: string[]
): void {
  for (const c of compiled) {
    if (!used.has(c)) {
      errors.push(
        `${c.step.file}:${String(c.step.line)}: unused step definition "${c.step.text}"`
      );
    }
  }
}

export function checkSpecs(input: SpecCheckInput): readonly string[] {
  const errors: string[] = [];
  const compiled = compileAll(input, errors);
  const used = new Set<Compiled>();
  for (const pkg of input.packages) {
    for (const feature of pkg.features) {
      checkScenarioSteps({ compiled, errors, feature, pkg, used });
      checkScenarioTags(pkg, feature, errors);
      checkStepWording(
        feature,
        errors,
        input.allowedImplementationWords?.get(
          allowedDomains(pkg, feature.uri)[0] ?? ''
        ) ?? []
      );
      checkScenarioShape(feature, errors);
    }
  }
  checkUnused(compiled, used, errors);
  return errors;
}
