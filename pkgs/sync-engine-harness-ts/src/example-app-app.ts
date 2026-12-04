import { exampleDomainOpArbs, exampleServerOpArbs } from './domain-arbs';
import { exampleDomainPack } from './example-app-domain-pack';
import { insertCatalogNote } from './insert-catalog-note';
import type { SyncApp } from './scenario-app';
import type { ExampleSchemaVariant } from './schema-variants';
import { exampleRestartOptsForVariant } from './schema-variants';
import { seedLargeCatalogNotes } from './seed-large-catalog';
import { writeNoteBody } from './write-note-body';

const EXAMPLE_SCHEMA_VARIANTS: readonly ExampleSchemaVariant[] = [
  'baseline',
  'extraColumn',
  'extraTable',
  'epochBump',
];

function asExampleSchemaVariant(variant: string): ExampleSchemaVariant {
  const known = EXAMPLE_SCHEMA_VARIANTS.find((name) => name === variant);
  if (known === undefined) {
    throw new Error(`unknown example schema variant: ${variant}`);
  }
  return known;
}

export const exampleApp: SyncApp = {
  pack: exampleDomainPack,
  domainOpArbs: exampleDomainOpArbs,
  serverOpArbs: exampleServerOpArbs,
  restartOptsForVariant: (variant) =>
    exampleRestartOptsForVariant(asExampleSchemaVariant(variant)),
  serverOps: {
    writeNoteBodySilent: async (surface, args) => {
      const noteId = args['noteId'];
      const body = args['body'];
      if (typeof noteId !== 'string' || typeof body !== 'string') return;
      await writeNoteBody(surface.server, { id: noteId, body, notify: false });
    },
    insertCatalogNoteSilent: async (surface, args) => {
      const noteId = args['noteId'];
      const body = args['body'];
      if (typeof noteId !== 'string' || typeof body !== 'string') return;
      await insertCatalogNote(surface.server, {
        id: noteId,
        body,
        notify: false,
      });
    },
    insertCatalogNoteNotify: async (surface, args) => {
      const noteId = args['noteId'];
      const body = args['body'];
      if (typeof noteId !== 'string' || typeof body !== 'string') return;
      await insertCatalogNote(surface.server, {
        id: noteId,
        body,
        notify: true,
      });
    },
    seedLargeCatalogSilent: async (surface, args) => {
      const count = args['count'];
      if (typeof count !== 'number') return;
      await seedLargeCatalogNotes(surface.server, { count, notify: true });
    },
  },
};
