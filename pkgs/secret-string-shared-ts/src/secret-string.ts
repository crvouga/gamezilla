export class SecretString {
  readonly #name: string;
  readonly #value: string;

  constructor(name: string, value: string) {
    if (name.trim().length === 0) {
      throw new Error('SecretString name must be non-empty');
    }
    this.#name = name;
    this.#value = value;
  }

  get name(): string {
    return this.#name;
  }

  readSecretValue(): string {
    return this.#value;
  }

  toString(): string {
    return `SecretString(${this.#name})`;
  }

  toJSON(): string {
    return this.toString();
  }

  valueOf(): string {
    return this.toString();
  }

  [Symbol.for('nodejs.util.inspect.custom')](): string {
    return this.toString();
  }
}
