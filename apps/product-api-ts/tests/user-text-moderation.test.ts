import { describe, expect, test } from 'bun:test';
import { APP } from '@libs/runtime-shared-ts/app-subs';
import { textSlots } from '@pkgs/sync-engine-shared-ts/define-mutation';
import {
  type ContentRules,
  type MutationCtx,
  MutationError,
} from '@pkgs/sync-engine-shared-ts/mutations-types';

const APP_MUTATIONS = Object.entries(await APP.mutations());

const SLOTS = APP_MUTATIONS.flatMap(([name, mutation]) =>
  textSlots(mutation.args).map((slot) => ({ ...slot, name, mutation }))
);

const IDENTIFIER =
  /(^|\.)([a-zA-Z]*[iI]d|[a-zA-Z]+Key|token|namespace|targetKey|people\.\*)$/;

const NOT_SHOWN_TO_OTHERS: Readonly<Record<string, readonly string[]>> = {
  'the device describes itself, and only its owner reads it': [
    'ensureDevice app_build_number',
    'ensureDevice app_version',
    'ensureDevice device_brand',
    'ensureDevice device_model_name',
    'ensureDevice device_name',
    'ensureDevice os_name',
    'ensureDevice os_version',
    'ensureDevice platform',
    'ensureDevice user_agent',
  ],
  'avatar settings only choose artwork and at most two initials': [
    'ensureProfile avatarConfig',
    'ensureProfile avatarConfig.*',
    'patchAvatar avatarConfig',
    'patchAvatar avatarConfig.*',
  ],
  'a suggested name the handler replaces when the rules refuse it': [
    'ensureProfile username',
  ],
  'read by the handler as one of a closed set, or refused': [
    'changePuzzleAttempt command.action',
    'createPuzzleContent body.difficulty',
    'createPuzzleFromPack body.difficulty',
    'savePuzzleContentDraft body.difficulty',
  ],
  'game data parsed by the rules of its game': [
    'appendPuzzleInteraction uci',
    'chooseMultiplayerSetup setup',
    'createPuzzleContent body.definition',
    'createPuzzleFromPack body.definition',
    'findChessOpponent timeControl',
    'playMultiplayerMove uci',
    'savePuzzleContentDraft body.definition',
  ],
  'catalog keys, masked where the activity feed shows them': [
    'completeGameLesson game',
    'completeGameLesson lesson',
  ],
  'read only by the person who sent it': [
    'savePuzzleFeedSettings config',
    'updateProfileDetails timezone',
  ],
  'read only by the team': [
    'configureSyntheticPopulation preferredVersion',
    'shareCancellationFeedback comment',
    'startPuzzleImport filename',
    'startPuzzleImport source',
    'uploadCatalogueSource file',
    'uploadCatalogueSource filename',
    'uploadCatalogueSource key',
  ],
  'addresses and provider names, never shown': [
    'confirmCheckoutReturn provider',
    'openBillingPortal returnUrl',
    'startCheckout returnUrl',
  ],
};

const moderated = SLOTS.filter((slot) => slot.rule !== undefined);

function argsWith(path: string, text: string): unknown {
  return path
    .split('.')
    .reduceRight<unknown>((inner, key) => ({ [key]: inner }), text);
}

const unreachable = () =>
  Promise.reject(new Error('the handler ran with unchecked text'));

function host(contentRules: ContentRules | undefined): MutationCtx {
  return {
    tx: { query: unreachable, run: unreachable },
    env: {
      actorId: 'alice',
      deviceId: 'phone',
      accountId: null,
      isAnon: false,
      now: () => new Date(0),
      createId: () => 'id',
      ...(contentRules === undefined ? {} : { contentRules }),
    },
  };
}

describe('user text reaches the app only through content moderation', () => {
  test('every text a client can send is moderated or accounted for', () => {
    const unaccounted = [
      ...new Set(
        SLOTS.filter(
          (slot) => slot.rule === undefined && !IDENTIFIER.test(slot.path)
        ).map((slot) => `${slot.name} ${slot.path}`)
      ),
    ];
    expect(unaccounted.toSorted()).toEqual(
      Object.values(NOT_SHOWN_TO_OTHERS).flat().toSorted()
    );
  });

  test('moderated text is declared only where the mutation itself checks it', () => {
    expect(moderated.length).toBeGreaterThan(0);
    expect(
      moderated
        .filter((slot) => slot.mutation.execution === 'server')
        .map((slot) => slot.name)
    ).toEqual([]);
  });

  test.each(moderated.map((slot) => [slot.name, slot.path, slot] as const))(
    '%s refuses a disallowed %s before its handler runs',
    async (_name, path, slot) => {
      const refusing: ContentRules = {
        checkWrite: () => ({ allowed: false }),
      };
      const run = slot.mutation.run(host(refusing), argsWith(path, 'word'));
      await expect(run).rejects.toBeInstanceOf(MutationError);
      await expect(run).rejects.toHaveProperty('code', slot.rule?.code);
    }
  );

  test.each(moderated.map((slot) => [slot.name, slot.path, slot] as const))(
    '%s will not take %s on a host with no content rules',
    async (_name, path, slot) => {
      await expect(
        slot.mutation.run(host(undefined), argsWith(path, 'word'))
      ).rejects.toThrow('no content rules');
    }
  );
});
