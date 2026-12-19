interface Handlers {
  onClick?: (x: number, y: number) => void;
  onReady: () => void;
}

declare function attach(element: string, handlers: Handlers): void;
