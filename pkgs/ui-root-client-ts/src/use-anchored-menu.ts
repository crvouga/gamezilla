import { type Accessor, createSignal } from 'solid-js';

export type AnchoredMenuController = {
  open: Accessor<boolean>;
  anchor: Accessor<HTMLElement | null>;
  setTrigger: (el: HTMLElement) => void;
  openMenu: () => void;
  close: () => void;
  toggle: () => void;
};

export function useAnchoredMenu(): AnchoredMenuController {
  const [open, setOpen] = createSignal(false);
  const [anchor, setAnchor] = createSignal<HTMLElement | null>(null);
  const openMenu = (): void => {
    setOpen(true);
  };
  const close = (): void => {
    setOpen(false);
  };
  return {
    open,
    anchor,
    setTrigger: (el) => setAnchor(el),
    openMenu,
    close,
    toggle: () => setOpen((v) => !v),
  };
}
