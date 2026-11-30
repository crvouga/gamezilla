export type DmnStubInput = {
  readonly packageName: string;
  readonly specPath: string;
  readonly specUri: string;
  readonly entry: string;
  readonly bridge: string;
  readonly reportDir: string;
};

export function dmnStubFileName(specUri: string): string {
  return `${specUri
    .replace(/^specs\//, '')
    .replace(/\.dmn$/, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')}.dmn.test.ts`;
}

export function dmnStubSource(input: DmnStubInput): string {
  const q = JSON.stringify;
  return [
    `import ${q(input.entry)};`,
    `import { runDecisionSpec } from ${q(input.bridge)};`,
    '',
    `runDecisionSpec({ packageName: ${q(input.packageName)}, specPath: ${q(input.specPath)}, specUri: ${q(input.specUri)}, reportDir: ${q(input.reportDir)} });`,
    '',
  ].join('\n');
}
