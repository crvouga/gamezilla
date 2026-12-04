// @io-wall-ok filesystem process
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { present } from '@pkgs/assert-root-shared-ts/present';
import { slashPath } from '@pkgs/os-shared-ts/slash-path';

function memberFiles(root: string, path: string): string[] {
  const absolute = join(root, path);
  if (!statSync(absolute).isDirectory()) return [slashPath(path)];
  return readdirSync(absolute, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      slashPath(
        join(path, join(entry.parentPath, entry.name).slice(absolute.length))
      )
    );
}

export function archiveMembers(
  root: string,
  paths: readonly string[]
): Record<string, Uint8Array> {
  const members: Record<string, Uint8Array> = {};
  for (const path of paths)
    for (const member of memberFiles(root, path))
      members[member] = readFileSync(join(root, member));
  return members;
}

export async function packArchive(
  archive: string,
  root: string,
  paths: readonly string[]
): Promise<void> {
  await Bun.Archive.write(archive, archiveMembers(root, paths), {
    compress: 'gzip',
  });
}

async function openArchive(archive: string): Promise<Map<string, File>> {
  return new Bun.Archive(await Bun.file(archive).bytes()).files();
}

export async function listArchive(archive: string): Promise<string[]> {
  return [...(await openArchive(archive)).keys()];
}

export async function extractArchive(
  archive: string,
  root: string,
  paths: readonly string[]
): Promise<void> {
  const files = await openArchive(archive);
  for (const path of paths) {
    const file = files.get(path);
    if (file === undefined)
      throw new Error(`${path} is not in ${slashPath(archive)}`);
    const destination = join(root, path);
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, await file.bytes());
  }
}

if (import.meta.main) {
  const [command, archive, ...rest] = process.argv.slice(2);
  if (command === 'pack' && archive && rest.length >= 1)
    await packArchive(archive, present(rest[0], 'rest[0]'), rest.slice(1));
  else if (command === 'list' && archive && rest.length === 0)
    for (const name of await listArchive(archive))
      process.stdout.write(`${name}\n`);
  else if (command === 'extract' && archive && rest.length === 2)
    await extractArchive(
      archive,
      present(rest[0], 'rest[0]'),
      readFileSync(present(rest[1], 'rest[1]'), 'utf8')
        .split(/\r?\n/)
        .filter(Boolean)
    );
  else
    throw new Error(
      'usage: verify-evidence-tar.ts pack <archive> <root> <path>... | list <archive> | extract <archive> <root> <manifest>'
    );
}
