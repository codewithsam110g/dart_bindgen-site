declare class Point {
  constructor(x: number, y: number);
  getX(): number;
  getY(): number;
  setX(x: number): void;
  static origin(): Point;
  static distance(a: Point, b: Point): number;
}
