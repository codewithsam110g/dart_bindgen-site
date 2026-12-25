export declare class Player {
  on(event: "play", listener: () => void): void;
  on(event: "time-update", listener: (seconds: number) => void): void;
  on(event: string, listener: () => void): void;
}
