export type StepMeta = {
  readonly kind: 'ui' | 'expect';
  readonly title: string;
  readonly selector: string;
  readonly detail?: string;
};

export type StepRecorder = {
  record<T>(meta: StepMeta, fn: () => Promise<T>): Promise<T>;
};
