/** Mutable live-update socket URL for sync-engine `createPubSub` (sync factory). */
export type PubSubUrlHolder = {
  url: string | null;
};

const holders = new Map<string, PubSubUrlHolder>();

export function pubsubUrlHolderFor(databaseName: string): PubSubUrlHolder {
  let holder = holders.get(databaseName);
  if (holder === undefined) {
    holder = { url: null };
    holders.set(databaseName, holder);
  }
  return holder;
}

export function setPubSubUrlForDatabase(
  databaseName: string,
  url: string | null
): void {
  pubsubUrlHolderFor(databaseName).url = url;
}
