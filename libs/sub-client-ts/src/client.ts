import type { IconComponent } from '@pkgs/ui-root-client-ts/create-icon';
import type { JSX } from '@solidjs/web';
import type { Component } from 'solid-js';

export type SubRoute = {
  readonly path: string;
  readonly component: Component;
  readonly tab?: true | undefined;
};

export type SubTab = {
  readonly name: string;
  readonly href: string;
  readonly order: number;
  readonly label: () => string;
  readonly Icon: IconComponent;
  readonly testID: string;
  readonly alsoActiveUnder?: readonly string[] | undefined;
  readonly showInSpaceBar?: boolean | undefined;
};

export type SubProvider = Component<{ readonly children: JSX.Element }>;

export type SubClient = {
  readonly name: string;
  readonly subs?: readonly SubClient[];
  readonly routes: readonly SubRoute[];
  readonly tabs?: readonly SubTab[];
  readonly chrome?: SubProvider;
  readonly session?: SubProvider;
  readonly tabsDock?: Component;
  readonly prefetch?: () => Promise<unknown>;
};

export function defineSubClient(client: SubClient): SubClient {
  return client;
}
