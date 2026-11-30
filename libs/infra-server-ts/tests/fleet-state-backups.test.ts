import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { STACKS } from '@libs/infra-shared-ts/tofu-command';

const lifecycle = readFileSync(
  join(
    import.meta.dirname,
    '../../infra-shared-ts/tofu/stacks/fleet/state-backups.tf'
  ),
  'utf8'
);
const backup = readFileSync(
  join(import.meta.dirname, '../scripts/state-backup.ts'),
  'utf8'
);

const rules = [
  ...lifecycle.matchAll(
    /id\s*=\s*"([^"]+)"[\s\S]*?prefix\s*=\s*"([^"]*)"[\s\S]*?(delete_objects_transition|abort_multipart_uploads_transition)/g
  ),
].map(([, id, prefix, transition]) => ({ id, prefix, transition }));

test('the state bucket expires only state backups, never live state', () => {
  const deletes = rules.filter(
    (rule) => rule.transition === 'delete_objects_transition'
  );
  expect(deletes).toEqual([
    {
      id: 'expire-state-backups',
      prefix: 'backups/',
      transition: 'delete_objects_transition',
    },
  ]);
  expect(STACKS).not.toContain('backups');
  expect(backup).toContain('const backupKey = `backups/');
});

test('the state bucket keeps aborting incomplete multipart uploads', () => {
  expect(rules).toContainEqual({
    id: 'abort-incomplete-multipart-uploads',
    prefix: '',
    transition: 'abort_multipart_uploads_transition',
  });
});
