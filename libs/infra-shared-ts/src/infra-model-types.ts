import type { ExternalRef, Link } from './infra-kinds';

export type InstanceModel = {
  readonly key: string | number | null;
  readonly label: string | null;
  readonly links: readonly Link[];
};

export type NodeModel = {
  readonly address: string;
  readonly mode: 'managed' | 'data';
  readonly type: string;
  readonly name: string;
  readonly provider: string;
  readonly title: string;
  readonly logo: string;
  readonly category: string;
  readonly modulePath: readonly string[];
  readonly group: string;
  readonly expansion: 'single' | 'count' | 'for_each' | 'unknown';
  readonly instances: readonly InstanceModel[];
  readonly externals: readonly ExternalRef[];
  readonly stateful: boolean;
  readonly preventDestroy: boolean;
  readonly adopted: boolean;
  readonly file: string;
  readonly line: number;
};

export type EdgeModel = { readonly from: string; readonly to: string };

export type ModuleModel = {
  readonly name: string;
  readonly path: readonly string[];
  readonly description: string;
  readonly dir: string;
  readonly addresses: readonly string[];
};

export type ProviderUse = {
  readonly name: string;
  readonly source: string | null;
  readonly constraint: string | null;
  readonly locked: string | null;
};

export type RemovedModel = {
  readonly address: string;
  readonly provider: string;
  readonly type: string;
  readonly destroy: boolean;
};

export type StackModel = {
  readonly stack: string;
  readonly env: string | null;
  readonly description: string;
  readonly dir: string;
  readonly nodes: readonly NodeModel[];
  readonly edges: readonly EdgeModel[];
  readonly modules: readonly ModuleModel[];
  readonly providers: readonly ProviderUse[];
  readonly state: {
    readonly bucket: string | null;
    readonly key: string | null;
    readonly encrypted: boolean;
  };
  readonly removed: readonly RemovedModel[];
  readonly diagnostics: readonly { file: string; message: string }[];
};

export type EnvModel = {
  readonly env: string;
  readonly displayName: string;
  readonly suffix: string;
  readonly protection: string;
  readonly hosts: Readonly<Record<string, string>>;
  readonly worker: string | null;
  readonly stacks: readonly StackModel[];
};

export type InfraModel = {
  readonly project: string;
  readonly globals: readonly StackModel[];
  readonly envs: readonly EnvModel[];
  readonly vars: Readonly<Record<string, unknown>>;
  readonly sourceCount: number;
};
