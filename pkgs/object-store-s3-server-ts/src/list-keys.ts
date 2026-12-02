import {
  type CommonPrefix,
  ListObjectsV2Command,
  type S3Client,
} from '@aws-sdk/client-s3';

// S3 returns at most 1000 keys per page, so these limits sit far above any
// realistic listing while still bounding every loop.
const MAX_LIST_PAGES = 100_000;
const MAX_LIST_ROUNDS = 100_000;
const LIST_BATCH_SIZE = 16;

type Directory = {
  readonly keys: readonly string[];
  readonly prefixes: readonly string[];
};

type ListWalk = {
  readonly pending: string[];
  readonly seen: Set<string>;
  readonly keys: string[];
};

function objectKeys(
  objects: readonly { readonly Key?: string | undefined }[]
): string[] {
  const keys: string[] = [];
  for (const object of objects) if (object.Key) keys.push(object.Key);
  return keys;
}

function childPrefixes(
  prefix: string,
  children: readonly CommonPrefix[]
): string[] {
  const prefixes: string[] = [];
  for (const child of children) {
    if (!child.Prefix) continue;
    if (
      !child.Prefix.startsWith(prefix) ||
      child.Prefix.length <= prefix.length
    )
      throw new Error('S3 listing returned an invalid child prefix');
    prefixes.push(child.Prefix);
  }
  return prefixes;
}

async function listDirectory(
  client: S3Client,
  bucket: string,
  prefix: string
): Promise<Directory> {
  const first = await client.send(
    new ListObjectsV2Command({ Bucket: bucket, Prefix: prefix })
  );
  if (!first.IsTruncated)
    return { keys: objectKeys(first.Contents ?? []), prefixes: [] };
  return listDirectoryPages(client, bucket, prefix);
}

async function listDirectoryPages(
  client: S3Client,
  bucket: string,
  prefix: string
): Promise<Directory> {
  const keys: string[] = [];
  const prefixes: string[] = [];
  let token: string | undefined;
  for (let pageIndex = 0; pageIndex < MAX_LIST_PAGES; pageIndex++) {
    const page = await client.send(
      new ListObjectsV2Command({
        Bucket: bucket,
        Prefix: prefix,
        Delimiter: '/',
        ContinuationToken: token,
      })
    );
    keys.push(...objectKeys(page.Contents ?? []));
    prefixes.push(...childPrefixes(prefix, page.CommonPrefixes ?? []));
    if (!page.IsTruncated) return { keys, prefixes };
    if (!page.NextContinuationToken || page.NextContinuationToken === token)
      throw new Error('S3 listing pagination did not advance');
    token = page.NextContinuationToken;
  }
  throw new Error(
    `S3 listing exceeded ${MAX_LIST_PAGES} pages under prefix: ${prefix}`
  );
}

function absorbDirectory(walk: ListWalk, directory: Directory): void {
  for (const key of directory.keys) walk.keys.push(key);
  for (const child of directory.prefixes) {
    if (walk.seen.has(child)) continue;
    walk.seen.add(child);
    walk.pending.push(child);
  }
}

async function listRound(
  client: S3Client,
  bucket: string,
  walk: ListWalk
): Promise<void> {
  const batch = walk.pending.splice(0, LIST_BATCH_SIZE);
  const results = await Promise.allSettled(
    batch.map((child) => listDirectory(client, bucket, child))
  );
  for (const result of results) {
    if (result.status === 'rejected') throw result.reason;
    absorbDirectory(walk, result.value);
  }
}

export async function listS3Keys(
  client: S3Client,
  bucket: string,
  prefix: string
): Promise<readonly string[]> {
  const walk: ListWalk = {
    pending: [prefix],
    seen: new Set([prefix]),
    keys: [],
  };
  for (
    let round = 0;
    round < MAX_LIST_ROUNDS && walk.pending.length > 0;
    round++
  ) {
    await listRound(client, bucket, walk);
  }
  if (walk.pending.length > 0)
    throw new Error(
      `S3 listing exceeded ${MAX_LIST_ROUNDS} rounds under prefix: ${prefix}`
    );
  return walk.keys.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
