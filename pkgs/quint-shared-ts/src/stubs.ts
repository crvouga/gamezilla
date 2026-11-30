export type ModelStubInput = {
  readonly packageName: string;
  readonly specPath: string;
  readonly specUri: string;
  readonly quintEntry: string;
  readonly bridge: string;
  readonly reportDir: string;
  readonly slice?: ModelStubSlice | undefined;
  readonly replayPlan?: object | null | undefined;
};

export type ModelStubSlice = { readonly index: number; readonly count: number };

export function modelStubFileName(
  specUri: string,
  slice?: ModelStubSlice
): string {
  const suffix =
    slice === undefined
      ? ''
      : `-s${String(slice.index)}of${String(slice.count)}`;
  return `${specUri
    .replace(/^specs\//, '')
    .replace(/\.qnt$/, '')
    .replace(/[^a-zA-Z0-9]+/g, '-')}${suffix}.qnt.test.ts`;
}

export function modelStubSource(input: ModelStubInput): string {
  const q = JSON.stringify;
  return [
    `import ${q(input.quintEntry)};`,
    `import { runQuintModel } from ${q(input.bridge)};`,
    '',
    `runQuintModel({ packageName: ${q(input.packageName)}, specPath: ${q(input.specPath)}, specUri: ${q(input.specUri)}, reportDir: ${q(input.reportDir)}${input.slice === undefined ? '' : `, slice: ${q(input.slice)}`}${input.replayPlan === undefined ? '' : `, replayPlan: ${q(input.replayPlan)}`} });`,
    '',
  ].join('\n');
}
