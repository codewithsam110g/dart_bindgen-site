// Trimmed from the three.js typings (MIT). Signatures unchanged.

export interface Vector3Like {
    readonly x: number;
    readonly y: number;
    readonly z: number;
}

/** A 3D vector: a point, a direction or a scale. */
export class Vector3 {
    constructor(x?: number, y?: number, z?: number);

    x: number;
    y: number;
    z: number;

    set(x: number, y: number, z: number): this;
    add(v: Vector3Like): this;
    cross(v: Vector3Like): this;
    length(): number;
    clone(): this;
}
