const STAGES = new Set(['pr', 'release', 'nightly']);

export const PR_ROOT_TASKS: readonly string[] = [
  '@libs/tools-harness-ts#verify:root-lint',
  '@libs/tools-harness-ts#ci:syncpack',
  '@libs/tools-harness-ts#ci:workspace-lifecycle',
  '@libs/tools-harness-ts#ci:cache-hygiene',
  '@libs/tools-harness-ts#ci:package-names',
  '@libs/tools-harness-ts#ci:technology-footprint',
  '@libs/tools-harness-ts#ci:conformance',
  '@libs/tools-harness-ts#verify:workflow-security',
  '@libs/tools-harness-ts#verify:holdouts',
];

export const PR_TASKS: readonly string[] = [
  ...PR_ROOT_TASKS,
  'tc',
  'lint',
  'test',
  'test:unit:1',
  'test:unit:2',
  '@apps/product-ts#verify:worker-retirement',
  '@apps/product-ts#verify:bundle-budget',
  '@apps/product-ts#verify:worker-bundle',
  '@libs/runtime-server-ts#verify:schema-evolution',
  '@libs/tools-harness-ts#verify:secrets',
  '@libs/tools-harness-ts#verify:actionlint',
];

export function ciStageTasks(
  catalog: readonly string[],
  stage: string | undefined,
  visualMatrix = false
): readonly string[] {
  if (stage !== undefined && stage !== '' && !STAGES.has(stage))
    throw new Error(`Unknown CI stage: ${stage}`);
  if (stage === 'release' || (stage === 'nightly' && visualMatrix)) {
    const filtered = catalog.filter(
      (task) => !task.startsWith('@pkgs/ui-root-harness-ts#ci:storybook:')
    );
    return stage === 'nightly'
      ? [...filtered, '@pkgs/ui-root-harness-ts#storybook:coverage']
      : filtered;
  }
  return stage === 'pr'
    ? catalog.filter((task) => PR_TASKS.includes(task))
    : catalog;
}

export function isBlockingCiTask(
  id: string,
  catalog: readonly string[]
): boolean {
  return (
    catalog.includes(id) || catalog.includes(id.slice(id.indexOf('#') + 1))
  );
}

export function deploymentTasks(catalog: readonly string[]): readonly string[] {
  const tasks = catalog.filter(
    (task) =>
      task.startsWith('@apps/product-ts#verify:') ||
      [
        '@libs/infra-server-ts#verify:repository-policy',
        '@libs/runtime-server-ts#verify:schema-evolution',
        '@libs/tools-harness-ts#ci:audit',
        '@libs/tools-harness-ts#verify:workflow-security',
        '@libs/tools-harness-ts#verify:holdouts',
        '@libs/tools-harness-ts#verify:secrets',
        '@libs/tools-harness-ts#verify:actionlint',
      ].includes(task)
  );
  return [
    ...tasks,
    '@apps/product-ts#test:release-journeys:critical',
    '@apps/product-api-ts#test',
    '@libs/billing-harness-ts#test',
    '@libs/permissions-harness-ts#test',
    '@libs/infra-server-ts#test',
    '@pkgs/db-migrate-shared-ts#test',
    '@pkgs/auth-root-harness-ts#test',
  ];
}
