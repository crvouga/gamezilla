import { defineAction } from '@pkgs/harness-root-shared-ts/define-action';
import sql, { join } from '@pkgs/sql-root-shared-ts/sql';
import { contentClient, currentContentEditor } from './content-actions';
import { openContentSection } from './content-screen-places';
import { contentWait, waitForContent } from './content-sync';
import type { ContentHarness } from './content-system';
import { mountContentExample } from './mount-content-example';

export const seedEqualTimeAttempts = defineAction({
  name: 'seedEqualTimeAttempts',
  act: async (s: ContentHarness) => {
    const source = currentContentEditor(s, 'alice:phone');
    const owner = contentClient(s, 'bob:phone').actorId;
    const ids = Array.from(
      { length: 35 },
      (_, index) => `attempt-${String(index).padStart(2, '0')}`
    );
    const stamp = '2023-11-14T22:13:21.000Z';
    const history =
      '{"entries":[{"action":null,"state":"count:0"}],"cursor":0}';
    await s.server.db.run(
      sql`INSERT INTO puzzle_content_attempts (id, owner_id, puzzle_id, source_id, game_id, mode, pack_revision_id, current_position_id, activity_order, rules_version, created_at, updated_at, deleted_at) VALUES ${join(ids.map((id) => sql`(${id}, ${owner}, ${source.documentId}, ${source.parentId}, ${'counting'}, ${'ordinary'}, ${null}, ${`position-${id}`}, ${0}, ${1}, ${stamp}, ${stamp}, ${null})`))}`
    );
    await s.server.db.run(
      sql`INSERT INTO puzzle_content_positions (id, owner_id, attempt_id, parent_id, history, conflicted, created_at, updated_at, deleted_at) VALUES ${join(ids.map((id) => sql`(${`position-${id}`}, ${owner}, ${id}, ${null}, ${history}, ${false}, ${stamp}, ${stamp}, ${null})`))}`
    );
    await s.server.notifyFanout({
      topics: [`user:${owner}`],
      tables: ['puzzle_content_attempts', 'puzzle_content_positions'],
      label: 'equal-time-attempt-page-fixture',
    });
  },
});

type ListEndWatcher = {
  readonly reach: () => void;
  disconnected: boolean;
};

/** A list end asks for its next page when the person scrolls it into reach. */
function watchListEnds(): {
  readonly scrollToListEnd: () => void;
  readonly restore: () => void;
} {
  const watchers: ListEndWatcher[] = [];
  const original = globalThis.IntersectionObserver;
  class ScrollableObserver {
    private readonly watcher: ListEndWatcher;
    constructor(
      callback: (entries: readonly { isIntersecting: boolean }[]) => void
    ) {
      this.watcher = {
        reach: () => callback([{ isIntersecting: true }]),
        disconnected: false,
      };
      watchers.push(this.watcher);
    }
    observe(): void {
      return undefined;
    }
    disconnect(): void {
      this.watcher.disconnected = true;
    }
  }
  globalThis.IntersectionObserver =
    ScrollableObserver as unknown as typeof IntersectionObserver;
  return {
    scrollToListEnd: () => {
      for (const watcher of watchers)
        if (!watcher.disconnected) watcher.reach();
    },
    restore: () => {
      globalThis.IntersectionObserver = original;
    },
  };
}

export const loadEarlierAttemptsThroughScreen = defineAction({
  name: 'loadEarlierAttemptsThroughScreen',
  act: async (s: ContentHarness) => {
    const listEnds = watchListEnds();
    const view = await mountContentExample(s, 'bob:phone');
    try {
      await openContentSection(contentWait(s), view, 'history');
      await waitForContent(s, () =>
        Promise.resolve(
          view.queryAllByTestId(/^content-attempt-/).length === 32
        )
      );
      listEnds.scrollToListEnd();
      await waitForContent(s, () =>
        Promise.resolve(
          view.queryAllByTestId(/^content-attempt-/).length === 35
        )
      );
    } finally {
      view.unmount();
      listEnds.restore();
    }
  },
});
