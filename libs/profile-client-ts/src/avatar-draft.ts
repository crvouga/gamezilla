import {
  type AvatarConfig,
  configsEqual,
} from '@libs/profile-shared-ts/avatar-config';
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  untrack,
} from 'solid-js';

function shouldResetEdited(
  observed: AvatarConfig | null,
  curDraft: AvatarConfig | null,
  curSaved: AvatarConfig | null
): boolean {
  return (
    observed === null ||
    curDraft === null ||
    (curSaved !== null && configsEqual(curDraft, curSaved))
  );
}

export function createAvatarDraft(args: {
  persisted: Accessor<AvatarConfig>;
  ready: Accessor<boolean>;
  write: (draft: AvatarConfig) => Promise<void>;
}) {
  const [edited, setEdited] = createSignal<AvatarConfig | null>(null);
  const [saved, setSaved] = createSignal<AvatarConfig | null>(null);
  let observed: AvatarConfig | null = null;
  const draft = createMemo(() => edited() ?? args.persisted());
  const baseline = createMemo(() => saved() ?? args.persisted());
  createEffect(
    () => (args.ready() ? args.persisted() : null),
    (row) => {
      if (row === null || (observed !== null && configsEqual(row, observed)))
        return;
      if (shouldResetEdited(observed, untrack(edited), untrack(saved)))
        setEdited(row);
      observed = row;
      setSaved(row);
    }
  );
  const setDraft = (
    next: AvatarConfig | ((prev: AvatarConfig) => AvatarConfig)
  ): AvatarConfig => {
    const value = typeof next === 'function' ? next(untrack(draft)) : next;
    setEdited(value);
    return value;
  };
  const dirty = createMemo(
    () => args.ready() && !configsEqual(draft(), baseline())
  );
  const save = async () => {
    const submitted = untrack(draft);
    await args.write(submitted);
    setSaved(submitted);
  };
  return { draft, setDraft, dirty, save };
}
