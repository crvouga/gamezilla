export type Fixture = {
  readonly name: string;
  readonly path?: string;
  readonly source: string;
  readonly count?: number;
};

export type Fixtures = {
  readonly violations: readonly Fixture[];
  readonly allowed: readonly Fixture[];
};
