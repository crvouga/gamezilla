export type RegistryEntry = {
  readonly order: number;
  readonly id: string;
  readonly title: string;
  readonly category: string;
  readonly exampleModule: string;
  readonly modules: readonly string[];
  readonly primaryModule: string | null;
};

export type PropFact = {
  readonly name: string;
  readonly type: string;
  readonly optional: boolean;
  readonly doc: string;
  readonly defaultText: string | null;
  readonly values: readonly string[] | null;
};

export type ComponentFact = {
  readonly name: string;
  readonly props: readonly PropFact[];
  readonly foreignPropCount: number;
};

export type AttributeFact = {
  readonly element: string;
  readonly name: string;
  readonly value: string;
};

export type MarkupFact = {
  readonly dataComponents: readonly string[];
  readonly roles: readonly string[];
  readonly aria: readonly AttributeFact[];
  readonly domEvents: readonly AttributeFact[];
  readonly dataAttributes: readonly AttributeFact[];
  readonly tabIndex: readonly AttributeFact[];
  readonly classStates: readonly AttributeFact[];
  readonly classes: readonly string[];
  readonly testIds: readonly string[];
  readonly keys: readonly string[];
  readonly globalKeyListeners: number;
  readonly defaults: ReadonlyMap<string, string>;
  readonly sharedModules: readonly string[];
};

export type ModuleFact = {
  readonly module: string;
  readonly file: string;
  readonly components: readonly ComponentFact[];
  readonly markup: MarkupFact;
  readonly sharedKeys: readonly string[];
};

export type LiteralKind =
  | 'color'
  | 'length'
  | 'duration'
  | 'z-index'
  | 'font'
  | 'easing'
  | 'opacity'
  | 'grid-utility'
  | 'numeric-constant';

export type LiteralFact = {
  readonly file: string;
  readonly line: number;
  readonly kind: LiteralKind;
  readonly literal: string;
  readonly context: string;
};

export type TokenFact = {
  readonly path: string;
  readonly type: string;
  readonly value: string;
  readonly alias: string | null;
  readonly description: string;
};

export type CssVarFact = {
  readonly block: string;
  readonly name: string;
  readonly value: string;
};

export type CssRuleFact = {
  readonly file: string;
  readonly context: string;
  readonly selector: string;
  readonly declarations: readonly string[];
};

export type Inventory = {
  readonly commit: string;
  readonly registry: readonly RegistryEntry[];
  readonly modules: readonly ModuleFact[];
  readonly tokens: readonly TokenFact[];
  readonly cssVars: readonly CssVarFact[];
  readonly literals: readonly LiteralFact[];
  readonly styles: readonly CssRuleFact[];
};
