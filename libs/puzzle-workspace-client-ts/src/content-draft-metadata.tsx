import {
  CONTENT_DIFFICULTIES,
  type ContentBody,
  listedDifficulty,
} from '@libs/game-puzzle-shared-ts/content-types';
import { useLingui } from '@pkgs/lingui-solid-client-ts/macro';
import { FormField } from '@pkgs/ui-root-client-ts/form-field';
import { Select } from '@pkgs/ui-root-client-ts/select';
import { StackVertical } from '@pkgs/ui-root-client-ts/stack';
import { TextInput } from '@pkgs/ui-root-client-ts/text-input';
import { Textarea } from '@pkgs/ui-root-client-ts/textarea';
import type { JSX } from '@solidjs/web';

function difficultyOptions(labels: Readonly<Record<string, string>>) {
  return ['', ...CONTENT_DIFFICULTIES].map((value) => ({
    value,
    label: labels[value] ?? value,
    dataSet: { testid: `content-difficulty-${value}` },
  }));
}

export function ContentDraftMetadata(props: {
  body: ContentBody;
  disabled: boolean;
  onChange: (body: ContentBody) => void;
}): JSX.Element {
  const { t } = useLingui();
  return (
    <StackVertical gap="md">
      <TextInput
        label={t`Title`}
        placeholder={t`Name it`}
        value={props.body.title}
        maxlength={160}
        disabled={props.disabled}
        onChangeText={(title) => props.onChange({ ...props.body, title })}
        dataSet={{ testid: 'content-title' }}
      />
      <FormField label={t`Description`}>
        {() => (
          <Textarea
            value={props.body.description}
            placeholder={t`What it asks, in a sentence`}
            maxLength={4_000}
            disabled={props.disabled}
            onValueChange={(description) =>
              props.onChange({ ...props.body, description })
            }
            testId="content-description"
          />
        )}
      </FormField>
      <Select
        label={t`Difficulty (optional)`}
        value={listedDifficulty(props.body.difficulty)}
        options={difficultyOptions({
          '': t`Not specified`,
          Easy: t`Easy`,
          Medium: t`Medium`,
          Hard: t`Hard`,
        })}
        disabled={props.disabled}
        onValueChange={(difficulty) =>
          props.onChange({ ...props.body, difficulty })
        }
        triggerDataSet={{ testid: 'content-difficulty' }}
      />
    </StackVertical>
  );
}
