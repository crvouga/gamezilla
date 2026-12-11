import type { JSX } from '@solidjs/web';
import { createMemo } from 'solid-js';
import { ScreenBase } from '../screen-base/index';
import type { ScreenBaseProps, ScreenMeasure } from '../screen-base-types';
import { ScreenColumn } from '../screen-column/index';
import { createScreenSlot } from '../screen-slot';

export type ContentScreenProps = Pick<
  ScreenBaseProps,
  | 'screenId'
  | 'breadcrumbs'
  | 'actions'
  | 'keepsActionRow'
  | 'leading'
  | 'dataSet'
  | 'footer'
  | 'renderActionsMenu'
  | 'titlePlacement'
> & {
  children: JSX.Element;
  /**
   * The column's measure. Defaults to `prose`; menus, forms and profiles
   * pass `menu`. On wide layouts the column and the page title center
   * together.
   */
  width?: ScreenMeasure | undefined;
};

/** Readable details, notices, and documents with one whole-body scroller. */
export function ContentScreen(props: ContentScreenProps): JSX.Element {
  const footer = createScreenSlot(() => props.footer);
  const width = (): ScreenMeasure => props.width ?? 'prose';
  const footerColumn = createMemo(() =>
    footer.present() ? (
      <ScreenColumn width={width()}>{footer.content()}</ScreenColumn>
    ) : undefined
  );
  return (
    <ScreenBase
      screenId={props.screenId}
      breadcrumbs={props.breadcrumbs}
      actions={props.actions}
      keepsActionRow={props.keepsActionRow}
      leading={props.leading}
      renderActionsMenu={props.renderActionsMenu}
      titlePlacement={props.titlePlacement}
      measure={width()}
      footer={footerColumn()}
      dataSet={{ component: 'ContentScreen', ...props.dataSet }}
      scroll
      content={() => (
        <ScreenColumn width={width()}>{props.children}</ScreenColumn>
      )}
    />
  );
}
