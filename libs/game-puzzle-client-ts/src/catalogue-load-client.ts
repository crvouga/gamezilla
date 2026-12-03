import type { Decision } from '@pkgs/permissions-shared-ts/decision';
import type { JSX } from '@solidjs/web';
import type { Accessor } from 'solid-js';
import type { CatalogueLoadJobStatus } from './catalogue-load-places';

export type CatalogueLoadJob = {
  readonly status: CatalogueLoadJobStatus;
  readonly source: string;
  readonly progress: number;
  readonly processed: number;
  readonly added: number;
  readonly updated: number;
  readonly broken: number;
  readonly duplicates: number;
  readonly error: string | null;
  readonly updatedAt: string;
  readonly finishedAt: string | null;
};

export type CatalogueSourceCheck = {
  readonly known: boolean;
  readonly checking: boolean;
  readonly error: string | null;
  readonly filename: string | null;
};

export type CatalogueSourceUpload = {
  readonly progress: number;
  readonly sentBytes: number;
  readonly totalBytes: number;
  readonly stoppable: boolean;
};

export type CatalogueLoad = {
  readonly decision: Accessor<Decision>;
  readonly online: Accessor<boolean>;
  readonly ready: Accessor<boolean>;
  readonly loading: Accessor<boolean>;
  readonly pool: Accessor<number | null>;
  readonly job: Accessor<CatalogueLoadJob | null>;
  readonly source: Accessor<CatalogueSourceCheck>;
  readonly chosenFile: Accessor<{ readonly name: string } | null>;
  readonly upload: Accessor<CatalogueSourceUpload | null>;
  readonly selectFile: (file: File | null) => void;
  readonly save: () => Promise<void>;
  readonly recheck: () => void;
  readonly start: () => Promise<void>;
  readonly stop: () => Promise<void>;
};

export type CatalogueLoadCopy = {
  readonly title: () => JSX.Element;
  readonly subtitle: () => JSX.Element;
  readonly sourceName: string;
  readonly fileLabel: () => JSX.Element;
  readonly fileAccept: string;
  readonly fileHint: () => JSX.Element;
};

export type CatalogueLoadClient = {
  readonly useLoad: () => CatalogueLoad;
  readonly copy: CatalogueLoadCopy;
};
