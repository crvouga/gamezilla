import type { JSX } from '@solidjs/web';
import { type Accessor, createContext, useContext } from 'solid-js';

export type MenuSectionLayout = 'stacked' | 'aside';

const stacked: Accessor<MenuSectionLayout> = () => 'stacked';

const MenuSectionLayoutContext =
  createContext<Accessor<MenuSectionLayout>>(stacked);

export function MenuSectionLayoutProvider(props: {
  layout: Accessor<MenuSectionLayout>;
  children: JSX.Element;
}): JSX.Element {
  const layout: Accessor<MenuSectionLayout> = () => props.layout();
  return (
    <MenuSectionLayoutContext value={layout}>
      {props.children}
    </MenuSectionLayoutContext>
  );
}

export function useMenuSectionLayout(): Accessor<MenuSectionLayout> {
  return useContext(MenuSectionLayoutContext);
}
