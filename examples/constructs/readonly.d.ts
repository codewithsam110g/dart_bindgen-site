interface Config {
  readonly name: string;
  readonly version: number;
  debug: boolean;
}

declare class Session {
  readonly id: string;
  renew(): void;
}
