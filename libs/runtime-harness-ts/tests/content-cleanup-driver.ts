import type {
  Driver,
  DriverNode,
} from '@pkgs/ui-testing-root-shared-ts/driver';

const SCREENS: Readonly<Record<string, readonly string[]>> = {
  library: ['content-library', 'content-play-packs'],
  choices: ['game-choices', 'game-choice-puzzle-build'],
  mine: [
    'content-library',
    'content-library-mine',
    'content-create-puzzle',
    'content-draft-river-document',
  ],
  builder: [
    'content-author',
    'content-author-stage',
    'content-open-publish',
    'content-draft-save-status',
  ],
  publish: [
    'content-author',
    'content-author-publish',
    'content-publication-status',
    'content-withdraw',
  ],
  confirm: [
    'content-author',
    'content-withdraw-dialog',
    'content-withdraw-confirm',
  ],
  success: [
    'content-author',
    'content-withdraw-dialog',
    'content-withdraw-dismiss',
  ],
};

const LEADS: Readonly<Record<string, string>> = {
  'library:nav-back': 'choices',
  'choices:game-choice-puzzle-build': 'mine',
  'mine:content-draft-river-document': 'builder',
  'mine:nav-back': 'choices',
  'builder:content-open-publish': 'publish',
  'builder:nav-back': 'mine',
  'publish:content-withdraw': 'confirm',
  'publish:nav-back': 'builder',
  'confirm:content-withdraw-confirm': 'success',
  'success:content-withdraw-dismiss': 'publish',
};

export function cleanupDriver() {
  let screen = 'library';
  let withdrawn = false;
  const visited: string[] = [];
  const unused = (): never => {
    throw new Error('Unexpected cleanup operation');
  };
  const shown = (id: string): boolean =>
    id === 'nav-back' ||
    ((id !== 'content-withdraw' || !withdrawn) &&
      (SCREENS[screen] ?? []).includes(id));
  const requireVisible = (id: string): void => {
    if (!shown(id)) throw new Error(`${id} unavailable on ${screen}`);
  };
  const ui: Driver = {
    kind: 'script',
    launch: unused,
    close: unused,
    key: unused,
    snapshotHtml: unused,
    get: (id): DriverNode => ({
      get: unused,
      attribute: unused,
      tapAt: unused,
      drag: unused,
      layout: unused,
      selectFile: unused,
      input: unused,
      clear: unused,
      key: unused,
      scroll: unused,
      wait: async (state, options) => {
        if (options?.visibleOr?.some(shown)) return;
        if (state === 'hidden' && !shown(id)) return;
        requireVisible(id);
      },
      isVisible: async () => shown(id),
      text: unused,
      tap: async () => {
        requireVisible(id);
        const next = LEADS[`${screen}:${id}`];
        if (next === undefined)
          throw new Error(`${id} leads nowhere from ${screen}`);
        if (id === 'content-withdraw-confirm') withdrawn = true;
        screen = next;
        visited.push(next);
      },
      expect: {
        visible: async () => requireVisible(id),
        hidden: async () => {
          if (shown(id)) throw new Error(`${id} is still visible on ${screen}`);
        },
        text: async () => requireVisible(id),
      },
    }),
  };
  return { ui, withdrawn: () => withdrawn, visited: () => visited };
}
