declare module 'postcss/lib/tokenize' {
  import type { Input } from 'postcss';

  type Token =
    | ['comment', string, number, number]
    | [string, string, ...number[]];

  export default function tokenize(input: Input): {
    nextToken(): Token | undefined;
  };
}
