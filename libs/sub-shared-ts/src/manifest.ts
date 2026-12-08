import type { TableDef } from '@pkgs/db-schema-root-shared-ts/define-table';
import type { Mutation } from '@pkgs/sync-engine-shared-ts/mutations-types';
import type { QueryContract } from '@pkgs/sync-engine-shared-ts/queries-types';
import type { TopicMapEntry } from '@pkgs/sync-engine-shared-ts/topic-map';
import type { RegisteredGame } from '@pkgs/turn-game-shared-ts/game-rules';
import type { PuzzleContent } from '@pkgs/turn-game-shared-ts/puzzle-content';
import type {
  AccountPrivacyContribution,
  AccountPrivacyGuard,
} from './account-privacy';

export type TableNamesOf<Tables extends readonly TableDef[]> =
  Tables[number]['name'];

export type TopicMapFor<TableName extends string> = {
  readonly [K in TableName]?: TopicMapEntry;
};

export type ForeignTopicMapEntry = Pick<
  TopicMapEntry,
  'topics' | 'topicsByRow' | 'subscribeTopics'
>;

export type ForeignTopicMap = Readonly<Record<string, ForeignTopicMapEntry>>;

export type LoadMutations = () => Promise<readonly Mutation<unknown>[]>;

export type SubManifest<
  Name extends string = string,
  Tables extends readonly TableDef[] = readonly TableDef[],
> = {
  readonly name: Name;
  readonly subs?: readonly SubManifest[];
  readonly tables: Tables;
  readonly topicMap: TopicMapFor<TableNamesOf<Tables>>;
  readonly foreignTopics?: ForeignTopicMap;
  readonly readsForeign?: readonly string[];
  readonly queries: readonly QueryContract[];
  readonly turnGames?: readonly RegisteredGame[];
  readonly puzzleContents?: readonly {
    readonly id: string;
    readonly puzzleContent: PuzzleContent;
  }[];
  readonly sessionQueries?: readonly string[];
  readonly mutations: LoadMutations;
  readonly accountPrivacy?: AccountPrivacyContribution;
  readonly accountPrivacyGuard?: AccountPrivacyGuard;
};

export function defineSub<
  const Name extends string,
  const Tables extends readonly TableDef[],
>(manifest: SubManifest<Name, Tables>): SubManifest<Name, Tables> {
  return manifest;
}
