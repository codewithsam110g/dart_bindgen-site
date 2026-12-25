// Whether this build of the site runs a released 2.0.0. It follows from the same
// file the Generator page prints, so a page that says "not released yet" stops
// saying it when the site is built with the published package. A deployment can
// only be built that way (D-46).
import sourceJson from "./generator-source.json";

const source = sourceJson as { kind: "local" | "published"; version: string };

export const released = source.kind === "published" && Number(source.version.split(".")[0]) >= 2;

// What wrote the Dart on a page, to follow "that" or "by". A local build reports
// the version number of the last release, so its number is not printed.
export const writtenBy = released ? `dart_bindgen ${source.version}` : "a development build of dart_bindgen 2.0.0";
