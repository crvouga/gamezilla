import type { SpecFeature, SpecScenario } from './parse';
import { domainOf } from './tags';

export type SmellOptions = {
  readonly maxSteps: number;
  readonly maxActions: number;
  readonly journeyDomains: ReadonlySet<string>;
  readonly suspectWords: readonly string[];
};

function scenarioSmells(
  feature: SpecFeature,
  scenario: SpecScenario,
  opts: SmellOptions,
  suspect: RegExp | null
): string[] {
  const where = `${feature.uri}:${String(scenario.line)}: scenario "${scenario.name}"`;
  const smells: string[] = [];
  const types = scenario.steps.map((step) => step.type);
  if (scenario.steps.length > opts.maxSteps) {
    smells.push(
      `${where} has ${String(scenario.steps.length)} steps (over ${String(opts.maxSteps)}); lift the steps to intent or split it`
    );
  }
  const actions = types.filter((type) => type === 'Action').length;
  if (actions > opts.maxActions) {
    smells.push(
      `${where} has ${String(actions)} When steps (over ${String(opts.maxActions)}); one event per scenario`
    );
  }
  const domain = domainOf(scenario.tags);
  const journey = domain !== null && opts.journeyDomains.has(domain);
  const chained = types.some(
    (type, i) => i > 0 && type === 'Action' && types[i - 1] === 'Outcome'
  );
  if (chained && !journey) {
    smells.push(
      `${where} acts again after a Then; that is usually one scenario per rule`
    );
  }
  if (suspect !== null) {
    for (const step of scenario.steps) {
      const hit = suspect.exec(step.text);
      if (hit !== null) {
        smells.push(
          `${feature.uri}:${String(step.line)}: step "${step.text}" mentions "${hit[1] ?? ''}"; say what a person observes instead`
        );
      }
    }
  }
  return smells;
}

export function specSmells(
  features: readonly SpecFeature[],
  opts: SmellOptions
): readonly string[] {
  const suspect =
    opts.suspectWords.length === 0
      ? null
      : new RegExp(`\\b(${opts.suspectWords.join('|')})\\b`, 'i');
  const smells: string[] = [];
  for (const feature of features) {
    if (feature.description.trim() === '') {
      smells.push(
        `${feature.uri}: feature "${feature.name}" has no description; say why the capability matters`
      );
    }
    for (const scenario of feature.scenarios) {
      smells.push(...scenarioSmells(feature, scenario, opts, suspect));
    }
  }
  return [...new Set(smells)];
}
