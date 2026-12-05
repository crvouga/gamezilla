import {
  AstBuilder,
  compile,
  GherkinClassicTokenMatcher,
  Parser,
} from '@cucumber/gherkin';
import {
  type FeatureChild,
  IdGenerator,
  type Pickle,
  type Step,
} from '@cucumber/messages';

export type StepType = 'Context' | 'Action' | 'Outcome' | 'Unknown';

export type SpecStep = {
  readonly keyword: string;
  readonly type: StepType;
  readonly text: string;
  readonly line: number;
  readonly docString: string | undefined;
  readonly dataTable: readonly (readonly string[])[] | undefined;
};

export type SpecScenario = {
  readonly declarationLine: number;
  readonly declarationName: string;
  readonly name: string;
  readonly line: number;
  readonly tags: readonly string[];
  readonly steps: readonly SpecStep[];
};

export type SpecFeature = {
  readonly uri: string;
  readonly name: string;
  readonly description: string;
  readonly tags: readonly string[];
  readonly scenarios: readonly SpecScenario[];
};

type StepAst = { readonly keyword: string; readonly line: number };

type ScenarioNode = NonNullable<FeatureChild['scenario']>;

const MAX_FEATURE_NODES = 100_000;

function walkFeatureChildren(
  children: readonly FeatureChild[],
  visit: (child: FeatureChild) => void
): void {
  const pending: FeatureChild[] = [...children].reverse();
  for (let visited = 0; visited < MAX_FEATURE_NODES; visited++) {
    const next = pending.pop();
    if (next === undefined) return;
    visit(next);
    pending.push(...[...(next.rule?.children ?? [])].reverse());
  }
  if (pending.length > 0) {
    throw new Error(
      `feature has more than ${String(MAX_FEATURE_NODES)} nested elements`
    );
  }
}

function collectSteps(
  children: readonly FeatureChild[],
  into: Map<string, StepAst>
): void {
  walkFeatureChildren(children, (child) => {
    const steps: readonly Step[] =
      child.background?.steps ?? child.scenario?.steps ?? [];
    for (const step of steps) {
      into.set(step.id, {
        keyword: step.keyword.trim(),
        line: step.location.line,
      });
    }
  });
}

function recordScenarioRows(
  scenario: ScenarioNode,
  into: Map<string, number>,
  names: Map<string, string>
): void {
  into.set(scenario.id, scenario.location.line);
  names.set(scenario.id, scenario.name);
  for (const examples of scenario.examples) {
    for (const row of examples.tableBody) {
      into.set(row.id, row.location.line);
      names.set(row.id, row.cells.map((cell) => cell.value).join(', '));
    }
  }
}

function scenarioLines(
  children: readonly FeatureChild[],
  into: Map<string, number>,
  names: Map<string, string>
): void {
  walkFeatureChildren(children, (child) => {
    if (child.scenario !== undefined) {
      recordScenarioRows(child.scenario, into, names);
    }
  });
}

function toScenario(
  pickle: Pickle,
  stepAst: ReadonlyMap<string, StepAst>,
  lines: ReadonlyMap<string, number>,
  names: ReadonlyMap<string, string>
): SpecScenario {
  const firstNode = pickle.astNodeIds[0] ?? '';
  const lastNode = pickle.astNodeIds[pickle.astNodeIds.length - 1] ?? '';
  const declarationName = names.get(firstNode) ?? pickle.name;
  const name =
    firstNode !== lastNode && declarationName === pickle.name
      ? `${pickle.name} [${names.get(lastNode) ?? lastNode}]`
      : pickle.name;
  return {
    name,
    declarationName,
    declarationLine: lines.get(pickle.astNodeIds[0] ?? '') ?? 0,
    line: lines.get(lastNode) ?? 0,
    tags: pickle.tags.map((tag) => tag.name),
    steps: pickle.steps.map((step) => {
      const ast = stepAst.get(step.astNodeIds[0] ?? '');
      return {
        keyword: ast?.keyword ?? '*',
        type: step.type ?? 'Unknown',
        text: step.text,
        line: ast?.line ?? 0,
        docString: step.argument?.docString?.content,
        dataTable: step.argument?.dataTable?.rows.map((row) =>
          row.cells.map((cell) => cell.value)
        ),
      };
    }),
  };
}

export function parseFeature(source: string, uri: string): SpecFeature {
  const newId = IdGenerator.incrementing();
  const parser = new Parser(
    new AstBuilder(newId),
    new GherkinClassicTokenMatcher()
  );
  const document = parser.parse(source);
  document.uri = uri;
  const feature = document.feature;
  if (feature === undefined) {
    return { uri, name: '', description: '', tags: [], scenarios: [] };
  }
  const stepAst = new Map<string, StepAst>();
  collectSteps(feature.children, stepAst);
  const lines = new Map<string, number>();
  const names = new Map<string, string>();
  scenarioLines(feature.children, lines, names);
  const pickles = compile(document, uri, newId);
  return {
    uri,
    name: feature.name,
    description: feature.description.trim(),
    tags: feature.tags.map((tag) => tag.name),
    scenarios: pickles.map((pickle) =>
      toScenario(pickle, stepAst, lines, names)
    ),
  };
}
