import { useDenialView } from '@libs/permissions-client-ts/denial-surface';
import { DefineBackButton } from '@libs/spaces-client-ts/spaces-nav-context';
import { placeBehind } from '@pkgs/turn-game-client-ts/screen-places';
import {
  type ScreenPlaceNavigation,
  useScreenPlace,
} from '@pkgs/turn-game-client-ts/use-screen-place';
import { useNavigationState } from '@pkgs/ui-root-client-ts/app-router';
import { SkeletonContent } from '@pkgs/ui-root-client-ts/skeleton';
import type { Href } from '@pkgs/ui-root-shared-ts/href';
import type { JSX } from '@solidjs/web';
import {
  type Accessor,
  createMemo,
  createSignal,
  onFlush,
  Show,
  untrack,
} from 'solid-js';
import type {
  CatalogueLoad,
  CatalogueLoadClient,
} from './catalogue-load-client';
import {
  CATALOGUE_LOAD_PLACES,
  type CatalogueLoadPlace,
  catalogueLoadLink,
  catalogueLoadStage,
  catalogueSourceStatus,
} from './catalogue-load-places';
import { CatalogueLoadScreenView } from './catalogue-load-screen-view';
import type {
  CatalogueLoadFrameView,
  CatalogueSourceView,
} from './catalogue-load-view';

export type CatalogueLoadFrame =
  | {
      readonly kind: 'space';
      readonly onLeave: () => void;
      readonly leaveLabel?: string | undefined;
    }
  | {
      readonly kind: 'route';
      readonly parent: { readonly name: JSX.Element; readonly href: Href };
    };

export type CatalogueLoadScreenProps = {
  readonly client: CatalogueLoadClient;
  readonly frame: CatalogueLoadFrame;
};

function message(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

function useCatalogueSource(
  load: CatalogueLoad,
  nav: ScreenPlaceNavigation<CatalogueLoadPlace>
): {
  readonly source: Accessor<CatalogueSourceView>;
  readonly save: () => Promise<void>;
} {
  const [saveError, setSaveError] = createSignal((): string | null => {
    load.chosenFile();
    return null;
  });
  const source = createMemo((): CatalogueSourceView => {
    const check = load.source();
    const chosen = load.chosenFile();
    return {
      status: catalogueSourceStatus({
        known: check.known,
        checking: check.checking,
        failed: check.error !== null,
        saved: check.filename !== null,
        chosen: chosen !== null,
        uploading: load.upload() !== null,
      }),
      filename: check.filename,
      chosen: chosen?.name ?? null,
      checkError: check.error,
      saveError: saveError(),
      upload: load.upload(),
    };
  });
  const save = async (): Promise<void> => {
    setSaveError(null);
    try {
      const saving = load.save();
      onFlush(() => {
        if (load.upload() !== null) nav.home();
      });
      await saving;
    } catch (cause) {
      setSaveError(message(cause));
      nav.open({ screen: 'source' });
      throw cause;
    }
  };
  return { source, save };
}

function useFrameView(
  frame: CatalogueLoadFrame,
  nav: ScreenPlaceNavigation<CatalogueLoadPlace>
): Accessor<CatalogueLoadFrameView> {
  return createMemo(
    (): CatalogueLoadFrameView =>
      frame.kind === 'route'
        ? { kind: 'routed', parent: frame.parent, onBack: nav.back }
        : { kind: 'embedded' }
  );
}

function CatalogueLoadBackButton(props: {
  readonly frame: CatalogueLoadFrame;
  readonly nav: ScreenPlaceNavigation<CatalogueLoadPlace>;
  readonly leaves: Accessor<boolean>;
}): JSX.Element {
  return (
    <Show when={props.frame.kind === 'space' ? props.frame : null} keyed>
      {(space) => (
        <DefineBackButton
          onPress={() => {
            if (!props.nav.back()) space.onLeave();
          }}
          label={props.leaves() ? space.leaveLabel : undefined}
        />
      )}
    </Show>
  );
}

/**
 * The platform's catalogue loader for one game: reads the game's facts
 * (`client.useLoad`), derives the stage, keeps this device's place and
 * renders `CatalogueLoadScreenView`. Back steps to the hub from the place
 * behind it and leaves the loader from a stage's home.
 */
export function CatalogueLoadScreen(
  props: CatalogueLoadScreenProps
): JSX.Element {
  const load = untrack(() => props.client.useLoad());
  const stage = createMemo(() =>
    catalogueLoadStage({
      allowed: load.decision().allowed,
      uploading: load.upload() !== null,
      job: load.job()?.status ?? null,
    })
  );
  const nav = useScreenPlace(
    CATALOGUE_LOAD_PLACES,
    stage,
    useNavigationState('catalogue-load-place')
  );
  const denial = useDenialView({
    get decision() {
      return load.decision();
    },
  });
  const file = useCatalogueSource(load, nav);
  const leaves = createMemo(
    () => placeBehind(CATALOGUE_LOAD_PLACES, stage(), nav.place()) === null
  );
  const frame = useFrameView(props.frame, nav);
  return (
    <>
      <CatalogueLoadBackButton frame={props.frame} nav={nav} leaves={leaves} />
      <Show
        when={!load.loading()}
        fallback={<SkeletonContent variant="rows" />}
      >
        <CatalogueLoadScreenView
          frame={frame()}
          copy={props.client.copy}
          stage={stage()}
          place={nav.place()}
          onOpen={nav.open}
          link={catalogueLoadLink({
            online: load.online(),
            ready: load.ready(),
          })}
          denial={stage() === 'denied' ? denial() : undefined}
          pool={load.pool()}
          job={load.job()}
          source={file.source()}
          onSelectFile={load.selectFile}
          onSave={file.save}
          onRecheck={load.recheck}
          onStart={load.start}
          onStop={load.stop}
        />
      </Show>
    </>
  );
}
