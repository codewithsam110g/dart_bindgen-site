// Trimmed from the h3-js typings (Apache-2.0). Signatures unchanged.

/** An H3 index: a 64-bit hexadecimal string. */
export type H3Index = string;

/** An H3 index, as a string or as a pair of 32-bit integers. */
export type H3IndexInput = string | number[];

/** A [lat, lng] pair. */
export type CoordPair = [number, number];

/** Index of the cell that contains a point, at the given resolution. */
export function latLngToCell(lat: number, lng: number, res: number): H3Index;

/** Center of a cell, as [lat, lng]. */
export function cellToLatLng(h3Index: H3IndexInput): CoordPair;

/** Whether a string is a valid H3 cell index. */
export function isValidCell(h3Index: H3IndexInput): boolean;

/** Every cell within `ringSize` steps of the origin cell. */
export function gridDisk(h3Index: H3IndexInput, ringSize: number): H3Index[];
