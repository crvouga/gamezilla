import { defineGameClient } from '@libs/game-menu-client-ts/game-client';
import { numberlinkCues } from '@libs/numberlink-shared-ts/numberlink-cues';
import { decodeNumberlinkDraft } from '@libs/numberlink-shared-ts/numberlink-definition';
import { numberlinkGameShared } from '@libs/numberlink-shared-ts/numberlink-game';
import { deferredComponent } from '@pkgs/async-root-client-ts/deferred-component';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { numberlinkContentFrame } from './numberlink-content-frame';
import { initialNumberlinkDefinition } from './numberlink-editor-actions';
import { numberlinkLesson } from './numberlink-lesson';
import { numberlinkSettings } from './numberlink-preferences';

const NumberlinkEditor = deferredComponent(
  () => import('./numberlink-editor'),
  'NumberlinkEditor'
);
const NumberlinkPlayer = deferredComponent(
  () => import('./numberlink-player'),
  'NumberlinkPlayer'
);
const NumberlinkPreview = deferredComponent(
  () => import('./numberlink-player'),
  'NumberlinkPreview'
);
const NumberlinkSupport = deferredComponent(
  () => import('./numberlink-player'),
  'NumberlinkSupport'
);

export const numberlinkGameClient = defineGameClient({
  shared: numberlinkGameShared,
  title: 'Numberlink',
  caption: 'Connect matching endpoints',
  tile: 'paths',
  subtitle: () => <Trans>Connect each matching pair and fill the board.</Trans>,
  lesson: numberlinkLesson,
  quickActions: ['puzzle-packs'],
  settings: numberlinkSettings,
  puzzleContent: {
    cues: numberlinkCues,
    Player: NumberlinkPlayer,
    Support: NumberlinkSupport,
    Preview: NumberlinkPreview,
    frame: numberlinkContentFrame,
    authoring: {
      Editor: NumberlinkEditor,
      initialDefinition: initialNumberlinkDefinition,
      readable: (definition) => decodeNumberlinkDraft(definition).valid,
    },
  },
});
