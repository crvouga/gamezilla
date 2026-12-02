import { present } from '@pkgs/assert-root-shared-ts/present';
import { SCHEMA_EPOCH } from '@pkgs/sync-engine-client-ts/local-schema';
import type { LocalDomainSchema } from '@pkgs/sync-engine-client-ts/local-schema-migrate';
import {
  exampleLocalSchemaExtraColumn,
  exampleLocalSchemaExtraTable,
  notesAllWithColorQuery,
  setNoteColor,
  setTag,
  tagsAllQuery,
} from './hardening-fixtures';
import type { RestartClientOpts } from './lifecycle';
import { exampleMutationRegistry, exampleQueryRegistry } from './registries';

const EXAMPLE_SCHEMA_VARIANTS = [
  'baseline',
  'extraColumn',
  'extraTable',
  'epochBump',
] as const;

export type ExampleSchemaVariant = (typeof EXAMPLE_SCHEMA_VARIANTS)[number];

export function parseExampleSchemaVariant(value: string): ExampleSchemaVariant {
  return present(
    EXAMPLE_SCHEMA_VARIANTS.find((variant) => variant === value),
    `example schema variant ${value}`
  );
}

export function exampleRestartOptsForVariant(
  variant: ExampleSchemaVariant
): RestartClientOpts {
  const preserve = { preserveLocalDb: true as const };
  switch (variant) {
    case 'baseline':
      return preserve;
    case 'extraColumn':
      return {
        ...preserve,
        localSchema: exampleLocalSchemaExtraColumn,
        mutationRegistry: {
          ...exampleMutationRegistry,
          [setNoteColor.name]: setNoteColor,
        },
        queryRegistry: {
          ...exampleQueryRegistry,
          [notesAllWithColorQuery.name]: notesAllWithColorQuery,
        },
        sessionQuery: { name: 'notesAll', params: {} },
      };
    case 'extraTable':
      return {
        ...preserve,
        localSchema: exampleLocalSchemaExtraTable,
        mutationRegistry: {
          ...exampleMutationRegistry,
          [setTag.name]: setTag,
        },
        queryRegistry: {
          ...exampleQueryRegistry,
          [tagsAllQuery.name]: tagsAllQuery,
        },
        sessionQuery: { name: 'notesAll', params: {} },
      };
    case 'epochBump':
      return { ...preserve, schemaEpoch: SCHEMA_EPOCH + 1 };
    default: {
      const _exhaustive: never = variant;
      return _exhaustive;
    }
  }
}

export function exampleSchemaForVariant(
  variant: ExampleSchemaVariant
): LocalDomainSchema | undefined {
  switch (variant) {
    case 'baseline':
    case 'epochBump':
      return undefined;
    case 'extraColumn':
      return exampleLocalSchemaExtraColumn;
    case 'extraTable':
      return exampleLocalSchemaExtraTable;
    default: {
      const _exhaustive: never = variant;
      return _exhaustive;
    }
  }
}
