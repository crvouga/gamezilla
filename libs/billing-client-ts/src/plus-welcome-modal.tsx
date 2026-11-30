/** @jsxImportSource @solidjs/web */
/**
 * The one welcome a new Plus membership shows: what Plus adds, and a way to
 * carry on. Dismissing it is the person's own choice; the screen remembers
 * that so a later visit does not ask again.
 */

import { PRODUCT_NAME } from '@libs/product-identity-shared-ts/product-identity';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { ModalBackdrop } from '@pkgs/ui-root-client-ts/modal-backdrop';
import { ModalContent } from '@pkgs/ui-root-client-ts/modal-content';
import {
  ModalBody,
  ModalButton,
  ModalFooter,
  ModalHeader,
} from '@pkgs/ui-root-client-ts/modal-parts';
import { ModalRoot } from '@pkgs/ui-root-client-ts/modal-root';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { P } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';

export function PlusWelcomeModal(props: {
  readonly open: boolean;
  readonly onClose: () => void;
}): JSX.Element {
  const productName = PRODUCT_NAME;
  return (
    <ModalRoot
      visible={props.open}
      onRequestClose={() => props.onClose()}
      stackId="plus-welcome"
      dataSet={{ testid: Handles.billingPlusWelcome }}
    >
      <ModalBackdrop onClick={() => props.onClose()}>
        <ModalContent size="small">
          <ModalHeader title={<Trans>Welcome to Plus</Trans>} />
          <ModalBody>
            <StackVertical gap="sm">
              <P>
                <Trans>You're a Plus member. Here's what you can do now.</Trans>
              </P>
              <P tone="secondary">
                <Trans>
                  Unlimited access to {productName} servers, and as many spaces
                  as you like at once.
                </Trans>
              </P>
              <P tone="secondary">
                <Trans>
                  Everything in the free plan, synced across your devices.
                  Manage or cancel anytime from the billing portal.
                </Trans>
              </P>
            </StackVertical>
          </ModalBody>
          <ModalFooter>
            <ModalButton
              label={<Trans>Continue</Trans>}
              onClick={() => props.onClose()}
              dataSet={{ testid: Handles.billingPlusWelcomeContinue }}
            />
          </ModalFooter>
        </ModalContent>
      </ModalBackdrop>
    </ModalRoot>
  );
}
