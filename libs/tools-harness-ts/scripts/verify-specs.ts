#!/usr/bin/env bun
// @io-wall-ok filesystem process
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SPEC_PARAMETER_TYPES } from '@libs/harness-ts/spec-parameter-types';
import { checkSpecs } from '@pkgs/gherkin-shared-ts/check';
import { parameterTypeRegistryFrom } from '@pkgs/gherkin-shared-ts/registry';
import { nearDuplicates } from '@pkgs/gherkin-shared-ts/similarity';
import { specSmells } from '@pkgs/gherkin-shared-ts/smells';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';
import { randomWalkViolations } from './behavior-tests';
import { modelShapeProblems } from './model-shape';
import { campaignProblems, specCampaigns } from './spec-campaigns';
import { REPO_ROOT, SPECS_DIR } from './spec-constants';
import { decouplingProblems } from './spec-decoupling';
import { languageProblems, productVocabulary } from './spec-glossary';
import { specLocationProblems } from './spec-location';
import {
  externalSteps,
  sharedSteps,
  specPackages,
  specsLayoutProblems,
} from './spec-packages';

const strictDuplicates = process.argv.includes('--strict-duplicates');

const SMELLS = {
  maxSteps: 8,
  maxActions: 3,
  journeyDomains: new Set(['journeys']),
  suspectWords: [
    'server',
    'servers',
    'backend',
    'client',
    'clients',
    'harness',
  ],
} as const;

const parameterTypes = parameterTypeRegistryFrom(SPEC_PARAMETER_TYPES);

const packages = specPackages();
const campaigns = specCampaigns(REPO_ROOT);
const campaignDomains = new Set(campaigns.map((campaign) => campaign.domain));
const shared = sharedSteps();
const external = externalSteps(packages);
const specFiles = [
  ...new Bun.Glob('**/*').scanSync({ cwd: join(REPO_ROOT, SPECS_DIR) }),
]
  .sort()
  .map(slashPath)
  .map((file) => ({
    path: `${SPECS_DIR}/${file}`,
    text: readFileSync(join(REPO_ROOT, SPECS_DIR, file), 'utf8'),
  }));
const outsideSpecFiles = ['apps', 'libs', 'pkgs'].flatMap((tier) =>
  [
    ...new Bun.Glob('**/*.{feature,qnt}').scanSync({
      cwd: join(REPO_ROOT, tier),
    }),
  ]
    .map(slashPath)
    .filter(
      (file) => !file.includes('/node_modules/') && !file.includes('/.cache/')
    )
    .map((file) => ({
      path: `${tier}/${file}`,
      text: readFileSync(join(REPO_ROOT, tier, file), 'utf8'),
    }))
);
const specDomains = new Set(
  readdirSync(join(REPO_ROOT, SPECS_DIR), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => `${SPECS_DIR}/${entry.name}`)
);

const errors: string[] = [
  ...specLocationProblems(
    [...specFiles, ...outsideSpecFiles],
    specDomains,
    campaignDomains
  ),
  ...campaignProblems(REPO_ROOT, campaigns),
  ...specsLayoutProblems(packages),
  ...shared.problems,
  ...packages.flatMap((pkg) => pkg.problems),
  ...external.problems,
  ...checkSpecs({
    packages,
    external: external.steps,
    shared: shared.steps,
    parameterTypes,
    allowedImplementationWords: productVocabulary(),
  }),
  ...languageProblems(campaignDomains),
  ...modelShapeProblems(campaignDomains),
  ...randomWalkViolations(
    packages.flatMap((pkg) =>
      ['src', 'tests'].flatMap((root) =>
        [
          ...new Bun.Glob(`${root}/**/*.test.{ts,tsx}`).scanSync({
            cwd: join(REPO_ROOT, pkg.dir),
          }),
        ]
          .map(slashPath)
          .map((file) => ({
            path: `${pkg.dir}/${file}`,
            text: readFileSync(join(REPO_ROOT, pkg.dir, file), 'utf8'),
          }))
      )
    )
  ),
  ...decouplingProblems(specFiles),
];

const allDefinitions = [
  ...shared.steps,
  ...external.steps,
  ...packages.flatMap((pkg) => pkg.definitions),
];
const duplicates = nearDuplicates(
  allDefinitions,
  (step) => step.text,
  (step) => step.kind
).map(
  (pair) =>
    `near-duplicate wording: "${pair.a.text}" (${pair.a.file}:${String(pair.a.line)}) vs "${pair.b.text}" (${pair.b.file}:${String(pair.b.line)})`
);

const hard = errors;
const uniqueSoft = [...new Set(duplicates)];
const smells = specSmells(
  packages.flatMap((pkg) => pkg.features),
  SMELLS
);

for (const warning of uniqueSoft) console.warn(`warning: ${warning}`);
if (
  hard.length > 0 ||
  smells.length > 0 ||
  (strictDuplicates && uniqueSoft.length > 0)
) {
  console.error('spec verification failed:');
  for (const error of hard) console.error(`  ${error}`);
  if (strictDuplicates)
    for (const error of uniqueSoft) console.error(`  ${error}`);
  for (const smell of smells) console.error(`  smell: ${smell}`);
  process.exit(1);
}

const scenarios = packages.reduce(
  (n, pkg) => n + pkg.features.reduce((m, f) => m + f.scenarios.length, 0),
  0
);
const count = (of: (pkg: (typeof packages)[number]) => readonly unknown[]) =>
  String(packages.reduce((n, pkg) => n + of(pkg).length, 0));
process.stdout.write(
  `ok: ${String(packages.length)} packages, ${String(scenarios)} scenarios, ${count((p) => p.models)} Quint models, ${count((p) => p.decisions)} decision tables, ${count((p) => p.structures)} structures, ${count((p) => p.objectives)} objective files, ${String(allDefinitions.length)} step definitions, ${String(uniqueSoft.length)} wording warnings\n`
);
