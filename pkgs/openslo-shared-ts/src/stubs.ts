export type SloStubInput = {
  readonly packageName: string;
  readonly specPath: string;
  readonly specUri: string;
  readonly entry: string;
  readonly bridge: string;
  readonly reportDir: string;
  readonly environment?: string;
};

export function sloStubFileName(specUri: string): string {
  return `${specUri
    .replace(/^specs\//, '')
    .replace(/\.openslo\.ya?ml$/, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')}.openslo.test.ts`;
}

export function sloStubSource(input: SloStubInput): string {
  const q = JSON.stringify;
  return [
    `import ${q(input.entry)};`,
    `import { runObjectiveSpec } from ${q(input.bridge)};`,
    '',
    `runObjectiveSpec({ packageName: ${q(input.packageName)}, specPath: ${q(input.specPath)}, specUri: ${q(input.specUri)}, reportDir: ${q(input.reportDir)}${input.environment === undefined ? '' : `, environment: ${q(input.environment)}`} });`,
    '',
  ].join('\n');
}
