import { PRODUCT_NAME } from '@libs/product-identity-shared-ts/product-identity';
import { Handles } from '@libs/test-ids-shared-ts/handles';
import { Trans } from '@pkgs/lingui-solid-client-ts/macro';
import { Badge } from '@pkgs/ui-root-client-ts/badge';
import { CheckIcon } from '@pkgs/ui-root-client-ts/icons';
import { MenuRow } from '@pkgs/ui-root-client-ts/menu-row';
import { MenuSection } from '@pkgs/ui-root-client-ts/menu-section';
import { StackHorizontal } from '@pkgs/ui-root-client-ts/stack';
import { Text } from '@pkgs/ui-root-client-ts/text';
import type { JSX } from '@solidjs/web';
import { For, Match, Show, Switch } from 'solid-js';
import type { PriceSummary } from './billing-view-model';
import { formatMinorUnits } from './billing-view-model';

function PriceInterval(props: {
  readonly interval: PriceSummary['interval'];
}): JSX.Element {
  return (
    <Switch>
      <Match when={props.interval === 'month'}>
        <Trans>Monthly</Trans>
      </Match>
      <Match when={props.interval === 'year'}>
        <Trans>Yearly</Trans>
      </Match>
    </Switch>
  );
}

function PriceTerms(props: {
  readonly price: PriceSummary;
  readonly perMonth: string;
}): JSX.Element {
  const perMonth = (): string => props.perMonth;
  return (
    <Switch>
      <Match when={props.price.interval === 'month'}>
        <Trans>per month</Trans>
      </Match>
      <Match when={props.price.interval === 'year'}>
        <Trans>per year · {perMonth()}/month</Trans>
      </Match>
    </Switch>
  );
}

function PriceRow(props: {
  readonly price: PriceSummary;
  readonly locale: string;
  readonly current: boolean;
}): JSX.Element {
  const amount = (): string =>
    formatMinorUnits(
      props.price.unitAmount,
      props.price.currency,
      props.locale
    );
  const perMonth = (): string =>
    formatMinorUnits(
      props.price.perMonthAmount,
      props.price.currency,
      props.locale
    );
  return (
    <MenuRow
      title={<PriceInterval interval={props.price.interval} />}
      caption={
        <Text variant="inherit" testId={Handles.billingPriceTerms}>
          <PriceTerms price={props.price} perMonth={perMonth()} />
        </Text>
      }
      trailing={
        <StackHorizontal align="center" gap="md">
          <Show when={props.price.savingsPercent}>
            {(percent) => (
              <Badge
                intent="success"
                label={
                  <Text variant="inherit" testId={Handles.billingPriceSaving}>
                    <Trans>Save {percent()}%</Trans>
                  </Text>
                }
              />
            )}
          </Show>
          <Text variant="bodyBold" numeral testId={Handles.billingPriceAmount}>
            {amount()}
          </Text>
        </StackHorizontal>
      }
      selected={props.current}
      current={props.current}
      dataSet={{ testid: Handles.billingPrice(props.price.key) }}
    />
  );
}

export function BillingPricing(props: {
  readonly prices: readonly PriceSummary[];
  readonly locale: string;
  readonly currentPriceKey: string | null;
  readonly trialDays: number;
}): JSX.Element {
  return (
    <MenuSection
      title={<Trans>Pricing</Trans>}
      footer={
        props.trialDays > 0 ? (
          <Trans>
            Every plan starts with a {props.trialDays}-day free trial. Switch
            between monthly and yearly or cancel anytime.
          </Trans>
        ) : undefined
      }
      dataSet={{ testid: Handles.billingPricing }}
    >
      <For each={props.prices}>
        {(price) => (
          <PriceRow
            price={price}
            locale={props.locale}
            current={price.key === props.currentPriceKey}
          />
        )}
      </For>
    </MenuSection>
  );
}

function Benefit(props: { readonly title: JSX.Element }): JSX.Element {
  return (
    <MenuRow
      title={props.title}
      titleLines={2}
      leading={<CheckIcon size="md" />}
      iconTone="success"
    />
  );
}

export function BillingBenefits(): JSX.Element {
  const productName = PRODUCT_NAME;
  return (
    <MenuSection
      title={<Trans>What Plus includes</Trans>}
      dataSet={{ testid: Handles.billingBenefits }}
    >
      <Benefit
        title={<Trans>Unlimited access to {productName} servers</Trans>}
      />
      <Benefit title={<Trans>Host as many spaces as you like at once</Trans>} />
      <Benefit
        title={
          <Trans>Everything in the free plan, synced across your devices</Trans>
        }
      />
      <Benefit
        title={<Trans>Manage or cancel anytime from the billing portal</Trans>}
      />
    </MenuSection>
  );
}
