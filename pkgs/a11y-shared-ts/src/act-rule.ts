export type ActRule = {
  readonly id: string;
  readonly title: string;
  readonly wcag: readonly string[];
  readonly applicable: (element: Element) => boolean;
  readonly passes: (element: Element) => boolean;
};

export type ActFailure = {
  readonly rule: string;
  readonly title: string;
  readonly wcag: readonly string[];
  readonly target: string;
};
