export type TestIdSelector = {
  readonly kind: 'testId';
  readonly value: string;
};

export function testIdSelector(value: string): TestIdSelector {
  return { kind: 'testId', value };
}
