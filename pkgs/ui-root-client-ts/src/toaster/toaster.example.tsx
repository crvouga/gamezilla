import { useToast } from '@pkgs/ui-root-client-ts/toaster';
import type { JSX } from '@solidjs/web';
import { ExampleRoot } from '../../storybook/fixtures/example-root';
import { Button } from '../button/index';

export default function ToasterExample(): JSX.Element {
  const toast = useToast();
  return (
    <ExampleRoot>
      <p class="text textBody text-text-secondary">
        {'The outcome of an action that is not a dialog is a toast.'}
      </p>
      <div class="box flex-row flex-wrap gap-2">
        <Button
          title="Success"
          intent="neutral"
          variant="outline"
          onClick={() => toast.success('Bug report sent')}
        />
        <Button
          title="Failure with retry"
          intent="neutral"
          variant="outline"
          onClick={() =>
            toast.error("Couldn't save", {
              retry: { onClick: () => undefined },
            })
          }
        />
        <Button
          title="Info"
          intent="neutral"
          variant="outline"
          onClick={() => toast.info('Link copied')}
        />
      </div>
    </ExampleRoot>
  );
}
